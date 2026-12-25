'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {Resvg}=require('@resvg/resvg-js');
const {logoSvg}=require('../scripts/toolbar-icons.cjs');

const mark=require('node:fs').readFileSync(require.resolve('../src/extension/read-x-posts.svg'),'utf8');

// Render the same SVG used in the package, without requiring a previous build.
function render(svg,size) {
  const image=new Resvg(svg,{font:{loadSystemFonts:false},fitTo:{mode:'width',value:size}}).render();
  assert.equal(image.width,size);
  assert.equal(image.height,size);
  const pixels=image.pixels;
  return Array.from({length:size*size},(_,i)=>({
    x:i%size,y:Math.floor(i/size),light:pixels[4*i],alpha:pixels[4*i+3]
  }));
}

for (const size of [16,24,32,48]) {
  test('idle uses the full original square at '+size+'px',()=>{
    const logo=render(logoSvg(mark,size),size);
    assert.ok(logo.every(p=>p.alpha===255));
    const middle=logo.slice(size*size/2,size*size/2+size);
    // The center bar straddles two pixels on a 1x screen.
    assert.ok(middle[size/2].light<=128);
    assert.ok(middle.slice(0,size/2).some(p=>p.light===255));
    assert.ok(middle.slice(size/2).some(p=>p.light===255));
    assert.equal(middle[0].light+middle[size-1].light,0);
    assert.ok(logo.filter(p=>p.light===255).length>size*size/6);
  });
}
