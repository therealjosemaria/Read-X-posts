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
  beginPath() {this.rect=null;}
  roundRect(x,y,width,height,radius) {this.rect={x,y,width,height,radius};}
  arc(...args) {this.arcArgs=args;}
  stroke() {
    this.layers.push({...this.rect,stroke:this.strokeStyle,lineWidth:this.lineWidth,alpha:this.globalAlpha});
  }
  fill() {this.layers.push({...this.rect,fill:this.fillStyle,alpha:this.globalAlpha});}
  fillRect(x,y,width,height) {
    this.layers.push({fill:this.fillStyle,alpha:this.globalAlpha,x,y,width,height});
  }
  fillText(text,x,y,maxWidth) {
    this.layers.push({text,x,y,maxWidth,align:this.textAlign,fill:this.fillStyle,alpha:this.globalAlpha});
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
