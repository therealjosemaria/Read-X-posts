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
      postMessage(step){sent.push(step);},
      disconnect(){port.closed=true;}
    };
    ports.push(port);
    return port;
  }};
  const context=vm.createContext({window,document,chrome:{runtime},AbortController});
  function inject(){vm.runInContext(script,context);return ports.at(-1);}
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

test('other keys, modified shortcuts, composition, repeats and synthetic events pass through',()=>{
  const r=page();
  r.port.receive('enable');
  for (const key of [' ','F8','ArrowRight','a','Process','Dead','?']) {
    for (const shiftKey of [true,false]) assert.equal(r.press(key,{shiftKey}),false);
  }
  for (const options of [{shiftKey:false},{ctrlKey:true},{metaKey:true},{altKey:true},
    {getModifierState:key=>key==='AltGraph'},{isTrusted:false},{defaultPrevented:true},
    {isComposing:true},{keyCode:229},{repeat:true}]) assert.equal(r.press('>',options),false);
  assert.equal(r.press('.',{code:'NumpadDecimal'}),false);
  assert.equal(r.press('?',{code:'Comma'}),false);
  assert.deepEqual(r.sent,[]);
});

test('speed changes leave typing alone throughout the composed path and in design mode',t=>{
  const r=page();
  r.port.receive('enable');
  const dom=new JSDOM('<input><textarea></textarea><select></select><div contenteditable></div>'+
    '<div role="textbox"></div><div role="SEARCHBOX"></div><div role="combobox"></div>');
  t.after(()=>dom.window.close());
  const {body}=dom.window.document;
  for (const field of [...body.children,{isContentEditable:true}]) {
    assert.equal(r.press('<',{composedPath:()=>[{},field,body,r.document,r.window]}),false);
  }
  r.document.designMode='on';
  assert.equal(r.press('>'),false);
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
