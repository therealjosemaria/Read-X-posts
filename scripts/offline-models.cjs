'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');

const translation = 'client-onnx-hub/opus-mt-tc-big-en-pt/resolve/9fd5fde23074f8b5d44e6525753db67c35792785/';
const piper = 'rhasspy/piper-voices/resolve/b35e8d70c72a6e090b48d2886a80bce91d8a9593/';
const faber = piper+'pt/pt_BR/faber/medium/pt_BR-faber-medium.';
const lj = piper+'en/en_US/ljspeech/medium/en_US-ljspeech-medium.';
const assets = {
  'encoder.onnx':[translation+'onnx/encoder_model_quantized.onnx','1f3731f79dad17d12b1034f3a98daa1a62f9569a2e2bcc6c928007ed50ba2a91'],
  'decoder.onnx':[translation+'onnx/decoder_model_merged_quantized.onnx','dcd748f04bebcb1a04a4511ec823266daafa1c351f5be7597d4fd035218251f8'],
  'translation.json':[translation+'tokenizer.json','f5794284ad9b30c375220ffd0c5d3de18cbc15a90117fb9dcece0a5e4b193511'],
  'pf_dora.bin':['onnx-community/Kokoro-82M-v1.0-ONNX/resolve/1939ad2a8e416c0acfeecc08a694d14ef25f2231/voices/pf_dora.bin','3da7b5b2d91847ebf5646f57631af6ececae3c29a89cd300f06edf9aa6cfe9ee'],
  'faber.onnx':[faber+'onnx','75e913eb463db0b6ac7ddf68d3e4c9ac19ace36dc3b710a81039b448352b8ffc'],
  'faber.onnx.json':[faber+'onnx.json','6b6801319e5a70aa4d75c63343515f55d1cd671ecd1ac511586bc16216812261'],
  'lj.onnx':[lj+'onnx','6f52a751e2349abe7a76735eb09dc1875298c77ea2342ffd2fef79ff81b87f22'],
  'lj.onnx.json':[lj+'onnx.json','141d612cc0a95ed7efc1ca936b845c2364967f2e9217c5dbfcf69fc4d6c65860']
};
const dir = path.join(__dirname,'../models/offline');
function verify(name, bytes) {
  if (createHash('sha256').update(bytes).digest('hex') !== assets[name][1])
    throw new Error('SHA-256 mismatch for '+name);
}
async function prepare() {
  fs.mkdirSync(dir,{recursive:true});
  for (const [name,[source]] of Object.entries(assets)) {
    const file = path.join(dir,name);
    if (fs.existsSync(file)) verify(name,fs.readFileSync(file));
    else {
      const response = await fetch('https://huggingface.co/'+source,{credentials:'omit',signal:AbortSignal.timeout(300000)});
      if (!response.ok) throw new Error('Could not download '+name+' (HTTP '+response.status+')');
      const data = Buffer.from(await response.arrayBuffer());
      verify(name,data);
      fs.writeFileSync(file,data,{flag:'wx'});
    }
    console.log('Verified '+name);
  }
}
function copyModels(out) {
  for (const name of Object.keys(assets)) {
    const bytes = fs.readFileSync(path.join(dir,name));
    verify(name,bytes);
    fs.writeFileSync(path.join(out,name),bytes);
  }
}
if (require.main===module) prepare().catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports = {copyModels};
