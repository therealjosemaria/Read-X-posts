const test=require('node:test');
const assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const fs=require('node:fs');
const src=file=>fs.readFileSync(require.resolve('../src/extension/'+file),'utf8');

function reader(t,readText) {
  const dom=new JSDOM(src('reader.html'),{url:'http://127.0.0.1:8765/',runScripts:'outside-only'});
  const w=dom.window;
  t.after(()=>w.close());
  const calls=[];
  w.PostLink=require('../src/post-link.js');
  w.navigator.clipboard={readText};
  w.readxPlayer=command=>{
    calls.push(command);
    return command.type==='play'?{mode:'loading',id:command.value}:{mode:'idle'};
  };
  w.eval(src('app.js'));
  return {w,calls};
}
test('hosted Paste reads only on request, strips tracking and waits for Play',async t=>{
  let reads=0;
  const {w,calls}=reader(t,async()=>{reads++;return 'https://x.com/example/status/123456?s=secret';});
  w.dispatchEvent(new w.Event('focus'));
  assert.equal(reads,0);
  w.pasteOptions.click();
  await w.pasteOnly.onclick();
  assert.equal(reads,1);
  assert.equal(w.link.value,'https://x.com/i/status/123456');
  assert.equal(w.listen.textContent,'Play');
  assert.deepEqual(calls.map(c=>c.type),['state']);
});
test('hosted clipboard failure leaves manual entry available',async t=>{
  const {w,calls}=reader(t,async()=>{throw Error('denied');});
  await w.listen.onclick();
  assert.match(w.document.getElementById('status').textContent,/Paste/);
  assert.equal(w.link.value,'');
  assert.deepEqual(calls.map(c=>c.type),['state']);
});
test('pending hosted Paste & Play cannot overwrite newer input or start audio',async t=>{
  const {w,calls}=reader(t,async()=>'https://x.com/example/status/123456');
  const read=w.listen.onclick();
  w.link.value='https://x.com/example/status/7890';
  w.link.dispatchEvent(new w.Event('input',{bubbles:true}));
  await read;
  assert.equal(w.link.value,'https://x.com/example/status/7890');
  assert.deepEqual(calls.map(c=>c.type),['state']);
});
test('empty hosted field offers one-click Paste & Play',async t=>{
  const {w,calls}=reader(t,async()=>'https://x.com/example/status/123456?s=secret');
  assert.equal(w.listen.textContent,'Paste & Play');
  await w.listen.onclick();
  assert.equal(w.link.value,'https://x.com/i/status/123456');
  assert.deepEqual(calls.map(c=>c.type),['state','play']);
  assert.equal(calls.at(-1).value,'123456');
  assert.equal(w.pasteOptions.hidden,true);
});
