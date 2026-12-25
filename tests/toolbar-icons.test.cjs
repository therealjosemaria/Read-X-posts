'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {Resvg}=require('@resvg/resvg-js');
const {speedSvg}=require('../scripts/toolbar-icons.cjs');
const mark=fs.readFileSync(require.resolve('../src/extension/read-x-posts.svg'),'utf8').trim();

// Render the same SVG used in the package, without requiring a previous build.
function render(svg,size) {
  const image=new Resvg(svg,{fitTo:{mode:'width',value:size},font:{loadSystemFonts:false}}).render();
  assert.equal(image.width,size);
  assert.equal(image.height,size);
  const pixels=image.pixels;
  return Array.from({length:size*size},(_,i)=>({
    x:i%size,y:Math.floor(i/size),light:pixels[4*i],alpha:pixels[4*i+3]
  }));
}

for (const size of [16,24,32,48]) {
  test('speed tabs overhang the logo and stay legible at '+size+'px',()=>{
    const labels=new Set();
    for (const rate of ['1','1.2','1.5','2']) {
      const artwork=render(speedSvg(mark,rate,size),size);
      // Make the original mark transparent to isolate the label and see which
      // pixels of the actual logo are still visible underneath and beside it.
      const label=render(speedSvg(mark.replace(/#000|#fff/g,'none'),rate,size),size);
      const tab=label.filter(p=>p.alpha>127);
      const logo=artwork.filter((p,i)=>p.alpha>127 && label[i].alpha<128);
      assert.ok(tab.length && logo.length);
      for (const axis of ['x','y']) {
        assert.ok(Math.min(...tab.map(p=>p[axis]))<Math.min(...logo.map(p=>p[axis])));
      }
      // The opposite arms have visible white detail even when a fractional
      // rate takes up more of the top row. Allow for antialiasing at 1x.
      for (const left of [true,false]) {
        const arm=logo.filter(p=>(p.x<size/2)===left && (p.y<size/2)!==left);
        assert.ok(arm.some(p=>p.light<40) && arm.some(p=>p.light>128));
      }
      const right=Math.max(...tab.map(p=>p.x)),bottom=Math.max(...tab.map(p=>p.y));
      const inside=tab.filter(p=>p.x>0 && p.x<right && p.y>0 && p.y<bottom);
      assert.ok(inside.some(p=>p.light<40) && inside.some(p=>p.light>210));
      labels.add(inside.map(p=>p.light).join(','));
    }
    assert.equal(labels.size,4);
  });
}
