const test=require('node:test');
const assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const fs=require('node:fs');
const src=file=>fs.readFileSync(require.resolve('../src/extension/'+file),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));

async function setup(t,{sendToTab,url,state={mode:'idle'},storage=new Map()}={}) {
  const dom=new JSDOM(src('reader.html'),{url:'chrome-extension://readx/reader.html',runScripts:'outside-only'});
  const w=dom.window,doc=w.document;
  t.after(()=>w.close());
  const calls=[],commands=[],queries=[],requests=[],connections=[];
  let reads=0,notify,port,disconnected=0;
  Object.defineProperty(w,'localStorage',{value:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)}});
  w.chrome={
    permissions:{async request(options){requests.push(options);return true;}},
    tabs:{sendMessage:sendToTab,async query(query){queries.push({...query});return [{id:42,url}];}},
    runtime:{
      connect({name}){
        connections.push(name);
        return port={onMessage:{addListener(fn){notify=fn;}},disconnect(){disconnected++;}};
      },
      async sendMessage({command}){
        calls.push(command.type);
        commands.push(structuredClone(command));
        if (command.type==='autoplay') state={...state,autoplay:command.value};
        if (command.type==='speed') state={...state,rate:command.speed};
        if (command.type==='subtitles') state={...state,subtitles:command.value,caption:command.value?'A phrase':''};
        if (command.type==='pause') state={...state,mode:'paused'};
        if (command.type==='resume') state={...state,mode:'playing'};
        if (command.type==='stop') state={mode:'idle'};
        return state;
      }
    }
  };
  w.navigator.clipboard={readText:async()=>{reads++;return 'https://x.com/example/status/987654321';}};
  w.eval(src('app.js'));
  await tick();
  return {w,doc,calls,commands,connections,requests,queries,reads:()=>reads,
    setState(next){state=next;},
    mediaEvent(mode){state={...state,mode};notify('refresh');},
    disconnected:()=>disconnected,get port(){return port;},button:doc.getElementById('listen')};
}

test('toolbar always opens the controls without touching the clipboard or changing posts, including after upgrades',async t=>{
  const manifest=JSON.parse(src('manifest.json'));
  assert.equal(manifest.action.default_popup,'reader.html');
  for (const mode of ['idle','loading','buffering','ready','playing','paused','done','error']) {
    const storage=new Map([['readx.clipboardMode','onOpen']]);
    const p=await setup(t,{storage,state:{mode,id:mode==='idle'?'':'555',position:9,duration:12,rate:1.2}});
    p.w.dispatchEvent(new p.w.Event('focus'));
    p.doc.body.dispatchEvent(new p.w.Event('paste',{bubbles:true}));
    await tick();
    assert.equal(p.doc.querySelector('#link,.entry,#playActions,#autoFill,#autoHint,script[src="clipboard.js"]'),null);
    assert.doesNotMatch(p.doc.body.textContent,/paste|clipboard|copied|auto-fill/i);
    assert.deepEqual(p.calls,['state']);
    assert.equal(p.reads(),0);
    assert.deepEqual(p.requests,[]);
    assert.equal(p.button.hidden,['idle','loading','buffering','error'].includes(mode));
    const hint=p.doc.querySelector('#shortcuts #homeHint');
    assert.equal(hint.closest('[hidden]'),p.doc.getElementById('shortcuts'));
    p.doc.getElementById('help').click();
    assert.equal(hint.closest('[hidden]'),null);
    assert.deepEqual(p.calls,['state']);
    if (mode!=='idle') assert.deepEqual(p.queries,[]);
  }
});

test('transport control changes only the current track and keeps the subtitle port until close',async t=>{
  for (const [mode,label,type] of [['playing','Pause','pause'],['ready','Play','resume'],['paused','Resume','resume'],['done','Replay','resume']]) {
    const p=await setup(t,{state:{mode,id:'555',duration:40,position:10}});
    assert.equal(p.button.getAttribute('aria-label'),label);
    assert.equal(p.button.title,label);
    assert.equal(p.button.getAttribute('aria-keyshortcuts'),'Space');
    assert.equal(p.button.hidden,false);
    await p.button.onclick();
    assert.deepEqual(p.calls,['state',type]);
    assert.deepEqual(p.connections,['readx-popup']);
    assert.equal(p.disconnected(),0);
    p.w.dispatchEvent(new p.w.Event('pagehide'));
    assert.equal(p.disconnected(),1);
  }
});

