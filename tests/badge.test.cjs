'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../src/extension/worker.js'),'utf8');
const manifest=require('../src/extension/manifest.json');
const tick=()=>new Promise(resolve=>setImmediate(resolve));

async function setup(initial,{unavailable=false,noCanvas=false}={}) {
  let listener,state=initial,callback,created=0,now=0,nextId=1;
  const intervals=new Map();
  const loads=[],badge=[],titles=[],commands=[],icons=[],backgrounds=[],foregrounds=[],turns=[];
  function interval(ms) {
    const matching=[...intervals.values()].filter(item=>item.ms===ms);
    assert.ok(matching.length<=1,'more than one '+ms+'ms interval');
    return matching[0]?.fn;
  }
  function step(ms) {
    const fn=interval(ms);
    assert.ok(fn,'missing '+ms+'ms interval');
    now+=ms;
    fn();
  }
  // Keep the animation clock independent from the one-second player poll.
  // Most assertions inspect the settled face. Transition tests step by hand.
  async function settle() {
    for (let i=0;interval(32);i++) {
      assert.ok(i<20,'toolbar never settled');
      step(32);
      await tick();
    }
  }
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
    chrome,...require('./ring-canvas.cjs')({loads,unavailable,turns}),
    ...(noCanvas?{OffscreenCanvas:undefined}:{}),
    performance:{now:()=>now},clearTimeout:()=>{callback=null;},
    setInterval(fn,ms) {
      assert.ok(ms===32 || ms===80);
      intervals.set(++nextId,{fn,ms});
      return nextId;
    },
    clearInterval(id){intervals.delete(id);},
    setTimeout(fn,ms){assert.equal(ms,1000);callback=fn;return 1;}
  });
  await tick();
  await settle();
  function command(type,value) {
    return new Promise(resolve=>{
      const sender=type==='feed'?{id:'readx',url:'https://x.com/home',tab:{id:3},frameId:0,documentId:'abc'}:
        {id:'readx',url:'chrome-extension://readx/reader.html'};
      if(!listener({target:'readx',command:{type,value,speed:type==='speed'?value:undefined}},sender,resolve))resolve();
    });
  }
  async function update(next) {
    state=next;
    assert.ok(callback);
    callback();
    await tick();
  }
  return {
    loads,badge,titles,commands,icons,backgrounds,foregrounds,created:()=>created,polling:()=>!!callback,
    turns,interval,settle,command,update,spinning:()=>!!interval(80),frame:()=>step(80),turn:()=>step(32),
    async send(type,value){const result=await command(type,value);await settle();return result;},
    async poll(next){await update(next);await settle();}
  };
}

function centeredText(label,text,color) {
  assert.equal(label.text,text);
  assert.equal(label.fill,color);
  assert.equal(label.alpha,1);
  assert.equal(label.align,'center');
  assert.equal(label.x,8);
  assert.ok(label.maxWidth>=15 && label.maxWidth<=16);
  assert.match(label.font,/bold|[7-9]00/);
  assert.ok(Number(label.font.match(/([\d.]+)px/)[1])>8.6);
}

// The preparation estimate uses the entire face, including at 1x density.
function estimate(r,text) {
  assert.equal(r.badge.at(-1),'');
  assert.match(r.titles.at(-1),/^Read X posts · Preparing · \d+:\d\d left$/);
  for (const size of [16,24,32,48]) {
    const {layers,scaleBy}=r.icons.at(-1)[size];
    assert.deepEqual(scaleBy,[size/16,size/16]);
    assert.equal(layers.length,2);
    assert.deepEqual(layers[0],{fill:'#ffb400',alpha:1,x:0,y:0,width:16,height:16});
    const label=layers[1];
    centeredText(label,text,'#181204');
    if (label.baseline==='middle') assert.ok(Math.abs(label.y-8)<=1);
    else assert.ok(label.baseline==='alphabetic' && label.y>=10 && label.y<=13);
  }
}

// Only the playing and paused faces include a speed bitmap.
function timer(r,text,rate=1) {
  assert.equal(r.badge.at(-1),'');
  assert.ok(r.titles.at(-1).endsWith(' · '+rate+'×'));
  for (const size of [16,24,32,48]) {
    const {layers,width,height,scaleBy}=r.icons.at(-1)[size];
    assert.equal(width,size);
    assert.equal(height,size);
    assert.deepEqual(scaleBy,[size/16,size/16]);
    assert.deepEqual(layers[0],{image:'icons/'+rate+'x-'+size+'.png',x:0,y:0});
    const [,panel,...digits]=layers;
    assert.deepEqual(panel,{fill:'#000000',alpha:1,x:0,y:7,width:16,height:9});
    if (size===16) {
      assert.ok(digits.every(d=>d.width===1 && d.height===1 && d.fill==='#ffffff' && d.alpha===1));
      assert.ok(digits.every(d=>Number.isInteger(d.x) && d.x>=0 && d.x<16));
      assert.deepEqual([...new Set(digits.map(d=>d.y))].sort((a,b)=>a-b),[8,9,10,11,12,13,14]);
    } else {
      assert.equal(digits.length,1);
      centeredText(digits[0],text,'#ffffff');
      assert.ok(digits[0].y>=8 && digits[0].y<=16);
    }
  }
}

