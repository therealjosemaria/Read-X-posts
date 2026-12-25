'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const code=fs.readFileSync(require.resolve('../src/extension/michael.js'),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));

function setup(postLoader,localStorage,runtime) {
  let now=0,timeout;
  const workers=[],plays=[],requests=[],media=[],blobs=[],revoked=[];
  class Worker {
    constructor(){workers.push(this);}
    postMessage(message){this.message=message;this.parts=message.passages;}
    terminate(){this.terminated=true;}
    send(data){this.onmessage({data});}
    finish(completed,samples=[1,2,3]){
      this.send({pcm:Int16Array.from(samples),completed});
    }
  }
  class Audio {
    constructor(){media.push(this);this.paused=true;this.currentTime=0;this.duration=90;}
    async play(){plays.push(this);this.paused=false;}
    pause(){this.paused=true;}
  }
  const PostLink={
    id:require('../src/post-link.js').id,
    async load(link,signal,...options){
      requests.push({link,signal});
      if (postLoader) return postLoader(link,signal,...options);
      return {text:'First line. Second line. Third line.'};
    }
  };
  const dispatch=vm.runInNewContext(code+'\nreadxPlayer;',{
    Worker,Audio,Blob,URL:{createObjectURL(blob){blobs.push(blob);return 'blob:audio';},
      revokeObjectURL(url){revoked.push(url);}},
    performance:{now:()=>now},location:{protocol:runtime?'chrome-extension:':'http:'},chrome:{runtime},AbortController,
    setTimeout:fn=>timeout=fn,clearTimeout:()=>{timeout=null;},
    PostLink,localStorage,StillRead:require('../src/reader-core.js')
  });
  return {workers,media,plays,requests,blobs,revoked,dispatch,
    state:()=>dispatch({type:'state'}),advance:ms=>{now+=ms;},
    timeout:()=>timeout,
    async start(speed=1,backend='wasm'){
      dispatch({type:'play',value:'123456789',speed});
      await tick();
      const job=workers.at(-1);
      if (backend==='webgpu') job.send({startingGPU:true});
      job.send({total:100,backend});
      return job;
    }};
}

// Exercise the offscreen player with independently closing popup and page ports.
function preferences() {
  const items=new Map();
  return {getItem:key=>items.get(key),setItem:(key,value)=>items.set(key,value)};
}
function feed(value='123456789',tabId=42,documentId='home') {
  return {type:'feed',value,source:{tabId,documentId}};
}
function captionPlayer(localStorage=preferences(),savedSubtitles='true',postLoader) {
  if (savedSubtitles!==null) localStorage.setItem('readx.subtitles',savedSubtitles);
  let onConnect;
  const messages=[];
  const runtime={
    id:'test',getURL:file=>'chrome-extension://test/'+file,
    onConnect:{addListener(fn){onConnect=fn;}},onMessage:{addListener(){}},
    async sendMessage(message){messages.push(structuredClone(message));return true;}
  };
  const player=setup(postLoader,localStorage,runtime);
  function connect(name,tabId,frameId=0,documentId='home') {
    const sender={id:runtime.id};
    if (tabId===undefined) sender.url=runtime.getURL('reader.html');
    else {sender.tab={id:tabId};sender.frameId=frameId;sender.documentId=documentId;}
    const port={
      name,sender,lines:[],closed:false,
      onMessage:{addListener(fn){port.receive=fn;}},
      onDisconnect:{addListener(fn){port.leave=fn;}},
      postMessage(line){port.lines.push(line);},
      disconnect(){port.closed=true;}
    };
    onConnect(port);
    return port;
  }
  return {...player,messages,
    overlays:()=>messages.filter(m=>m.command.type==='overlay'),
    keys:(tabId=42,frame=0,doc)=>connect('readx-speed',tabId,frame,doc),
    popup:()=>connect('readx-popup'),page:(tabId=42,frame=0,doc)=>connect('readx-caption',tabId,frame,doc),
    async prepare() {
      await tick();
      const job=player.workers.at(-1);
      job.send({total:2,backend:'wasm'});
      for (const index of [0,1]) job.send({completed:index+1,passageEnd:index,pcm:new Int16Array(24000)});
    }
  };
}

test('only the selected top frame changes playback speed one step at a time, including while paused',async()=>{
  const r=captionPlayer(undefined,'false');
  assert.equal(r.keys().closed,true);
  r.dispatch(feed());
  assert.equal(r.keys(7).closed,true);
  assert.equal(r.keys(42,1).closed,true);
  const keys=r.keys();
  assert.deepEqual(keys.lines,['enable']);
  assert.equal(r.keys().closed,true);
  keys.receive(1);
  await r.prepare();
  const [audio]=r.media;
  assert.equal(audio.playbackRate,1.2);
  for (const invalid of [0,2,'1',null,{step:1}]) keys.receive(invalid);
  assert.equal(r.state().rate,1.2);
  for (const expected of [1.5,2,2]) {
    keys.receive(1);
    assert.equal(audio.playbackRate,expected);
  }
  assert.deepEqual(r.messages.filter(m=>m.command.speedChange).map(m=>m.command.speedChange),
    [{from:1,to:1.2},{from:1.2,to:1.5},{from:1.5,to:2}]);
  const popup=r.popup();
  audio.pause();
  audio.onpause();
  for (const expected of [1.5,1.2,1,1]) {
    keys.receive(-1);
    assert.equal(r.state().rate,expected);
    assert.equal(audio.paused,true);
  }
  await audio.play();
  audio.onplaying();
  assert.ok(popup.lines.length>0 && popup.lines.every(line=>line==='refresh'));
  assert.deepEqual(r.overlays(),[]);
  r.dispatch({type:'stop'});
  assert.equal(keys.closed,true);
  keys.receive(1);
  assert.equal(r.state().rate,1);
  assert.equal(r.keys().closed,true);
});

