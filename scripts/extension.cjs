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
function logoSvg(width) {
  // At 16px each black bar is one pixel wide. Align the four mirrored
  // pairs with pixel centers, leaving the middle bar on the symmetry axis.
  // The store expects 16 transparent pixels on each side of the square artwork.
  return width===128 ? mark.replace('<rect', '<g transform="translate(16 16) scale(.75)"><rect')
    .replace('</svg>', '</g></svg>') : width===16 ? mark.replace(/M(32|48|80|96) /g,(_,x)=>
    'M'+(Number(x)+(Number(x)<64 ? -4 : 4))+' ') : mark;
}
function renderIcon(width) {
  return new Resvg(logoSvg(width),{fitTo:{mode:'width',value:width}}).render().asPng();
}
for (const [size,file] of Object.entries({...manifest.icons,...manifest.action.default_icon})) {
  fs.writeFileSync(path.join(out,file),renderIcon(Number(size)));
}
fs.writeFileSync(path.join(out,'../Read-X-posts-icon.png'),renderIcon(512));

// Speed is a small overlay on the full-size mark. Snap strokes to whole
// pixels at 1x so even the decimal point survives at toolbar size.
const digits={
  '1':['01','11','01','01','01'],
  '2':['111','001','111','100','111'],
  '5':['111','100','111','001','111'],
  'x':['000','000','101','010','101']
};
function pixelLabel(rate) {
  let d='';
  function letter(ch,x) {
    digits[ch].forEach((row,y)=>{
      for (let i=0;i<row.length;i++) if (row[i]==='1') d+='M'+(x+i)+' '+(y+1)+'h1v1h-1z';
    });
  }
  if (rate.includes('.')) {
    // A narrow leading 1 and lowered decimal point keep 1.2x and 1.5x distinct.
    d='M0 1h1v5H0zM1 6h1v1H1z';
    letter(rate[2],2);
    letter('x',6);
  } else {
    letter(rate,rate==='1'?1:0);
    letter('x',4);
  }
  return '<path fill="white" d="'+d+'"/>';
}

// Use the extra pixels on Retina and scaled displays for smooth numerals.
// Each glyph is a stroke in the same 16-unit grid as the bitmap alphabet.
function vectorLabel(rate) {
  const decimal=rate.includes('.');
  const two='M0 2.45C0 .8 2.4 .75 2.4 2.32Q2.4 3 .9 4.45L0 5.55H2.45';
  const five='M2.3 1.35H.3L.1 3.35C3.4 1.85 3 7.1 0 5.18';
  const one='M.6 2.05 1.45 1.35V5.6';
  const times='M0 2.65 2 5.55M2 2.65 0 5.55';
  const digit=(x,d)=>'<path transform="translate('+x+' 0)" d="'+d+'"/>';
  const value=decimal ? digit(-.05,one)+'<circle cx="2.52" cy="5.48" r=".46" fill="white" stroke="none"/>'+
    digit(3.55,rate[2]==='2'?two:five) : digit(1,rate==='1'?one:two);
  return '<g fill="none" stroke="white" stroke-width=".88" stroke-linejoin="round" stroke-linecap="round">'+
    value+digit(decimal?6.95:4.8,times)+'</g>';
}

function speedIcon(rate,size) {
  const width=rate.includes('.') ? 10 : 8;
  const label='<g transform="scale(8)"><rect width="'+width+'" height="7" fill="black" opacity=".8"/>'+
    (size===16?pixelLabel(rate):vectorLabel(rate))+'</g>';
  return logoSvg(size).replace('</svg>',label+'</svg>');
}
for (const rate of ['1','1.2','1.5','2']) {
  for (const size of Object.keys(manifest.action.default_icon)) {
    const icon=new Resvg(speedIcon(rate,Number(size)),{fitTo:{mode:'width',value:Number(size)}});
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
