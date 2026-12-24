'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const post=require('../src/post-link.js');
const link='https://x.com/account/status/12345?tracking=private#data';

test('normal lookup sends only the post ID with no credentials, redirects, cache or referrer',async t=>{
  const calls=[];
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    calls.push({url,options});
    return Response.json({code:200,status:{id:'12345',text:'Hello!',author:{name:'Author',id:'555'},likes:3}});
  });
  assert.deepEqual(await post.load(link,new AbortController().signal),{text:'Hello!',lang:''});
  assert.equal(calls.length,1);
  const [{url,options}]=calls;
  assert.equal(url,'https://api.fxtwitter.com/2/status/12345');
  assert.deepEqual({...options,signal:undefined},{signal:undefined,credentials:'omit',redirect:'error',
    referrerPolicy:'no-referrer',mode:'cors',cache:'no-store'});
});

test('invalid links and definitive post errors do not cause extra requests',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:404}));
  const load=value=>post.load(value,new AbortController().signal);
  await assert.rejects(load('unrelated notes'),{code:'link'});
  assert.equal(fetch.mock.callCount(),0);
  await assert.rejects(load(link),{code:'unavailable'});
  assert.equal(fetch.mock.callCount(),1);
});

test('a recoverable service failure can only retry the same ID on the other allowed path',async t=>{
  const urls=[];
  t.mock.method(globalThis,'fetch',async url=>{
    urls.push(url);
    if (urls.length===1) return new Response(null,{status:503});
    return Response.json({code:200,tweet:{id:'12345',text:'hello'}});
  });
  assert.equal((await post.load(link,new AbortController().signal)).text,'hello');
  assert.deepEqual(urls,['https://api.fxtwitter.com/2/status/12345','https://api.fxtwitter.com/i/status/12345']);
});
