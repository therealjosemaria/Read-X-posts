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
                    'extension/worker.js','extension/feed.js','extension/speed-keys.js','extension/overlay.js']) {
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
fs.writeFileSync(path.join(out,'../Read-X-posts-icon.png'),renderIcon(512));

// Chrome overlays the lower part of the 16px icon with the countdown.
// Align the speed to whole pixels, with no dependence on installed fonts.
const glyphs={
  '1':['01','11','01','01','01'],
  '2':['111','001','111','100','111'],
  '5':['111','100','111','001','111'],
  '.':['0','0','0','0','1'],
  'x':['000','000','101','010','101']
};
for (const rate of ['1','1.2','1.5','2']) {
  const letters=Array.from(rate+'x',ch=>glyphs[ch]);
  const width=letters.reduce((n,letter)=>n+letter[0].length+1,-1);
  let left=Math.floor((16-width)/2), d='';
  for (const letter of letters) {
    letter.forEach((line,y)=>Array.from(line).forEach((pixel,x)=>{
      if (pixel==='1') d+='M'+(left+x)+' '+(y+1)+'h1v1h-1z';
    }));
    left+=letter[0].length+1;
  }
  const speedMark=mark.replace('</svg>','<g transform="scale(8)"><rect width="16" height="7" fill="black"/>'+
    '<path fill="white" d="'+d+'"/></g></svg>');
  for (const size of Object.keys(manifest.action.default_icon)) {
    const icon=new Resvg(speedMark,{fitTo:{mode:'width',value:Number(size)}});
    fs.writeFileSync(path.join(out,'icons',rate+'x-'+size+'.png'),icon.render().asPng());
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
