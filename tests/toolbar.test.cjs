'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const extensionWorker=require('./extension-worker.cjs');
const manifest=require('../src/extension/manifest.json');

test('the toolbar always opens the player and needs only offscreen and the existing X script',()=>{
  assert.equal(manifest.action.default_popup,'reader.html');
  assert.deepEqual(manifest.permissions,['offscreen']);
  assert.deepEqual(manifest.optional_permissions || [],[]);
  assert.deepEqual(manifest.host_permissions || [],[]);
  assert.deepEqual(manifest.optional_host_permissions || [],[]);
  assert.deepEqual(manifest.content_scripts,[{
    matches:['https://x.com/*'],js:['feed.js','speed-keys.js','overlay.js']
  }]);
  assert.equal(manifest.background.service_worker,'worker.js');
  assert.equal(manifest.incognito,'not_allowed');
});

test('install, upgrade and popup opens need no setup, tab grant or audio document',async()=>{
  const r=extensionWorker();
  r.install({reason:'install'});
  assert.deepEqual(r.popups,[]);
  r.install({reason:'update',previousVersion:'0.17.2'});
  assert.deepEqual(r.popups,['reader.html']);
  for(const type of ['state','state','resume','pause','subtitles','stop']) {
    assert.equal((await r.send({type,value:true,opening:true})).mode,'idle');
  }
  assert.equal(r.documents.length,0);
  assert.equal(r.lookups.length,0);
});

test('old clipboard preferences and legacy commands cannot select a post',async()=>{
  const reads=[];
  const r=extensionWorker({localStorage:{getItem(key){reads.push(key);return 'onOpen';}}});
  for (const type of ['toolbar','play','enableAutoFill','pasteOnly','pastePlay','cancelPaste','feed','warm','refresh']) {
    assert.equal(await r.send({type,value:'987654321',enableOnOpen:true}),undefined);
  }
  assert.equal(r.documents.length,0);
  assert.deepEqual(reads,[]);
  assert.deepEqual(r.lookups,[]);
});

test('opening controls during a lookup preserves the active post and requested speed',async()=>{
  const r=extensionWorker({tabs:{async sendMessage(){return true;}}});
  await r.send({type:'feed',value:'123456789'},{
    id:'test',tab:{id:7},frameId:0,documentId:'selected',url:'https://x.com/home'
  });
  assert.equal(r.documents.length,1);
  assert.deepEqual([...r.documents[0].reasons].sort(),['AUDIO_PLAYBACK','BLOBS','LOCAL_STORAGE','WORKERS']);
  await r.send({type:'speed',speed:1.2});
  for (let n=0;n<3;n++) {
    const result=await r.send({type:'state',opening:true,source:{tabId:44},value:'987654321',speed:2});
    assert.equal(result.mode,'loading');
    assert.equal(result.id,'123456789');
    assert.equal(result.rate,1.2);
    assert.equal(result.feedSource,undefined);
    assert.deepEqual(r.commands.at(-1),{type:'state'});
  }
  assert.equal(await r.send({type:'speed',speed:1.25}),undefined);
  assert.equal(await r.send({type:'seek',value:Infinity}),undefined);
  assert.deepEqual(r.lookups,['https://x.com/i/status/123456789']);
});

test('only the player can request refreshes and controls on the selected document',async()=>{
  const sent=[];
  const r=extensionWorker({tabs:{async sendMessage(...args){sent.push(structuredClone(args));return true;}}});
  const request={type:'speedKeys',tabId:8,documentId:'home'};
  assert.equal(await r.send(request),undefined);
  assert.equal(await r.send({...request,documentId:undefined},'player.html'),undefined);
  assert.equal(await r.send(request,'player.html'),true);
  assert.deepEqual(sent,[[8,{target:'readx-controls',type:'speedKeys'},{documentId:'home'}]]);
  assert.equal(await r.send({type:'refresh'},'player.html'),true);
  assert.equal(r.documents.length,0);
});
