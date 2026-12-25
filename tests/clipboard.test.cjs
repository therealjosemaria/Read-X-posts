const test=require('node:test');
const assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const fs=require('node:fs');
const pasteWorker=require('./paste-worker.cjs');
const src=file=>fs.readFileSync(require.resolve('../src/extension/'+file),'utf8');
const link='https://x.com/example/status/123456789?s=20';
const tick=()=>new Promise(resolve=>setImmediate(resolve));

async function setup(t,{clipboard=()=>link,popup=true,sendToTab,state={mode:'idle'},storage=new Map([['readx.clipboardMode','onOpen']]),allow=true}={}) {
  const dom=new JSDOM(src('reader.html'),{url:'chrome-extension://readx/reader.html',runScripts:'outside-only'});
  const w=dom.window,doc=w.document;
  t.after(()=>w.close());
  const calls=[],commands=[],queries=[],injections=[];
  const requests=[],removed=[],grants=new Set(allow && storage instanceof Map && ['onOpen','auto'].includes(storage.get('readx.clipboardMode'))?['clipboardRead']:[]);
  let reads=0,background,notify;
  function readClipboard(){reads++;return clipboard(w);}
  doc.hasFocus=()=>true;
  // jsdom does not provide storage for chrome-extension origins.
  Object.defineProperty(w,"localStorage",{value:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)}});
  w.chrome={
    permissions:{
      async contains({permissions}){return permissions.every(p=>grants.has(p));},
      async request({permissions}){
        requests.push([...permissions]);
        if (allow) for (const p of permissions) grants.add(p);
        return allow;
      },
      async remove({permissions}){
        removed.push([...permissions]);
        for (const p of permissions) grants.delete(p);
        return true;
      }
    },
    extension:{getViews:({type})=>popup && type==='popup'?[w]:[]},
    tabs:{sendMessage:sendToTab,async query(query){queries.push({...query});return [{id:42}];}},
    scripting:{async executeScript(options){injections.push(structuredClone(options));}},
    runtime:{connect:()=>({onMessage:{addListener(fn){notify=fn;}},disconnect(){}}),sendMessage:async ({command})=>{
      calls.push(command.type);
      commands.push(command);
      if (['pastePlay','pasteOnly','enableAutoFill','cancelPaste'].includes(command.type)) {
        background??=pasteWorker(w.chrome.permissions,readClipboard,{localStorage:w.localStorage,tabs:w.chrome.tabs,scripting:w.chrome.scripting});
        const response=await background.send(command);
        if (response.mode) state=response;
        return response;
      }
      if (command.type==='autoplay') state={...state,autoplay:command.value};
      if (command.type==='subtitles') state={...state,subtitles:command.value,caption:command.value?'A phrase':''};
      if (command.type==='play') state={mode:'loading',id:command.value};
      if (command.type==='pause') state={...state,mode:'paused'};
      if (command.type==='resume') state={...state,mode:'playing'};
      if (command.type==='stop') state={mode:'idle'};
      return state;
    }}
  };
  w.navigator.clipboard={readText:async()=>readClipboard()};
  w.PostLink=require('../src/post-link.js');
  w.eval(src('clipboard.js')+'\n'+src('app.js'));
  await tick();
  return {w,doc,calls,commands,requests,removed,grants,queries,injections,reads:()=>reads,
    mediaEvent(mode){state={...state,mode};notify('refresh');},
    get background(){return background;},field:doc.querySelector('#link')};
}
test('approved toolbar popup starts once with only the decimal ID and no permission prompt',async t=>{
  const p=await setup(t);
  p.w.dispatchEvent(new p.w.Event('focus'));
  assert.equal(p.reads(),1);
  assert.equal(p.field.value,'https://x.com/i/status/123456789');
  assert.deepEqual(p.calls,['state','play']);
  assert.equal(p.commands[1].fromClipboard,true);
  assert.equal(p.commands[1].value,'123456789');
  assert.doesNotMatch(JSON.stringify(p.commands),/example|s=20/);
  assert.deepEqual(p.requests,[]);
  assert.equal(p.doc.getElementById('listen').textContent,'Cancel');
  assert.equal(p.doc.querySelector('select'),null);
});
test('a non-popup window cannot read the clipboard',async t=>{
  const p=await setup(t,{popup:false});
  assert.equal(p.reads(),0);
  assert.equal(p.field.value,'');
});
test('unrelated clipboard content stays out of the popup',async t=>{
  const p=await setup(t,{clipboard:()=> 'private notes '+link});
  assert.equal(p.field.value,'');
});
test('manual paste works without clipboard permission',async t=>{
  const p=await setup(t,{clipboard:()=>{throw Error('denied');}});
  p.field.value=link;
  p.field.dispatchEvent(new p.w.Event('input',{bubbles:true}));
  p.doc.querySelector('#listen').click();
  assert.equal(p.calls.at(-1),'play');
});
test('an edit supersedes the pending clipboard read even if cleared',async t=>{
  const p=await setup(t,{clipboard:w=>{
    w.document.querySelector('#link').dispatchEvent(new w.Event('input',{bubbles:true}));
    return link;
  }});
  assert.equal(p.field.value,'');
});
test('reopening during preparation restores progress without a clipboard read',async t=>{
  const p=await setup(t,{state:{controlsOnly:true,mode:'buffering',id:'555',prepared:45,remaining:76,rate:2}});
  assert.equal(p.reads(),0);
  assert.equal(p.field.value,'https://x.com/i/status/555');
  assert.equal(p.doc.querySelector('progress').value,45);
  assert.match(p.doc.querySelector('#status').textContent,/1:16 left/);
  assert.equal(p.doc.querySelector('#listen').textContent,'Cancel');
  assert.equal(p.doc.querySelector('#speedChoices [aria-pressed=true]').value,'2');
});
test('popup shortcuts move one step, never wrap or repeat',async t=>{
  const p=await setup(t);
  const press=(key,repeat=false)=>p.w.dispatchEvent(new p.w.KeyboardEvent('keydown',{key,repeat,shiftKey:true}));
  const value=()=>+p.doc.querySelector('#speedChoices [aria-pressed=true]').value;
  press('>',true);
  assert.equal(value(),1);
  for (const n of [1.25,1.5,2,2]) {press('>');assert.equal(value(),n);}
  for (const n of [1.5,1.25,1,1]) {press('<');assert.equal(value(),n);}
});

