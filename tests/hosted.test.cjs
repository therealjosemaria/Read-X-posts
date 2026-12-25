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
  w.eval(src('../hosted.js'));
  w.eval(src('app.js'));
  return {w,calls};
}
test('hosted Help keeps shortcuts available without the X page speaker guide',async t=>{
  const {w,calls}=reader(t,async()=>'https://x.com/example/status/123456');
  const help=w.document.getElementById('help'),panel=w.document.getElementById('shortcuts');
  const hint=panel.querySelector('#homeHint');
  help.focus();
  assert.equal(panel.hidden,false);
  assert.equal(hint.hidden,true);
  assert.equal(help.getAttribute('aria-describedby'),'shortcutList');
  assert.equal(panel.querySelector('#shortcutList').closest('[hidden]'),null);
  assert.deepEqual(calls.map(c=>c.type),['state']);
  await w.lookup.onclick();
  assert.equal(hint.hidden,true);
  assert.deepEqual(calls.map(c=>c.type),['state','play']);
});
test('hosted Paste reads only on request, strips tracking and waits for Play',async t=>{
  let reads=0;
  const {w,calls}=reader(t,async()=>{reads++;return 'https://x.com/example/status/123456?s=secret';});
  w.dispatchEvent(new w.Event('focus'));
  assert.equal(reads,0);
  w.pasteOptions.click();
  await w.pasteOnly.onclick();
  assert.equal(reads,1);
  assert.equal(w.link.value,'https://x.com/i/status/123456');
  assert.equal(w.lookup.textContent,'Play');
  assert.deepEqual(calls.map(c=>c.type),['state']);
});
test('hosted clipboard failure leaves manual entry available',async t=>{
  const {w,calls}=reader(t,async()=>{throw Error('denied');});
  await w.lookup.onclick();
  assert.match(w.document.getElementById('status').textContent,/Paste/);
  assert.equal(w.link.value,'');
  assert.deepEqual(calls.map(c=>c.type),['state']);
});
test('pending hosted Paste & Play cannot overwrite newer input or start audio',async t=>{
  const {w,calls}=reader(t,async()=>'https://x.com/example/status/123456');
  const read=w.lookup.onclick();
  w.link.value='https://x.com/example/status/7890';
  w.link.dispatchEvent(new w.Event('input',{bubbles:true}));
  await read;
  assert.equal(w.link.value,'https://x.com/example/status/7890');
  assert.deepEqual(calls.map(c=>c.type),['state']);
});
test('empty hosted field offers one-click Paste & Play',async t=>{
  const {w,calls}=reader(t,async()=>'https://x.com/example/status/123456?s=secret');
  assert.equal(w.lookup.textContent,'Paste & Play');
  await w.lookup.onclick();
  assert.equal(w.link.value,'https://x.com/i/status/123456');
  assert.deepEqual(calls.map(c=>c.type),['state','play']);
  assert.equal(calls.at(-1).value,'123456');
  assert.equal(w.pasteOptions.hidden,true);
});

test('native hosted paste drops tracking details and Enter submits the selected rate and playback choice',async t=>{
  let reads=0;
  const {w,calls}=reader(t,async()=>{reads++;});
  const paste=new w.Event('paste',{bubbles:true,cancelable:true});
  Object.defineProperty(paste,'clipboardData',{value:{getData:()=> 'https://x.com/example/status/123456?s=private'}});
  assert.equal(w.link.dispatchEvent(paste),false);
  assert.equal(w.link.value,'https://x.com/i/status/123456');
  w.autoplay.click();
  w.document.querySelector('#speedChoices [value="1.2"]').click();
  w.link.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
  assert.equal(reads,0);
  assert.deepEqual(calls.map(c=>c.type),['state','speed','play']);
  assert.deepEqual({...calls.at(-1)},{type:'play',value:'123456',speed:1.2,autoplay:false});
  assert.doesNotMatch(JSON.stringify(calls),/private|example/);
});
