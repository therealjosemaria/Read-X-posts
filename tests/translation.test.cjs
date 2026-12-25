'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const post=require('../src/post-link.js');
const {id}=require('./fixture.cjs');
const link='https://x.com/demo/status/'+id+'?lang=de&token=discard#more';
const url='https://api.fxtwitter.com/2/status/'+id;
const original={id,type:'status',text:'今天的火车晚点了。\n\n请在三号站台等候。',lang:'zh-CN'};
const english='The train is running late today.\n\nPlease wait on platform three.';
const translation={text:english,source_lang:'zh',source_lang_en:'Chinese',target_lang:'en',provider:'grok'};
const translated={...original,translation};
const response=(status,key='status')=>Response.json({code:200,[key]:status});
const load=(signal=new AbortController().signal,detect)=>post.load(link,signal,undefined,detect);
const noTranslation={code:'translation',message:'No English translation available for this post.'};

test('English originals and existing English translations need only one lookup',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',async()=>response({...translated,lang:'en-GB',text:'Original text.'}));
  assert.deepEqual(await load(),{text:'Original text.',lang:'en'});
  fetch.mock.mockImplementation(async()=>response({...translated,translation:{...translation,target_lang:'EN_us'}}));
  assert.deepEqual(await load(),{text:english,lang:'en'});
  assert.deepEqual(fetch.mock.calls.map(c=>c.arguments[0]),[url,url]);
});

test('a foreign post requests English for the same ID and preserves all paragraphs',async t=>{
  const calls=[];
  t.mock.method(globalThis,'fetch',async (path,options)=>{
    calls.push(path);
    assert.deepEqual({...options,signal:undefined},{signal:undefined,credentials:'omit',redirect:'error',
      referrerPolicy:'no-referrer',mode:'cors',cache:'no-store'});
    return response(calls.length===1 ? original : translated);
  });
  assert.deepEqual(await load(),{text:english,lang:'en'});
  assert.deepEqual(calls,[url,url+'?lang=en']);
});

test('the legacy response uses its own English route after the normal fallback',async t=>{
  const paths=[];
  t.mock.method(globalThis,'fetch',async path=>{
    paths.push(path);
    if (paths.length===1) return new Response(null,{status:502});
    return response(paths.length===2 ? original : translated,'tweet');
  });
  assert.equal((await load()).text,english);
  const old=url.replace('/2/','/i/');
  assert.deepEqual(paths,[url,old,old+'/en']);
});

test('an absent or unusable translation never reads names, numbers, a quote or a partial post',async t=>{
  let candidate;
  const fetch=t.mock.method(globalThis,'fetch',async path=>response(path===url?original:candidate));
  for (candidate of [
    original, {...original,quote:translated}, {...translated,id:'98765'},
    ...[{},null,'some text',{...translation,target_lang:'fr'},{text:english},
        {...translation,text:'  '},{...translation,text:'https://t.co/example'},
        {...translation,text:'18 @example 4'}, {...translation,text:original.text},
        {...translation,text:'这是原来的文字。2024 XYZ'}, {...translation,truncated:true},
        {...translation,text:'Incomplete… https://t.co/example'}].map(value=>({...original,translation:value}))
  ]) {
    fetch.mock.resetCalls();
    await assert.rejects(load(),noTranslation);
    assert.equal(fetch.mock.callCount(),2);
  }
});

test('when the label is missing, non-Latin text or local detection can select translation',async t=>{
  let input;
  const calls=[];
  t.mock.method(globalThis,'fetch',async path=>{
    calls.push(path);
    return response(path===url ? input : {...input,translation});
  });
  input={...original,lang:null,text:'@example 今天的火车晚点了。 XYZ 18 https://example.org/path'};
  assert.equal((await load()).text,english);
  input={...original,lang:'und',text:'El tren de hoy se ha retrasado.'};
  assert.equal((await load(undefined,async text=>{assert.equal(text,input.text);return 'es';})).text,english);
  input={...original,lang:'qme',text:'Hello there!'};
  assert.equal((await load(undefined,async()=>'' )).text,input.text);
  assert.deepEqual(calls,[url,url+'?lang=en',url,url+'?lang=en',url]);
});

test('a translated preview cannot replace a full article, and English articles stay complete',async t=>{
  let article={title:'车站',content:{blocks:[{text:'请在这里等候。'}]}};
  const fetch=t.mock.method(globalThis,'fetch',async()=>response({...translated,article}));
  await assert.rejects(load(),noTranslation);
  article={title:'Station',content:{blocks:[{text:'Wait here.'}]}};
  assert.equal((await load(undefined,async()=>'en')).text,'Station\n\nWait here.');
  assert.equal(fetch.mock.callCount(),2);
});

test('rate limiting and temporary translation outages are distinct from missing English',async t=>{
  let failure;
  const fetch=t.mock.method(globalThis,'fetch',async path=>path===url ? response(original) : failure);
  failure=new Response(null,{status:429});
  await assert.rejects(load(),{code:'limit'});
  failure=new Response(null,{status:503});
  await assert.rejects(load(),{code:'translation',message:'Couldn’t check for an English translation. Try again.'});
  assert.equal(fetch.mock.callCount(),4);
});

test('editing the link during detection or translation cancels the request without retrying',async t=>{
  let controller=new AbortController();
  const calls=[];
  t.mock.method(globalThis,'fetch',async (path,{signal})=>{
    calls.push(path);
    if (path===url) return response({...original,lang:null,text:'Le train est en retard.'});
    controller.abort();
    assert.equal(signal.aborted,true);
    return response(translated);
  });
  await assert.rejects(load(controller.signal,()=>{controller.abort();return 'fr';}),{code:'cancel'});
  assert.deepEqual(calls,[url]);
  controller=new AbortController();
  await assert.rejects(load(controller.signal,()=>'fr'),{code:'cancel'});
  assert.deepEqual(calls,[url,url,url+'?lang=en']);
});