test('page arrows become available with audio, jump by 15 seconds and update captions and the badge',async()=>{
  const r=captionPlayer();
  r.dispatch(feed());
  r.dispatch({type:'speed',speed:2});
  const keys=r.keys();
  assert.deepEqual(keys.lines,['enable']);
  keys.receive('forward');
  await r.prepare();
  assert.deepEqual(keys.lines,['enable','seekable']);
  const page=r.page();
  assert.deepEqual(page.lines,['First line.']);
  assert.equal(r.state().position,0);
  const badgeUpdates=()=>r.messages.filter(m=>m.command.type==='refresh').length;
  const before=badgeUpdates();
  keys.receive('forward');
  keys.receive('forward');
  assert.equal(r.state().position,30);
  assert.equal(r.state().mode,'playing');
  assert.equal(r.media[0].playbackRate,2);
  assert.equal(page.lines.at(-1),'Second line.');
  assert.equal(badgeUpdates(),before+2);
  r.dispatch({type:'pause'});
  keys.receive('backward');
  assert.equal(r.state().position,15);
  keys.receive('backward');
  keys.receive('backward');
  assert.equal(r.state().position,0);
  assert.equal(page.lines.at(-1),'First line.');
  assert.equal(r.state().mode,'paused');
  assert.equal(r.media[0].paused,true);
  assert.equal(r.plays.length,1);
  assert.equal(r.requests.length,1);
});

test('relative jumps use the live fractional media clock and stop at the exact end without wrapping',async()=>{
  for (const length of [8.125,15,90.75]) {
    const r=captionPlayer();
    r.dispatch(feed());
    await r.prepare();
    const keys=r.keys();
    assert.deepEqual(keys.lines,['enable','seekable']);
    const [audio]=r.media;
    audio.duration=length;
    if (length>30) {
      audio.currentTime=37.75;
      keys.receive('backward');
      keys.receive('backward');
      assert.equal(audio.currentTime,7.75);
      keys.receive('backward');
      assert.equal(audio.currentTime,0);
      audio.currentTime=length-1.25;
    }
    keys.receive('forward');
    assert.equal(audio.currentTime,length);
    assert.equal(audio.paused,true);
    assert.equal(r.state().mode,'done');
    assert.equal(r.state().caption,'');
    assert.equal(keys.closed,true);
    keys.receive('backward');
    assert.equal(audio.currentTime,length);
    assert.equal(r.dispatch({type:'resume'}).position,0);
    assert.deepEqual(r.keys().lines,['enable','seekable']);
    assert.equal(r.workers.length,1);
  }
});

test('the player skips without starting ready audio, changing tracks or honoring a stale popup',async()=>{
  const r=setup();
  const skip=(value,previousId='123456789')=>r.dispatch({type:'skip',value,previousId});
  assert.equal(skip('forward').mode,'idle');
  r.dispatch({type:'play',value:'123456789',autoplay:false});
  await tick();
  const [job]=r.workers;
  job.send({total:100,backend:'wasm'});
  assert.equal(skip('forward').mode,'buffering');
  job.finish(100);
  assert.equal(skip('forward').position,15);
  assert.equal(skip('forward').position,30);
  assert.equal(skip('backward').position,15);
  assert.equal(skip('forward','999999999').position,15);
  for (const value of [15,-1,null,'up','down',{}]) assert.equal(skip(value).position,15);
  assert.equal(r.state().mode,'ready');
  assert.equal(r.plays.length,0);
  r.dispatch({type:'resume'});
  r.dispatch({type:'pause'});
  r.media[0].currentTime=84;
  assert.equal(skip('forward').mode,'done');
  assert.equal(skip('forward').position,90);
  assert.equal(skip('backward').position,75);
  assert.equal(r.state().mode,'paused');
  assert.equal(r.plays.length,1);
});

test('a popup resume keeps the original document until another speaker takes over',async()=>{
  const r=captionPlayer();
  r.dispatch(feed());
  const first=r.keys();
  r.dispatch(feed('987654321'));
  assert.equal(first.closed,true);
  const second=r.keys();
  await r.prepare();
  const page=r.page();
  r.dispatch({type:'pause'});
  r.dispatch({type:'resume',speedTabId:9,captionTabId:9});
  assert.equal(second.closed,false);
  assert.equal(page.closed,false);
  assert.equal(r.keys(9).closed,true);
  second.receive(1);
  assert.equal(r.state().rate,1.2);
  r.dispatch(feed('987654321',42,'another'));
  assert.equal(second.closed,true);
  assert.equal(page.closed,true);
  assert.equal(r.keys().closed,true);
  assert.equal(r.page().closed,true);
  const last=r.keys(42,0,'another');
  assert.equal(last.closed,false);
  assert.equal(r.page(42,1,'another').closed,true);
  assert.equal(r.page(42,0,'another').closed,false);
  second.receive(1);
  assert.equal(r.state().rate,1.2);
  last.receive(1);
  assert.equal(r.state().rate,1.5);
  r.media.at(-1).onended();
  assert.equal(last.closed,true);
  assert.equal(r.keys(42,0,'another').closed,true);
});