function ready(r) {
  assert.equal(r.badge.at(-1),'');
  assert.equal(r.titles.at(-1),'Read X posts · Ready to play');
  for (const size of [16,24,32,48]) {
    const {layers}=r.icons.at(-1)[size];
    assert.equal(layers.length,2);
    assert.deepEqual(layers[0],{fill:'#000000',alpha:1,x:0,y:0,width:16,height:16});
    assert.deepEqual(layers[1],{fill:'#ffffff',alpha:1,points:[[4.5,2.5],[13,8],[4.5,13.5]]});
  }
}

test('the toolbar turns down to the ring, right to preparation, left to playback and up to the logo',async()=>{
  const r=await setup();
  assert.deepEqual(r.icons.at(-1),manifest.action.default_icon);
  await r.send('feed','12345678');
  assert.equal(r.spinning(),true);
  r.frame();
  await r.poll({mode:'buffering',remaining:16});
  estimate(r,'16s');
  assert.equal(r.spinning(),false);
  await r.poll({mode:'playing',duration:16,position:0});
  timer(r,'16s');
  await r.poll({mode:'done',duration:16,position:16});
  assert.deepEqual(r.icons.at(-1),manifest.action.default_icon);
  const directions=[];
  let previous;
  for (const {direction,progress,from,to} of r.turns) {
    if (direction!==directions.at(-1)) {
      directions.push(direction);
      previous=-1;
    }
    assert.ok(progress>previous && progress<=1);
    previous=progress;
    assert.notEqual(from,to);
  }
  assert.deepEqual(directions,['down','right','left','up']);
  for (const direction of directions) {
    assert.ok(r.turns.some(frame=>frame.direction===direction && frame.progress>0 && frame.progress<1));
  }
  assert.equal(r.interval(32),undefined);
  assert.equal(r.spinning(),false);
  assert.equal(r.polling(),false);
  assert.deepEqual(r.commands,['feed','state','state','state']);
});

test('pause and speed respond during a turn and leave the current clock visible',async()=>{
  const r=await setup({mode:'buffering',remaining:3});
  await r.update({mode:'playing',duration:18,position:0});
  r.turn();
  assert.equal((await r.command('pause')).mode,'paused');
  assert.equal((await r.command('speed',2)).rate,2);
  assert.equal(r.polling(),false);
  await r.settle();
  timer(r,'9s',2);
  assert.deepEqual([...new Set(r.turns.map(frame=>frame.direction))],['left']);
  assert.deepEqual(r.commands,['state','state','pause','speed']);
});

test('stopping during the loading turn cancels the pending spinner and restores the logo',async()=>{
  const r=await setup();
  assert.equal((await r.command('feed','12345678')).mode,'loading');
  r.turn();
  const stale=r.interval(32);
  assert.equal((await r.send('stop')).mode,'idle');
  const calls=r.icons.length;
  stale();
  await tick();
  assert.equal(r.icons.length,calls);
  assert.equal(r.spinning(),false);
  assert.equal(r.polling(),false);
  assert.equal(r.interval(32),undefined);
  assert.deepEqual(r.icons.at(-1),manifest.action.default_icon);
});

test('a fast post supersedes unfinished turns without reviving the ring or the estimate',async()=>{
  const r=await setup();
  await r.command('feed','12345678');
  const spin=r.interval(80);
  r.turn();
  assert.equal(r.turns.at(-1).from[16].layers[0].image,'icons/16.png');
  assert.equal(r.turns.at(-1).to[16].strokeStyle,'#1d9bf0');
  await r.update({mode:'buffering',remaining:1});
  const staleEstimate=r.interval(32);
  r.turn();
  assert.equal(r.turns.at(-1).to[16].layers[0].fill,'#ffb400');
  await r.poll({mode:'playing',duration:5,position:0});
  const calls=r.icons.length;
  spin();
  staleEstimate();
  await tick();
  assert.equal(r.icons.length,calls);
  assert.equal(r.spinning(),false);
  assert.equal(r.interval(32),undefined);
  timer(r,'5s');
});

test('short and long timer labels stay centered below the speed',async()=>{
  const r=await setup({mode:'buffering',remaining:9});
  estimate(r,'9s');
  for (const [duration,text] of [[29,'29s'],[89,'1:29'],[59940,'999m'],[60000,'17h']]) {
    await r.poll({mode:'playing',position:0,duration});
    timer(r,text);
  }
});

