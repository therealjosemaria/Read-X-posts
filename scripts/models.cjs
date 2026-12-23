'use strict';
// Development only. The installed extension never contacts the model host.
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const revision = '1939ad2a8e416c0acfeecc08a694d14ef25f2231';
const base = 'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/' + revision + '/';
const files = {
  'onnx/model_quantized.onnx': 'fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478',
  'voices/am_michael.bin': '1d1f21dd8da39c30705cd4c75d039d265e9bc4a2a93ed09bc9e1b1225eb95ba1',
  'tokenizer.json': '77a02c8e164413299b4b4c403b14f8e0e1c1b727db4d46a09d6327b861060a34'
};
const local = file => path.join(__dirname, '../models', path.basename(file));
function verify(file, data) {
  if (createHash('sha256').update(data).digest('hex') !== files[file]) {
    throw new Error('SHA-256 mismatch for ' + file + '. Check the file before replacing it.');
  }
}
function checkModels() {
  for (const file of Object.keys(files)) {
    if (!fs.existsSync(local(file))) throw new Error('Missing ' + file + '. Run npm run models first.');
    verify(file, fs.readFileSync(local(file)));
  }
}
async function prepare() {
  for (const file of Object.keys(files)) {
    const target = local(file);
    if (fs.existsSync(target)) {
      verify(file, fs.readFileSync(target));
    } else {
      const response = await fetch(base + file, {credentials:'omit', signal:AbortSignal.timeout(300000)});
      if (!response.ok) throw new Error('Download failed for ' + file + ' (HTTP ' + response.status + ')');
      const data = Buffer.from(await response.arrayBuffer());
      verify(file, data);
      fs.writeFileSync(target, data, {flag:'wx'});
    }
    console.log('Verified ' + file);
  }
}
if (require.main === module) prepare().catch(e => {console.error(e.message); process.exitCode = 1;});
module.exports = {checkModels};