test('closing and reopening the popup moves the current phrase between the popup and one page',async()=>{
  const r=captionPlayer();
  r.dispatch(feed());
  const first=r.popup();
  await r.prepare();
  assert.equal(r.state().caption,'First line.');
  assert.deepEqual(r.overlays(),[]);
  first.leave();
  r.media[0].ontimeupdate();
  r.state();
  assert.deepEqual(r.overlays(),[{target:'readx',command:{type:'overlay',tabId:42,documentId:'home'}}]);
  const other=r.page(7);
  assert.equal(other.closed,true);
  assert.deepEqual(other.lines,[]);
  const page=r.page();
  assert.deepEqual(page.lines,['First line.']);
  r.media[0].currentTime=1;
  r.media[0].ontimeupdate();
  assert.equal(page.lines.at(-1),'Second line.');
  const reopened=r.popup();
  assert.equal(page.lines.at(-1),'');
  assert.equal(r.dispatch({type:'pause'}).caption,'Second line.');
  assert.equal(r.dispatch({type:'seek',value:0}).caption,'First line.');
  assert.equal(page.lines.at(-1),'');
  reopened.leave();
  assert.equal(page.lines.at(-1),'First line.');
  assert.equal(r.overlays().length,1);
  r.dispatch({type:'stop'});
  assert.equal(page.closed,true);
  assert.equal(r.page().closed,true);
});

test('a popup closed before audio is ready floats the first phrase only once playback starts',async()=>{
  for (const autoplay of [true,false]) {
    const storage=preferences();
    storage.setItem('readx.autoplay',String(autoplay));
    const r=captionPlayer(storage);
    r.dispatch(feed());
    r.popup().leave();
    assert.deepEqual(r.overlays(),[]);
    await r.prepare();
    if (!autoplay) {
      assert.equal(r.state().mode,'ready');
      assert.deepEqual(r.overlays(),[]);
      r.dispatch({type:'resume'});
    }
    assert.equal(r.state().mode,'playing');
    assert.deepEqual(r.overlays(),[{target:'readx',command:{type:'overlay',tabId:42,documentId:'home'}}]);
    assert.deepEqual(r.page().lines,['First line.']);
  }
});

test('disabled subtitles and missing tab access keep the page clear during playback',async()=>{
  const r=captionPlayer();
  assert.equal(r.dispatch({type:'play',value:'123456789'}).mode,'idle');
  assert.equal(r.requests.length,0);
  assert.deepEqual(r.overlays(),[]);
  r.dispatch({type:'subtitles',value:false});
  r.dispatch(feed('987654321'));
  await r.prepare();
  assert.equal(r.state().caption,'');
  assert.deepEqual(r.overlays(),[]);
  const popup=r.popup();
  assert.equal(r.dispatch({type:'subtitles',value:true}).caption,'First line.');
  assert.deepEqual(r.overlays(),[]);
  popup.leave();
  assert.equal(r.overlays().length,1);
  const page=r.page();
  assert.deepEqual(page.lines,['First line.']);
  r.dispatch({type:'subtitles',value:false});
  assert.equal(page.closed,true);
  assert.equal(r.page().closed,true);
  assert.equal(r.state().mode,'playing');
});

test('a late page connection stays hidden under the popup and a dismissed phrase stays off',async()=>{
  const r=captionPlayer();
  r.dispatch(feed());
  await r.prepare();
  assert.equal(r.overlays().length,1);
  const popup=r.popup(),page=r.page();
  assert.ok(page.lines.every(line=>line===''));
  popup.leave();
  assert.equal(page.lines.at(-1),'First line.');
  page.receive('dismiss');
  assert.equal(page.closed,true);
  assert.equal(r.messages.some(m=>m.command.type==='subtitles'),false);
  r.media[0].currentTime=1;
  r.media[0].ontimeupdate();
  assert.equal(r.state().subtitles,false);
  assert.equal(r.state().mode,'playing');
  assert.equal(r.overlays().length,1);
});

