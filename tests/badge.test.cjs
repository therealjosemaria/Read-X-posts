'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../src/extension/worker.js'),'utf8');
const manifest=require('../src/extension/manifest.json');
const tick=()=>new Promise(resolve=>setImmediate(resolve));

async function setup(initial) {
  let listener,state=initial,callback,animation,created=0;
  const badge=[],titles=[],commands=[],icons=[],backgrounds=[],foregrounds=[];
  const chrome={

    action:{
      async setIcon({path}){icons.push(structuredClone(path));},
      async setBadgeText({text}){badge.push(text);},
      async setTitle({title}){titles.push(title);},
      async setBadgeBackgroundColor({color}){backgrounds.push(color);},
      async setBadgeTextColor({color}){foregrounds.push(color);}
    },
    runtime:{
      getManifest:()=>manifest,onInstalled:{addListener(){}},
      id:'readx',getURL:file=>'chrome-extension://readx/'+file,
      onMessage:{addListener(fn){listener=fn;}},
      async getContexts(){return state?[{}]:[];},
      async sendMessage({target,command}){
        assert.equal(target,'player');
        commands.push(command.type);
        if (command.type==='feed') state={mode:'loading'};
        if (command.type==='stop') state={mode:'idle'};
        if (command.type==='pause') state={...state,mode:'paused'};
        if (command.type==='resume') state={...state,mode:'playing',position:state.mode==='done'?0:state.position};
        if (command.type==='speed') state={...state,rate:command.speed};
        if (command.type==='seek') state={...state,position:command.value*state.duration};
        if (state instanceof Error) throw state;
        return state;
      }
    },
    offscreen:{async createDocument(){created++;state={mode:'idle'};}}
  };
  vm.runInNewContext(source,{
    chrome,navigator:{userAgent:'Chrome/144.0.0.0'},clearTimeout:()=>{callback=null;},
    setInterval(fn,ms){assert.equal(ms,200);animation=fn;return 2;},clearInterval(){animation=null;},
    setTimeout(fn,ms){assert.equal(ms,1000);callback=fn;return 1;}
  });
  await tick();
  return {
    badge,titles,commands,icons,backgrounds,foregrounds,created:()=>created,polling:()=>!!callback,
    spinning:()=>!!animation,frame(){assert.ok(animation);animation();},
    send:(type,value)=>new Promise(resolve=>{
      const sender=type==='feed'?{id:'readx',url:'https://x.com/home',tab:{id:3},frameId:0,documentId:'abc'}:
        {id:'readx',url:'chrome-extension://readx/reader.html'};
      if(!listener({target:'readx',command:{type,value,speed:type==='speed'?value:undefined}},sender,resolve))resolve();
    }),
    async poll(next){state=next;assert.ok(callback);callback();await tick();}
  };
}

test('background errors show a private, non-polling badge and a hint to open controls',async()=>{
  const r=await setup({mode:'loading'});
  assert.match(r.titles.at(-1),/Loading post/);
  await r.poll({mode:'error',id:'123456789',error:'Sensitive error detail'});
  assert.equal(r.badge.at(-1),'!');
  assert.equal(r.backgrounds.at(-1),'#b91c36');
  assert.equal(r.polling(),false);
  assert.match(r.titles.at(-1),/Click for details/);
  assert.doesNotMatch(r.titles.at(-1),/123456789|Sensitive/);
  await r.send('stop');
  assert.equal(r.badge.at(-1),'');
});

test('dismissing subtitles preserves the playback speed label',async()=>{
  const r=await setup({mode:'playing',position:1,duration:90});
  await r.send('subtitles',true);
  assert.equal(r.icons.at(-1)[16],'icons/1x-16.png');
  await r.send('subtitles',false);
  assert.equal(r.icons.at(-1)[16],'icons/1x-16.png');
  assert.deepEqual(r.commands,['state','subtitles','subtitles']);
});