test('reopening during preparation restores progress and Cancel stops it',async t=>{
  const p=await setup(t,{state:{mode:'buffering',id:'555',prepared:45,remaining:76,rate:2}});
  assert.equal(p.reads(),0);
  assert.equal(p.doc.querySelector('progress').value,45);
  assert.match(p.doc.querySelector('#status').textContent,/1:16 left/);
  assert.equal(p.doc.querySelector('#speedChoices [aria-pressed=true]').value,'2');
  const cancel=p.doc.getElementById('stop');
  assert.equal(cancel.hidden,false);
  assert.equal(cancel.textContent,'Cancel');
  await cancel.onclick();
  assert.equal(p.doc.getElementById('status').textContent,'');
  assert.equal(p.doc.getElementById('shortcuts').hidden,true);
  assert.deepEqual(p.calls,['state','stop']);
  assert.equal(p.disconnected(),1);
});

test('popup shortcuts move one step, never wrap or repeat',async t=>{
  const p=await setup(t);
  const press=(key,repeat=false)=>p.w.dispatchEvent(new p.w.KeyboardEvent('keydown',{key,repeat,shiftKey:true}));
  const value=()=>+p.doc.querySelector('#speedChoices [aria-pressed=true]').value;
  press('>',true);
  assert.equal(value(),1);
  for (const n of [1.2,1.5,2,2]) {press('>');assert.equal(value(),n);}
  for (const n of [1.5,1.2,1,1]) {press('<');assert.equal(value(),n);}
});

test('popup subtitles default off and remember an opt-in without triggering playback or scripting',async t=>{
  const storage=new Map();
  const p=await setup(t,{storage});
  const toggle=p.doc.querySelector('#subtitles');
  assert.equal(toggle.getAttribute('aria-pressed'),'false');
  assert.equal(p.doc.querySelector('#caption').hidden,true);
  assert.deepEqual(p.requests,[]);
  await toggle.onclick();
  assert.equal(toggle.getAttribute('aria-pressed'),'true');
  assert.equal(storage.get('readx.subtitles'),'true');
  assert.deepEqual(p.calls,['state','subtitles']);
  const reopened=await setup(t,{storage});
  const again=reopened.doc.getElementById('subtitles');
  assert.equal(again.getAttribute('aria-pressed'),'true');
  await again.onclick();
  assert.equal(again.getAttribute('aria-pressed'),'false');
  assert.equal(storage.get('readx.subtitles'),'false');
  assert.deepEqual(reopened.requests,[]);
});

function space(p,target,options={}) {
  return target.dispatchEvent(new p.w.KeyboardEvent('keydown',
    {key:' ',code:'Space',bubbles:true,cancelable:true,...options}));
}
test('Space leaves an idle player idle',async t=>{
  const p=await setup(t);
  space(p,p.doc.activeElement);
  await tick();
  assert.deepEqual(p.calls,['state']);
});
test('Space toggles playback from transport, speed and subtitle controls without repeats',async t=>{
  const p=await setup(t,{state:{mode:'playing',id:'555'}});
  assert.equal(space(p,p.button,{metaKey:true}),true);
  assert.equal(space(p,p.button,{isComposing:true}),true);
  assert.equal(space(p,p.button),false);
  await tick();
  const speed=p.doc.querySelector('#speedChoices button');
  assert.equal(space(p,speed,{repeat:true}),false);
  assert.equal(space(p,speed),false);
  await tick();
  space(p,p.doc.querySelector('#subtitles'));
  assert.deepEqual(p.calls,['state','pause','resume','pause']);
});
test('Space skips buffering and replays completed audio',async t=>{
  const p=await setup(t,{state:{mode:'buffering',id:'123456789',remaining:5}});
  space(p,p.doc.querySelector('#listen'));
  assert.deepEqual(p.calls,['state']);
  const done=await setup(t,{state:{mode:'done',id:'123456789'}});
  space(done,done.button);
  assert.deepEqual(done.calls,['state','resume']);
});