test('page C toggles the current caption and saved preference without moving paused audio',async()=>{
  const storage=preferences();
  const r=captionPlayer(storage,'false');
  r.dispatch(feed());
  r.dispatch({type:'speed',speed:1.5});
  const keys=r.keys();
  await r.prepare();
  r.dispatch({type:'pause'});
  r.media[0].currentTime=1;
  const before=r.state();
  keys.receive('toggleSubtitles');
  assert.equal(storage.getItem('readx.subtitles'),'true');
  assert.deepEqual(r.overlays(),[{target:'readx',command:{type:'overlay',tabId:42,documentId:'home'}}]);
  const page=r.page();
  assert.deepEqual(page.lines,['Second line.']);
  keys.receive('toggleSubtitles');
  assert.equal(page.closed,true);
  assert.equal(storage.getItem('readx.subtitles'),'false');
  assert.deepEqual(r.state(),before);
  assert.equal(keys.closed,false);
  keys.receive('toggleSubtitles');
  const second=r.page();
  second.receive('dismiss');
  assert.equal(storage.getItem('readx.subtitles'),'false');
  keys.receive('toggleSubtitles');
  assert.equal(storage.getItem('readx.subtitles'),'true');
  assert.equal(r.state().caption,'Second line.');
  assert.equal(r.plays.length,1);
  assert.equal(r.requests.length,1);
  const reopened=captionPlayer(storage,null);
  assert.equal(reopened.state().subtitles,true);
  r.dispatch({type:'stop'});
  keys.receive('toggleSubtitles');
  assert.equal(storage.getItem('readx.subtitles'),'true');
});

test('C during preparation waits for speech, respects an open popup and ignores replaced tabs',async()=>{
  const r=captionPlayer(undefined,'false');
  r.dispatch(feed());
  const keys=r.keys();
  keys.receive('toggleSubtitles');
  assert.equal(r.state().subtitles,true);
  assert.deepEqual(r.overlays(),[]);
  const popup=r.popup();
  await r.prepare();
  assert.equal(r.state().caption,'First line.');
  assert.deepEqual(r.overlays(),[]);
  keys.receive('toggleSubtitles');
  assert.equal(r.state().caption,'');
  assert.ok(popup.lines.length>0 && popup.lines.every(line=>line==='refresh'));
  keys.receive('toggleSubtitles');
  popup.leave();
  assert.equal(r.overlays()[0].command.tabId,42);
  r.dispatch(feed('987654321',7));
  keys.receive('toggleSubtitles');
  assert.equal(r.state().subtitles,true);
  r.keys(7).receive('toggleSubtitles');
  assert.equal(r.state().subtitles,false);
});

test('opening a popup and legacy toolbar commands cannot change a speaker selection',async()=>{
  const storage=preferences();
  storage.setItem('readx.clipboardMode','onOpen');
  storage.setItem('readx.autoplay','false');
  const r=captionPlayer(storage);
  function unchanged(mode) {
    const before=r.state();
    assert.equal(before.mode,mode);
    const popup=r.popup();
    for (const type of ['state','toolbar','pastePlay','pasteOnly','enableAutoFill','play']) {
      r.dispatch({type,opening:true,value:'987654321',speed:2});
      assert.deepEqual(r.state(),before);
    }
    popup.leave();
    assert.equal(r.requests.length,mode==='idle'?0:1);
  }
  unchanged('idle');
  r.dispatch(feed());
  unchanged('loading');
  await tick();
  unchanged('buffering');
  await r.prepare();
  unchanged('ready');
  r.dispatch({type:'resume'});
  unchanged('playing');
  r.dispatch({type:'pause'});
  unchanged('paused');
  r.media[0].onended();
  unchanged('done');
  assert.equal(r.plays.length,1);
  assert.equal(r.workers.length,1);
});

test('Space pauses and resumes one prepared track, with immediate popup and badge updates',async()=>{
  const storage=preferences();
  storage.setItem('readx.autoplay','false');
  const r=captionPlayer(storage);
  const popup=r.popup();
  r.dispatch(feed());
  const keys=r.keys();
  keys.receive('togglePlayback');
  assert.equal(r.state().mode,'loading');
  await r.prepare();
  const updates=()=>r.messages.filter(m=>m.command.type==='refresh').length;
  assert.equal(r.state().mode,'ready');
  assert.ok(updates()>0);
  const [audio]=r.media;
  audio.currentTime=22;
  for (const mode of ['playing','paused','playing']) {
    const before=updates(),count=popup.lines.length;
    keys.receive('togglePlayback');
    assert.equal(r.state().mode,mode);
    assert.equal(r.state().position,22);
    assert.equal(audio.paused,mode==='paused');
    assert.equal(updates(),before+1);
    assert.equal(popup.lines.length,count+1);
    assert.equal(popup.lines.at(-1),'refresh');
  }
  assert.equal(r.requests.length,1);
  assert.equal(r.workers.length,1);
  assert.equal(r.plays.length,2);
  r.dispatch({type:'stop'});
  keys.receive('togglePlayback');
  assert.equal(r.state().mode,'idle');
});

test('native media pause, play and end update both the popup and toolbar, including after replay',async()=>{
  const r=captionPlayer();
  const popup=r.popup();
  r.dispatch(feed());
  const keys=r.keys();
  await r.prepare();
  const [audio]=r.media;
  audio.currentTime=20;
  for (const mode of ['paused','playing','done']) {
    const count=popup.lines.length,updates=r.messages.length;
    if (mode==='paused') {audio.pause();audio.onpause();}
    if (mode==='playing') {await audio.play();audio.onplaying();}
    if (mode==='done') audio.onended();
    assert.equal(r.state().mode,mode);
    assert.equal(popup.lines.length,count+1);
    assert.deepEqual(r.messages.slice(updates),[{target:'readx',command:{type:'refresh'}}]);
  }
  assert.equal(keys.closed,true);
  assert.equal(r.dispatch({type:'resume'}).position,0);
  assert.deepEqual(r.keys().lines,['enable','seekable']);
  assert.equal(r.requests.length,1);
});

