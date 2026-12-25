const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');
const source=fs.readFileSync(require.resolve('../src/extension/overlay.js'),'utf8');

test('closing a stale subtitle or leaving its tab removes the overlay after an extension reload',t=>{
  const dom=new JSDOM('',{url:'https://x.com/home',runScripts:'outside-only'});
  const w=dom.window;
  t.after(()=>w.close());
  const errors=[];
  w.addEventListener('error',event=>errors.push(event.message));
  const invalid=()=>{throw Error('Extension context invalidated.');};
  let show,button;
  const attach=w.Element.prototype.attachShadow;
  w.Element.prototype.attachShadow=function(options) {
    const root=attach.call(this,options);
    button=()=>root.querySelector('button');
    return root;
  };
  w.chrome={runtime:{connect:()=>({
    onMessage:{addListener(fn){show=fn;}},
    onDisconnect:{addListener(){}},
    disconnect:invalid,postMessage:invalid
  })}};
  w.readxControls={};
  w.eval(source);
  for (const dismiss of [true,false]) {
    w.readxControls.overlay();
    show('Sample caption');
    assert.ok(button().isConnected);
    if (dismiss) {
      button().onclick({isTrusted:true});
      assert.ok(!button().isConnected);
    }
    w.dispatchEvent(new w.Event('pagehide'));
    assert.ok(!button().isConnected);
    assert.deepEqual(errors,[]);
  }
});