test('an external resume refreshes a paused popup without another clipboard check',async t=>{
  const p=await setup(t,{state:{mode:'playing',id:'555',position:4,duration:13}});
  await p.doc.querySelector('#listen').onclick();
  assert.equal(p.doc.querySelector('#listen').title,'Resume');
  p.mediaEvent('playing');
  await tick();
  assert.equal(p.doc.querySelector('#listen').title,'Pause');
  assert.equal(p.reads(),0);
  assert.deepEqual(p.calls,['state','pause','state']);
});

test('C and the subtitle button share one saved toggle without starting playback or seeking',async t=>{
  const storage=new Map();
  const p=await setup(t,{storage,state:{mode:'paused',id:'555',duration:90,position:45,rate:1.5}});
  const toggle=p.doc.querySelector('#subtitles'),line=p.doc.querySelector('#caption');
  const press=(target=p.doc.activeElement,options={})=>target.dispatchEvent(
    new p.w.KeyboardEvent('keydown',{key:'c',bubbles:true,cancelable:true,...options}));
  assert.equal(toggle.getAttribute('aria-keyshortcuts'),'C');
  assert.equal(press(),false);
  await tick();
  assert.equal(toggle.getAttribute('aria-pressed'),'true');
  assert.equal(line.hidden,false);
  assert.equal(storage.get('readx.subtitles'),'true');
  assert.equal(p.commands.at(-1).value,true);
  await toggle.onclick();
  assert.equal(line.hidden,true);
  assert.equal(storage.get('readx.subtitles'),'false');
  assert.equal(press(toggle,{key:'C'}),false);
  assert.equal(press(toggle),false);
  await tick();
  assert.deepEqual(p.commands.slice(1).map(c=>[c.type,c.value]),
    [true,false,true,false].map(value=>['subtitles',value]));
  assert.equal(toggle.getAttribute('aria-pressed'),'false');
  assert.equal(p.doc.querySelector('#listen').title,'Resume');
  assert.equal(p.doc.querySelector('#position').textContent,'0:45');
  assert.equal(p.reads(),0);
});

test('popup C leaves typing, copy commands and held keys alone',async t=>{
  const p=await setup(t,{state:{mode:'playing',id:'555',duration:30,position:2}});
  const press=(target,options={})=>target.dispatchEvent(
    new p.w.KeyboardEvent('keydown',{key:'c',bubbles:true,cancelable:true,...options}));
  const button=p.doc.getElementById('listen');
  for (const modifier of ['ctrlKey','metaKey','altKey','shiftKey','isComposing']) {
    assert.equal(press(button,{[modifier]:true}),true);
  }
  const field=p.doc.createElement('textarea');
  p.doc.body.append(field);
  assert.equal(press(field),true);
  assert.equal(press(button,{repeat:true}),false);
  assert.deepEqual(p.calls,['state']);
});

test('shortcut help opens on hover or focus, pins on click and dismisses without playing',async t=>{
  const p=await setup(t);
  const help=p.doc.getElementById('help'),panel=p.doc.getElementById('shortcuts');
  const hint=panel.querySelector('#homeHint');
  assert.equal(help.closest('header'),null);
  assert.ok(help.closest('footer'));
  assert.equal(help.getAttribute('aria-describedby'),'homeHint shortcutList');
  const check=open=>{
    assert.equal(panel.hidden,!open);
    assert.equal(help.getAttribute('aria-expanded'),String(open));
    assert.equal(hint.closest('[hidden]'),open ? null : panel);
    assert.equal(p.doc.getElementById('status').textContent,'');
  };
  check(false);
  help.parentElement.dispatchEvent(new p.w.MouseEvent('mouseenter'));
  help.onpointermove({movementX:0,movementY:0});
  check(false);
  help.onpointermove({movementX:1,movementY:0});
  check(true);
  assert.deepEqual([...panel.querySelectorAll('dt')].map(x=>x.textContent),['Play or pause','Skip 15 seconds','Slower / faster','Toggle subtitles']);
  assert.deepEqual([...panel.querySelectorAll('kbd')].map(x=>x.textContent),['Space','←','→','Shift','<','>','C']);
  help.parentElement.dispatchEvent(new p.w.MouseEvent('mouseleave'));
  check(false);
  help.focus();
  check(true);
  p.doc.getElementById('subtitles').focus();
  check(false);
  help.click();
  help.parentElement.dispatchEvent(new p.w.MouseEvent('mouseleave'));
  check(true);
  const autoplay=panel.querySelector('#autoplay');
  autoplay.focus();
  assert.equal(space(p,autoplay),true);
  p.w.dispatchEvent(new p.w.KeyboardEvent('keydown',{key:'Escape'}));
  check(false);
  assert.equal(p.doc.activeElement,help);
  help.click();
  p.doc.body.dispatchEvent(new p.w.Event('pointerdown',{bubbles:true}));
  check(false);
  assert.deepEqual(p.calls,['state']);
});

