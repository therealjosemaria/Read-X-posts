'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../src/extension/worker.js'),'utf8');
const manifest=require('../src/extension/manifest.json');
const tick=()=>new Promise(resolve=>setImmediate(resolve));

async function setup(initial,{unavailable=false,noCanvas=false,random=Math.random}={}) {
  let listener,state=initial,created=0,now=0,nextId=1;
  const intervals=new Map(),timeouts=new Map(),turnStarts=[];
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
  function timeout(ms) {
    const matching=[...timeouts.values()].filter(item=>item.ms===ms);
    assert.ok(matching.length<=1,'more than one '+ms+'ms timeout');
    return matching[0]?.fn;
  }
  async function fire(ms) {
    const fn=timeout(ms);
    assert.ok(fn,'missing '+ms+'ms timeout');
    now+=ms;
    fn();
    await tick();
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
        if (command.type==='feed') state={mode:'loading',id:command.value};
        if (command.type==='stop') state={mode:'idle'};
        if (command.type==='pause') state={...state,mode:'paused'};
        if (command.type==='resume') state={...state,mode:'playing',position:state.mode==='done'?0:state.position};
        if (command.type==='speed') state={...state,rate:command.speed};
        if (command.type==='seek') state={...state,position:command.value*state.duration};
        if (command.type==='skip') state={...state,position:state.position+(command.value==='forward'?15:-15)};
        if (state instanceof Error) throw state;
        return ['playing','paused'].includes(state?.mode)?{id:'12345678',...state}:state;
      }
    },
    offscreen:{async createDocument(){created++;state={mode:'idle'};}}
  };
  vm.runInNewContext(source,{
    Math:Object.assign(Object.create(Math),{random}),
    chrome,...require('./ring-canvas.cjs')({loads,unavailable,turns}),
    ...(noCanvas?{OffscreenCanvas:undefined}:{}),
    performance:{now:()=>now},clearTimeout(id){timeouts.delete(id);},
    setInterval(fn,ms) {
      assert.ok(ms===32 || ms===80);
      if (ms===32) turnStarts.push(turns.length);
      intervals.set(++nextId,{fn,ms});
      return nextId;
    },
    clearInterval(id){intervals.delete(id);},
    setTimeout(fn,ms) {
      assert.ok(ms===1000 || ms===400);
      const id=++nextId;
      timeouts.set(id,{ms,fn(){timeouts.delete(id);fn();}});
      return id;
    }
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
    await fire(1000);
  }
  return {
    loads,badge,titles,commands,icons,backgrounds,foregrounds,created:()=>created,polling:()=>!!timeout(1000),
    hold:()=>timeout(400),expire:()=>fire(400),async finishSpeed(){await fire(400);await settle();},
    turns,turnStarts,interval,settle,command,update,spinning:()=>!!interval(80),frame:()=>step(80),turn:()=>step(32),
    async send(type,value){const result=await command(type,value);await settle();return result;},
    async refresh(next){state=next;await command('state');await settle();},
    async shortcut(from,to) {
      await new Promise(resolve=>listener({target:'readx',command:{type:'refresh',speedChange:{from,to}}},
        {id:'readx',url:'chrome-extension://readx/player.html'},resolve));
      await settle();
    },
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

function clock(r,text,background,foreground) {
  assert.equal(r.badge.at(-1),'');
  for (const size of [16,24,32,48]) {
    const {layers,scaleBy}=r.icons.at(-1)[size];
    assert.deepEqual(scaleBy,[size/16,size/16]);
    assert.equal(layers.length,2);
    assert.deepEqual(layers[0],{fill:background,alpha:1,x:0,y:0,width:16,height:16});
    const label=layers[1];
    centeredText(label,text,foreground);
    if (label.baseline==='middle') assert.ok(Math.abs(label.y-8)<=1);
    else assert.ok(label.baseline==='alphabetic' && label.y>=10 && label.y<=13);
  }
}

function estimate(r,text) {
  assert.match(r.titles.at(-1),/^Read X posts · Preparing · \d+:\d\d left$/);
  clock(r,text,'#ffffff','#000000');
}

function timer(r,text,rate=1) {
  assert.ok(r.titles.at(-1).endsWith(' · '+rate+'×'));
  assert.equal(r.hold(),undefined);
  clock(r,text,'#000000','#ffffff');
}

function speedFace(r,rate) {
  assert.ok(r.titles.at(-1).endsWith(' · '+rate+'×'));
  assert.ok(r.hold(),'speed should remain visible for 400 ms');
  assert.equal(r.interval(32),undefined);
  clock(r,rate+'x','#ffffff','#000000');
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

// Use interval starts to delimit turns, so a repeated direction cannot
// accidentally merge two neighboring animations into a passing assertion.
function checkTurns(r,count) {
  assert.equal(r.turnStarts.length,count);
  let previous;
  for (const [i,start] of r.turnStarts.entries()) {
    const frames=r.turns.slice(start,r.turnStarts[i+1]);
    assert.ok(frames.length);
    const {direction}=frames[0];
    assert.ok(['up','down','left','right'].includes(direction));
    assert.notEqual(direction,previous);
    previous=direction;
    let progress=0;
    for (const frame of frames) {
      assert.equal(frame.direction,direction);
      assert.notEqual(frame.from,frame.to);
      assert.ok(frame.progress>progress && frame.progress<=1);
      progress=frame.progress;
    }
  }
}

test('the same first turn can use any of the four directions',async()=>{
  const directions=new Set();
  for (const sample of [.125,.375,.625,.875]) {
    const r=await setup(undefined,{random:()=>sample});
    await r.send('feed','12345678');
    checkTurns(r,1);
    directions.add(r.turns[0].direction);
  }
  assert.equal(directions.size,4);
});

test('successive turns never repeat a direction across loading, preparation, playback and idle',async()=>{
  const samples=[.02,.02,.48,.66,.97];
  let index=0;
  const r=await setup(undefined,{random:()=>samples[index++%samples.length]});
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
  checkTurns(r,4);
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
  speedFace(r,2);
  await r.finishSpeed();
  timer(r,'9s',2);
  checkTurns(r,3);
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
  assert.equal(r.turns.at(-1).to[16].strokeStyle,'#ffffff');
  await r.update({mode:'buffering',remaining:1});
  const staleEstimate=r.interval(32);
  r.turn();
  assert.equal(r.turns.at(-1).to[16].layers[0].fill,'#ffffff');
  assert.equal(r.turns.at(-1).to[16].layers[1].fill,'#000000');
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

test('short and long timer labels stay centered on a full face',async()=>{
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
      assert.deepEqual(r.icons.at(-1)[size].layers[0],initial[size].layers[0]);
    }
  }
  assert.equal(r.turns.length,0);
});

test('errors show a black exclamation mark on white without exposing post details or polling',async()=>{
  const r=await setup({mode:'loading'});
  assert.match(r.titles.at(-1),/Loading post/);
  await r.poll({mode:'error',id:'123456789',error:'Sensitive error detail'});
  assert.equal(r.badge.at(-1),'!');
  assert.equal(r.backgrounds.at(-1),'#ffffff');
  assert.equal(r.foregrounds.at(-1),'#000000');
  assert.equal(r.polling(),false);
  assert.match(r.titles.at(-1),/Click for details/);
  assert.doesNotMatch(r.titles.at(-1),/123456789|Sensitive/);
  await r.send('stop');
  assert.equal(r.badge.at(-1),'');
});

test('dismissing subtitles leaves the playback countdown in place',async()=>{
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
  assert.equal(r.backgrounds.at(-1),'#ffffff');
  assert.equal(r.foregrounds.at(-1),'#000000');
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

test('the clock inverts from black on white to white on black even when the seconds match',async()=>{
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
    speedFace(r,rate);
    await r.finishSpeed();
    timer(r,text,rate);
  }
  checkTurns(r,6);
  await r.send('seek',0.75);
  timer(r,'30s',2);
  await r.send('pause');
  timer(r,'30s',2);
  assert.equal(r.titles.at(-1),'Read X posts · Paused · 0:30 left · 2×');
  assert.equal(r.polling(),false);
  await r.send('seek',0.5);
  checkTurns(r,8);
  await r.send('speed',1.5);
  speedFace(r,1.5);
  await r.finishSpeed();
  checkTurns(r,10);
  const afterSpeed=r.turns.length;
  timer(r,'1:20',1.5);
  assert.equal(r.polling(),false);
  await r.send('resume');
  assert.equal(r.polling(),true);
  await r.poll({mode:'playing',duration:240,position:126,rate:1.5});
  timer(r,'1:16',1.5);
  assert.equal(r.turns.length,afterSpeed);
  await r.send('feed','12345678');
  assert.equal(r.badge.at(-1),'');
  assert.equal(r.spinning(),true);
});

test('only a changed speed on the same timed post reveals a speed face',async()=>{
  const r=await setup({id:'12345678',mode:'playing',position:0,duration:60,rate:2});
  timer(r,'30s',2);
  await r.send('speed',2);
  await r.poll({id:'87654321',mode:'playing',position:0,duration:60,rate:1.5});
  timer(r,'40s',1.5);
  await r.send('skip','forward');
  timer(r,'30s',1.5);
  assert.deepEqual(r.loads,[]);
  assert.equal(r.turns.length,0);
  await r.poll({id:'87654321',mode:'playing',position:15,duration:60,rate:1});
  speedFace(r,1);
  await r.finishSpeed();
  timer(r,'45s');
  checkTurns(r,2);
});

test('the two 224 ms turns are separated by a 400 ms hold with no player reads',async()=>{
  const r=await setup({mode:'paused',duration:30,position:0,rate:1});
  await r.command('speed',1.5);
  for (let elapsed=32;elapsed<224;elapsed+=32) r.turn();
  assert.equal(r.hold(),undefined);
  r.turn();
  speedFace(r,1.5);
  await r.expire();
  for (let elapsed=32;elapsed<224;elapsed+=32) r.turn();
  r.turn();
  assert.equal(r.interval(32),undefined);
  timer(r,'20s',1.5);
  checkTurns(r,2);
  assert.deepEqual(r.commands,['state','speed']);
});

test('the speed and countdown use matching text geometry at every toolbar density',async()=>{
  const r=await setup({mode:'paused',duration:9,position:0,rate:1});
  timer(r,'9s');
  const before=r.icons.at(-1);
  await r.send('speed',1.5);
  speedFace(r,1.5);
  for (const size of [16,24,32,48]) {
    const from=before[size].layers[1],to=r.icons.at(-1)[size].layers[1];
    for (const key of ['x','y','font','align','baseline','maxWidth']) assert.equal(to[key],from[key]);
  }
  assert.deepEqual(r.loads,[]);
});

test('a popup seek turns directly from the old clock to the new one in 224 ms',async()=>{
  const r=await setup({mode:'paused',duration:120,position:0,rate:1});
  timer(r,'2:00');
  await r.command('seek',.75);
  for (let elapsed=32;elapsed<224;elapsed+=32) r.turn();
  for (const {from,to} of r.turns) {
    assert.equal(from[32].layers[1].text,'2:00');
    assert.equal(to[32].layers[1].text,'30s');
    assert.equal(from[32].layers[1].fill,'#ffffff');
    assert.equal(to[32].layers[1].fill,'#ffffff');
  }
  r.turn();
  assert.equal(r.interval(32),undefined);
  timer(r,'30s');
  await r.send('seek',.75);
  await r.send('skip','backward');
  timer(r,'45s');
  await r.refresh({mode:'paused',duration:120,position:90,rate:1});
  timer(r,'30s');
  checkTurns(r,1);
  assert.equal(r.polling(),false);
});

test('seek detection compares actual positions even if both round to the same second',async()=>{
  const r=await setup({mode:'playing',duration:20,position:0,rate:1});
  await r.refresh({mode:'playing',duration:20,position:.25,rate:1});
  await r.send('seek',.25/20);
  timer(r,'20s');
  checkTurns(r,0);
  await r.send('seek',.5/20);
  timer(r,'20s');
  checkTurns(r,1);
});

test('seeking from a speed face cancels the hold and ignores the old return callback',async()=>{
  const r=await setup({mode:'playing',duration:120,position:0,rate:1});
  await r.send('speed',2);
  speedFace(r,2);
  const stale=r.hold();
  await r.send('seek',.5);
  timer(r,'30s',2);
  const calls=r.icons.length;
  stale();
  await tick();
  assert.equal(r.icons.length,calls);
  assert.equal(r.interval(32),undefined);
  checkTurns(r,2);
});

test('a new popup seek supersedes the speed return turn already in progress',async()=>{
  const r=await setup({mode:'playing',duration:120,position:0,rate:1});
  await r.send('speed',2);
  await r.expire();
  r.turn();
  const stale=r.interval(32);
  await r.send('seek',.25);
  timer(r,'45s',2);
  const calls=r.icons.length;
  stale();
  await tick();
  assert.equal(r.icons.length,calls);
  checkTurns(r,3);
});

test('pause, arrow skips and clock updates preserve the speed reveal and latest time',async()=>{
  const r=await setup({mode:'playing',duration:120,position:0,rate:1});
  await r.send('speed',2);
  speedFace(r,2);
  const held=r.hold(),frames=r.turns.length;
  await r.send('speed',2);
  await r.send('pause');
  assert.equal(r.polling(),false);
  await r.send('skip','forward');
  await r.send('resume');
  await r.refresh({mode:'playing',duration:120,position:80,rate:2});
  assert.equal(r.titles.at(-1),'Read X posts · Playing · 0:20 left · 2×');
  assert.equal(r.hold(),held);
  assert.equal(r.turns.length,frames);
  speedFace(r,2);
  await r.expire();
  r.turn();
  assert.equal(r.turns.at(-1).to[32].layers[1].text,'20s');
  await r.command('skip','backward');
  await r.settle();
  timer(r,'28s',2);
  checkTurns(r,2);
  assert.equal(r.polling(),true);
});

test('rapid changes supersede both the earlier turn and the old 400 ms hold',async()=>{
  const r=await setup({mode:'paused',duration:60,position:0,rate:1});
  await r.command('speed',1.2);
  r.turn();
  const staleTurn=r.interval(32);
  await r.send('speed',1.5);
  speedFace(r,1.5);
  const staleHold=r.hold();
  await r.send('speed',2);
  speedFace(r,2);
  const current=r.hold(),calls=r.icons.length;
  staleTurn();
  staleHold();
  await tick();
  assert.notEqual(current,staleHold);
  assert.equal(r.hold(),current);
  assert.equal(r.icons.length,calls);
  speedFace(r,2);
  await r.finishSpeed();
  timer(r,'30s',2);
  assert.equal(r.polling(),false);
});

test('the speed timeout cannot restore a clock after the selected post ends or changes',async()=>{
  const initial={id:'12345678',mode:'playing',duration:60,position:0,rate:1};
  for (const next of ['stop','feed',{mode:'done'},{mode:'error',id:initial.id},
    {...initial,id:'87654321',rate:2}]) {
    const r=await setup(initial);
    await r.send('speed',2);
    speedFace(r,2);
    const stale=r.hold();
    if (typeof next==='string') await r.send(next,'87654321');
    else await r.refresh(next);
    assert.equal(r.hold(),undefined);
    const calls=r.icons.length;
    stale();
    await tick();
    assert.equal(r.icons.length,calls);
    assert.equal(r.interval(32),undefined);
    if (next==='feed') assert.equal(r.spinning(),true);
    else if (next.mode==='playing') timer(r,'30s',2);
    else {
      assert.equal(r.polling(),false);
      assert.deepEqual(r.icons.at(-1),manifest.action.default_icon);
    }
  }
});

test('missing logo artwork leaves speed, clock and stop controls usable',async()=>{
  const r=await setup({mode:'playing',duration:40,position:10,rate:1},{unavailable:true});
  timer(r,'30s');
  await r.send('speed',2);
  speedFace(r,2);
  await r.finishSpeed();
  timer(r,'15s',2);
  await r.send('pause');
  timer(r,'15s',2);
  assert.equal(r.loads.length,0);
  assert.equal((await r.send('stop')).mode,'idle');
  assert.ok(r.loads.length);
  assert.deepEqual(r.icons.at(-1),manifest.action.default_icon);
  assert.equal(r.badge.at(-1),'');
  assert.equal(r.polling(),false);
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
    assert.equal(image.layers.at(-1).stroke,'#ffffff');
    assert.equal(image.layers.at(-1).lineWidth,2.6);
    assert.deepEqual(image.scaleBy,[size/16,size/16]);
    assert.deepEqual(image.arcArgs.slice(0,3),[8,8,5.9]);
    assert.ok(image.arcArgs[4]>Math.PI && image.arcArgs[4]<Math.PI*2);
    assert.equal(image.strokeStyle,'#ffffff');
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
  speedFace(r,1.2);
  await r.finishSpeed();
  timer(r,'1s',1.2);
  await r.send('resume');
  await r.poll({mode:'done',duration:40,position:40,rate:1.2});
  assert.deepEqual(r.icons.at(-1),manifest.action.default_icon);
  assert.equal(r.badge.at(-1),'');
});

test('a short post can go straight from the white ring to a white countdown on black',async()=>{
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

test('only the idle logo needs bitmap assets, decoded once per size',async()=>{
  const r=await setup({mode:'loading'});
  for (let i=0;i<24;i++) r.frame();
  assert.deepEqual(r.loads,[]);
  await r.poll({mode:'buffering',remaining:16,rate:1});
  await r.poll({mode:'buffering',remaining:15,rate:1});
  assert.deepEqual(r.loads,[]);
  await r.poll({mode:'playing',duration:12,position:0,rate:1});
  await r.send('speed',2);
  await r.send('speed',1);
  speedFace(r,1);
  await r.finishSpeed();
  timer(r,'12s');
  assert.deepEqual(r.loads,[]);
  await r.send('stop');
  await r.send('feed','12345678');
  const expected=[16,24,32,48].map(size=>'chrome-extension://readx/icons/'+size+'.png');
  assert.deepEqual(r.loads.sort(),expected.sort());
});

test('an unavailable canvas falls back to a native timer and leaves controls responsive',async()=>{
  const r=await setup({mode:'playing',duration:40,position:10,rate:2},{noCanvas:true});
  assert.equal(r.badge.at(-1),'15s');
  assert.equal(r.backgrounds.at(-1),'#000000');
  assert.equal(r.foregrounds.at(-1),'#ffffff');
  assert.deepEqual(r.icons.at(-1),manifest.action.default_icon);
  assert.equal((await r.send('pause')).mode,'paused');
  assert.equal(r.badge.at(-1),'15s');
  assert.equal(r.polling(),false);
  assert.equal((await r.send('stop')).mode,'idle');
  assert.deepEqual(r.icons.at(-1),manifest.action.default_icon);
  assert.equal(r.badge.at(-1),'');
});

test('a speed shortcut waking a paused worker reveals the new rate exactly once',async()=>{
  const r=await setup({mode:'paused',duration:36,position:0,rate:1.2});
  timer(r,'30s',1.2);
  await r.shortcut(1.2,1.5);
  assert.equal(r.turns.length,0,'stale target cannot replace the restored clock');
  await r.shortcut(1,1.2);
  speedFace(r,1.2);
  await r.finishSpeed();
  timer(r,'30s',1.2);
  const count=r.turns.length;
  await r.shortcut(1,1.2);
  assert.equal(r.turns.length,count);
});
