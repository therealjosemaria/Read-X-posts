'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../src/extension/worker.js'),'utf8');
const manifest=require('../src/extension/manifest.json');
const tick=()=>new Promise(resolve=>setImmediate(resolve));

async function setup(initial,{unavailable=false}={}) {
  let listener,state=initial,callback,animation,created=0;
  const loads=[],badge=[],titles=[],commands=[],icons=[],backgrounds=[],foregrounds=[];
  const chrome={
    action:{
      async setIcon({path,imageData}){icons.push(structuredClone(path || imageData));},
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
    chrome,...require('./ring-canvas.cjs')({loads,unavailable}),clearTimeout:()=>{callback=null;},
    setInterval(fn,ms){assert.equal(ms,80);animation=fn;return 2;},clearInterval(){animation=null;},
    setTimeout(fn,ms){assert.equal(ms,1000);callback=fn;return 1;}
  });
  await tick();
  return {
    loads,badge,titles,commands,icons,backgrounds,foregrounds,created:()=>created,polling:()=>!!callback,
    spinning:()=>!!animation,frame(){assert.ok(animation);animation();},
    send:(type,value)=>new Promise(resolve=>{
      const sender=type==='feed'?{id:'readx',url:'https://x.com/home',tab:{id:3},frameId:0,documentId:'abc'}:
        {id:'readx',url:'chrome-extension://readx/reader.html'};
      if(!listener({target:'readx',command:{type,value,speed:type==='speed'?value:undefined}},sender,resolve))resolve();
    }),
    async poll(next){state=next;assert.ok(callback);callback();await tick();}
  };
}

// The native badge would cover the logo. Check the drawing order at every
// supported scale, including the 16px bitmap.
function timer(r,text,rate=1,preparing=false) {
  assert.equal(r.badge.at(-1),'');
  const colors=preparing?['#ffb400','#181204']:['#000000','#ffffff'];
  for (const size of [16,24,32,48]) {
    const {layers,width,height,scaleBy}=r.icons.at(-1)[size];
    assert.equal(width,size);
    assert.equal(height,size);
    assert.deepEqual(scaleBy,[size/16,size/16]);
    assert.deepEqual(layers[0],{image:'icons/'+rate+'x-'+size+'.png',x:0,y:0});
    const [,edge,panel,...digits]=layers;
    assert.equal(edge.stroke,'#ffffff');
    assert.ok(edge.lineWidth>0 && edge.lineWidth<=1);
    assert.equal(panel.fill,colors[0]);
    for (const prop of ['x','y','width','height','radius']) assert.equal(panel[prop],edge[prop]);
    assert.equal(panel.alpha,1);
    assert.ok(panel.radius>0 && panel.x>=0);
    assert.ok(panel.y>=9.5,'the timer must leave the middle of the mark exposed');
    assert.equal(panel.x+panel.width,16);
    assert.equal(panel.y+panel.height,16);
    assert.ok(digits.length);
    for (const digit of digits) {
      assert.equal(digit.fill,colors[1]);
      assert.equal(digit.alpha,1);
      assert.ok(digit.y>=panel.y && digit.y+(digit.height||0)<=panel.y+panel.height);
      const width=digit.width??digit.maxWidth;
      const left=digit.x-(digit.align==='center'?width/2:digit.align==='right'?width:0);
      assert.ok(left>=panel.x && left+width<=panel.x+panel.width);
    }
    if (size===16) {
      assert.ok(digits.length>1);
      assert.ok(digits.every(digit=>digit.width===1 && digit.height===1));
    } else {
      assert.equal(digits[0].text,text);
      assert.ok(digits[0].maxWidth>0);
    }
  }
}

test('the lower-right timer fits short, two-digit and long times at every size',async()=>{
  const r=await setup({mode:'buffering',remaining:9});
  timer(r,'9s',1,true);
  const short=r.icons.at(-1);
  for (const [duration,text] of [[29,'29s'],[89,'1:29'],[59940,'999m'],[60000,'17h']]) {
    await r.poll({mode:'playing',position:0,duration});
    timer(r,text);
    for (const size of [16,24,32,48]) {
      assert.ok(short[size].layers[2].width<=r.icons.at(-1)[size].layers[2].width);
    }
  }
});

test('the countdown tab stays still until the number of digits changes',async()=>{
  const r=await setup({mode:'playing',duration:29,position:0});
  const bounds=()=>[16,24,32,48].map(size=>r.icons.at(-1)[size].layers[2]);
  const initial=bounds();
  for (const position of [1,10,18,19]) {
    await r.poll({mode:'playing',duration:29,position});
    assert.deepEqual(bounds(),initial);
  }
  await r.poll({mode:'playing',duration:29,position:20});
  bounds().forEach(({x,width},index)=>{
    assert.ok(x>initial[index].x && width<initial[index].width);
    assert.equal(x+width,16);
  });
});