test('Read X posts uses the same casing in Chrome, the popup and the toolbar',async t=>{
  const {doc}=await setup(t);
  const manifest=JSON.parse(src('manifest.json'));
  assert.equal(manifest.name,'Read X posts');
  assert.ok(manifest.description.length>0 && manifest.description.length<=132);
  assert.match(manifest.description,/speaker.*public X post/i);
  assert.doesNotMatch(manifest.description,/paste|clipboard/i);
  assert.equal(manifest.action.default_title,manifest.name);
  assert.equal(doc.title,manifest.name);
  assert.equal(doc.getElementById('brand').getAttribute('aria-label'),manifest.name);
  assert.equal(manifest.version,require('../package.json').version);
});

test('minimal header and visible idle timeline',async t=>{
  const {doc}=await setup(t,{storage:new Map()});
  assert.doesNotMatch(doc.querySelector('header').textContent,/Michael|Kokoro/i);
  assert.equal(doc.querySelector('#transport').hidden,false);
  assert.equal(doc.querySelector('#progress').hidden,false);
  assert.equal(doc.querySelector('#progress').disabled,true);
  assert.equal(doc.querySelector('#progress').value,'0');
  assert.equal(doc.querySelector('#stop').hidden,true);
});
test('loading and buffering show a single preparation bar',async t=>{
  for (const mode of ['loading','buffering']) {
    const {doc}=await setup(t,{state:{mode,id:'123456789',prepared:mode==='loading'?0:45,remaining:22}});
    assert.equal(doc.querySelector('#progress').hidden,true);
    assert.equal(doc.querySelector('#buffer').hidden,false);
    assert.equal(doc.querySelector('#duration').textContent,mode==='loading'?'0%':'45%');
  }
});
test('preparation identifies the selected processor alongside the countdown',async t=>{
  for (const [backend,label] of [['webgpu','GPU + CPU'],['wasm','CPU']]) {
    const {doc}=await setup(t,{state:{mode:'buffering',backend,prepared:20,remaining:22}});
    assert.equal(doc.querySelector('#status').textContent,'Preparing on '+label+' · About 0:22 left');
  }
});
test('prepared audio displays a seekable timeline with current and total time',async t=>{
  const {doc,w,calls}=await setup(t,{state:{mode:'paused',id:'123456789',duration:180,position:45}});
  const bar=doc.querySelector('#progress');
  assert.equal(bar.disabled,false);
  assert.equal(bar.value,'250');
  assert.equal(doc.querySelector('#position').textContent,'0:45');
  assert.equal(doc.querySelector('#duration').textContent,'3:00');
  bar.value='500';
  bar.dispatchEvent(new w.Event('input'));
  assert.equal(doc.querySelector('#position').textContent,'1:30');
  bar.dispatchEvent(new w.Event('change'));
  assert.equal(calls.at(-1),'seek');
});

function arrow(p,target,key,options={}) {
  return target.dispatchEvent(new p.w.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...options}));
}
test('the open player accepts consecutive horizontal arrows immediately and leaves Up and Down unassigned',async t=>{
  const p=await setup(t,{state:{mode:'paused',id:'555',duration:90,position:40}});
  const button=p.doc.activeElement,bar=p.doc.getElementById('progress');
  assert.equal(button.id,'listen');
  for (const key of ['ArrowLeft','ArrowLeft','ArrowRight']) assert.equal(arrow(p,button,key),false);
  assert.equal(arrow(p,button,'ArrowRight',{repeat:true}),false);
  for (const key of ['ArrowUp','ArrowDown']) {
    assert.equal(arrow(p,button,key),true);
    // Prevent the browser's default range step from seeking via a vertical arrow.
    assert.equal(arrow(p,bar,key),false);
  }
  assert.equal(arrow(p,bar,'ArrowRight'),false);
  await tick();
  assert.deepEqual(p.calls,['state','skip','skip','skip','skip']);
  assert.deepEqual(p.commands.slice(1).map(c=>c.value),['backward','backward','forward','forward']);
  assert.ok(p.commands.slice(1).every(c=>c.previousId==='555'));
  assert.equal(p.reads(),0);
});

