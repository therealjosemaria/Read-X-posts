'use strict';

function logoSvg(mark,width) {
  // At 16px each black bar is one pixel wide. Align the four mirrored
  // pairs with pixel centers, leaving the middle bar on the symmetry axis.
  // The store expects 16 transparent pixels on each side of the square artwork.
  return width===128 ? mark.replace('<rect', '<g transform="translate(16 16) scale(.75)"><rect')
    .replace('</svg>', '</g></svg>') : width===16 ? mark.replace(/M(32|48|80|96) /g,(_,x)=>
    'M'+(Number(x)+(Number(x)<64 ? -4 : 4))+' ') : mark;
}

// The action slot is 16 logical pixels. Keep the plain and loading mark
// full size. Inset only the active mark so the labels can cross its edges.
function speedSvg(mark,rate,size) {
  const width=(rate.includes('.') ? 11 : 8)+(size===16 ? 1 : 0);
  const inset=Math.round(1.25*size/16)*16/size;
  const height=size===16 ? 7.5 : 7;
  const label=size===16 ? pixelLabel(rate) : '<g transform="scale(.9 1)">'+vectorLabel(rate)+'</g>';
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16">'+
    '<g transform="translate('+inset+' '+inset+') scale('+((16-2*inset)/128)+')">'+
      logoSvg(mark,size).replace('fill="#fff"','fill="#d2d2d2"')+'</g>'+
    '<rect width="'+width+'" height="'+height+'" rx="1.6" paint-order="stroke fill" '+
      'fill="black" fill-opacity=".88" stroke="white" stroke-width="1" stroke-opacity=".8"/>'+
    label+'</svg>';
}

// At 1x, align the strokes and decimal point to individual device pixels.
function pixelLabel(rate) {
  const glyphs={
    '1':[2,6,2,2,2,2],'2':[7,1,1,7,4,7],'5':[7,4,6,1,1,6],
    'x':[0,0,5,2,2,5]
  };
  let path='';
  function letter(ch,x) {
    glyphs[ch].forEach((bits,y)=>{
      for (let i=0;i<3;i++) if (bits & (1<<i)) path+='M'+(x+2-i)+' '+(y+1)+'h1v1h-1z';
    });
  }
  if (rate.includes('.')) {
    path='M1 1h1v5H1zM2 6h1v1H2z';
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
  const digit=(ch,x)=>'<path transform="translate('+x+' 0)" d="'+digits[ch]+'"/>';
  const text=rate.includes('.') ?
    digit('1',.8)+'<circle cx="3.42" cy="5.91" r=".6" fill="white" stroke="none"/>'+
      digit(rate[2],4.84)+digit('x',8.87) :
    digit(rate,rate==='1'?1.55:.96)+digit('x',5.45);
  return '<g fill="none" stroke="white" stroke-width="1.07" stroke-linejoin="round" stroke-linecap="round">'+text+'</g>';
}

module.exports={logoSvg,speedSvg};