test('a running countdown stays on the same face through digit and minute changes',async()=>{
  const r=await setup({mode:'playing',duration:599,position:0});
  timer(r,'9:59');
  const initial=r.icons.at(-1);
  for (const [duration,text] of [[120,'2:00'],[69,'1:09'],[60,'1:00'],[59,'59s'],[10,'10s'],[9,'9s']]) {
    await r.poll({mode:'playing',position:0,duration});
    timer(r,text);
    for (const size of [16,24,32,48]) {
      assert.deepEqual(r.icons.at(-1)[size].layers[1],initial[size].layers[1]);
    }
  }
  assert.equal(r.turns.length,0);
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
    if (text) estimate(r,text);
    else assert.equal(r.spinning(),true);
    if (remaining===76) assert.equal(r.titles.at(-1),'Read X posts · Preparing · 1:16 left');
  }
  assert.ok(r.badge.every(value=>value===''));
  assert.doesNotMatch(r.titles.join(' '),/123456789|Private content/);
  await r.poll({mode:'ready',remaining:0});
  assert.equal(r.badge.at(-1),'');
  ready(r);
  assert.equal(r.polling(),false);
  assert.equal(r.commands.filter(c=>c==='feed').length,1);
});

test('worker restart restores the badge and cancellation stops all timer reads',async()=>{
  const r=await setup({mode:'buffering',remaining:27});
  estimate(r,'27s');
  assert.equal(r.turns.length,0);
  assert.equal((await r.send('stop')).mode,'idle');
  assert.equal(r.badge.at(-1),'');
  assert.deepEqual(r.icons.at(-1),manifest.action.default_icon);
  assert.equal(r.polling(),false);
  assert.equal(r.created(),0);
});

test('the ready triangle and playback clock share a face even when speed changes',async()=>{
  const r=await setup({mode:'playing',duration:40,position:10,rate:1});
  timer(r,'30s');
  await r.poll({mode:'ready',duration:40,position:0,rate:1});
  ready(r);
  assert.equal(r.polling(),false);
  await r.send('speed',1.2);
  ready(r);
  await r.send('resume');
  timer(r,'34s',1.2);
  assert.equal(r.turns.length,0);
});

test('speed stays hidden through loading, preparation and ready until playback starts',async()=>{
  const r=await setup({mode:'loading',rate:2});
  assert.doesNotMatch(r.titles.at(-1),/×/);
  await r.poll({mode:'buffering',remaining:23,rate:2});
  estimate(r,'23s');
  await r.send('speed',1.5);
  estimate(r,'23s');
  await r.poll({mode:'ready',duration:18,position:0,rate:1.5});
  ready(r);
  assert.deepEqual(r.loads,[]);
  assert.equal(r.polling(),false);
  const frames=r.turns.length;
  await r.send('resume');
  timer(r,'12s',1.5);
  await r.send('pause');
  timer(r,'12s',1.5);
  assert.equal(r.turns.length,frames);
  assert.equal(r.polling(),false);
});

test('a native preparation fallback clears its badge when audio is ready and never shows a speed',async()=>{
  const r=await setup({mode:'buffering',remaining:19,rate:2},{noCanvas:true});
  assert.equal(r.badge.at(-1),'19s');
  assert.equal(r.backgrounds.at(-1),'#ffb400');
  assert.equal(r.foregrounds.at(-1),'#181204');
  assert.deepEqual(r.icons.at(-1),manifest.action.default_icon);
  assert.equal(r.titles.at(-1),'Read X posts · Preparing · 0:19 left');
  await r.poll({mode:'ready',rate:2});
  assert.equal(r.badge.at(-1),'');
  assert.equal(r.titles.at(-1),'Read X posts · Ready to play');
  assert.deepEqual(r.icons.at(-1),manifest.action.default_icon);
  assert.equal(r.polling(),false);
  assert.equal(r.spinning(),false);
  assert.equal(r.interval(32),undefined);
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

test('identical seconds switch from amber to a white clock beneath the blue speed on playback and ignore the old estimate',async()=>{
  const r=await setup({mode:'buffering',remaining:42});
  estimate(r,'42s');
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
  assert.equal(r.turns.length,0);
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
    assert.equal(image.layers.length,2);
    assert.deepEqual(image.layers[0],{fill:'#000000',alpha:1,x:0,y:0,width:16,height:16});
    assert.equal(image.layers.at(-1).stroke,'#1d9bf0');
    assert.equal(image.layers.at(-1).lineWidth,2.6);
    assert.deepEqual(image.scaleBy,[size/16,size/16]);
    assert.deepEqual(image.arcArgs.slice(0,3),[8,8,5.9]);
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
  estimate(r,'11s');
  const calls=r.icons.length;
  await r.poll({mode:'buffering',remaining:10.1,rate:1.2});
  assert.equal(r.icons.length,calls);
  await r.poll({mode:'buffering',remaining:10,rate:1.2});
  estimate(r,'10s');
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

test('the ring needs no images and each speed and logo bitmap is decoded once',async()=>{
  const r=await setup({mode:'loading'});
  for (let i=0;i<24;i++) r.frame();
  assert.deepEqual(r.loads,[]);
  await r.poll({mode:'buffering',remaining:16,rate:1});
  await r.poll({mode:'buffering',remaining:15,rate:1});
  assert.deepEqual(r.loads,[]);
  await r.poll({mode:'playing',duration:12,position:0,rate:1});
  await r.send('speed',2);
  await r.send('speed',1);
  timer(r,'12s');
  await r.send('stop');
  await r.send('feed','12345678');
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