test('popup arrows respect text editing, settings, modifier keys and unprepared audio',async t=>{
  const p=await setup(t,{state:{mode:'playing',id:'555',duration:90,position:20}});
  const button=p.doc.getElementById('listen');
  for (const key of ['ArrowLeft','ArrowRight']) {
    for (const opt of ['ctrlKey','metaKey','altKey','shiftKey','isComposing']) {
      assert.equal(arrow(p,button,key,{[opt]:true}),true);
    }
    const field=p.doc.createElement('textarea');
    p.doc.body.append(field);
    assert.equal(arrow(p,field,key),true);
    assert.equal(arrow(p,p.doc.querySelector('[name=theme]'),key),true);
  }
  assert.deepEqual(p.calls,['state']);
  for (const mode of ['idle','loading','buffering','error']) {
    const q=await setup(t,{state:{mode,id:'555'}});
    assert.equal(arrow(q,q.doc.activeElement,'ArrowRight'),true);
    assert.deepEqual(q.calls,['state']);
  }
});

test('theme choices stay local and never trigger playback',async t=>{
  const {doc,w,calls}=await setup(t);
  const choices=[...doc.querySelectorAll('#theme input')];
  assert.deepEqual(choices.map(input=>input.value),['auto','light','dark']);
  assert.equal(choices[0].checked,true);
  for(const index of [2,1,0]){
    const input=choices[index];
    input.click();
    assert.equal(w.localStorage.getItem('readx.theme'),input.value);
    assert.equal(doc.documentElement.dataset.theme,index===2?'dark':'light');
  }
  assert.deepEqual(calls,['state']);
});

test('autoplay defaults on, persists locally, and leaves new post selection to the feed',async t=>{
  const storage=new Map();
  const p=await setup(t,{storage});
  assert.deepEqual([...p.doc.querySelectorAll('#speedChoices button')].map(b=>+b.value),[1,1.2,1.5,2]);
  const toggle=p.doc.querySelector('#autoplay');
  assert.equal(toggle.checked,true);
  assert.equal(space(p,toggle),true);
  toggle.click();
  assert.equal(storage.get('readx.autoplay'),'false');
  assert.deepEqual(p.calls,['state']);
  const q=await setup(t,{storage});
  assert.equal(q.doc.querySelector('#autoplay').checked,false);
  assert.deepEqual(q.calls,['state']);
  assert.ok(q.doc.querySelector('#shortcuts #autoplayRow #autoplay'));
  assert.equal(q.doc.querySelector('#shortcuts').hidden,true);
});
test('changing automatic playback while buffering keeps the countdown and current post',async t=>{
  const p=await setup(t,{state:{mode:'buffering',id:'555',remaining:76,autoplay:true}});
  assert.equal(p.doc.querySelector('#autoplay').checked,true);
  p.doc.querySelector('#autoplay').click();
  await tick();
  assert.deepEqual(p.calls,['state','autoplay']);
  assert.equal(p.commands.at(-1).value,false);
  assert.match(p.doc.querySelector('#status').textContent,/1:16 left/);
  assert.equal(p.doc.querySelector('#autoplay').checked,false);
});
test('a ready post survives reopening, skips the clipboard and plays on Space',async t=>{
  const p=await setup(t,{state:{mode:'ready',id:'555',duration:88,position:0,autoplay:false}});
  assert.equal(p.reads(),0);
  assert.equal(p.doc.querySelector('#listen').title,'Play');
  assert.equal(p.doc.querySelector('#progress').disabled,false);
  assert.equal(p.doc.querySelector('#shortcuts').hidden,true);
  p.doc.getElementById('help').click();
  assert.equal(p.doc.querySelector('#shortcuts #autoplayRow').hidden,false);
  assert.match(p.doc.querySelector('#status').textContent,/Audio ready/);
  space(p,p.button);
  assert.deepEqual(p.calls,['state','resume']);
});

