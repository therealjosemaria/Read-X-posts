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
  beginPath() {}
  arc(...args) {this.arcArgs=args;}
  stroke() {this.layers.push({stroke:this.strokeStyle});}
  fillRect(x,y,width,height) {
    this.layers.push({fill:this.fillStyle,alpha:this.globalAlpha,x,y,width,height});
  }
  measureText(text) {return {width:text.length*3.5};}
  fillText(text,x,y,maxWidth) {
    this.layers.push({text,x,y,maxWidth,fill:this.fillStyle,alpha:this.globalAlpha});
  }
  getImageData() {return {...this};}
}

module.exports=function canvas({loads=[],unavailable=false}={}) {
  return {
    OffscreenCanvas:ToolbarCanvas,
    async fetch(url) {
      loads.push(url);
      if (unavailable) throw Error('Missing packaged icon');
      return {ok:true,async blob(){return url;}};
    },
    async createImageBitmap(blob) {return new URL(blob).pathname.slice(1);}
  };
};