test('only a valid speaker source can start an extension lookup',()=>{
  const r=captionPlayer();
  for (const source of [null,{}, {tabId:1}, {tabId:-1,documentId:'home'},
    {tabId:2,documentId:''}, {tabId:1,documentId:0}]) {
    r.dispatch({...feed(),source});
    assert.equal(r.state().mode,'idle');
  }
  for (const value of ['','x','123?tracking','0','100000000000000000000']) r.dispatch(feed(value));
  assert.equal(r.requests.length,0);
  assert.equal(r.state().mode,'idle');
});

test('a native seek while paused updates the remaining time and popup without starting audio',async()=>{
  const r=captionPlayer();
  r.dispatch(feed());
  await r.prepare();
  const popup=r.popup();
  r.dispatch({type:'pause'});
  const [audio]=r.media;
  const before=r.messages.length;
  audio.currentTime=42;
  audio.onseeked();
  assert.deepEqual(r.messages.slice(before),[{target:'readx',command:{type:'refresh'}}]);
  assert.deepEqual(popup.lines,['refresh']);
  assert.equal(r.state().position,42);
  assert.equal(r.state().mode,'paused');
  assert.equal(r.plays.length,1);
});

const replacement=feed('987654321',17);
test('a new speaker selection stops the previous track, clears captions and respects Play when ready',async()=>{
  for (const mode of ['playing','paused','ready']) {
    const storage=preferences();
    storage.setItem('readx.autoplay',String(mode!=='ready'));
    const r=captionPlayer(storage);
    r.dispatch(feed());
    await r.prepare();
    if (mode==='paused') r.dispatch({type:'pause'});
    const page=mode==='ready' ? null : r.page();
    assert.equal(r.state().mode,mode);
    const played=r.plays.length;
    const autoplay=mode==='playing';
    storage.setItem('readx.autoplay',String(autoplay));
    const next=r.dispatch(replacement);
    assert.equal(next.id,replacement.value);
    assert.equal(next.mode,'loading');
    assert.equal(next.caption,'');
    assert.equal(next.position,0);
    assert.equal(r.media[0].paused,true);
    assert.deepEqual(r.revoked,['blob:audio']);
    if (page) assert.equal(page.closed,true);
    await r.prepare();
    assert.equal(r.state().mode,autoplay?'playing':'ready');
    assert.equal(r.plays.length,played+(autoplay?1:0));
    if (!autoplay) r.dispatch({type:'resume'});
    assert.equal(r.media[1].playbackRate,1);
    assert.equal(r.overlays().at(-1).command.tabId,17);
  }
});

test('switching during lookup or synthesis ignores late responses and plays only the latest post',async()=>{
  const r=captionPlayer(preferences());
  r.dispatch(feed());
  r.dispatch(replacement);
  assert.equal(r.requests[0].signal.aborted,true);
  await tick();
  assert.equal(r.workers.length,1);
  const [old]=r.workers;
  old.send({total:2,backend:'wasm'});
  old.finish(1);
  const latest=feed('999999999');
  r.dispatch(latest);
  assert.equal(old.terminated,true);
  await tick();
  old.finish(2);
  old.onerror();
  assert.equal(r.state().mode,'buffering');
  assert.equal(r.state().prepared,0);
  assert.equal(r.plays.length,0);
  await r.prepare();
  assert.equal(r.state().id,latest.value);
  assert.equal(r.plays.length,1);
  assert.equal(r.requests.length,3);
});

test('offscreen subtitles start off and respect the saved choice before a speaker click',async()=>{
  for (const saved of [null,'false','true']) {
    const r=captionPlayer(preferences(),saved);
    r.dispatch(feed());
    await r.prepare();
    assert.equal(r.state().mode,'playing');
    assert.equal(r.state().subtitles,saved==='true');
    assert.equal(r.state().caption,saved==='true'?'First line.':'');
    assert.equal(r.overlays().length,saved==='true'?1:0);
  }
});

test('untranslated posts never reach synthesis and the same speaker can retry in English',async t=>{
  let available=false;
  const id='123456789';
  const translation={target_lang:'en',text:'The train is late. Wait on platform three.'};
  const fetch=t.mock.method(globalThis,'fetch',async url=>{
    const status={id,lang:'zh',text:'火车晚点了。请在三号站台等候。'};
    if (available && url.endsWith('?lang=en')) status.translation=translation;
    return Response.json({code:200,status});
  });
  const r=captionPlayer(undefined,'true',require('../src/post-link.js').load);
  r.dispatch(feed());
  await tick();
  assert.equal(r.state().mode,'error');
  assert.equal(r.state().id,id);
  assert.equal(r.state().error,'No English translation available for this post.');
  assert.equal(r.workers.length,0);
  assert.equal(r.plays.length,0);
  available=true;
  assert.equal(r.dispatch(feed()).mode,'loading');
  await tick();
  const [job]=r.workers;
  assert.equal(job.parts.join(' '),translation.text);
  job.send({total:2,backend:'wasm'});
  for (const index of [0,1]) job.send({completed:index+1,passageEnd:index,pcm:new Int16Array(24000)});
  assert.equal(r.state().caption,'The train is late.');
  assert.equal(r.state().mode,'playing');
  r.media[0].currentTime=1;
  assert.equal(r.state().caption,'Wait on platform three.');
  r.dispatch({type:'pause'});
  assert.equal(r.dispatch(feed()).mode,'playing');
  assert.equal(fetch.mock.callCount(),4);
  assert.equal(r.dispatch({type:'stop'}).id,'');
});

