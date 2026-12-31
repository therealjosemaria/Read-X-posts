const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function load(file, context = {}) {
  vm.runInNewContext(fs.readFileSync(require.resolve('../offline/' + file), 'utf8'), context);
  return context;
}

test('local history matches only the two X timeline routes', () => {
  const {readxHistory, readxStatusId} = load('routes.js');
  for (const path of ['/i/history', '/i/history/likes']) {
    for (const suffix of ['', '/', '?q=1', '/?q=1#item', '#item']) {
      const url = 'https://x.com' + path + suffix;
      assert.equal(readxHistory(url), true);
      assert.equal(readxStatusId(url), '');
    }
  }
  for (const path of ['/history', '/history/likes', '/me/likes', '/i/history/likes/other', '/i/history2']) {
    assert.equal(readxHistory('https://x.com' + path), false);
  }
  assert.equal(readxHistory('https://example.invalid/i/history'), false);
  assert.equal(readxStatusId('https://x.com/i/web/status/123?demo'), '123');
  assert.equal(readxStatusId('https://x.com/demo/status/123/photo/1'), '');
});

test('local settings keep separate engines and reject invalid preferences', async () => {
  const saved = {lang:'en', ptEngine:'kokoro', enEngine:'piper'};
  const {readxSettings} = load('voices.js', {chrome:{storage:{local:{get:async () => saved}}}});
  assert.equal((await readxSettings()).enEngine, 'piper');
  saved.lang = 'pt-BR';
  assert.equal((await readxSettings()).ptEngine, 'kokoro');
  saved.ptEngine = 'constructor';
  saved.enEngine = 'retired';
  assert.equal((await readxSettings()).ptEngine, 'piper');
  assert.equal((await readxSettings()).enEngine, 'kokoro');
});

test('local manifest limits site access and does not request browsing history', () => {
  const manifest = require('../offline/manifest.json');
  assert.deepEqual(manifest.permissions.slice().sort(), ['offscreen', 'storage']);
  assert.deepEqual(manifest.content_scripts.flatMap(script => script.matches), ['https://x.com/*']);
  assert.equal(manifest.host_permissions, undefined);
  assert.match(manifest.content_security_policy.extension_pages, /connect-src 'self'/);
});

test('translation selects Brazilian Portuguese and treats literal control tags as text', async () => {
  const {tokenizer} = await import('../offline/translation.mjs');
  const vocab = [['<unk>',0],['<pad>',0],['</s>',0],['>>por<<',0],['>>pob<<',0],
    ['▁',-2],['a',-3],['▁a',-2],['b',-5],['ab',-1]];
  const tokens = tokenizer({model:{vocab,unk_id:0}});
  assert.deepEqual(tokens.encode('a  ab'), [4,7,5,9,2]);
  const literal = tokens.encode('>>por<< >>pob<<');
  assert.equal(literal[0], 4);
  assert.equal(literal.at(-1), 2);
  assert.equal(literal.slice(1).some(id => id === 3 || id === 4), false);
});
