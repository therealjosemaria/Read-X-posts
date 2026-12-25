'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {getEventListeners}=require('node:events');
const {JSDOM}=require('jsdom');
const script=fs.readFileSync(require.resolve('../src/extension/speed-keys.js'),'utf8');

function page(top=true) {
  const ports=[],sent=[];
  const document={designMode:'off'};
  const window=new EventTarget();
  window.top=top ? window : {};
  const runtime={id:'test',connect({name}){
    assert.equal(name,'readx-speed');
    const port={
      onMessage:{addListener(fn){port.receive=fn;}},
      onDisconnect:{addListener(fn){port.drop=fn;}},
      postMessage(action){sent.push(action);},
      disconnect(){port.closed=true;}
    };
    ports.push(port);
    return port;
  }};
  const readxControls={};
  const context=vm.createContext({window,document,chrome:{runtime},AbortController,readxControls});
  vm.runInContext(script,context);
  assert.equal(ports.length,0);
  function inject(){readxControls.speedKeys();return ports.at(-1);}
  const listeners=()=>getEventListeners(window,'keydown');
  // A synthetic DOM event cannot be trusted. Exercise the actual registered
  // handler directly, including the trusted-event guard.
  function press(key,options={}) {
    const event={key,shiftKey:true,isTrusted:true,getModifierState:()=>false,
      composedPath:()=>[document,window],preventDefault(){this.prevented=true;},
      stopImmediatePropagation(){this.stopped=true;},...options};
    for (const listener of listeners()) listener(event);
    assert.equal(event.stopped,event.prevented);
    return !!event.prevented;
  }
  return {document,window,runtime,inject,press,listeners,sent,port:inject()};
}

test('only the acknowledged top-frame port handles speed steps, even after duplicate injection',()=>{
  assert.equal(page(false).port,undefined);
  const r=page();
  r.port.receive('other');
  assert.equal(r.listeners().length,0);
  const duplicate=r.inject();
  r.port.receive('enable');
  duplicate.drop();
  r.port.receive('enable');
  assert.equal(r.listeners().length,1);
  assert.ok(r.press('>'));
  assert.ok(r.press('<'));
  assert.ok(r.press('.',{code:'Period'}));
  assert.ok(r.press(',',{code:'Comma'}));
  assert.deepEqual(r.sent,[1,-1,1,-1]);
});

test('plain C sends one subtitle toggle on the authorized page, even during preparation',()=>{
  const r=page();
  const press=key=>r.press(key,{shiftKey:false});
  assert.equal(press('c'),false);
  r.port.receive('enable');
  assert.equal(press('c'),true);
  r.port.receive('seekable');
  assert.equal(press('C'),true);
  assert.equal(r.press('C',{shiftKey:true}),false);
  r.port.drop();
  assert.equal(press('c'),false);
  assert.deepEqual(r.sent,['toggleSubtitles','toggleSubtitles']);
});

test('only a seekable track captures unmodified left and right arrows, independently of speed',()=>{
  const r=page();
  const arrow=key=>r.press(key,{shiftKey:false});
  r.port.receive('seekable');
  assert.equal(r.listeners().length,0);
  r.port.receive('enable');
  assert.equal(arrow('ArrowLeft'),false);
  assert.equal(arrow('ArrowRight'),false);
  assert.ok(r.press('>'));
  r.port.receive('seekable');
  assert.ok(arrow('ArrowLeft'));
  assert.ok(arrow('ArrowRight'));
  assert.ok(r.press('<'));
  r.port.drop();
  assert.equal(arrow('ArrowRight'),false);
  const next=r.inject();
  next.receive('enable');
  assert.equal(arrow('ArrowLeft'),false);
  next.receive('seekable');
  assert.ok(arrow('ArrowLeft'));
  assert.deepEqual(r.sent,[1,'backward','forward',-1,'backward']);
});

