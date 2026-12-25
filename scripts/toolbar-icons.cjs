'use strict';

function logoSvg(mark,width) {
  // At 16px each black bar is one pixel wide. Align the four mirrored
  // pairs with pixel centers, leaving the middle bar on the symmetry axis.
  // The store expects 16 transparent pixels on each side of the square artwork.
  return width===128 ? mark.replace('<rect', '<g transform="translate(16 16) scale(.75)"><rect')
    .replace('</svg>', '</g></svg>') : width===16 ? mark.replace(/M(32|48|80|96) /g,(_,x)=>
    'M'+(Number(x)+(Number(x)<64 ? -4 : 4))+' ') : mark;
}

// Scaling the idle SVG into a smaller square blurs its one-pixel bars.
// Fit the same nine bars directly to each action bitmap instead. The two
// labels can overhang the active mark without changing the idle artwork.
function activeMark(size) {
  const pad=Math.round(size/8);
  const side=size-2*pad;
  const near=Math.round(side/10),mid=side/2;
  const shoulder=Math.round(side*.36),tip=Math.round(side*.29);
  // Rotate one notched edge through four right angles to keep the arms
  // symmetrical, including at fractional display scales.
  const outline=[];
  let edge=[[near,near],[shoulder,near],[mid,tip],[side-shoulder,near]];
  for (let i=0;i<4;i++) {
    outline.push(...edge);
    edge=edge.map(([x,y])=>[side-y,x]);
  }
  const width=Math.max(1,Math.round(side/16));
  const centerWidth=2*Math.max(1,Math.round(side/32));
  const bars=[];
  function bar(x,y,w,h) {
    bars.push('<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'"/>');
  }
  const half=Math.max(1,Math.round(side*.09));
  bar(mid-centerWidth/2,mid-half,centerWidth,2*half);
  // Keep the outer bars inside the arms. The lower-left one clears
  // the two-digit clock and the opposite one clears the speed label.
  const high=Math.round(side*.19),low=Math.round(side*.29);
  const inner=Math.round(side*.375-width/2);
  const outer=Math.min(inner-width-1,Math.round(side*.21-width/2));
  const gap=centerWidth/2;
  for (const [left,top,end] of [[outer,high,Math.round(side/3)],[inner,low,mid-gap]]) {
    for (const x of [left,side-left-width]) {
      bar(x,top,width,end-top);
      bar(x,side-end,width,end-top);
    }
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" width="'+size+'" height="'+size+'" viewBox="0 0 '+size+' '+size+'">'+
    '<g transform="translate('+pad+' '+pad+')"><rect width="'+side+'" height="'+side+'"/>'+
    '<path fill="white" d="M'+outline.join(' ')+'Z"/>'+bars.join('')+'</g></svg>';
}

function speedSvg(rate,size) {
  const [width,height,radius]=size===16 ?
    [rate.includes('.') ? 12 : 9,6.5,1] : [rate.includes('.') ? 10 : 7.5,6,1.35];
  const label=size===16 ? pixelLabel(rate) : '<g transform="scale(.82 .85)">'+vectorLabel(rate)+'</g>';
  const tab='<g transform="scale('+size/16+')"><rect width="'+width+'" height="'+height+'" rx="'+radius+'" '+
    'paint-order="stroke fill" fill="black" stroke="white" stroke-width=".8"/>'+label+'</g>';
  return activeMark(size).replace('</svg>',tab+'</svg>');
}

// At 1x, align the strokes and decimal point to individual device pixels.
function pixelLabel(rate) {
  const glyphs={'1':[2,6,2,2,2],'2':[7,1,7,4,7],'5':[7,4,7,1,7],'x':[0,0,5,2,5]};
  let path='';
  function letter(ch,x) {
    glyphs[ch].forEach((bits,y)=>{
      for (let i=0;i<3;i++) if (bits & (1<<i)) path+='M'+(x+2-i)+' '+(y+1)+'h1v1h-1z';
    });
  }
  if (rate.includes('.')) {
    path='M1 1h1v4H1zM2 5h1v1H2z';
    letter(rate[2],4);
    letter('x',8);
  } else {
    letter(rate,1);
    letter('x',5);
  }
  return '<path d="'+path+'" fill="white"/>';
}

// Draw the larger sizes with vector strokes and a distinct round point.
// This avoids relying on a particular font on the machine building the ZIP.
function vectorLabel(rate) {
  const digits={
    '1':'M0 1.95 1.15 1V6',
    '2':'M0 2.2C.15 .55 2.95 .5 2.95 2.25Q2.95 3 1.72 4.2L0 6H3',
    '5':'M2.8 1H.35L.1 3.28C3.9 1.78 3.7 7.35 0 5.65',
    'x':'M0 2.5 2.4 6M2.4 2.5 0 6'
  };
  const digit=(ch,x,sx=1)=>'<path transform="translate('+x+' 0) scale('+sx+' 1)" d="'+digits[ch]+'"/>';
  const text=rate.includes('.') ?
    digit('1',.92)+'<circle cx="3.5" cy="5.91" r=".6" fill="white" stroke="none"/>'+
      digit(rate[2],4.95,.87)+digit('x',8.95) :
    digit(rate,rate==='1'?1.55:.96)+digit('x',5.45);
  return '<g fill="none" stroke="white" stroke-width="1.07" stroke-linejoin="round" stroke-linecap="round">'+text+'</g>';
}

module.exports={logoSvg,activeMark,speedSvg};
