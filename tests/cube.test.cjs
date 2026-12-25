'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const test=require('node:test');
const vm=require('node:vm');
const sizes=Object.keys(require('../src/extension/manifest.json').action.default_icon).map(Number);
const directions=['left','right','up','down'];

class ImageData {
  constructor(width,height) {
    this.width=width;
    this.height=height;
    this.data=new Uint8ClampedArray(width*height*4);
  }
}
const source=fs.readFileSync(require.resolve('../src/extension/cube.js'),'utf8');
const {turn}=vm.runInNewContext(source+'\nToolbarCube',{ImageData});

// Red identifies the outgoing face. Green and blue mark the right and
// bottom halves of each texture, so any mirrored digits are detectable.
function texture(red) {
  return Object.fromEntries(sizes.map(n=>{
    const image=new ImageData(n,n);
    for (let y=0;y<n;y++) for (let x=0;x<n;x++) {
      image.data.set([red,x>=n/2?255:0,y>=n/2?255:0,255],4*(y*n+x));
    }
    return [n,image];
  }));
}

test('every turn starts and finishes with the exact artwork and leaves cached frames intact',()=>{
  const from=texture(255),to=texture(0);
  for (const direction of directions) {
    assert.equal(turn(from,to,direction,0),from);
    turn(from,to,direction,.4);
    assert.equal(turn(from,to,direction,1),to);
  }
  assert.deepEqual(from,texture(255));
  assert.deepEqual(to,texture(0));
});

for (const direction of directions) {
  test('turning '+direction+' keeps both faces upright and joined at every toolbar size',()=>{
    const frames=turn(texture(255),texture(0),direction,.5);
    const vertical=direction==='up' || direction==='down';
    const outgoingHalf=direction==='left' || direction==='up' ? 0 : 1;
    assert.deepEqual(Object.keys(frames).map(Number),sizes);
    for (const n of sizes) {
      const {width,height,data}=frames[n];
      assert.equal(width,n);
      assert.equal(height,n);
      // The front edge spans two filled columns (rows for vertical turns).
      // The far corners recede, leaving transparent space around the cube.
      assert.equal(data[3],0);
      assert.equal(data.at(-1),0);
      for (let i=n/4;i<3*n/4;i++) for (const j of [n/2-1,n/2]) {
        assert.equal(data[4*(vertical ? j*n+i : i*n+j)+3],255);
      }
      for (const half of [0,1]) for (const right of [0,1]) for (const bottom of [0,1]) {
        const u=(1+2*right)*n/4,v=(1+2*bottom)*n/4;
        const x=vertical ? u : (half*n+u)/2;
        const y=vertical ? (half*n+v)/2 : v;
        const i=4*(y*n+x);
        assert.equal(data[i]>128,half===outgoingHalf);
        assert.equal(data[i+1]>128,Boolean(right));
        assert.equal(data[i+2]>128,Boolean(bottom));
        assert.equal(data[i+3],255);
      }
    }
  });
}
