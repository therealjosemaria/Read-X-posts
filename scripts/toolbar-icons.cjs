'use strict';

function logoSvg(mark,width) {
  // At 16px each black bar is one pixel wide. Align the four mirrored
  // pairs with pixel centers, leaving the middle bar on the symmetry axis.
  // The store expects 16 transparent pixels on each side of the square artwork.
  return width===128 ? mark.replace('<rect', '<g transform="translate(16 16) scale(.75)"><rect')
    .replace('</svg>', '</g></svg>') : width===16 ? mark.replace(/M(32|48|80|96) /g,(_,x)=>
    'M'+(Number(x)+(Number(x)<64 ? -4 : 4))+' ') : mark;
}

// Match the loading ring. White is reserved for the larger countdown.
const speedBlue='#1d9bf0';

// Only a timed playback face has a speed. Reserve the larger lower
// row for time and keep fractional speeds distinct in the smaller row.
function speedSvg(rate,size) {
  const decimal=rate.includes('.');
  const transform=decimal ? 'translate(.97 -.05) scale(1.145 1.02)' :
    rate==='1' ? 'translate(1.8 -.05) scale(1.32 1.02)' : 'translate(2.27 -.05) scale(1.3 1.02)';
  const label=size===16 ? pixelLabel(rate) : '<g transform="'+transform+'">'+vectorLabel(rate)+'</g>';
  return '<svg xmlns="http://www.w3.org/2000/svg" width="'+size+'" height="'+size+'" viewBox="0 0 16 16">'+
    '<rect width="16" height="16" fill="black"/>'+label+'</svg>';
}

// Integer coordinates keep the point, diagonal strokes and gap above
// the clock sharp even on a standard-density toolbar.
function pixelLabel(rate) {
  let path='';
  function letter(x,width,rows) {
    rows.forEach((bits,y)=>{
      for (let i=0;i<width;i++) if (bits & (1<<i)) path+='M'+(x+width-1-i)+' '+(y+1)+'h1v1h-1z';
    });
  }
  if (rate.includes('.')) {
    letter(1,2,[1,3,1,1,1,1]);
    path+='M4 6h1v1H4z';
    letter(6,4,rate==='1.2'?[6,9,1,2,4,15]:[15,8,14,1,1,14]);
    letter(11,4,[0,9,9,6,9,9]);
  } else {
    letter(2,5,rate==='1'?[4,12,4,4,4,14]:[14,17,1,6,8,31]);
    letter(9,5,[0,17,10,4,10,17]);
  }
  return '<path d="'+path+'" fill="'+speedBlue+'"/>';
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
    digit('1',.78)+'<circle cx="3.5" cy="5.91" r=".6" fill="'+speedBlue+'" stroke="none"/>'+
      digit(rate[2],4.95,.87)+digit('x',8.95) :
    digit(rate,rate==='1'?1.55:.96)+digit('x',5.45);
  return '<g fill="none" stroke="'+speedBlue+'" stroke-width="1.13" stroke-linejoin="round" stroke-linecap="round">'+text+'</g>';
}

module.exports={logoSvg,speedSvg};