test('popup subtitles default off and remember an opt-in without triggering playback or scripting',async t=>{
  const storage=new Map();
  const p=await setup(t,{storage});
  const toggle=p.doc.querySelector('#subtitles');
  assert.equal(toggle.getAttribute('aria-pressed'),'false');
  assert.equal(p.doc.querySelector('#caption').hidden,true);
  assert.deepEqual(p.requests,[]);
  assert.deepEqual(p.queries,[]);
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
  assert.deepEqual(reopened.queries,[]);
});

function space(p,target,options={}) {
  return target.dispatchEvent(new p.w.KeyboardEvent('keydown',
    {key:' ',code:'Space',bubbles:true,cancelable:true,...options}));
}
test('Space cannot duplicate or cancel an automatic lookup',async t=>{
  const p=await setup(t);
  assert.equal(space(p,p.doc.activeElement),false);
  await tick();
  space(p,p.field);
  assert.deepEqual(p.calls,['state','play']);
});
test('Space toggles playback from link, speed and subtitle controls without repeats',async t=>{
  const p=await setup(t,{state:{controlsOnly:true,mode:'playing',id:'555'}});
  assert.equal(space(p,p.field,{metaKey:true}),true);
  assert.equal(space(p,p.field,{isComposing:true}),true);
  assert.equal(space(p,p.field),false);
  await tick();
  const speed=p.doc.querySelector('#speedChoices button');
  assert.equal(space(p,speed,{repeat:true}),false);
  assert.equal(space(p,speed),false);
  await tick();
  space(p,p.doc.querySelector('#subtitles'));
  assert.deepEqual(p.calls,['state','pause','resume','pause']);
});
test('Space skips buffering and replays completed audio',async t=>{
  const p=await setup(t,{state:{controlsOnly:true,mode:'buffering',id:'123456789',remaining:5}});
  space(p,p.doc.querySelector('#listen'));
  assert.deepEqual(p.calls,['state']);
  const done=await setup(t,{state:{controlsOnly:true,mode:'done',id:'123456789'}});
  space(done,done.field);
  assert.deepEqual(done.calls,['state','resume']);
});

test('an external resume refreshes a paused popup without another clipboard check',async t=>{
  const p=await setup(t,{state:{controlsOnly:true,mode:'playing',id:'555',position:4,duration:13}});
  await p.doc.querySelector('#listen').onclick();
  assert.equal(p.doc.querySelector('#listen').textContent,'Resume');
  p.mediaEvent('playing');
  await tick();
  assert.equal(p.doc.querySelector('#listen').textContent,'Pause');
  assert.equal(p.reads(),0);
  assert.deepEqual(p.calls,['state','pause','state']);
});

test('C and the subtitle button share one saved toggle without starting playback or seeking',async t=>{
  const storage=new Map();
  const p=await setup(t,{storage,state:{controlsOnly:true,mode:'paused',id:'555',duration:90,position:45,rate:1.5}});
  const toggle=p.doc.querySelector('#subtitles'),line=p.doc.querySelector('#caption');
  const press=(target=p.doc.activeElement,options={})=>target.dispatchEvent(
    new p.w.KeyboardEvent('keydown',{key:'c',bubbles:true,cancelable:true,...options}));
  assert.equal(toggle.getAttribute('aria-keyshortcuts'),'C');
  assert.equal(press(),false);
  await tick();
  assert.equal(toggle.getAttribute('aria-pressed'),'true');
  assert.equal(line.hidden,false);
  assert.equal(storage.get('readx.subtitles'),'true');
  assert.equal(p.commands.at(-1).float,true);
  await toggle.onclick();
  assert.equal(line.hidden,true);
  assert.equal(storage.get('readx.subtitles'),'false');
  assert.equal(press(toggle,{key:'C'}),false);
  assert.equal(press(toggle),false);
  await tick();
  assert.deepEqual(p.commands.slice(1).map(c=>[c.type,c.value]),
    [true,false,true,false].map(value=>['subtitles',value]));
  assert.equal(toggle.getAttribute('aria-pressed'),'false');
  assert.equal(p.doc.querySelector('#listen').textContent,'Resume');
  assert.equal(p.doc.querySelector('#position').textContent,'0:45');
  assert.equal(p.reads(),0);
});

test('popup C leaves typing, copy commands and held keys alone',async t=>{
  const p=await setup(t,{state:{controlsOnly:true,mode:'playing',id:'555',duration:30,position:2}});
  const press=(target,options={})=>target.dispatchEvent(
    new p.w.KeyboardEvent('keydown',{key:'c',bubbles:true,cancelable:true,...options}));
  const button=p.doc.getElementById('listen');
  for (const modifier of ['ctrlKey','metaKey','altKey','shiftKey','isComposing']) {
    assert.equal(press(button,{[modifier]:true}),true);
  }
  assert.equal(press(p.field),true);
  assert.equal(press(button,{repeat:true}),false);
  assert.deepEqual(p.calls,['state']);
});

