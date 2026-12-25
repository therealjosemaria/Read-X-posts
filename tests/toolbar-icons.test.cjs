'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {Resvg}=require('@resvg/resvg-js');
const {logoSvg,speedSvg}=require('../scripts/toolbar-icons.cjs');

const mark=require('node:fs').readFileSync(require.resolve('../src/extension/read-x-posts.svg'),'utf8');

// Render the same SVG used in the package, without requiring a previous build.
function render(svg,size) {
  const image=new Resvg(svg,{font:{loadSystemFonts:false},fitTo:{mode:'width',value:size}}).render();
  assert.equal(image.width,size);
  assert.equal(image.height,size);
  const pixels=image.pixels;
  return Array.from({length:size*size},(_,i)=>({
    x:i%size,y:Math.floor(i/size),red:pixels[4*i],green:pixels[4*i+1],light:pixels[4*i+2],alpha:pixels[4*i+3]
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

  test('each speed is centered on its own opaque clock face at '+size+'px',()=>{
    const labels=new Set();
    for (const rate of ['1','1.2','1.5','2']) {
      const artwork=render(speedSvg(rate,size),size);
      assert.ok(artwork.every(p=>p.alpha===255));
      assert.ok(artwork.slice(size*Math.ceil(size*7/16)).every(p=>p.light===0));
      const ink=artwork.filter(p=>p.light>127);
      assert.ok(ink.some(p=>p.red===29 && p.green===155 && p.light===240),
        'the speed should match the blue loading ring');
      assert.ok(ink.every(p=>p.red<p.green && p.green<p.light),'no white or gray speed glyphs');
      const left=Math.min(...ink.map(p=>p.x));
      const right=size-1-Math.max(...ink.map(p=>p.x));
      assert.ok(left>0 && right>0 && Math.abs(left-right)<=Math.ceil(size/12));
      const height=1+Math.max(...ink.map(p=>p.y))-Math.min(...ink.map(p=>p.y));
      assert.ok(height>=size*.33 && height<=size*.41,'speed should be legible and shorter than the clock');
      assert.ok(size-left-right>=size*(rate.includes('.') ? .78 : .55));
      assert.ok(ink.length>=size*size/19);
      labels.add(ink.map(p=>p.y*size+p.x).join(','));
    }
    assert.equal(labels.size,4);
  });
}

test('at 16px the decimal point stays separate from each fractional digit',()=>{
  for (const rate of ['1.2','1.5']) {
    const artwork=render(speedSvg(rate,16),16);
    const row=artwork.slice(6*16,7*16);
    assert.deepEqual(row.slice(2,7).map(p=>p.light),[240,0,240,0,240]);
  }
});