test('new posts allow the worker to discover an eligible GPU',async()=>{
  const r=setup();
  for (const speed of [1,2]) {
    const job=await r.start(speed);
    assert.equal(job.message.cpuOnly,false);
    assert.equal(job.message.resumeAt,0);
    job.finish(100);
    assert.equal(r.state().backend,'wasm');
    r.dispatch({type:'stop'});
  }
});

test('simulated GPU preparation waits for the full track and clears the stall timer',async()=>{
  const r=setup(),job=await r.start(2,'webgpu');
  assert.equal(r.state().backend,'webgpu');
  job.finish(20);
  assert.equal(r.plays.length,0);
  assert.ok(r.timeout());
  job.finish(100);
  assert.equal(r.timeout(),null);
  assert.equal(r.plays[0].playbackRate,2);
});

test('device loss resumes on CPU with the original audio and caption boundaries',async()=>{
  const r=setup(),gpu=await r.start(2,'webgpu');
  r.advance(1000);
  gpu.send({completed:25,passageEnd:0,pcm:new Int16Array(24000).fill(2)});
  gpu.send({error:true});
  const cpu=r.workers[1];
  assert.ok(gpu.terminated);
  assert.equal(cpu.message.resumeAt,25);
  assert.equal(cpu.message.cpuOnly,true);
  assert.equal(r.requests.length,1);
  assert.equal(r.state().prepared,25);
  cpu.send({total:100,backend:'wasm'});
  assert.equal(r.state().remaining,null);
  assert.equal(r.state().backend,'wasm');
  gpu.finish(100);
  gpu.onerror();
  assert.equal(r.plays.length,0);
  r.advance(2000);
  cpu.send({completed:50,passageEnd:1,pcm:new Int16Array(24000).fill(3)});
  assert.equal(r.state().remaining,4);
  cpu.send({completed:100,passageEnd:2,pcm:Int16Array.of(4)});
  assert.equal(r.plays[0].playbackRate,2);
  const pcm=new Int16Array(await r.blobs[0].arrayBuffer(),44);
  assert.equal(pcm.length,48001);
  assert.deepEqual([pcm[0],pcm[24000],pcm[48000]],[2,3,4]);
  assert.equal(r.dispatch({type:'subtitles',value:true}).caption,'First line.');
  r.media[0].currentTime=1;
  assert.equal(r.state().caption,'Second line.');
  assert.equal((await r.start()).message.cpuOnly,true);
});

test('a rejected GPU check retries a clean CPU worker before any audio is accepted',async()=>{
  const r=setup();
  r.dispatch({type:'play',value:'123456789',autoplay:false});
  await tick();
  const trial=r.workers[0];
  trial.send({startingGPU:true});
  assert.equal(r.state().backend,'checking');
  trial.send({error:true});
  assert.ok(trial.terminated);
  assert.equal(r.state().backend,'');
  assert.equal(r.state().remaining,null);
  const cpu=r.workers[1];
  assert.equal(cpu.message.cpuOnly,true);
  assert.equal(cpu.message.resumeAt,0);
  cpu.send({total:25,backend:'wasm'});
  cpu.finish(25,[2,3,4]);
  assert.equal(r.state().mode,'ready');
  assert.equal(r.requests.length,1);
  assert.equal(r.plays.length,0);
  assert.deepEqual([...new Int16Array(await r.blobs[0].arrayBuffer(),44)],[2,3,4]);
});

test('a stalled GPU setup retries once and CPU errors stay terminal',async()=>{
  const r=setup();
  r.dispatch({type:'play',value:'123456789'});
  await tick();
  r.workers[0].send({startingGPU:true});
  r.timeout()();
  assert.equal(r.workers[1].message.resumeAt,0);
  assert.equal(r.workers[1].message.cpuOnly,true);
  r.workers[1].onerror();
  assert.equal(r.state().mode,'error');
  assert.equal(r.workers.length,2);
});

test('cancel during GPU work prevents late retries',async()=>{
  const r=setup(),gpu=await r.start(1,'webgpu');
  const late=r.timeout();
  r.dispatch({type:'stop'});
  assert.equal(r.timeout(),null);
  late();
  gpu.send({error:true});
  assert.equal(r.workers.length,1);
  assert.equal(r.state().mode,'idle');
});

