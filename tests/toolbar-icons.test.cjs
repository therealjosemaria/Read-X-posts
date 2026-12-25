'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {Resvg}=require('@resvg/resvg-js');
const {activeMark,speedSvg}=require('../scripts/toolbar-icons.cjs');

// Render the same SVG used in the package, without requiring a previous build.
function render(svg,size) {
  const image=new Resvg(svg,{font:{loadSystemFonts:false}}).render();
  assert.equal(image.width,size);
  assert.equal(image.height,size);
  const pixels=image.pixels;
  return Array.from({length:size*size},(_,i)=>({
    x:i%size,y:Math.floor(i/size),light:pixels[4*i],alpha:pixels[4*i+3]
  }));
}

for (const size of [16,24,32,48]) {
  test('the active logo has a crisp square and distinct sound bars at '+size+'px',()=>{
    const logo=render(activeMark(size),size);
    const inset=Math.min(...logo.filter(p=>p.alpha).map(p=>p.x));
    assert.ok(inset>0 && inset<size/4);
    for (const {x,y,alpha,light} of logo) {
      const margin=Math.min(x,y,size-1-x,size-1-y);
      assert.equal(alpha,margin<inset?0:255);
      if (margin===inset) assert.equal(light,0);
    }
    // Each arm has black bars between white pixels. Ignore antialiasing
    // along diagonal edges and check the vertical strokes directly.
    for (const bottom of [false,true]) {
      for (const right of [false,true]) {
        const rows=Array.from({length:size},()=>'');
        for (const {x,y,light} of logo) {
          if ((y>=size/2)===bottom && (x>=size/2)===right) {
            rows[y]+=light===0?'B':light===255?'W':'.';
          }
        }
        assert.ok(rows.filter(row=>/WB+W/.test(row)).length>=2);
      }
    }
    const middle=logo.slice(size*size/2,size*size/2+size);
    assert.equal(middle[size/2].light,0);
    assert.ok(middle.slice(0,size/2).some(p=>p.light===255));
    assert.ok(middle.slice(size/2).some(p=>p.light===255));
    // Only the center bar crosses the horizontal axis. Joining either
    // adjacent pair would make the waveform look like three long stripes.
    const center=middle.map(p=>p.light===0?'B':'W').join('');
    assert.match(center,/^B+W+B+W+B+$/);
  });

  test('speed tabs overhang the logo and stay legible at '+size+'px',()=>{
    const logo=render(activeMark(size),size);
    const labels=new Set();
    for (const rate of ['1','1.2','1.5','2']) {
      const artwork=render(speedSvg(rate,size),size);
      // Compare the composited icon with the bare logo. The center and
      // lower arm must be unchanged, including at fractional speeds.
      const tab=artwork.filter((p,i)=>p.alpha!==logo[i].alpha || p.light!==logo[i].light);
      // Exclude the faint antialiasing fringe outside the logo's square
      // from its overlap measurement, but compare every pixel on the mark.
      const overlap=tab.filter(p=>logo[p.y*size+p.x].alpha===255);
      for (const axis of ['x','y']) {
        assert.ok(tab.some(p=>p[axis]===0 && p.alpha>127));
      }
      const right=Math.max(...tab.map(p=>p.x)),bottom=Math.max(...overlap.map(p=>p.y));
      assert.ok(right<size-1 && bottom<Math.ceil(size*7/16));
      // Ignore antialiasing at rounded corners. The solid interior needs
      // to be opaque even where the tab extends beyond the black square.
      const inside=artwork.filter(p=>p.x>=size/8 && p.x<=right-size/8 && p.y>0 && p.y<bottom);
      assert.ok(inside.every(p=>p.alpha===255));
      assert.ok(inside.some(p=>p.light===0) && inside.some(p=>p.light===255));
      labels.add(inside.map(p=>p.light).join(','));
    }
    assert.equal(labels.size,4);
  });
}

test('at 16px the decimal point stays separate from each fractional digit',()=>{
  for (const rate of ['1.2','1.5']) {
    const artwork=render(speedSvg(rate,16),16);
    const row=artwork.slice(5*16,6*16);
    assert.deepEqual(row.slice(1,5).map(p=>p.light),[0,255,0,255]);
  }
});
