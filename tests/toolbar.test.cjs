'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const pasteWorker=require('./paste-worker.cjs');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const tab={id:7,windowId:21,url:'https://private.invalid',title:'Unrelated'};
const first='https://x.com/handle/status/123456789?s=private';
const second='https://x.com/other/status/999999999/video/1?t=private';

function setup({mode='onOpen',granted=true,autoplay=true,subtitles=false,version=144,failOpen=false}={}) {
  let text=first,reads=0;
  const opened=[],prefs=new Map([['readx.clipboardMode',mode],['readx.autoplay',String(autoplay)],
    ['readx.subtitles',String(subtitles)]]);
  const grants=new Set();
  if (granted) grants.add('clipboardRead');
  if (subtitles) grants.add('scripting');
  const worker=pasteWorker({
    async contains({permissions}){return permissions.every(p=>grants.has(p));},
    async request(){assert.fail('A toolbar click must never request new permissions');}
  },()=>{reads++;return text;},{
    chromeVersion:version,
    localStorage:{getItem:key=>prefs.get(key)},
    async openPopup({windowId}) {
      opened.push(windowId);
      if (failOpen) throw Error('No focused window');
    }
  });
  return {...worker,opened,grants,reads:()=>reads,
    async click(value){text=value;worker.toolbarClick(tab);await tick();},
    async controls(){worker.menuClick({menuItemId:'show-player'},tab);await tick();}};
}

test('the Show player menu is confined to the extension icon and never reads the clipboard',async()=>{
  const r=setup();
  r.install();
  assert.deepEqual(r.menus,[{id:'show-player',title:'▶\uFE0E\u2002Show player',contexts:['action']}]);
  await r.controls();
  assert.deepEqual(r.opened,[21]);
  assert.deepEqual(r.popups,['','reader.html','']);
  assert.equal((await r.send({type:'state',opening:true})).controlsOnly,true);
  assert.equal(r.reads(),0);
  assert.equal(r.documents.length,0);
  assert.equal(await r.send({type:'toolbar'}),undefined);
  assert.equal(r.reads(),0);
  await r.startup();
  assert.deepEqual(r.popups,['','reader.html','','']);
  assert.equal(r.menus.length,1);
  assert.equal(r.reads(),0);
});

test('one click silently plays only new IDs and never passes the page or raw link to the player',async()=>{
  const r=setup();
  await r.click(first);
  await r.click('https://mobile.twitter.com/another/status/123456789/photo/2#fragment');
  await r.click('unrelated notes');
  await r.controls();
  assert.equal(r.reads(),3);
  assert.equal(r.lookups.length,1);
  assert.equal((await r.send({type:'state'})).id,'123456789');
  await r.click(second);
  assert.deepEqual(r.lookups,['https://x.com/i/status/123456789','https://x.com/i/status/999999999']);
  assert.deepEqual(r.opened,[21]);
  assert.equal(r.reads(),4);
  assert.equal(r.documents.length,1);
  const current=await r.send({type:'state'});
  assert.equal(current.mode,'loading');
  assert.equal(current.id,'999999999');
  assert.equal(current.rate,1);
  assert.equal(current.autoplay,true);
  assert.equal(current.subtitles,false);
  assert.doesNotMatch(JSON.stringify(r.commands),/private|Unrelated|handle|fragment|captionTabId/);
});

test('first use, a legacy grant, manual mode and revoked permission open controls without a paste',async()=>{
  for (const option of [{granted:false},{mode:'manual'},{mode:'auto'},{mode:null}]) {
    const r=setup(option);
    await r.click(first);
    assert.equal(r.reads(),0);
    assert.deepEqual(r.lookups,[]);
    assert.deepEqual(r.opened,[21]);
    assert.equal(r.popups.at(-1),'');
  }
});

test('a saved opt-out of automatic playback still prepares the new link and shows Play',async()=>{
  const r=setup({autoplay:false,subtitles:true});
  await r.click(first);
  assert.deepEqual(r.opened,[21]);
  assert.equal(r.commands.at(-1).captionTabId,7);
  const state=await r.send({type:'state'});
  assert.equal(state.autoplay,false);
  assert.equal(state.subtitles,true);
  r.grants.delete('scripting');
  await r.click(second);
  assert.equal(r.lookups.length,2);
  assert.equal(r.commands.at(-1).captionTabId,undefined);
});

test('a failed popup open leaves the toolbar ready for the next link',async()=>{
  const r=setup({failOpen:true});
  await r.controls();
  assert.equal(r.popups.at(-1),'');
  await r.click(first);
  assert.equal(r.lookups.length,1);
  assert.equal(r.reads(),1);
});

test('older Chrome retains a native popup and does not register an unavailable menu action',async()=>{
  for (const version of [116,126]) {
    const r=setup({version});
    assert.equal(r.toolbarClick,undefined);
    assert.equal(r.menuClick,undefined);
    assert.deepEqual(r.popups,[]);
    assert.equal((await r.send({type:'state',opening:true})).controlsOnly,false);
  }
});