test('no playback before the entire post is ready, even at 2×',async()=>{
  const r=setup(),job=await r.start(2);
  assert.equal(job.parts.join(' '),'First line. Second line. Third line.');
  r.advance(4000);job.finish(25);
  job.finish(75);
  assert.equal(r.plays.length,0);
  job.finish(100);
  assert.equal(r.plays.length,1);
  assert.equal(r.plays[0].playbackRate,2);
  assert.equal(r.plays[0].preservesPitch,true);
  assert.ok(job.terminated);
  const data=await r.blobs[0].arrayBuffer();
  assert.equal(new DataView(data).getUint32(40,true),18);
  assert.deepEqual([...new Int16Array(data,44)],[1,2,3,1,2,3,1,2,3]);
});
test('estimates remaining work only after a measurement and revises it',async()=>{
  const r=setup(),job=await r.start();
  assert.equal(r.state().remaining,null);
  r.advance(4000);job.finish(25);
  assert.equal(r.state().remaining,12);
  r.advance(3000);
  assert.equal(r.state().remaining,9);
  job.finish(50);
  assert.equal(r.state().remaining,7);
  r.advance(10000);
  assert.equal(r.state().remaining,0);
  assert.equal(r.plays.length,0);
});
test('seeking, changing speed and replay reuse the same audio',async()=>{
  const r=setup(),job=await r.start();
  job.finish(100);
  r.dispatch({type:'speed',speed:2});
  r.dispatch({type:'seek',value:0.5});
  assert.equal(r.state().position,45);
  assert.equal(r.state().mode,'playing');
  r.dispatch({type:'pause'});
  r.dispatch({type:'seek',value:0.95});
  assert.equal(r.state().position,85.5);
  assert.equal(r.media[0].paused,true);
  r.dispatch({type:'resume'});
  assert.equal(r.media[0].playbackRate,2);
  r.media[0].onended();
  assert.equal(r.state().mode,'done');
  r.dispatch({type:'resume'});
  assert.equal(r.state().position,0);
  assert.equal(r.workers.length,1);
  assert.equal(r.requests.length,1);
  assert.equal(r.media.length,1);
});
test('cancelling a lookup leaves no synthesis work',async()=>{
  const r=setup();
  r.dispatch({type:'play',value:'123456789'});
  r.dispatch({type:'stop'});
  await tick();
  assert.ok(r.requests[0].signal.aborted);
  assert.equal(r.workers.length,0);
});
test('stale completions cannot interrupt a new post',async()=>{
  const r=setup(),old=await r.start();
  old.finish(25);
  r.dispatch({type:'stop'});
  assert.ok(old.terminated);
  const current=await r.start();
  old.finish(100);
  old.onerror();
  assert.equal(r.plays.length,0);
  current.finish(100);
  assert.equal(r.plays.length,1);
  r.dispatch({type:'stop'});
  assert.ok(r.media[0].paused);
  assert.deepEqual(r.revoked,['blob:audio']);
  assert.equal(r.state().id,'');
});
test('failed synthesis discards partial audio and allows retry',async()=>{
  const r=setup(),job=await r.start();
  job.finish(40);
  job.send({error:true});
  assert.equal(r.state().mode,'error');
  assert.equal(r.plays.length,0);
  const second=await r.start();
  second.finish(100);
  assert.equal(r.state().mode,'playing');
});
test('buffering respects subsequent rate changes and rejects out-of-range rates',async()=>{
  const r=setup(),job=await r.start();
  r.dispatch({type:'speed',speed:1.2});
  for (const speed of [2.5,3,9]) r.dispatch({type:'speed',speed});
  job.finish(100);
  assert.equal(r.media[0].playbackRate,1.2);
});

test('captions use passage sample offsets at all speeds, through pause, seek and replay',async()=>{
  const r=setup(),job=await r.start(2);
  // Some passages need several model batches. Only the last marks a boundary.
  for(const [n,index] of [[10,null],[20,0],[60,1],[100,2]]) {
    job.send({completed:n,passageEnd:index,pcm:new Int16Array((n<=20?5:40)*24000)});
  }
  assert.equal(r.state().subtitles,true);
  assert.equal(r.state().caption,'First line.');
  r.media[0].currentTime=9.99;
  assert.equal(r.state().caption,'First line.');
  r.media[0].currentTime=10;
  assert.equal(r.state().caption,'Second line.');
  r.dispatch({type:'pause'});
  assert.equal(r.dispatch({type:'seek',value:0.95}).caption,'Third line.');
  assert.equal(r.state().mode,'paused');
  assert.equal(r.dispatch({type:'subtitles',value:false}).caption,'');
  assert.equal(r.dispatch({type:'subtitles',value:true}).caption,'Third line.');
  r.dispatch({type:'resume'});
  r.media[0].onended();
  assert.equal(r.state().caption,'');
  assert.equal(r.dispatch({type:'resume'}).caption,'First line.');
  assert.equal(r.dispatch({type:'stop'}).caption,'');
  assert.equal(r.plays.length,3);
  assert.equal(r.workers.length,1);
});
test('long passages show short phrases without losing or duplicating words',async()=>{
  const r=setup(),job=await r.start();
  const text=Array.from({length:26},(_,i)=>'word'+i).join(' ');
  job.parts[0]=text;
  job.send({completed:100,passageEnd:0,pcm:new Int16Array(24000*10)});
  r.dispatch({type:'subtitles',value:true});
  const lines=new Set();
  for(let i=0;i<10;i+=0.1) {
    r.media[0].currentTime=i;
    lines.add(r.state().caption);
  }
  assert.ok(lines.size>1);
  assert.equal([...lines].join(' '),text);
  assert.ok([...lines].every(line=>line.length<=64));
});

