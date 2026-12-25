'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const pasteWorker=require('./paste-worker.cjs');
const home={id:'test',tab:{id:8},frameId:0,documentId:'home',url:'https://x.com/home?timeline=1'};
const other={...home,tab:{id:9},documentId:'other'};
const click={type:'feed',value:'1234567890123456789'};
const next={type:'feed',value:'987654321'};

function setup(options={}) {
  const messages=[],prompts=[];
  let reads=0;
  const worker=pasteWorker({
    async request(info){prompts.push(info);return false;}
  },()=>{reads++;return '';},{
    chromeVersion:144,
    tabs:{async sendMessage(tabId,message,options) {
      messages.push(structuredClone({tabId,message,options}));
      return true;
    }},
    ...options
  });
  return {...worker,messages,reads:()=>reads,prompts,
    statuses:()=>messages.filter(m=>m.message.target==='readx-feed')};
}

test('the Home bridge accepts only top-frame X documents with a bounded decimal ID',async()=>{
  const r=setup();
  for (const sender of [{...home,id:'someone-else'},{...home,frameId:1},{...home,documentId:undefined},
    {...home,tab:undefined},...['https://x.com.evil.invalid/home','https://x.com@evil.invalid/home',
      'http://x.com/home','https://example.com/home'].map(url=>({...home,url}))]) {
    assert.equal(await r.send(click,sender),undefined);
    assert.equal(await r.send({type:'warm'},sender),undefined);
  }
  for (const value of [null,'','00','1','-89','123?tracking','123/4','18446744073709551616',123,['123']]) {
    assert.equal(await r.send({type:'feed',value},home),undefined);
  }
  for (const type of ['state','play','pasteOnly','pastePlay','toolbar','subtitles','overlay','stop']) {
    assert.equal(await r.send({type,value:'123'},home),undefined);
  }
  assert.equal(await r.send(click),undefined);
  assert.equal(r.documents.length,0);
  assert.equal(r.reads(),0);
  assert.deepEqual(r.prompts,[]);
});

test('a Home button works after X changes routes in the original document',async()=>{
  const r=setup();
  const sender={...home,url:'https://x.com/notifications'};
  assert.equal((await r.send(click,sender)).mode,'loading');
  assert.deepEqual(r.lookups,['https://x.com/i/status/'+click.value]);
});

test('warming passes no page data, and a click sends only its ID and Chrome-issued destination',async()=>{
  const r=setup();
  r.install({reason:'install'});
  await r.send({type:'warm',value:'private'},home);
  assert.equal(r.documents.length,1);
  assert.deepEqual(r.commands,[{type:'warm'}]);
  assert.deepEqual(r.lookups,[]);
  const result=await r.send({...click,speed:2,source:{tabId:42},speedTabId:42,captionTabId:42,extra:'private'},home);
  assert.deepEqual(structuredClone(result),{mode:'loading'});
  assert.deepEqual(r.commands.find(m=>m.type==='feed'),{...click,source:{tabId:8,documentId:'home'},speedTabId:8,captionTabId:8});
  assert.deepEqual(r.messages.find(m=>m.message.target==='readx-controls'),
    {tabId:8,message:{target:'readx-controls',type:'speedKeys'},options:{documentId:'home'}});
  assert.deepEqual(r.statuses(),[{tabId:8,message:{target:'readx-feed',mode:'loading',id:click.value},options:{documentId:'home'}}]);
  assert.equal((await r.send({type:'state'})).feedSource,undefined);
  await r.send(click,home);
  assert.equal(r.statuses().length,1);
  assert.deepEqual(r.lookups,['https://x.com/i/status/'+click.value]);
  assert.equal(r.documents.length,1);
  assert.equal(r.reads(),0);
  assert.deepEqual(r.prompts,[]);
  assert.equal(r.flags.firstToolbarClick,'install');
});

test('switching feeds clears the old speaker and Stop targets only the current document',async()=>{
  const r=setup();
  await r.send(click,home);
  await r.send(next,other);
  await r.send({type:'stop'});
  assert.deepEqual(r.statuses().map(({tabId,options,message})=>[tabId,options.documentId,message.id,message.mode]),[
    [8,'home',click.value,'loading'],[8,'home',click.value,'idle'],
    [9,'other',next.value,'loading'],[9,'other',next.value,'idle']
  ]);
  assert.deepEqual(r.lookups,[click,next].map(c=>'https://x.com/i/status/'+c.value));
});

test('manual playback removes the old feed indicator without sending the new link to the page',async()=>{
  const r=setup();
  await r.send(click,home);
  await r.send({...next,type:'play'});
  assert.deepEqual(r.statuses().map(m=>m.message.mode),['loading','idle']);
  assert.ok(!JSON.stringify(r.messages).includes(next.value));
});

test('a failed warmup is silent and a failed click reports only an error mode',async()=>{
  const r=setup({createError:true});
  await r.send({type:'warm'},home);
  assert.ok(!r.badges.includes('!'));
  assert.deepEqual(structuredClone(await r.send(click,home)),{mode:'error'});
  assert.equal(r.reads(),0);
});
