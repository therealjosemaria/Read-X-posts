'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const pasteWorker=require('./paste-worker.cjs');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const tab={id:7,windowId:21,url:'https://private.invalid',title:'Unrelated'};
const first='https://x.com/handle/status/123456789?s=private';
const second='https://x.com/other/status/999999999/video/1?t=private';

function setup({mode='onOpen',granted=true,autoplay=true,subtitles=false,version=144,failOpen=false,allow=true}={}) {
  let text=first,reads=0;
  const opened=[],prefs=new Map([['readx.clipboardMode',mode],['readx.autoplay',String(autoplay)],
    ['readx.subtitles',String(subtitles)]]);
  const grants=new Set(),requests=[],scripts=[];
  if (granted) grants.add('clipboardRead');
  if (subtitles || granted) grants.add('scripting');
  const worker=pasteWorker({
    getAll(callback){callback({permissions:[...grants]});},
    async remove({permissions}){for (const p of permissions) grants.delete(p);},
    async contains({permissions}){return permissions.every(p=>grants.has(p));},
    async request({permissions}){
      requests.push([...permissions]);
      if (allow===false || (permissions.includes('clipboardRead') && !await allow)) return false;
      for (const permission of permissions) grants.add(permission);
      return true;
    }
  },()=>{reads++;return text;},{
    chromeVersion:version,
    scripting:{async executeScript(options){scripts.push(structuredClone(options));}},
    localStorage:{getItem:key=>prefs.get(key),setItem:(key,value)=>prefs.set(key,value)},
    async openPopup({windowId}) {
      opened.push(windowId);
      if (failOpen) throw Error('No focused window');
    }
  });
  return {...worker,opened,grants,requests,prefs,scripts,reads:()=>reads,
    async click(value){text=value;worker.toolbarClick(tab);await tick();},
    async controls(){worker.menuClick({menuItemId:'show-player'},tab);await tick();}};
}

test('the Show player menu is confined to the extension icon and never reads the clipboard',async()=>{
  const r=setup();
  r.install({reason:'install'});
  assert.deepEqual(r.menus,[{id:'show-player',title:'▶\uFE0E\u2002Show player',contexts:['action']}]);
  await r.controls();
  assert.deepEqual(r.opened,[21]);
  assert.deepEqual(r.popups,['','reader.html','']);
  assert.equal((await r.send({type:'state',opening:true})).controlsOnly,true);
  assert.equal(r.reads(),0);
  assert.deepEqual(r.requests,[]);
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
  assert.doesNotMatch(JSON.stringify(r.commands),/private|Unrelated|handle|fragment/);
  assert.equal(r.scripts.length,2);
  for (const options of r.scripts) assert.deepEqual(options,{target:{tabId:7},files:['speed-keys.js']});
});

test('first click waits for one native permission, then loads without opening a popup',async()=>{
  const allow=Promise.withResolvers();
  const r=setup({mode:null,granted:false,allow:allow.promise});
  r.install({reason:'install'});
  await r.startup();
  await r.click(first);
  await r.click(first);
  assert.deepEqual(r.requests,[['clipboardRead','scripting']]);
  assert.equal(r.reads(),0);
  assert.equal(r.documents.length,0);
  allow.resolve(true);
  await tick();
  assert.equal(r.reads(),1);
  assert.deepEqual(r.lookups,['https://x.com/i/status/123456789']);
  assert.equal(r.prefs.get('readx.clipboardMode'),'onOpen');
  assert.deepEqual(r.flags,{});
  assert.deepEqual(r.opened,[]);
  assert.deepEqual(r.scripts,[{target:{tabId:7},files:['speed-keys.js']}]);
});

test('first click with no copied link or denied access never opens a surprise player',async()=>{
  for (const allow of [false,true]) {
    const r=setup({mode:null,granted:false,allow});
    r.install({reason:'install'});
    await r.click('personal notes');
    assert.deepEqual(r.opened,[]);
    assert.equal(r.reads(),allow?1:0);
    assert.deepEqual(r.lookups,[]);
    assert.deepEqual(r.flags,{});
    await r.click(first);
    assert.equal(r.requests.filter(p=>p.includes('clipboardRead')).length,1);
    assert.equal(r.requests.length,1);
    assert.equal(r.grants.has('scripting'),allow);
    assert.equal(r.lookups.length,allow?1:0);
    assert.deepEqual(r.opened,allow?[]:[21]);
  }
});

test('a delayed first approval cannot replace a later manual selection or undo Stop',async()=>{
  for (const stop of [false,true]) {
    const allow=Promise.withResolvers();
    const r=setup({mode:null,granted:false,allow:allow.promise});
    r.install({reason:'install'});
    await r.click(first);
    await r.send({type:'play',value:'11111',fromClipboard:false,autoplay:true});
    if (stop) await r.send({type:'stop'});
    allow.resolve(true);
    await tick();
    assert.deepEqual(r.lookups,['https://x.com/i/status/11111']);
    assert.equal(r.reads(),0);
    assert.equal(r.grants.has('clipboardRead'),false);
    assert.equal((await r.send({type:'state'})).mode,stop?'idle':'loading');
  }
});

test('an upgrade offers speed keys once and never prompts again after revocation',async()=>{
  const r=setup();
  r.grants.delete('scripting');
  r.install({reason:'update',previousVersion:'0.16.7'});
  await r.click(first);
  assert.deepEqual(r.requests,[['scripting']]);
  assert.equal(r.scripts.length,1);
  r.grants.delete('scripting');
  await r.click(second);
  assert.equal(r.requests.length,1);
  assert.equal(r.scripts.length,1);
  assert.equal(r.lookups.length,2);
});

test('upgrades, a legacy grant, manual mode and revoked permission respect earlier choices',async()=>{
  for (const option of [{granted:false},{mode:'manual'},{mode:'auto'},{mode:null}]) {
    const r=setup(option);
    r.install({reason:'update'});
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
  const blocked=setup({allow:false});
  blocked.grants.delete('scripting');
  blocked.install({reason:'update',previousVersion:'0.16.7'});
  await blocked.click(second);
  assert.equal(blocked.lookups.length,1);
  assert.equal(blocked.commands.at(-1).captionTabId,undefined);
  assert.equal(blocked.scripts.length,0);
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

test('Show player forwards the Home tab ID once without querying other tabs or reading the clipboard',async()=>{
  const r=setup();
  const opening={type:'state',opening:true};
  for (const path of ['/','/?ref=test','/home','/home/','/home?tab=following','/home#test']) {
    r.menuClick({menuItemId:'show-player'},{...tab,url:'https://x.com'+path});
    const first=await r.send(opening);
    assert.equal(first.homeTabId,tab.id);
    assert.equal((await r.send(opening)).homeTabId,undefined);
    assert.ok(!JSON.stringify(first).includes('https://'));
  }
  for (const url of ['https://x.com/messages','https://x.com/home/extra','https://x.com.example.com/home',
    'https://example.com/home','http://x.com/home',undefined]) {
    r.menuClick({menuItemId:'show-player'},{...tab,url});
    assert.equal((await r.send(opening)).homeTabId,undefined);
  }
  r.menuClick({menuItemId:'show-player'},{...tab,url:'https://x.com/home'});
  r.timers.at(-1).fn();
  assert.equal((await r.send(opening)).homeTabId,undefined);
  assert.equal(r.reads(),0);
  assert.equal(r.documents.length,0);
  assert.deepEqual(r.requests,[]);
});
