const fs=require('node:fs');
const path=require('node:path');
const {Resvg}=require('@resvg/resvg-js');
const {logoSvg}=require('./toolbar-icons.cjs');
const out=path.resolve(__dirname,'../dist/Leitor-local');
fs.mkdirSync(path.join(out,'icons'),{recursive:true});
for (const name of ['routes.js','voices.js','capture.js','manifest.json','worker.js','popup.js','popup.css','audio.html','audio.js']) {
  fs.copyFileSync(path.resolve(__dirname,'../offline',name),path.join(out,name));
}
const src=path.resolve(__dirname,'../src/extension');
fs.copyFileSync(path.join(src,'feed.js'),path.join(out,'feed.js'));
const mark=fs.readFileSync(path.join(src,'read-x-posts.svg'),'utf8').trim();
const manifest=require('../offline/manifest.json');
for (const [size,file] of Object.entries({...manifest.icons,...manifest.action.default_icon})) {
  fs.writeFileSync(path.join(out,file),new Resvg(logoSvg(mark,size),{fitTo:{mode:'width',value:+size}}).render().asPng());
}
console.log(out);

for(const file of ['speed-keys.js','overlay.js','reader.css']) fs.copyFileSync(path.join(src,file),path.join(out,file));
const html=fs.readFileSync(path.join(__dirname,'../offline/popup.html'),'utf8').replace('<!-- Read X posts icon -->',mark);
fs.writeFileSync(path.join(out,'popup.html'),html);
for(const [file,target] of [['files/inter-latin-wght-normal.woff2','inter-latin.woff2'],['LICENSE','Inter-OFL.txt']]){
  fs.copyFileSync(path.join(__dirname,'../node_modules/@fontsource-variable/inter',file),path.join(out,target));
}

fs.copyFileSync(path.join(src,'app.js'),path.join(out,'app.js'));
