const fs = require('node:fs');
const path = require('node:path');
require('./models.cjs').checkModels();
const src = path.join(__dirname, '../src');
const out = path.join(__dirname, '../dist/ReadX');
fs.mkdirSync(out, {recursive:true});
for (const file of ['reader-core.js','post-link.js','extension/reader.css','extension/app.js',
                    'extension/README.md','extension/player.html','extension/manifest.json',
                    'extension/worker.js','extension/overlay.js','extension/clipboard.js']) {
  fs.copyFileSync(path.join(src,file), path.join(out,path.basename(file)));
}
// Render the same square mark in the popup, hosted reader and Chrome UI.
const {Resvg}=require('@resvg/resvg-js');
const mark=fs.readFileSync(path.join(src,'extension/readx.svg'),'utf8').trim();
const html=fs.readFileSync(path.join(src,'extension/reader.html'),'utf8')
  .replace('<!-- ReadX icon -->',mark);
fs.writeFileSync(path.join(out,'reader.html'),html);
const manifest=JSON.parse(fs.readFileSync(path.join(out,'manifest.json'),'utf8'));
fs.mkdirSync(path.join(out,'icons'),{recursive:true});
function renderIcon(width) {
  // At 16px each black bar is one pixel wide. Align the four mirrored
  // pairs with pixel centers, leaving the middle bar on the symmetry axis.
  // The store expects 16 transparent pixels on each side of the square artwork.
  const svg=width===128 ? mark.replace('<rect', '<g transform="translate(16 16) scale(.75)"><rect')
    .replace('</svg>', '</g></svg>') : width===16 ? mark.replace(/M(32|48|80|96) /g,(_,x)=>
    'M'+(Number(x)+(Number(x)<64 ? -4 : 4))+' ') : mark;
  return new Resvg(svg,{fitTo:{mode:'width',value:width}}).render().asPng();
}
for (const [size,file] of Object.entries({...manifest.icons,...manifest.action.default_icon})) {
  fs.writeFileSync(path.join(out,file),renderIcon(Number(size)));
}
fs.writeFileSync(path.join(out,'../ReadX-icon.png'),renderIcon(512));
for (const file of ['src/extension/synthesis.js','src/extension/michael.js','src/extension/acceleration.mjs',
  'node_modules/onnxruntime-web/dist/ort.webgpu.bundle.min.mjs',
  'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.mjs',
  'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm',
  'node_modules/onnxruntime-web/dist/ort.wasm.bundle.min.mjs',
  'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs',
  'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm',
  'node_modules/phonemizer/dist/phonemizer.js',
  'models/am_michael.bin','models/model_quantized.onnx','models/tokenizer.json']) {
  fs.copyFileSync(path.join(__dirname,'..',file),path.join(out,path.basename(file)));
}
for (const file of ['SOURCES.txt','ORT-LICENSE.txt','ORT-NOTICES.txt','ESPEAK-COPYING.txt']) {
  fs.copyFileSync(path.join(src,'../models',file),path.join(out,file));
}
fs.copyFileSync(path.join(src,'../node_modules/phonemizer/LICENSE'),path.join(out,'Apache-2.0.txt'));

for (const file of ['LICENSE','PRIVACY.md','THIRD_PARTY_NOTICES.md']) {
  fs.copyFileSync(path.join(__dirname,'..',file),path.join(out,file));
}

// The loopback reader shares the extension runtime but has its own click-to-paste action.
const hosted = path.join(out,'../hosted');
fs.mkdirSync(hosted,{recursive:true});
fs.copyFileSync(path.join(src,'hosted.css'),path.join(hosted,'hosted.css'));
fs.writeFileSync(path.join(hosted,'index.html'),html
  .replace('</head>', '<link rel="stylesheet" href="hosted.css">\n</head>')
  .replace('<script src="clipboard.js"></script>', '<script src="reader-core.js"></script><script src="michael.js"></script>'));

// Build the GPU stages and CPU reference from the model already in the ZIP.
require('./kokoro-graphs.cjs').writeGraphs(out).catch(error=>{
  console.error(error);
  process.exitCode=1;
});