test('the popup distinguishes a GPU check from verified GPU preparation',async t=>{
  const {doc}=await setup(t,{state:{mode:'buffering',backend:'checking',remaining:null}});
  assert.equal(doc.querySelector('#status').textContent,'Checking GPU…');
  assert.equal(doc.querySelector('#stop').textContent,'Cancel');
});

test('speed changes use the same four rates as the visible controls and never start playback',async t=>{
  const p=await setup(t,{state:{mode:'paused',id:'555',duration:13,rate:1.5}});
  const speeds=[...p.doc.querySelectorAll('#speedChoices button')];
  assert.deepEqual(speeds.map(b=>b.textContent),['1×','1.2×','1.5×','2×']);
  speeds[1].click();
  await tick();
  assert.deepEqual(p.calls,['state','speed']);
  assert.equal(p.commands.at(-1).speed,1.2);
  assert.equal(speeds[1].getAttribute('aria-pressed'),'true');
  assert.equal(p.button.title,'Resume');
});

test('only X has a static page script and the popup requests no clipboard access',()=>{
  const manifest=JSON.parse(src('manifest.json'));
  assert.deepEqual(manifest.permissions,['offscreen']);
  assert.deepEqual(manifest.optional_permissions || [],[]);
  for (const key of ['host_permissions','optional_host_permissions']) assert.ok(!(key in manifest));
  assert.deepEqual(manifest.content_scripts,[{
    matches:['https://x.com/*'],js:['feed.js','speed-keys.js','overlay.js']
  }]);
  assert.equal(manifest.content_security_policy.extension_pages.match(/connect-src [^;]*/)[0],
    "connect-src 'self' https://api.fxtwitter.com/2/status/ https://api.fxtwitter.com/i/status/");
});

test('popup typography uses only a packaged variable font and system fallbacks',()=>{
  const policy=JSON.parse(src('manifest.json')).content_security_policy.extension_pages;
  assert.deepEqual(policy.split('; ').filter(rule=>rule.startsWith('font-src')),["font-src 'self'"]);
  const css=src('reader.css');
  assert.deepEqual([...css.matchAll(/url\(([^)]+)\)/g)].map(match=>match[1]),['"inter-latin.woff2"']);
  assert.match(css,/@font-face\s*\{[^}]*font-family:Inter;[^}]*font-weight:100 900;/);
  assert.match(css,/body\{[^}]*Inter,var\(--system-fonts\)/);
  assert.match(css,/#speedChoices button\{[^}]*tabular-nums/);
});

test('a disconnected popup channel does not interrupt cleanup on page hide',async t=>{
  const p=await setup(t,{state:{mode:'playing',id:'12345',position:0,duration:14,rate:1}});
  const errors=[];
  p.w.addEventListener('error',event=>errors.push(event.message));
  p.port.disconnect=()=>{throw Error('Extension context invalidated.');};
  p.w.dispatchEvent(new p.w.Event('pagehide'));
  assert.deepEqual(errors,[]);
});

test('a translation error stays visible until cleared without replaying the post',async t=>{
  const error='No English translation available for this post.';
  const p=await setup(t,{state:{mode:'error',id:'555',error}});
  const status=p.doc.getElementById('status'),stop=p.doc.getElementById('stop');
  assert.equal(status.textContent,error);
  assert.equal(status.dataset.error,'true');
  assert.equal(stop.textContent,'Clear');
  assert.equal(stop.hidden,false);
  space(p,p.doc.body);
  assert.deepEqual(p.calls,['state']);
  await stop.onclick();
  assert.equal(status.textContent,'');
  assert.equal(p.doc.getElementById('shortcuts').hidden,true);
  assert.deepEqual(p.calls,['state','stop']);
});

test('Stop clears the timeline and inline caption without showing the speaker guide',async t=>{
  const p=await setup(t,{state:{mode:'paused',id:'555',duration:24,position:3,subtitles:true,caption:'A phrase'}});
  const line=p.doc.getElementById('caption');
  assert.equal(line.hidden,false);
  assert.equal(line.textContent,'A phrase');
  assert.equal(p.doc.getElementById('floatSubtitles'),null);
  await p.doc.getElementById('stop').onclick();
  assert.equal(p.doc.getElementById('progress').disabled,true);
  assert.equal(line.hidden,true);
  assert.equal(line.textContent,'');
  assert.equal(p.button.hidden,true);
  assert.equal(p.doc.getElementById('status').textContent,'');
  assert.equal(p.doc.getElementById('homeHint').closest('[hidden]'),p.doc.getElementById('shortcuts'));
  assert.deepEqual(p.calls,['state','stop']);
  assert.deepEqual(p.queries,[]);
});