test('Space toggles a prepared track once and leaves focused controls and media alone',t=>{
  const r=page();
  const space=(...nodes)=>r.press(' ',{shiftKey:false,composedPath:()=>[...nodes,r.document,r.window]});
  r.port.receive('enable');
  assert.equal(space(),false);
  r.port.receive('seekable');
  assert.equal(space(),true);
  assert.equal(r.press(' '),false); // Shift+Space still scrolls.
  const dom=new JSDOM('<button data-readx-listen="playing"><span></span></button><button></button>'+
    '<a href="/"></a><video controls></video><div role="slider"></div><div role="button"></div>');
  t.after(()=>dom.window.close());
  const {body}=dom.window.document;
  for (const control of body.children) assert.equal(space(control),false);
  const speaker=body.firstElementChild;
  assert.equal(space(speaker.firstElementChild,speaker),false);
  assert.equal(r.press('ArrowRight',{shiftKey:false,composedPath:()=>[speaker]}),true);
  assert.equal(r.press('ArrowLeft',{shiftKey:false,composedPath:()=>[body.querySelector('video')]}),false);
  r.port.drop();
  assert.equal(space(),false);
  assert.deepEqual(r.sent,['togglePlayback','forward']);
});

test('other keys, modified shortcuts, composition, repeats and synthetic events pass through',()=>{
  const r=page();
  r.port.receive('enable');
  r.port.receive('seekable');
  for (const key of ['F8','ArrowUp','ArrowDown','a','Process','Dead','?']) {
    for (const shiftKey of [true,false]) assert.equal(r.press(key,{shiftKey}),false);
  }
  assert.equal(r.press('>',{shiftKey:false}),false);
  for (const key of ['ArrowLeft','ArrowRight']) assert.equal(r.press(key,{shiftKey:true}),false);
  for (const options of [{ctrlKey:true},{metaKey:true},{altKey:true},
    {getModifierState:key=>key==='AltGraph'},{isTrusted:false},{defaultPrevented:true},
    {isComposing:true},{keyCode:229},{repeat:true}]) {
    assert.equal(r.press('>',options),false);
    for (const key of ['ArrowLeft','ArrowRight','c',' ']) assert.equal(r.press(key,{shiftKey:false,...options}),false);
  }
  assert.equal(r.press('.',{code:'NumpadDecimal'}),false);
  assert.equal(r.press('?',{code:'Comma'}),false);
  assert.deepEqual(r.sent,[]);
});

test('playback shortcuts leave typing alone throughout the composed path and in design mode',t=>{
  const r=page();
  r.port.receive('enable');
  r.port.receive('seekable');
  const dom=new JSDOM('<input><textarea></textarea><select></select><div contenteditable></div>'+
    '<div role="textbox"></div><div role="SEARCHBOX"></div><div role="combobox"></div>');
  t.after(()=>dom.window.close());
  const {body}=dom.window.document;
  for (const field of [...body.children,{isContentEditable:true}]) {
    const composedPath=()=>[{},field,body,r.document,r.window];
    assert.equal(r.press('<',{composedPath}),false);
    assert.equal(r.press('ArrowLeft',{shiftKey:false,composedPath}),false);
    assert.equal(r.press('c',{shiftKey:false,composedPath}),false);
    assert.equal(r.press(' ',{shiftKey:false,composedPath}),false);
  }
  r.document.designMode='on';
  assert.equal(r.press('>'),false);
  assert.equal(r.press('ArrowRight',{shiftKey:false}),false);
  assert.equal(r.press('c',{shiftKey:false}),false);
  assert.deepEqual(r.sent,[]);
});

test('disconnect, navigation and extension reload retire the listener without swallowing page shortcuts',()=>{
  for (const end of ['disconnect','navigation','reload','broken port']) {
    const r=page();
    r.port.receive('enable');
    if (end==='disconnect') r.port.drop();
    if (end==='navigation') {
      r.window.dispatchEvent(new Event('pagehide'));
      assert.equal(r.port.closed,true);
    }
    if (end==='reload') delete r.runtime.id;
    if (end==='broken port') r.port.postMessage=()=>{throw Error('Disconnected');};
    assert.equal(r.press('>'),false);
    r.port.receive('enable');
    assert.equal(r.listeners().length,0);
    assert.deepEqual(r.sent,[]);
  }
});
