'use strict';
// Record the layers painted by the worker without a DOM, fonts or network.
class ToolbarCanvas {
  constructor(width,height) {
    this.width=width;
    this.height=height;
    this.layers=[];
    this.globalAlpha=1;
  }
  getContext() {return this;}
  scale(x,y) {this.scaleBy=[x,y];}
  drawImage(image,x,y) {this.layers.push({image,x,y});}
  beginPath() {this.points=[];}
  moveTo(x,y) {this.points.push([x,y]);}
  lineTo(x,y) {this.points.push([x,y]);}
  closePath() {}
  arc(...args) {this.arcArgs=args;}
  stroke() {
    this.layers.push({stroke:this.strokeStyle,lineWidth:this.lineWidth,alpha:this.globalAlpha});
  }
  fill() {this.layers.push({points:this.points,fill:this.fillStyle,alpha:this.globalAlpha});}
  fillRect(x,y,width,height) {
    this.layers.push({fill:this.fillStyle,alpha:this.globalAlpha,x,y,width,height});
  }
  fillText(text,x,y,maxWidth) {
    this.layers.push({text,x,y,maxWidth,align:this.textAlign,baseline:this.textBaseline||'alphabetic',
      font:this.font,fill:this.fillStyle,alpha:this.globalAlpha});
  }
  getImageData() {return {...this};}
}

module.exports=function canvas({loads=[],unavailable=false,turns=[]}={}) {
  return {
    OffscreenCanvas:ToolbarCanvas,
    importScripts(file) {
      if (file!=='cube.js') throw Error('Unexpected worker import '+file);
    },
    // The renderer has separate pixel tests. Here we need to see exactly
    // which faces the worker sends to it, and when a turn is cancelled.
    ToolbarCube:{
      turn(from,to,direction,progress) {
        turns.push({from,to,direction,progress});
        return Object.fromEntries(Object.keys(to).map(size=>[size,{direction,progress}]));
      }
    },
    async fetch(url) {
      loads.push(url);
      if (unavailable) throw Error('Missing packaged icon');
      return {ok:true,async blob(){return url;}};
    },
    async createImageBitmap(blob) {return new URL(blob).pathname.slice(1);}
  };
};
