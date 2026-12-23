'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const files=require('../scripts/misaki-files.json');
const lock=require('../package-lock.json');
const {vocab}=require('../models/tokenizer.json').model;
const pronunciation=import('../src/extension/pronunciation.mjs');
const upstream=path.join(__dirname,'../node_modules/misaki-js');

test('the English runtime has a pinned license and the release includes its notices',()=>{
  const pkg=lock.packages['node_modules/misaki-js'];
  assert.equal(pkg.version,'0.2.0');
  assert.equal(pkg.license,'Apache-2.0');
  assert.equal(pkg.dependencies,undefined);
  assert.ok(!Object.keys(lock.packages).some(name=>/\/(phonemizer|espeak[^/]*)$/i.test(name)));
  for (const name of ['LICENSE','NOTICE','THIRD_PARTY_NOTICES.md','licenses/spacy.txt']) {
    assert.ok(files.includes(name));
    assert.ok(fs.statSync(path.join(upstream,name)).size);
  }
  assert.equal(fs.readFileSync(path.join(upstream,'LICENSE'),'utf8'),
    fs.readFileSync(path.join(__dirname,'../models/Apache-2.0.txt'),'utf8'));
  const worker=fs.readFileSync(path.join(__dirname,'../src/extension/synthesis.js'),'utf8');
  assert.doesNotMatch(worker,/phonemizer\.js|espeak|https?:\/\//i);
  assert.match(worker,/fromUrl\(new URL\('\.\/misaki\/data\/',import\.meta\.url\)\)/);
});

test('the browser loader uses only bundled US files and reuses them for subsequent passages',async()=>{
  const {speechBatches}=await pronunciation;
  const {fromUrl}=await import('misaki-js');
  const root='chrome-extension://test/misaki/data/';
  const requested=[];
  const load=fromUrl(root,{fetch:async url=>{
    assert.ok(url.href.startsWith(root));
    const name='data/'+url.href.slice(root.length);
    assert.ok(files.includes(name),name);
    requested.push(name);
    return new Response(fs.readFileSync(path.join(upstream,name)));
  }});
  const phonemize=await load('us');
  assert.equal(await load('us'),phonemize);
  assert.deepEqual(requested.sort(),files.filter(name=>name.startsWith('data/')).sort());
  assert.equal(requested.length,6);
  const model={phonemize,vocab};
  const tokens=text=>speechBatches([text],model).batches.flatMap(b=>b.tokens);
  const sentence='The wind was strong, so we had to wind the rope.';
  const phones=phonemize(sentence);
  assert.match(phones,/wˈɪnd.*,.*wˈInd.*\./);
  assert.deepEqual(tokens(sentence),Array.from(phones,ch=>vocab[ch]));
  assert.deepEqual(tokens('Ten tweets, 20 followers.'),tokens('Ten tweets, twenty followers.'));
  assert.deepEqual(tokens('Speed: 1.25×.'),tokens('Speed: 1.25 times.'));
  assert.deepEqual(tokens('Hi! 🚀'),tokens('Hi!'));
  assert.throws(()=>tokens('🚀 !!!'),/No speech tokens/);
  const passages=['🚀',sentence,'Michael will meet Sarah at 9:30 AM.','Two tickets cost $20.'];
  const result=speechBatches(passages,model);
  assert.deepEqual(result.batches.map(b=>b.passageEnd),[1,2,3]);
  assert.deepEqual(speechBatches(passages,model),result);
});

test('long pronunciations preserve all tokens, model limits and caption boundaries',async()=>{
  const {speechBatches}=await pronunciation;
  const long='həlˈO '.repeat(100)+'wˈɜɹld.';
  const {batches,total}=speechBatches([long,'nˈɛkst.'],{phonemize:s=>s,vocab});
  assert.deepEqual(batches.map(b=>b.passageEnd),[null,0,1]);
  assert.ok(batches.every(b=>b.tokens.length>0 && b.tokens.length<=510));
  assert.equal(batches[0].tokens.at(-1),vocab[' ']);
  const ids=batches.flatMap(b=>b.tokens);
  assert.equal(ids.length,total);
  assert.deepEqual(ids,Array.from(long+'nˈɛkst.',ch=>vocab[ch]));
});