test('Help shows one accessible guide with the same speaker as the X Home control',async t=>{
  const {doc,w}=await setup(t);
  const style=doc.createElement('style');
  style.textContent=src('reader.css');
  doc.head.append(style);
  assert.equal(doc.querySelectorAll('#homeHint').length,1);
  assert.equal(doc.body.textContent.match(/On a post, click/g)?.length,1);
  const hint=doc.querySelector('#shortcuts #homeHint');
  assert.equal(hint.hidden,false);
  doc.getElementById('help').focus();
  assert.equal(hint.closest('[hidden]'),null);
  assert.notEqual(w.getComputedStyle(hint).opacity,'0');
  assert.notEqual(w.getComputedStyle(hint).display,'none');
  const icon=hint.querySelector('svg[role="img"][aria-label="the speaker"]');
  assert.ok(icon);
  assert.equal(icon.previousSibling.textContent,'On a post, click ');
  assert.equal(icon.nextSibling.textContent,' to listen.');
  assert.equal(hint.querySelector('button, a'),null);
  const feed=fs.readFileSync(require.resolve('../src/extension/feed.js'),'utf8');
  assert.ok(feed.includes(icon.querySelector('path').getAttribute('d')));
});

test('idle status stays empty except for missing speakers or a confirmed X Home refresh warning',async t=>{
  for (const [url,response,expected,probed] of [
    ['https://x.com/home',true,/^$/,true],
    ['https://x.com/home','no-speakers',/No supported posts/,true],
    ['https://x.com/?timeline',null,/Refresh X Home/,true],
    ['https://x.com/messages',null,/^$/,false],
    ['https://example.org/',null,/^$/,false],
    [undefined,null,/^$/,true],
    [undefined,'no-speakers',/No supported posts/,true]
  ]) {
    const probes=[];
    const p=await setup(t,{url,async sendToTab(...args) {
      probes.push(structuredClone(args));
      if (!response) throw Error('Receiving end does not exist.');
      return response;
    }});
    const status=p.doc.getElementById('status');
    assert.match(status.textContent,expected);
    const hint=p.doc.querySelector('#shortcuts #homeHint');
    assert.equal(hint.closest('[hidden]'),p.doc.getElementById('shortcuts'));
    p.doc.getElementById('help').click();
    assert.match(hint.textContent,/^On a post, click\s+to listen\.$/);
    assert.ok(hint.querySelector('svg[aria-label="the speaker"]'));
    assert.match(status.textContent,expected);
    assert.deepEqual(probes,probed?[[42,{target:'readx-home'},{frameId:0}]]:[]);
    assert.deepEqual(p.queries,[{active:true,currentWindow:true}]);
    assert.deepEqual(p.requests,[]);
    assert.deepEqual(p.calls,['state']);
  }
});

test('a late Home check cannot overwrite a newer player status or reappear after Stop',async t=>{
  for (const [mode,missing,expected] of [
    ['loading',true,'Loading post…'],
    ['playing',false,''],
    ['error',true,'No English translation available for this post.'],
    ['stopped',false,'']
  ]) {
    const probe=Promise.withResolvers();
    const p=await setup(t,{url:'https://x.com/home',sendToTab:()=>probe.promise});
    // A new post can be selected on the page while the popup awaits the Home reply.
    p.setState({mode:mode==='stopped'?'playing':mode,id:'555',error:mode==='error'?expected:undefined});
    await p.doc.getElementById('subtitles').onclick();
    if (mode==='stopped') await p.doc.getElementById('stop').onclick();
    const status=p.doc.getElementById('status');
    assert.equal(status.textContent,expected);
    if (missing) probe.reject(Error('Receiving end does not exist.'));
    else probe.resolve('no-speakers');
    await tick();
    assert.equal(status.textContent,expected);
    assert.equal(status.dataset.error,String(mode==='error'));
    assert.equal(p.doc.getElementById('shortcuts').hidden,true);
  }
});