test('shortcut help opens on hover or focus, pins on click and dismisses without playing',async t=>{
  const p=await setup(t,{clipboard:()=>''});
  const help=p.doc.getElementById('help'),panel=p.doc.getElementById('shortcuts');
  assert.equal(help.closest('header'),null);
  assert.ok(help.closest('footer'));
  const check=open=>{
    assert.equal(panel.hidden,!open);
    assert.equal(help.getAttribute('aria-expanded'),String(open));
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
  p.field.focus();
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
  p.field.dispatchEvent(new p.w.Event('pointerdown',{bubbles:true}));
  check(false);
  assert.deepEqual(p.calls,['state']);
});

test('Read X posts uses the same casing in Chrome, the popup and the toolbar',async t=>{
  const {doc}=await setup(t);
  const manifest=JSON.parse(src('manifest.json'));
  assert.equal(manifest.name,'Read X posts');
  assert.ok(manifest.description.length>0 && manifest.description.length<=132);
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
    const {doc}=await setup(t,{state:{controlsOnly:true,mode:'buffering',backend,prepared:20,remaining:22}});
    assert.equal(doc.querySelector('#status').textContent,'Preparing on '+label+' · About 0:22 left');
  }
});
test('prepared audio displays a seekable timeline with current and total time',async t=>{
  const {doc,w,calls}=await setup(t,{state:{controlsOnly:true,mode:'paused',id:'123456789',duration:180,position:45}});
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
  const p=await setup(t,{state:{controlsOnly:true,mode:'paused',id:'555',duration:90,position:40}});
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

test('popup arrows respect link editing, settings, modifier keys and unprepared audio',async t=>{
  const p=await setup(t,{state:{controlsOnly:true,mode:'playing',id:'555',duration:90,position:20}});
  const button=p.doc.getElementById('listen');
  for (const key of ['ArrowLeft','ArrowRight']) {
    for (const opt of ['ctrlKey','metaKey','altKey','shiftKey','isComposing']) {
      assert.equal(arrow(p,button,key,{[opt]:true}),true);
    }
    p.field.focus();
    assert.equal(arrow(p,p.field,key),true);
    assert.equal(arrow(p,p.doc.querySelector('[name=theme]'),key),true);
  }
  assert.deepEqual(p.calls,['state']);
  for (const mode of ['idle','loading','buffering','error']) {
    const q=await setup(t,{state:{controlsOnly:true,mode,id:'555'}});
    assert.equal(arrow(q,q.doc.activeElement,'ArrowRight'),true);
    assert.deepEqual(q.calls,['state']);
  }
});

test('theme choices stay local and never trigger playback',async t=>{
  const {doc,w,calls}=await setup(t,{clipboard:()=>''});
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

test('Paste & Play gets a new copied link and starts just once',async t=>{
  let copied='unrelated';
  const p=await setup(t,{clipboard:()=>copied,state:{mode:'done',id:'123456789'}});
  const options=p.doc.getElementById('pasteOptions');
  assert.equal(p.doc.getElementById('listen').textContent,'Replay');
  copied='https://x.com/example/status/456?s=private';
  options.click();
  assert.equal(options.getAttribute('aria-expanded'),'true');
  assert.equal(p.reads(),1);
  p.doc.getElementById('pastePlay').click();
  await tick();
  assert.equal(p.field.value,'https://x.com/i/status/456');
  assert.deepEqual(p.calls,['state','pastePlay']);
  assert.deepEqual(p.background.lookups,['https://x.com/i/status/456']);
  assert.ok(p.grants.has('clipboardRead'));
  assert.deepEqual(p.removed,[]);
  assert.equal(p.reads(),2);
  assert.equal(options.hidden,true);
});
test('empty popup can paste and play after clipboard changes',async t=>{
  let copied='unrelated';
  const p=await setup(t,{clipboard:()=>copied});
  const play=p.doc.getElementById('listen');
  assert.equal(play.textContent,'Paste & Play');
  copied=link;
  play.click();
  await tick();
  assert.equal(p.field.value,'https://x.com/i/status/123456789');
  assert.deepEqual(p.calls,['state','pastePlay']);
  assert.deepEqual(p.background.lookups,['https://x.com/i/status/123456789']);
});
test('invalid clipboard does not fall back to playing a previously filled link',async t=>{
  let copied='';
  const p=await setup(t,{clipboard:()=>copied});
  pasteEvent(p,link);
  const old=p.field.value;
  copied='private notes '+link;
  p.doc.getElementById('pasteOptions').click();
  p.doc.getElementById('pastePlay').click();
  await tick();
  assert.equal(p.field.value,old);
  assert.deepEqual(p.calls,['state','pastePlay']);
  assert.deepEqual(p.background.lookups,[]);
  p.doc.getElementById('listen').click();
  assert.deepEqual(p.calls,['state','pastePlay','play']);
  assert.equal(p.reads(),2);
});
test('Paste alone and menu dismissal never trigger playback',async t=>{
  let copied='unrelated';
  const p=await setup(t,{clipboard:()=>copied});
  const options=p.doc.getElementById('pasteOptions');
  options.click();
  options.dispatchEvent(new p.w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  assert.equal(options.getAttribute('aria-expanded'),'false');
  copied=link;
  options.click();
  p.doc.getElementById('pasteOnly').click();
  await tick();
  assert.equal(p.field.value,'https://x.com/i/status/123456789');
  assert.deepEqual(p.calls,['state','pasteOnly']);
});

test('autoplay defaults on, persists locally, and sends the choice with a new post',async t=>{
  const storage=new Map([['readx.clipboardMode','onOpen']]);
  const p=await setup(t,{storage,clipboard:()=>''});
  assert.deepEqual([...p.doc.querySelectorAll('#speedChoices button')].map(b=>+b.value),[1,1.25,1.5,2]);
  const toggle=p.doc.querySelector('#autoplay');
  assert.equal(toggle.checked,true);
  assert.equal(space(p,toggle),true);
  toggle.click();
  assert.equal(storage.get('readx.autoplay'),'false');
  assert.deepEqual(p.calls,['state']);
  const q=await setup(t,{storage});
  assert.equal(q.doc.querySelector('#autoplay').checked,false);
  assert.equal(q.commands.at(-1).type,'play');
  assert.equal(q.commands.at(-1).autoplay,false);
  assert.ok(q.doc.querySelector('#shortcuts #autoplayRow #autoplay'));
  assert.equal(q.doc.querySelector('#shortcuts').hidden,true);
});
test('changing automatic playback while buffering keeps the countdown and current post',async t=>{
  const p=await setup(t,{state:{controlsOnly:true,mode:'buffering',id:'555',remaining:76,autoplay:true}});
  assert.equal(p.doc.querySelector('#autoplay').checked,true);
  p.doc.querySelector('#autoplay').click();
  await tick();
  assert.deepEqual(p.calls,['state','autoplay']);
  assert.equal(p.commands.at(-1).value,false);
  assert.match(p.doc.querySelector('#status').textContent,/1:16 left/);
  assert.equal(p.doc.querySelector('#autoplay').checked,false);
});
test('a ready post survives reopening, skips the clipboard and plays on Space',async t=>{
  const p=await setup(t,{state:{controlsOnly:true,mode:'ready',id:'555',duration:88,position:0,autoplay:false}});
  assert.equal(p.reads(),0);
  assert.equal(p.doc.querySelector('#listen').textContent,'Play');
  assert.equal(p.doc.querySelector('#progress').disabled,false);
  assert.equal(p.doc.querySelector('#shortcuts').hidden,true);
  p.doc.getElementById('help').click();
  assert.equal(p.doc.querySelector('#shortcuts #autoplayRow').hidden,false);
  assert.match(p.doc.querySelector('#status').textContent,/Audio ready/);
  space(p,p.field);
  assert.deepEqual(p.calls,['state','resume']);
});

test('the popup distinguishes a GPU check from verified GPU preparation',async t=>{
  const {doc}=await setup(t,{state:{controlsOnly:true,mode:'buffering',backend:'checking',remaining:null}});
  assert.equal(doc.querySelector('#status').textContent,'Checking GPU…');
  assert.equal(doc.querySelector('#listen').textContent,'Cancel');
});

test('first open offers Enable & Play without reading before approval',async t=>{
  const storage=new Map();
  const p=await setup(t,{storage});
  assert.equal(p.doc.getElementById('privacy'),null);
  assert.doesNotMatch(p.doc.body.textContent,/Welcome to|agree and continue/i);
  assert.equal(p.doc.activeElement,p.field);
  assert.equal(p.reads(),0);
  assert.equal(p.field.value,'');
  assert.deepEqual(p.calls,['state']);
  const play=p.doc.getElementById('listen');
  assert.equal(play.disabled,false);
  assert.equal(play.textContent,'Enable & Play');
  assert.equal(p.doc.querySelector('#autoHint').hidden,false);
  assert.equal(play.getAttribute('aria-describedby'),'autoHint');
  play.click();
  await tick();
  assert.equal(p.reads(),1);
  assert.deepEqual(p.calls,['state','pastePlay']);
  assert.deepEqual(p.background.lookups,['https://x.com/i/status/123456789']);
  assert.equal(p.commands.at(-1).value,undefined);
  assert.equal(p.doc.getElementById('listen').textContent,'Cancel');
  assert.equal(storage.get('readx.clipboardMode'),'onOpen');
  assert.ok(p.grants.has('clipboardRead'));
  assert.equal(p.doc.querySelector('#autoHint').hidden,true);
  const reopened=await setup(t,{storage});
  assert.equal(reopened.reads(),1);
  assert.deepEqual(reopened.calls,['state','play']);
});

test('Paste & Play survives popup destruction during permission approval, exactly once',async t=>{
  const storage=new Map([['readx.autoplay','false'],['readx.subtitles','true']]);
  const p=await setup(t,{storage});
  p.doc.querySelector('#speedChoices button[value="1.5"]').click();
  await tick();
  let grant;
  p.w.chrome.permissions.request=({permissions})=>{
    p.requests.push([...permissions]);
    return new Promise(resolve=>{grant=()=>resolve(true);});
  };
  const button=p.doc.getElementById('listen');
  const done=button.onclick();
  assert.deepEqual(p.requests,[['clipboardRead','scripting']]);
  assert.deepEqual(p.queries,[{active:true,currentWindow:true}]);
  assert.equal(button.disabled,true);
  await button.onclick();
  space(p,p.field);
  assert.equal(p.reads(),0);
  assert.deepEqual(p.background.documents,[]);
  p.w.dispatchEvent(new p.w.Event('pagehide'));
  p.w.close();
  grant();
  await done;
  assert.equal(p.reads(),1);
  assert.deepEqual(p.removed,[]);
  assert.equal(storage.get('readx.clipboardMode'),'onOpen');
  assert.equal(p.background.documents.length,1);
  assert.ok(p.background.documents[0].reasons.includes('CLIPBOARD'));
  assert.deepEqual(p.background.lookups,['https://x.com/i/status/123456789']);
  const state=await p.background.send({type:'state'});
  assert.equal(state.mode,'loading');
  assert.equal(state.autoplay,false);
  assert.equal(state.rate,1.5);
  assert.equal(p.background.commands.find(c=>c.type==='pastePlay').captionTabId,42);
  assert.equal(p.queries.length,1);
  assert.deepEqual(p.injections,[{target:{tabId:42},files:['speed-keys.js']}]);
  assert.equal(p.background.badges.at(-1),'…');
});

test('edits cancel a pending approval without reading or overwriting the new link',async t=>{
  const p=await setup(t,{storage:new Map()});
  let grant;
  p.w.chrome.permissions.request=()=>new Promise(resolve=>{grant=resolve;});
  space(p,p.field);
  p.field.value='https://x.com/other/status/6789';
  p.field.dispatchEvent(new p.w.Event('input',{bubbles:true}));
  grant(true);
  await tick();
  assert.deepEqual(p.calls,['state','pastePlay','cancelPaste']);
  assert.equal(p.field.value,'https://x.com/other/status/6789');
  assert.equal(p.reads(),0);
  assert.deepEqual(p.background.lookups,[]);
  assert.deepEqual(p.removed,[['clipboardRead'],['scripting']]);
  assert.equal(p.doc.getElementById('listen').disabled,false);
});

test('invalid or inaccessible clipboard never starts playback or keeps manual access',async t=>{
  for (const clipboard of [()=>'',()=>'notes '+link,()=>{throw Error('unavailable');}]) {
    const p=await setup(t,{storage:new Map([['readx.clipboardMode','manual']]),clipboard});
    await p.doc.getElementById('listen').onclick();
    assert.equal(p.reads(),1);
    assert.equal(p.grants.size,0);
    assert.deepEqual(p.background.lookups,[]);
    assert.equal(p.doc.getElementById('listen').disabled,false);
    assert.equal(p.doc.getElementById('status').dataset.error,'true');
  }
});

test('a second popup, Stop and messages from a webpage cannot start a delayed paste',async()=>{
  let grant,requests=0,reads=0,releases=0;
  const worker=pasteWorker({
    request(){requests++;return new Promise(resolve=>{grant=resolve;});},
    remove(){releases++;}
  },()=>{reads++;return link;});
  const action={type:'pastePlay'};
  assert.equal(await worker.send(action,'other.html'),undefined);
  assert.equal(requests,0);
  const first=worker.send(action);
  assert.match((await worker.send(action)).pasteError,/already/);
  assert.equal(requests,1);
  await worker.send({type:'stop'});
  grant(true);
  assert.match((await first).pasteError,/cancelled/);
  assert.equal(reads,0);
  assert.equal(releases,2);
  assert.deepEqual(worker.lookups,[]);
});
test('manual input and keyboard playback work from first open without a clipboard read',async t=>{
  const p=await setup(t,{storage:new Map()});
  p.field.value=link;
  p.field.dispatchEvent(new p.w.Event('input',{bubbles:true}));
  assert.equal(p.doc.getElementById('listen').textContent,'Play');
  space(p,p.field);
  assert.deepEqual(p.calls,['state','play']);
  assert.equal(p.reads(),0);
});
test('unavailable or unknown preferences default to manual paste without a prompt',async t=>{
  for (const storage of [new Map([['readx.clipboardMode','unexpected']]),{get(){throw Error('unavailable');}}]) {
    const p=await setup(t,{storage});
    assert.equal(p.doc.getElementById('privacy'),null);
    assert.equal(p.reads(),0);
    assert.deepEqual(p.calls,['state']);
  }
});
function openSettings(p) {
  p.doc.getElementById('help').click();
  assert.equal(p.doc.getElementById('shortcuts').hidden,false);
  assert.equal(p.doc.getElementById('privacySettings'),null);
}
test('clipboard and playback settings are independent switches inside the question mark',async t=>{
  const storage=new Map(),p=await setup(t,{storage});
  pasteEvent(p,link);
  openSettings(p);
  const toggle=p.doc.querySelector('#shortcuts #autoFill');
  assert.equal(toggle.getAttribute('role'),'switch');
  assert.equal(toggle.checked,false);
  toggle.focus();
  assert.equal(space(p,toggle),true);
  p.w.dispatchEvent(new p.w.KeyboardEvent('keydown',{key:'Escape'}));
  assert.equal(p.doc.getElementById('shortcuts').hidden,true);
  assert.equal(p.doc.activeElement,p.doc.getElementById('help'));
  assert.equal(p.field.value,'https://x.com/i/status/123456789');
  assert.equal(storage.has('readx.clipboardMode'),false);
  assert.equal(p.reads(),0);
  assert.deepEqual(p.calls,['state']);
});

test('switching automatic lookup on and off never interrupts a session',async t=>{
  const storage=new Map([['readx.clipboardMode','manual']]);
  const state={controlsOnly:true,mode:'paused',id:'555',position:2,duration:8};
  const p=await setup(t,{storage,state});
  openSettings(p);
  p.doc.getElementById('autoFill').click();
  await tick();
  assert.equal(p.reads(),0);
  assert.equal(p.field.value,'https://x.com/i/status/555');
  assert.equal(storage.get('readx.clipboardMode'),'onOpen');
  assert.deepEqual(p.calls,['state','enableAutoFill']);
  assert.deepEqual(p.requests,[['clipboardRead','scripting']]);
  const reopened=await setup(t,{storage,state});
  assert.equal(reopened.reads(),0);
  openSettings(reopened);
  const toggle=reopened.doc.getElementById('autoFill');
  assert.equal(toggle.checked,true);
  toggle.click();
  await tick();
  assert.equal(storage.get('readx.clipboardMode'),'manual');
  assert.deepEqual(reopened.removed,[['clipboardRead']]);
  assert.equal((await setup(t,{storage})).reads(),0);
});

test('an old fill-only grant cannot implicitly authorize external lookups',async t=>{
  const storage=new Map([['readx.clipboardMode','auto']]);
  const p=await setup(t,{storage});
  assert.ok(p.grants.has('clipboardRead'));
  assert.equal(p.reads(),0);
  assert.deepEqual(p.requests,[]);
  assert.deepEqual(p.calls,['state']);
  assert.equal(p.doc.getElementById('listen').textContent,'Enable & Play');
  await p.doc.getElementById('listen').onclick();
  assert.equal(p.reads(),1);
  assert.equal(storage.get('readx.clipboardMode'),'onOpen');
});

test('only X has a static page script, with no cross-origin host grants',()=>{
  const manifest=JSON.parse(src('manifest.json'));
  assert.deepEqual(manifest.permissions.sort(),['activeTab','contextMenus','offscreen','storage']);
  assert.deepEqual(manifest.optional_permissions.sort(),['clipboardRead','scripting']);
  for (const key of ['host_permissions','optional_host_permissions']) assert.ok(!(key in manifest));
  assert.deepEqual(manifest.content_scripts,[{
    matches:['https://x.com/*'],js:['feed.js','speed-keys.js','overlay.js']
  }]);
  assert.equal(manifest.content_security_policy.extension_pages.match(/connect-src [^;]*/)[0],
    "connect-src 'self' https://api.fxtwitter.com/2/status/ https://api.fxtwitter.com/i/status/");
});

function pasteEvent(p,value) {
  const event=new p.w.Event('paste',{bubbles:true,cancelable:true});
  Object.defineProperty(event,'clipboardData',{value:{getData:type=>type==='text/plain'?value:''}});
  assert.equal(p.field.dispatchEvent(event),false);
}

const untranslated=()=>({mode:'error',id:'123456789',error:'No English translation available for this post.'});
test('a failed translation remains beside the editable link until it changes or is cleared',async t=>{
  for (const next of ['','https://x.com/i/status/12345678']) {
    const p=await setup(t,{storage:new Map(),state:untranslated()});
    const status=p.doc.getElementById('status');
    assert.equal(p.field.value,'https://x.com/i/status/123456789');
    assert.equal(p.field.getAttribute('aria-describedby'),status.id);
    assert.equal(status.textContent,untranslated().error);
    assert.equal(status.dataset.error,'true');
    assert.equal(p.doc.getElementById('listen').textContent,'Play');
    assert.equal(p.doc.getElementById('stop').hidden,true);
    assert.equal(p.doc.getElementById('shortcuts').hidden,true);
    assert.equal(p.reads(),0);
    p.field.value=next;
    p.field.dispatchEvent(new p.w.Event('input',{bubbles:true}));
    assert.equal(status.textContent,'');
    assert.equal(p.field.hasAttribute('aria-describedby'),false);
    assert.equal(p.doc.getElementById('shortcuts').hidden,true);
    await tick();
    assert.equal(status.textContent,'');
    assert.equal(p.field.value,next);
    assert.deepEqual(p.calls,['state','stop']);
  }
});

test('Auto-fill keeps the translation error for the same post and clears it for a different one',async t=>{
  const same=await setup(t,{state:untranslated()});
  assert.equal(same.doc.getElementById('status').textContent,untranslated().error);
  assert.deepEqual(same.calls,['state']);
  const fresh=await setup(t,{state:untranslated(),clipboard:()=> 'https://x.com/other/status/555'});
  assert.equal(fresh.field.value,'https://x.com/i/status/555');
  assert.equal(fresh.doc.getElementById('status').textContent,'Loading post…');
  assert.deepEqual(fresh.calls,['state','play']);
});

test('pasting a new link before the popup reconnects discards a late translation error',async t=>{
  const pending=Promise.withResolvers();
  const p=await setup(t,{storage:new Map(),state:pending.promise});
  pasteEvent(p,'https://x.com/other/status/555');
  pending.resolve(untranslated());
  await tick();
  assert.equal(p.field.value,'https://x.com/i/status/555');
  assert.equal(p.doc.getElementById('status').textContent,'');
  assert.deepEqual(p.calls,['state','stop']);
});

test('native paste accepts just the post, discards unrelated data and never asks for permission',async t=>{
  const storage=new Map();
  const p=await setup(t,{storage,allow:false});
  assert.equal(p.doc.getElementById('lookupNotice'),null);
  assert.doesNotMatch(p.doc.querySelector('main').textContent,/FxTwitter|IP address/i);
  assert.equal(p.doc.getElementById('privacy'),null);
  pasteEvent(p,'personal text');
  assert.equal(p.field.value,'');
  pasteEvent(p,'[Some private label]('+link+')');
  assert.equal(p.field.value,'https://x.com/i/status/123456789');
  assert.deepEqual(p.calls,['state']);
  p.doc.getElementById('listen').click();
  await tick();
  assert.equal(p.commands.at(-1).value,'123456789');
  assert.deepEqual(p.requests,[]);
  assert.equal(p.reads(),0);
  assert.equal(storage.size,0);
  assert.doesNotMatch(JSON.stringify(p.commands),/example|private|s=20/);
});

test('declining clipboard permission does not read anything or start a lookup',async t=>{
  const storage=new Map(),p=await setup(t,{storage,allow:false});
  await p.doc.getElementById('listen').onclick();
  assert.match(p.doc.getElementById('status').textContent,/manually/);
  openSettings(p);
  p.doc.getElementById('autoFill').click();
  await tick();
  assert.equal(storage.get('readx.clipboardMode'),'manual');
  assert.deepEqual(p.requests,[['clipboardRead','scripting'],['clipboardRead','scripting']]);
  assert.equal(p.reads(),0);
  assert.deepEqual(p.calls,['state','pastePlay','enableAutoFill']);
  assert.deepEqual(p.background.documents,[]);
  assert.deepEqual(p.background.lookups,[]);
});

test('one-off clipboard access is released for valid, invalid and inaccessible data',async t=>{
  for (const clipboard of [()=>link,()=>'unrelated',()=>{throw Error('denied');}]) {
    const p=await setup(t,{storage:new Map(),clipboard});
    await p.doc.getElementById('pasteOnly').onclick();
    assert.deepEqual(p.requests,[['clipboardRead']]);
    assert.deepEqual(p.removed,[['clipboardRead']]);
    assert.equal(p.grants.size,0);
    assert.equal(p.reads(),1);
    assert.deepEqual(p.calls,['state','pasteOnly']);
  }
});

test('Paste alone in a popup without focus fills the link without starting playback',async t=>{
  const p=await setup(t,{storage:new Map()});
  p.doc.hasFocus=()=>false;
  p.doc.execCommand=()=>assert.fail('The popup should not read the clipboard');
  await p.doc.getElementById('pasteOnly').onclick();
  assert.deepEqual(p.calls,['state','pasteOnly']);
  assert.equal(p.field.value,'https://x.com/i/status/123456789');
  assert.equal(p.grants.size,0);
  pasteEvent(p,'https://x.com/example/status/555');
  assert.equal(p.field.value,'https://x.com/i/status/555');
});

test('plain Paste restores only the sanitized ID to the next popup after a prompt',async()=>{
  let reads=0,opens=0,releases=0;
  const r=pasteWorker({request:()=>true,remove(){releases++;}},()=>{reads++;return link;},{
    popupOpen:()=>false,openPopup(){opens++;}
  });
  await r.send({type:'pasteOnly'});
  await tick();
  assert.equal(opens,1);
  assert.equal(releases,1);
  assert.equal((await r.send({type:'state'})).pasteId,undefined);
  const first=await r.send({type:'state',opening:true});
  assert.equal(first.pasteId,'123456789');
  assert.doesNotMatch(JSON.stringify(first),/example|s=20/);
  assert.equal((await r.send({type:'state',opening:true})).pasteId,undefined);
  assert.equal(reads,1);
  assert.deepEqual(r.lookups,[]);
});

test('an unclaimed Paste expires when the browser cannot restore the popup',async()=>{
  const r=pasteWorker({request:()=>true,remove(){}},()=>link,{
    popupOpen:()=>false,documentId:'test-popup',openPopup(){throw Error('Unsupported');}
  });
  await r.send({type:'pasteOnly'});
  await tick();
  r.timers.find(timer=>timer.ms===15000).fn();
  assert.equal((await r.send({type:'state',opening:true})).pasteId,undefined);
  assert.deepEqual(r.lookups,[]);
});

test('Auto-fill approval survives a closed popup and never triggers playback',async()=>{
  let reads=0,releases=0;
  const values=new Map();
  const r=pasteWorker({request:()=>true,remove(){releases++;}},()=>{reads++;return link;},{
    popupOpen:()=>false,localStorage:{setItem:(key,value)=>values.set(key,value)}
  });
  const result=await r.send({type:'enableAutoFill'});
  assert.equal(result.autoFill,true);
  assert.equal(releases,0);
  assert.deepEqual([...values],[['readx.clipboardMode','onOpen']]);
  assert.equal(reads,0);
  assert.deepEqual(r.lookups,[]);
});

test('a failed offscreen setup or Auto-fill preference write releases access',async()=>{
  let releases=0;
  const r=pasteWorker({request:()=>true,remove(){releases++;}},()=>link,{
    localStorage:{setItem(){throw Error('unavailable');}}
  });
  assert.match((await r.send({type:'enableAutoFill'})).pasteError,/manually/);
  assert.equal(releases,2);
  assert.deepEqual(r.lookups,[]);
  const failed=pasteWorker({request:()=>true,remove(){releases++;}},()=>link,{createError:true});
  assert.equal((await failed.send({type:'pastePlay'})).mode,'error');
  assert.equal(releases,4); // Both clipboard and scripting for each failed action.
  assert.deepEqual(failed.lookups,[]);
});

test('revoked clipboard access never triggers a permission prompt on open',async t=>{
  const p=await setup(t,{allow:false});
  assert.equal(p.reads(),0);
  assert.deepEqual(p.requests,[]);
  assert.equal(p.field.value,'');
});

test('Stop drops the current post link without looking at the active tab',async t=>{
  const p=await setup(t,{storage:new Map(),state:{controlsOnly:true,mode:'paused',id:'123',position:3,duration:10}});
  p.doc.getElementById('stop').click();
  await tick();
  assert.equal(p.field.value,'');
  assert.deepEqual(p.requests,[]);
  assert.deepEqual(p.queries,[]);
});

test('one subtitle control covers both views and asks for a target only on a playback gesture',async t=>{
  const p=await setup(t,{storage:new Map([['readx.subtitles','true']]),state:{controlsOnly:true,mode:'playing',id:'123',position:3,duration:10,caption:'A phrase'}});
  assert.deepEqual(p.queries,[]);
  assert.deepEqual(p.requests,[]);
  assert.equal(p.doc.getElementById('floatSubtitles'),null);
  const toggle=p.doc.getElementById('subtitles');
  assert.equal(toggle.getAttribute('aria-pressed'),'true');
  assert.equal(p.doc.getElementById('caption').textContent,'A phrase');
  await toggle.onclick();
  assert.equal(p.commands.at(-1).float,undefined);
  assert.equal(p.doc.getElementById('caption').hidden,true);
  await toggle.onclick();
  assert.equal(p.commands.at(-1).float,true);
  assert.equal(p.doc.getElementById('caption').hidden,false);
  assert.deepEqual(p.injections,[]);
});

test('Play captures a single tab for the player and only the player can request the overlay',async t=>{
  const p=await setup(t,{storage:new Map([['readx.subtitles','true']])});
  pasteEvent(p,link);
  p.doc.getElementById('listen').click();
  const cmd=p.commands.at(-1);
  assert.equal(cmd.float,true);
  const r=pasteWorker(p.w.chrome.permissions,()=>link,{...p.w.chrome,localStorage:p.w.localStorage});
  assert.equal((await r.send(cmd)).mode,'loading');
  assert.deepEqual(p.requests,[['scripting']]);
  assert.deepEqual(p.queries,[{active:true,currentWindow:true}]);
  assert.equal(r.commands.at(-1).captionTabId,42);
  const insert={type:'overlay',tabId:42};
  assert.equal(await r.send(insert),undefined);
  assert.equal(await r.send({...insert,tabId:-1},'player.html'),undefined);
  assert.equal(await r.send({type:'speedKeys',tabId:42}),undefined);
  assert.deepEqual(p.injections,[{target:{tabId:42},files:['speed-keys.js']}]);
  assert.equal(await r.send(insert,'player.html'),true);
  assert.deepEqual(p.injections,[{target:{tabId:42},files:['speed-keys.js']},{target:{tabId:42},files:['overlay.js']}]);
  assert.equal(p.queries.length,1);
});

test('no scripting grant or restricted page still allows audio and inline subtitles',async t=>{
  const p=await setup(t,{storage:new Map([['readx.subtitles','true']]),allow:false});
  p.w.chrome.scripting.executeScript=async()=>{throw Error('Restricted page');};
  const r=pasteWorker(p.w.chrome.permissions,()=>link,{...p.w.chrome,localStorage:p.w.localStorage});
  const state=await r.send({type:'play',value:'123456789',float:true});
  assert.equal(state.mode,'loading');
  assert.equal(state.subtitles,true);
  assert.equal(r.commands.at(-1).captionTabId,undefined);
  assert.equal(await r.send({type:'overlay',tabId:42},'player.html'),false);
  assert.equal((await r.send({type:'state'})).mode,'loading');
});

test('with subtitles off, Paste & Play installs only the playback shortcuts',async t=>{
  const p=await setup(t,{storage:new Map([['readx.subtitles','false']])});
  await p.doc.getElementById('listen').onclick();
  assert.deepEqual(p.requests,[['clipboardRead','scripting']]);
  assert.deepEqual(p.queries,[{active:true,currentWindow:true}]);
  assert.deepEqual(p.injections,[{target:{tabId:42},files:['speed-keys.js']}]);
  assert.equal(p.background.commands.at(-1).captionTabId,undefined);
  assert.equal(p.background.lookups.length,1);
});

test('a failed paste preserves scripting already in use for subtitles',async t=>{
  const p=await setup(t,{clipboard:()=>'',storage:new Map([['readx.clipboardMode','manual']])});
  p.grants.add('scripting');
  await p.doc.getElementById('listen').onclick();
  assert.deepEqual(p.removed,[['clipboardRead']]);
  assert.deepEqual([...p.grants],['scripting']);
});

test('automatic playback uses an existing scripting grant without requesting permission again',async t=>{
  for (const scripting of [true,false]) {
    const p=await setup(t,{storage:new Map([['readx.clipboardMode','onOpen'],['readx.subtitles','true']])});
    if (scripting) p.grants.add('scripting');
    const background=pasteWorker(p.w.chrome.permissions,()=>assert.fail('Do not reread the clipboard'),{
      localStorage:p.w.localStorage,tabs:p.w.chrome.tabs,scripting:p.w.chrome.scripting
    });
    const state=await background.send(p.commands[1]);
    assert.equal(state.mode,'loading');
    assert.deepEqual(p.requests,[]);
    assert.deepEqual(background.lookups,['https://x.com/i/status/123456789']);
    assert.equal(background.commands.at(-1).captionTabId,scripting?42:undefined);
  }
});

test('closing, editing or disabling during a delayed clipboard read cancels the automatic lookup',async t=>{
  for (const action of ['close','edit','disable']) {
    const pending=Promise.withResolvers();
    const p=await setup(t,{clipboard:()=>pending.promise});
    assert.equal(p.reads(),1);
    if (action==='close') p.w.dispatchEvent(new p.w.Event('pagehide'));
    if (action==='edit') pasteEvent(p,'https://x.com/other/status/555');
    if (action==='disable') p.doc.getElementById('autoFill').click();
    pending.resolve(link);
    await tick();
    assert.deepEqual(p.calls,['state']);
    assert.equal(p.field.value,action==='edit'?'https://x.com/i/status/555':'');
  }
});

test('Show player never checks a newer clipboard link or changes playback',async t=>{
  for (const mode of ['playing','loading','buffering','paused','ready']) {
    const p=await setup(t,{state:{controlsOnly:true,mode,id:'555',duration:15,position:5}});
    assert.equal(p.reads(),0);
    assert.equal(p.field.value,'https://x.com/i/status/555');
    assert.deepEqual(p.calls,['state']);
  }
});

test('Paste & Play from the menu remains a one-time action before setup',async t=>{
  const storage=new Map();
  const p=await setup(t,{storage});
  await p.doc.getElementById('pastePlay').onclick();
  assert.equal(p.reads(),1);
  assert.equal(p.grants.has('clipboardRead'),false);
  assert.equal(storage.has('readx.clipboardMode'),false);
  assert.deepEqual(p.background.lookups,['https://x.com/i/status/123456789']);
});

test('older toolbar popups replace any current post only for a new, supported post ID',async t=>{
  for (const mode of ['loading','buffering','playing','paused','ready']) {
    const state={mode,id:'555',duration:15,position:5,rate:2};
    for (const data of ['https://x.com/example/status/555/video/1?s=20','notes',link]) {
      const p=await setup(t,{state,clipboard:()=>data});
      assert.equal(p.reads(),1);
      const toggle={playing:'pause',paused:'resume',ready:'resume'}[mode];
      assert.deepEqual(p.calls,data===link?['state','play']:toggle?['state',toggle]:['state']);
      if (data===link) {
        assert.equal(p.commands[1].previousId,'555');
        assert.equal(p.commands[1].speed,1);
        assert.equal(p.commands[1].value,'123456789');
      } else {
        assert.equal(p.field.value,'https://x.com/i/status/555');
        assert.equal(p.doc.querySelector('#speedChoices [aria-pressed=true]').value,'2');
      }
    }
  }
});

test('only an unresponsive X Home tab gets the refresh hint, with no navigation or new grant',async t=>{
  for (const scenario of ['missing','loaded','no-speakers','unrelated']) {
    const probes=[];
    const p=await setup(t,{state:{mode:'idle',controlsOnly:true,homeTabId:scenario==='unrelated'?undefined:42},
      async sendToTab(...args) {
        probes.push(structuredClone(args));
        if (scenario==='missing') throw Error('Receiving end does not exist.');
        if (scenario==='no-speakers') return 'no-speakers';
        return true;
      }});
    const hint=p.doc.getElementById('homeHint');
    assert.equal(hint.hidden,scenario==='loaded' || scenario==='unrelated');
    if (scenario==='no-speakers') assert.match(hint.textContent,/Connected to X Home/);
    if (scenario==='missing') assert.match(hint.textContent,/Refresh X Home/);
    assert.deepEqual(probes,scenario==='unrelated'?[]:[[42,{target:'readx-home'},{frameId:0}]]);
    assert.deepEqual(p.queries,[]);
    assert.deepEqual(p.requests,[]);
    assert.deepEqual(p.injections,[]);
    assert.equal(p.reads(),0);
  }
});