test('turning autoplay off during buffering prepares one seekable track and waits for Play',async()=>{
  const r=setup(),job=await r.start(2);
  assert.equal(r.state().autoplay,true);
  r.dispatch({type:'autoplay',value:false});
  job.finish(100);
  assert.equal(r.state().mode,'ready');
  assert.equal(r.state().autoplay,false);
  assert.equal(r.plays.length,0);
  r.dispatch({type:'seek',value:0.5});
  assert.equal(r.state().position,45);
  assert.equal(r.state().mode,'ready');
  r.dispatch({type:'resume'});
  assert.equal(r.plays.length,1);
  assert.equal(r.state().position,45);
  assert.equal(r.media[0].playbackRate,2);
  assert.equal(r.workers.length,1);
  assert.equal(r.requests.length,1);
});
test('autoplay can be disabled from the start or switched back on during lookup',async()=>{
  for (const enable of [false,true]) {
    const r=setup();
    r.dispatch({type:'play',value:'123456789',autoplay:false});
    if (enable) r.dispatch({type:'autoplay',value:true});
    await tick();
    r.workers[0].send({total:10,backend:'wasm'});
    r.workers[0].finish(10);
    assert.equal(r.state().mode,enable?'playing':'ready');
    assert.equal(r.plays.length,enable?1:0);
    r.dispatch({type:'stop'});
    assert.equal(r.state().duration,0);
    assert.equal(r.revoked.length,1);
  }
});

const feedClick=feed('123456789',7);
test('speaker hover warms one local worker, then reuses it for the selected post only',async()=>{
  const r=setup();
  r.dispatch({type:'warm'});
  r.dispatch({type:'warm'});
  assert.equal(r.workers.length,1);
  const [job]=r.workers;
  const expire=r.timeout();
  assert.deepEqual(structuredClone(job.message),{warm:true});
  assert.equal(r.requests.length,0);
  assert.equal(r.state().mode,'idle');
  assert.equal(r.dispatch(feedClick).mode,'loading');
  assert.equal(r.dispatch(feedClick).mode,'loading');
  await tick();
  assert.equal(r.dispatch(feedClick).mode,'buffering');
  r.dispatch({type:'warm'});
  expire();
  assert.ok(!job.terminated);
  assert.equal(r.workers.length,1);
  assert.equal(r.requests.length,1);
  assert.ok(job.parts.length);
  job.send({total:10,backend:'wasm'});
  job.finish(10);
  assert.equal(r.state().mode,'playing');
  assert.equal(r.state().feedSource,feedClick.source);
  r.dispatch({type:'speed',speed:1.5});
  r.media[0].currentTime=20;
  assert.equal(r.dispatch(feedClick).mode,'paused');
  assert.equal(r.dispatch(feedClick).mode,'playing');
  assert.equal(r.state().position,20);
  assert.equal(r.state().rate,1.5);
  assert.equal(r.requests.length,1);
  const next=r.dispatch({...feedClick,value:'987654321'});
  assert.equal(next.rate,1);
  assert.equal(next.mode,'loading');
  assert.equal(r.requests.length,2);
  assert.ok(r.media[0].paused);
  assert.equal(r.dispatch({type:'stop'}).feedSource,undefined);
});

test('unused pronunciation workers expire or stop without affecting current audio',async()=>{
  const r=setup();
  const job=await r.start();
  job.finish(100);
  const audio=r.media[0];
  for (const event of ['timeout','error','stop']) {
    r.dispatch({type:'warm'});
    const warm=r.workers.at(-1);
    assert.equal(r.state().mode,'playing');
    assert.equal(r.media[0],audio);
    assert.equal(r.requests.length,1);
    if (event==='timeout') r.timeout()();
    if (event==='error') warm.onerror();
    if (event==='stop') r.dispatch({type:'stop'});
    assert.equal(warm.terminated,true);
  }
});

test('inline listening respects saved autoplay and captions, and replays without another request',async()=>{
  const storage=preferences();
  storage.setItem('readx.autoplay','false');
  const r=captionPlayer(storage);
  r.dispatch(feedClick);
  const keys=r.keys(7);
  await r.prepare();
  assert.equal(r.state().mode,'ready');
  assert.equal(r.plays.length,0);
  assert.equal(r.dispatch(feedClick).mode,'playing');
  assert.deepEqual(r.overlays()[0].command,{type:'overlay',tabId:7,documentId:'home'});
  assert.equal(r.page(7).lines[0],'First line.');
  const [audio]=r.media;
  audio.currentTime=audio.duration;
  audio.onended();
  assert.ok(keys.closed);
  assert.equal(r.dispatch(feedClick).mode,'playing');
  assert.equal(audio.currentTime,0);
  assert.equal(r.requests.length,1);
  assert.equal(r.plays.length,2);
});

test('a failed inline lookup can be retried by clicking the same speaker',async()=>{
  let failed=false;
  const r=setup(async()=>{
    if (!failed) {failed=true;throw Error('offline');}
    return {text:'Ready now.'};
  });
  r.dispatch(feedClick);
  await tick();
  assert.equal(r.state().mode,'error');
  assert.equal(r.state().feedSource,feedClick.source);
  r.dispatch(feedClick);
  await tick();
  assert.equal(r.requests.length,2);
  assert.equal(r.state().mode,'buffering');
});
