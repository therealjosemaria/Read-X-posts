'use strict';

// Project a quarter-turn of a unit cube. The two square textures share
// one edge. Sampling back from the screen avoids holes along that edge.
const ToolbarCube=(()=>{
  function turn(from,to,direction,progress) {
    if (progress<=0) return from;
    if (progress>=1) return to;
    const vertical=direction==='up' || direction==='down';
    const sign=direction==='right' || direction==='down' ? -1 : 1;
    const angle=Math.PI/2*progress*progress*(3-2*progress);
    const c=Math.cos(angle),s=Math.sin(angle);
    // Camera on +Z. Pull back just far enough to fit the silhouette in
    // the action square, including the nearest corner at mid-turn.
    const distance=5.5;
    const focal=Math.min(distance-c-s,(distance-Math.abs(c-s))/(c+s));
    const seam=focal*(c-s)/(distance-c-s);
    const result={};
    for (const key of Object.keys(to)) {
      const n=Number(key);
      const frame=result[key]=new ImageData(n,n);
      const pixels=frame.data;
      const sums=new Float32Array(pixels.length);
      // The cross section along the turning axis is shared by every row.
      // Resolve four subpixel samples per pixel at native toolbar sizes.
      for (let col=0;col<2*n;col++) {
        const x=sign*((col+.5)/n-1);
        const outgoing=c*distance>1 && (s*distance<=1 || x<seam);
        const src=(outgoing?from:to)[key].data;
        const u=outgoing ? (x*(distance-c)+focal*s)/(focal*c+x*s) :
          (x*(distance-s)-focal*c)/(focal*s-x*c);
        if (Math.abs(u)>1) continue;
        const z=outgoing ? c+s*u : s-c*u;
        const depth=(distance-z)/focal;
        const a=Math.min(n-1,Math.floor((1+sign*u)*n/2));
        const facing=outgoing?c:s;
        const light=.54+.46*facing;
        // A shallow highlight lets the fold read against two black faces.
        const edge=Math.max(0,1-Math.abs(x-seam)*13);
        const gleam=(outgoing ? 19 : 50)*(1-facing)+Math.sin(2*angle)*edge*62;
        for (let row=0;row<2*n;row++) {
          const v=((row+.5)/n-1)*depth;
          if (Math.abs(v)>1) continue;
          const b=Math.min(n-1,Math.floor((1+v)*n/2));
          const i=4*(vertical?a*n+b:b*n+a);
          const j=4*(vertical?(col>>1)*n+(row>>1):(row>>1)*n+(col>>1));
          for (let k=0;k<3;k++) sums[j+k]+=Math.min(255,src[i+k]*light+gleam);
          sums[j+3]++;
        }
      }
      for (let j=0;j<pixels.length;j+=4) {
        const count=sums[j+3];
        if (!count) continue;
        for (let k=0;k<3;k++) pixels[j+k]=sums[j+k]/count;
        pixels[j+3]=255*count/4;
      }
    }
    return result;
  }
  return {turn};
})();