test('toolbar follows the player estimate without a popup and clears when ready',async()=>{
  const r=await setup();
  assert.equal(r.created(),0);
  assert.equal(r.polling(),false);
  assert.equal((await r.send('feed','12345678')).mode,'loading');
  assert.equal(r.created(),1);
  assert.equal(r.badge.at(-1),'◐');
  assert.equal(r.backgrounds.at(-1),'#ffb400');
  assert.equal(r.foregrounds.at(-1),'#181204');
  for(const [remaining,text] of [[null,'◐'],[720,'12m'],[600,'10m'],[599,'9:59'],
    [76,'1:16'],[75,'1:15'],[60,'1:00'],[59,'59s'],[1,'1s'],[0,'◐'],[4,'4s']]){
    await r.poll({mode:'buffering',remaining,id:'123456789',caption:'Private content'});
    assert.equal(r.badge.at(-1),text);
    if (remaining===76) assert.equal(r.titles.at(-1),'Read X posts · Preparing · 1:16 left · 1×');
  }
  assert.equal(r.backgrounds.length,1);
  assert.doesNotMatch(r.titles.join(' '),/123456789|Private content/);
  await r.poll({mode:'ready',remaining:0});
  assert.equal(r.badge.at(-1),'');
  assert.equal(r.titles.at(-1),'Read X posts · Ready to play · 1×');
  assert.equal(r.icons.at(-1)[16],'icons/1x-16.png');
  assert.equal(r.polling(),false);
  assert.equal(r.commands.filter(c=>c==='feed').length,1);
});

test('worker restart restores the badge and cancellation stops all timer reads',async()=>{
  const r=await setup({mode:'buffering',remaining:27});
  assert.equal(r.badge.at(-1),'27s');
  assert.equal((await r.send('stop')).mode,'idle');
  assert.equal(r.badge.at(-1),'');
  assert.equal(r.polling(),false);
  assert.equal(r.created(),0);
});

test('an unavailable duration, errors and a closed player clear the badge without creating a player',async()=>{
  for (const next of [{mode:'playing'},{mode:'error'},undefined,Error('No receiver')]) {
    const r=await setup({mode:'buffering',remaining:55});
    await r.poll(next);
    assert.equal(r.badge.at(-1),'');
    assert.equal(r.titles.at(-1),'Read X posts');
    assert.equal(r.polling(),false);
    assert.equal(r.created(),0);
  }
});

test('identical seconds switch from amber to blue on playback and ignore the old estimate',async()=>{
  const r=await setup({mode:'buffering',remaining:42});
  const playing={mode:'playing',position:38,duration:80,rate:1,remaining:0,id:'123456789',caption:'Private content'};
  await r.poll(playing);
  assert.deepEqual(r.backgrounds,['#ffb400','#086bb5']);
  assert.deepEqual(r.foregrounds,['#181204','#ffffff']);
  assert.equal(r.badge.at(-1),'42s');
  assert.equal(r.titles.at(-1),'Read X posts · Playing · 0:42 left · 1×');
  await r.poll({...playing,position:41.3});
  assert.equal(r.badge.at(-1),'39s');
  await r.poll({...playing,position:79.93});
  assert.equal(r.badge.at(-1),'1s');
  assert.equal(r.backgrounds.length,2);
  assert.doesNotMatch(r.titles.join(' '),/123456789|Private content/);
  await r.poll({...playing,mode:'done',position:80});
  assert.equal(r.badge.at(-1),'');
  assert.equal(r.titles.at(-1),'Read X posts');
  assert.equal(r.polling(),false);
  await r.send('resume');
  assert.equal(r.badge.at(-1),'1:20');
  assert.equal(r.polling(),true);
  await r.send('stop');
  assert.equal(r.badge.at(-1),'');
  assert.equal(r.polling(),false);
});