test('minute clocks stay anchored and keep the same width as digits change',async()=>{
  const r=await setup({mode:'playing',duration:599,position:0});
  timer(r,'9:59');
  const initial=r.icons.at(-1);
  for (const [duration,text] of [[120,'2:00'],[69,'1:09'],[60,'1:00']]) {
    await r.poll({mode:'playing',position:0,duration});
    timer(r,text);
    for (const size of [16,24,32,48]) {
      assert.deepEqual(r.icons.at(-1)[size].layers[2],initial[size].layers[2]);
    }
  }
});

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
  timer(r,'1:29');
  await r.send('subtitles',false);
  timer(r,'1:29');
  assert.deepEqual(r.commands,['state','subtitles','subtitles']);
});

test('toolbar follows the player estimate without a popup and clears when ready',async()=>{
  const r=await setup();
  assert.equal(r.created(),0);
  assert.equal(r.polling(),false);
  assert.equal((await r.send('feed','12345678')).mode,'loading');
  assert.equal(r.created(),1);
  assert.equal(r.badge.at(-1),'');
  assert.equal(r.spinning(),true);
  assert.deepEqual(r.backgrounds,[]);
  for(const [remaining,text] of [[null,''],[720,'12m'],[600,'10m'],[599,'9:59'],
    [76,'1:16'],[75,'1:15'],[60,'1:00'],[59,'59s'],[1,'1s'],[0,''],[4,'4s']]){
    await r.poll({mode:'buffering',remaining,id:'123456789',caption:'Private content'});
    if (text) timer(r,text,1,true);
    else assert.equal(r.spinning(),true);
    if (remaining===76) assert.equal(r.titles.at(-1),'Read X posts · Preparing · 1:16 left · 1×');
  }
  assert.ok(r.badge.every(value=>value===''));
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
  timer(r,'27s',1,true);
  assert.equal((await r.send('stop')).mode,'idle');
  assert.equal(r.badge.at(-1),'');
  assert.deepEqual(r.icons.at(-1),manifest.action.default_icon);
  assert.equal(r.polling(),false);
  assert.equal(r.created(),0);
});

test('a ready track clears the previous timer even at the same speed',async()=>{
  const r=await setup({mode:'playing',duration:40,position:10,rate:1});
  timer(r,'30s');
  await r.poll({mode:'ready',rate:1});
  for (const size of [16,24,32,48]) assert.equal(r.icons.at(-1)[size],'icons/1x-'+size+'.png');
  assert.equal(r.badge.at(-1),'');
  assert.equal(r.polling(),false);
});

test('an unavailable duration, errors and a closed player clear the badge without creating a player',async()=>{
  for (const next of [{mode:'playing'},{mode:'error'},undefined,Error('No receiver')]) {
    const r=await setup({mode:'buffering',remaining:55});
    await r.poll(next);
    assert.equal(r.badge.at(-1),'');
    assert.deepEqual(r.icons.at(-1),manifest.action.default_icon);
    assert.equal(r.titles.at(-1),'Read X posts');
    assert.equal(r.polling(),false);
    assert.equal(r.created(),0);
  }
});

test('identical seconds switch from amber to black and white on playback and ignore the old estimate',async()=>{
  const r=await setup({mode:'buffering',remaining:42});
  timer(r,'42s',1,true);
  const playing={mode:'playing',position:38,duration:80,rate:1,remaining:0,id:'123456789',caption:'Private content'};
  await r.poll(playing);
  timer(r,'42s');
  assert.equal(r.titles.at(-1),'Read X posts · Playing · 0:42 left · 1×');
  await r.poll({...playing,position:41.3});
  timer(r,'39s');
  await r.poll({...playing,position:79.93});
  timer(r,'1s');
  assert.ok(r.badge.every(value=>value===''));
  assert.doesNotMatch(r.titles.join(' '),/123456789|Private content/);
  await r.poll({...playing,mode:'done',position:80});
  assert.equal(r.badge.at(-1),'');
  assert.equal(r.titles.at(-1),'Read X posts');
  assert.equal(r.polling(),false);
  await r.send('resume');
  timer(r,'1:20');
  assert.equal(r.polling(),true);
  await r.send('stop');
  assert.equal(r.badge.at(-1),'');
  assert.equal(r.polling(),false);
});

test('playback time follows speed and seeks, freezes on pause and resumes from the player clock',async()=>{
  const r=await setup({mode:'playing',duration:240,position:60,rate:1});
  timer(r,'3:00');
  for (const [rate,text] of [[1.2,'2:30'],[1.5,'2:00'],[2,'1:30']]) {
    await r.send('speed',rate);
    timer(r,text,rate);
  }
  await r.send('seek',0.75);
  timer(r,'30s',2);
  await r.send('pause');
  timer(r,'30s',2);
  assert.equal(r.titles.at(-1),'Read X posts · Paused · 0:30 left · 2×');
  assert.equal(r.polling(),false);
  await r.send('seek',0.5);
  await r.send('speed',1.5);
  timer(r,'1:20',1.5);
  assert.equal(r.polling(),false);
  await r.send('resume');
  assert.equal(r.polling(),true);
  await r.poll({mode:'playing',duration:240,position:126,rate:1.5});
  timer(r,'1:16',1.5);
  await r.send('feed','12345678');
  assert.equal(r.badge.at(-1),'');
  assert.equal(r.spinning(),true);
});

