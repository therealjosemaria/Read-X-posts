'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const core=require('../src/reader-core.js');
const post=require('../src/post-link.js');
const {current,legacy,text,id}=require('./fixture.cjs');

test('large decimal identifiers stay exact and share parameters are discarded',()=>{
  for (const link of [
    'https://twitter.com/i/web/status/'+id+'?a=example&s=20',
    'https://mobile.x.com/name/status/'+id+'/photo/1#test',
    'x.com/i/status/'+id, '<https://x.com/name/status/'+id+'>'
  ]) assert.equal(post.id(link),id);
  for (const link of ['https://x.com@invalid.example/x/status/123','https://x.com/name/status/18446744073709551616',
    'http://x.com/i/status/12','https://x.com/name/status/123/other','https://t.co/abc','free text']) {
    assert.equal(post.id(link),null);
  }
});
test('both response formats and the requested post identifier are validated',()=>{
  for(const data of [current,legacy]) assert.equal(post.parse(data,id).text,text);
  assert.throws(()=>post.parse(current,'36'),{code:'unavailable'});
  assert.throws(()=>post.parse({code:429},id),{code:'limit'});
});
test('article blocks win over a preview and an existing title is spoken once',()=>{
  const parse=blocks=>post.parse({code:200,status:{id,text:'Preview',article:{title:'Title',content:{blocks}}}},id).text;
  assert.equal(parse([{text:'Title'},{type:'atomic'},{text:'Last'}]),'Title\n\nLast');
  assert.equal(parse([{text:'First'},{text:'Last'}]),'Title\n\nFirst\n\nLast');
  assert.throws(()=>parse([]),{code:'incomplete'});
  assert.throws(()=>parse([{text:'a'},{}]),{code:'incomplete'});
});
test('empty posts and detectable truncation are rejected',()=>{
  const parse=props=>post.parse({code:200,status:{id,...props}},id);
  assert.throws(()=>parse({text:'https://t.co/abc'}),{code:'empty'});
  assert.throws(()=>parse({text:'Some words… https://t.co/abc'}),{code:'incomplete'});
  assert.throws(()=>parse({text:'Some words',truncated:true}),{code:'incomplete'});
});
test('long and multilingual posts retain the final words and combined characters',()=>{
  const samples=['¿Qué hay de nuevo? Café. '.repeat(1050)+'Final.', 'a\u0301'.repeat(1000), '文字'.repeat(240)];
  for(const value of samples){
    const parts=core.chunks(value,'es');
    assert.equal(parts.join(''),value);
    assert.ok(parts.every(s=>s.length<=240&&!s.startsWith('\u0301')));
    const plan=core.plan(value,'es');
    assert.equal(plan.parts.at(-1).endWord,plan.words.length);
    assert.ok(plan.words.every(({part,offset})=>offset<plan.parts[part].text.length));
  }
});
test('Automatic matches English, Spanish and other available languages',()=>{
  const voices=['en-US','es-ES','en-AU','es-MX','de-DE'].map(lang=>({lang}));
  assert.equal(core.best(voices,'es').lang,'es-MX');
  assert.equal(core.best(voices,'en').lang,'en-AU');
  assert.equal(core.best(voices,'de').lang,'de-DE');
});
