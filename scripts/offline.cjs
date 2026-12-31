const fs=require('node:fs');
const path=require('node:path');
const {Resvg}=require('@resvg/resvg-js');
const {logoSvg}=require('./toolbar-icons.cjs');
const out=path.resolve(__dirname,'../dist/Read-X-offline');
fs.mkdirSync(path.join(out,'icons'),{recursive:true});
for (const name of ['inference.mjs','translation.mjs','routes.js','voices.js','capture.js','manifest.json','worker.js','popup.js','popup.css','audio.html','audio.js']) {
  fs.copyFileSync(path.resolve(__dirname,'../offline',name),path.join(out,name));
}
const src=path.resolve(__dirname,'../src/extension');
fs.copyFileSync(path.join(src,'feed.js'),path.join(out,'feed.js'));
const mark=fs.readFileSync(path.join(src,'read-x-posts.svg'),'utf8').trim();
const manifest=require('../offline/manifest.json');
for (const [size,file] of Object.entries({...manifest.icons,...manifest.action.default_icon})) {
  fs.writeFileSync(path.join(out,file),new Resvg(logoSvg(mark,size),{fitTo:{mode:'width',value:+size}}).render().asPng());
}

for(const file of ['speed-keys.js','overlay.js','reader.css']) fs.copyFileSync(path.join(src,file),path.join(out,file));
const html=fs.readFileSync(path.join(__dirname,'../offline/popup.html'),'utf8').replace('<!-- Read X posts icon -->',mark);
fs.writeFileSync(path.join(out,'popup.html'),html);
for(const [file,target] of [['files/inter-latin-wght-normal.woff2','inter-latin.woff2'],['LICENSE','Inter-OFL.txt']]){
  fs.copyFileSync(path.join(__dirname,'../node_modules/@fontsource-variable/inter',file),path.join(out,target));
}

fs.copyFileSync(path.join(src,'app.js'),path.join(out,'app.js'));

require('./models.cjs').checkModels();
require('./offline-models.cjs').copyModels(out);
const root=path.resolve(__dirname,'..');
function copy(base,files) {
  for(const name of files) fs.copyFileSync(path.join(root,base,name),path.join(out,name));
}
copy('models',['model_quantized.onnx','am_michael.bin','tokenizer.json','Apache-2.0.txt','ORT-NOTICES.txt','ORT-LICENSE.txt']);
copy('node_modules/onnxruntime-web/dist',['ort.wasm.bundle.min.mjs','ort-wasm-simd-threaded.wasm','ort-wasm-simd-threaded.mjs']);
const phonemes=path.join(root,'offline/node_modules/espeak-phonemizer');
for(const name of ['dist','LICENSE','THIRD_PARTY_NOTICES.md','BUILDING.md']) {
  fs.cpSync(path.join(phonemes,name),path.join(out,'espeak',name),{
    recursive:true,filter:file=>path.basename(file)!=='ru.data'
  });
}
copy('.',['THIRD_PARTY_NOTICES.md','LICENSE','OFFLINE.md']);
console.log(out);