test('long playback stays compact and clears at the end even before the ended event',async()=>{
  const r=await setup({mode:'playing',duration:1804,position:0,rate:2});
  timer(r,'16m',2);
  assert.equal(r.titles.at(-1),'Read X posts · Playing · 15:02 left · 2×');
  await r.poll({mode:'playing',duration:1804,position:606,rate:2});
  timer(r,'9:59',2);
  await r.poll({mode:'playing',duration:1804,position:1804,rate:2});
  assert.equal(r.badge.at(-1),'');
  assert.deepEqual(r.icons.at(-1),manifest.action.default_icon);
  assert.equal(r.polling(),false);
});

test('a single spinner rotates without additional player reads and stops as soon as time is known',async()=>{
  const r=await setup({mode:'loading'});
  assert.equal(r.spinning(),true);
  assert.equal(r.badge.at(-1),'');
  for (const size of [16,24,32,48]) {
    const image=r.icons[0][size];
    assert.equal(image.width,size);
    assert.equal(image.height,size);
    assert.deepEqual(image.layers[0],{image:manifest.action.default_icon[size],x:0,y:0});
    assert.equal(image.layers.at(-1).stroke,'#1d9bf0');
    assert.deepEqual(image.scaleBy,[size/16,size/16]);
    assert.deepEqual(image.arcArgs.slice(0,3),[8,8,6.5]);
    assert.ok(image.arcArgs[4]>Math.PI && image.arcArgs[4]<Math.PI*2);
    assert.equal(image.strokeStyle,'#1d9bf0');
    assert.equal(image.lineCap,'round');
  }
  for(let n=0;n<12;n++) r.frame();
  assert.equal(new Set(r.icons.map(frame=>frame[16].arcArgs[3])).size,12);
  assert.deepEqual(r.icons[0],r.icons.at(-1));
  assert.deepEqual(r.commands,['state']);
  assert.deepEqual(r.badge,['']);
  await r.poll({mode:'buffering',remaining:null,rate:1.2});
  r.frame();
  assert.equal(r.badge.at(-1),'');
  await r.poll({mode:'buffering',remaining:10.5,rate:1.2});
  assert.equal(r.spinning(),false);
  timer(r,'11s',1.2,true);
  const calls=r.icons.length;
  await r.poll({mode:'buffering',remaining:10.1,rate:1.2});
  assert.equal(r.icons.length,calls);
  await r.poll({mode:'buffering',remaining:10,rate:1.2});
  timer(r,'10s',1.2,true);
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
  timer(r,'1s');
  await r.send('speed',1.2);
  timer(r,'1s',1.2);
  await r.send('resume');
  await r.poll({mode:'done',duration:40,position:40,rate:1.2});
  assert.deepEqual(r.icons.at(-1),manifest.action.default_icon);
  assert.equal(r.badge.at(-1),'');
});

test('a short post can go straight from the blue ring to a monochrome timer',async()=>{
  const r=await setup({mode:'loading'});
  r.frame();
  await r.poll({mode:'playing',position:0,duration:6,rate:2});
  assert.equal(r.spinning(),false);
  timer(r,'3s',2);
  await r.send('pause');
  assert.equal(r.polling(),false);
  timer(r,'3s',2);
  await r.send('stop');
  assert.deepEqual(r.icons.at(-1),manifest.action.default_icon);
});

test('animation and countdown ticks reuse the packaged logo for each size and speed',async()=>{
  const r=await setup({mode:'loading'});
  for (let i=0;i<24;i++) r.frame();
  await r.poll({mode:'buffering',remaining:16,rate:1});
  await r.poll({mode:'buffering',remaining:15,rate:1});
  await r.poll({mode:'playing',duration:12,position:0,rate:1});
  await r.send('speed',2);
  await r.send('speed',1);
  timer(r,'12s');
  const expected=[];
  for (const size of [16,24,32,48]) {
    for (const prefix of ['','1x-','2x-']) expected.push('chrome-extension://readx/icons/'+prefix+size+'.png');
  }
  assert.deepEqual(r.loads.sort(),expected.sort());
});

test('an unavailable bundled image falls back to a native timer and leaves controls responsive',async()=>{
  const r=await setup({mode:'playing',duration:40,position:10,rate:2},{unavailable:true});
  assert.ok(r.loads.length);
  assert.equal(r.badge.at(-1),'15s');
  assert.equal(r.backgrounds.at(-1),'#000000');
  assert.equal(r.foregrounds.at(-1),'#ffffff');
  assert.equal(r.icons.at(-1)[32],'icons/2x-32.png');
  assert.equal((await r.send('pause')).mode,'paused');
  assert.equal(r.badge.at(-1),'15s');
  assert.equal(r.polling(),false);
  assert.equal((await r.send('stop')).mode,'idle');
  assert.deepEqual(r.icons.at(-1),manifest.action.default_icon);
  assert.equal(r.badge.at(-1),'');
});