test('playback time follows speed and seeks, freezes on pause and resumes from the player clock',async()=>{
  const r=await setup({mode:'playing',duration:240,position:60,rate:1});
  assert.equal(r.backgrounds.at(-1),'#086bb5');
  assert.equal(r.badge.at(-1),'3:00');
  for (const [rate,text] of [[1.2,'2:30'],[1.5,'2:00'],[2,'1:30']]) {
    await r.send('speed',rate);
    assert.equal(r.badge.at(-1),text);
    for (const size of [16,24,32,48]) assert.equal(r.icons.at(-1)[size],'icons/'+rate+'x-'+size+'.png');
  }
  await r.send('seek',0.75);
  assert.equal(r.badge.at(-1),'30s');
  await r.send('pause');
  assert.equal(r.badge.at(-1),'30s');
  assert.equal(r.titles.at(-1),'Read X posts · Paused · 0:30 left · 2×');
  assert.equal(r.polling(),false);
  await r.send('seek',0.5);
  await r.send('speed',1.5);
  assert.equal(r.badge.at(-1),'1:20');
  assert.equal(r.polling(),false);
  await r.send('resume');
  assert.equal(r.polling(),true);
  await r.poll({mode:'playing',duration:240,position:126,rate:1.5});
  assert.equal(r.badge.at(-1),'1:16');
  await r.send('feed','12345678');
  assert.equal(r.badge.at(-1),'◐');
  assert.equal(r.backgrounds.at(-1),'#ffb400');
});

test('long playback stays compact and clears at the end even before the ended event',async()=>{
  const r=await setup({mode:'playing',duration:1804,position:0,rate:2});
  assert.equal(r.badge.at(-1),'16m');
  assert.equal(r.titles.at(-1),'Read X posts · Playing · 15:02 left · 2×');
  await r.poll({mode:'playing',duration:1804,position:606,rate:2});
  assert.equal(r.badge.at(-1),'9:59');
  await r.poll({mode:'playing',duration:1804,position:1804,rate:2});
  assert.equal(r.badge.at(-1),'');
  assert.ok(r.badge.every(text=>text.length<=4));
  assert.equal(r.polling(),false);
});

test('a single spinner rotates without additional player reads and stops as soon as time is known',async()=>{
  const r=await setup({mode:'loading'});
  assert.equal(r.spinning(),true);
  assert.equal(r.badge.at(-1),'◐');
  r.frame();r.frame();r.frame();
  assert.deepEqual(r.badge.slice(-3),['◓','◑','◒']);
  assert.deepEqual(r.commands,['state']);
  assert.deepEqual(r.icons,[manifest.action.default_icon]);
  await r.poll({mode:'buffering',remaining:null,rate:1.2});
  r.frame();
  assert.equal(r.badge.at(-1),'◐');
  await r.poll({mode:'buffering',remaining:10.5,rate:1.2});
  assert.equal(r.spinning(),false);
  assert.equal(r.badge.at(-1),'11s');
  assert.equal(r.icons.at(-1)[32],'icons/1.2x-32.png');
  await r.poll({mode:'buffering',remaining:10,rate:1.2});
  assert.equal(r.icons.length,2);
  await r.poll({mode:'buffering',remaining:0,rate:1.2});
  assert.equal(r.spinning(),true);
  await r.send('stop');
  assert.equal(r.spinning(),false);
  assert.equal(r.polling(),false);
  assert.deepEqual(r.icons.at(-1),manifest.action.default_icon);
  assert.equal(r.badge.at(-1),'');
});

test('speed updates even when the displayed second is unchanged and resets on completion',async()=>{
  const r=await setup({mode:'paused',duration:40,position:39.1,rate:1});
  assert.equal(r.badge.at(-1),'1s');
  await r.send('speed',1.2);
  assert.equal(r.badge.at(-1),'1s');
  assert.equal(r.icons.at(-1)[16],'icons/1.2x-16.png');
  await r.send('resume');
  await r.poll({mode:'done',duration:40,position:40,rate:1.2});
  assert.deepEqual(r.icons.at(-1),manifest.action.default_icon);
  assert.equal(r.badge.at(-1),'');
});
