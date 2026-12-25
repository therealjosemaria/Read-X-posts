const fs = require('node:fs');
const path = require('node:path');
require('./models.cjs').checkModels();
const src = path.join(__dirname, '../src');
const out = path.join(__dirname, '../dist/Read-X-posts');
fs.mkdirSync(out, {recursive:true});
// An unpacked installation can reuse a directory built before 0.15.0.
for (const obsolete of ['phonemizer.js','ESPEAK-COPYING.txt','clipboard.js']) {
  fs.rmSync(path.join(out,obsolete),{force:true});
}
for (const file of ['reader-core.js','post-link.js','extension/reader.css','extension/app.js',
                    'extension/README.md','extension/player.html','extension/manifest.json',
                    'extension/worker.js','extension/cube.js','extension/feed.js','extension/speed-keys.js','extension/overlay.js']) {
  fs.copyFileSync(path.join(src,file), path.join(out,path.basename(file)));
}
// Render the same square mark in the popup, hosted reader and Chrome UI.
const {Resvg}=require('@resvg/resvg-js');
const mark=fs.readFileSync(path.join(src,'extension/read-x-posts.svg'),'utf8').trim();
const html=fs.readFileSync(path.join(src,'extension/reader.html'),'utf8')
  .replace('<!-- Read X posts icon -->',mark);
fs.writeFileSync(path.join(out,'reader.html'),html);
const manifest=JSON.parse(fs.readFileSync(path.join(out,'manifest.json'),'utf8'));
fs.mkdirSync(path.join(out,'icons'),{recursive:true});
const {logoSvg}=require('./toolbar-icons.cjs');
function renderIcon(width) {
  return new Resvg(logoSvg(mark,width),{fitTo:{mode:'width',value:width}}).render().asPng();
}
for (const [size,file] of Object.entries({...manifest.icons,...manifest.action.default_icon})) {
  fs.writeFileSync(path.join(out,file),renderIcon(Number(size)));
}
fs.writeFileSync(path.join(out,'../Read-X-posts-icon.png'),renderIcon(512));

// Remove only the static speed labels left by earlier builds. Speed and
// time now use the same drawing code in the service worker.
for (const rate of ['1','1.2','1.5','2']) {
  for (const size of Object.keys(manifest.action.default_icon)) {
    fs.rmSync(path.join(out,'icons',rate+'x-'+size+'.png'),{force:true});
  }
}
for (const file of ['src/extension/synthesis.js','src/extension/michael.js','src/extension/acceleration.mjs',
  'src/extension/pronunciation.mjs',
  'node_modules/onnxruntime-web/dist/ort.webgpu.bundle.min.mjs',
  'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.mjs',
  'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm',
  'node_modules/onnxruntime-web/dist/ort.wasm.bundle.min.mjs',
  'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs',
  'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm',
  'models/am_michael.bin','models/model_quantized.onnx','models/tokenizer.json']) {
  fs.copyFileSync(path.join(__dirname,'..',file),path.join(out,path.basename(file)));
}
// Keep the popup self-contained. This variable font covers all UI weights.
const inter=path.join(__dirname,'../node_modules/@fontsource-variable/inter');
fs.copyFileSync(path.join(inter,'files/inter-latin-wght-normal.woff2'),path.join(out,'inter-latin.woff2'));
fs.copyFileSync(path.join(inter,'LICENSE'),path.join(out,'Inter-OFL.txt'));
// Keep upstream modules and notices intact. Bundle only the US English runtime.
for (const file of require('./misaki-files.json')) {
  const target=path.join(out,'misaki',file);
  fs.mkdirSync(path.dirname(target),{recursive:true});
  fs.copyFileSync(path.join(__dirname,'../node_modules/misaki-js',file),target);
}
for (const file of ['SOURCES.txt','Apache-2.0.txt','ORT-LICENSE.txt','ORT-NOTICES.txt']) {
  fs.copyFileSync(path.join(src,'../models',file),path.join(out,file));
}

for (const file of ['LICENSE','PRIVACY.md','THIRD_PARTY_NOTICES.md']) {
  fs.copyFileSync(path.join(__dirname,'..',file),path.join(out,file));
}

// The loopback reader shares the extension runtime but has its own click-to-paste action.
const hosted = path.join(out,'../hosted');
fs.mkdirSync(hosted,{recursive:true});
fs.copyFileSync(path.join(src,'hosted.css'),path.join(hosted,'hosted.css'));
fs.copyFileSync(path.join(src,'hosted.js'),path.join(hosted,'hosted.js'));
fs.writeFileSync(path.join(hosted,'index.html'),html
  .replace('</head>', '<link rel="stylesheet" href="hosted.css">\n</head>')
  .replace('<script src="app.js"></script>', ['post-link.js','reader-core.js','michael.js','hosted.js','app.js']
    .map(file=>'<script src="'+file+'"></script>').join('\n')));

// Build the GPU stages and CPU reference from the model already in the ZIP.
require('./kokoro-graphs.cjs').writeGraphs(out).catch(error=>{
  console.error(error);
  process.exitCode=1;
});
