'use strict'
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n))
function crop(width,height,zoom,cx,cy){
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<1||height<1)throw Error('图片尺寸无效')
 zoom=clamp(Number.isFinite(zoom)?zoom:1,1,4)
 const size=Math.min(width,height)/zoom,half=size/2
 cx=clamp(Number.isFinite(cx)?cx:width/2,half,width-half);cy=clamp(Number.isFinite(cy)?cy:height/2,half,height-half)
 return {width,height,zoom,size,cx,cy,x:cx-half,y:cy-half}
}
function move(c,dx,dy,displaySide){
 if(!Number.isFinite(dx)||!Number.isFinite(dy)||!Number.isFinite(displaySide)||displaySide<=0)return c
 return crop(c.width,c.height,c.zoom,c.cx-dx*c.size/displaySide,c.cy-dy*c.size/displaySide)
}
function orient(w,h,o){
 const m=[[1,0,0,1,0,0],[-1,0,0,1,w,0],[-1,0,0,-1,w,h],[1,0,0,-1,0,h],[0,1,1,0,0,0],[0,1,-1,0,h,0],[0,-1,-1,0,h,w],[0,-1,1,0,0,w]]
 return {width:o>=5&&o<=8?h:w,height:o>=5&&o<=8?w:h,matrix:m[o-1]||m[0]}
}
// Decode the same way on devices that automatically apply EXIF and those that do not:
// change IFD0 Orientation to 1 in a local COPY and explicitly draw the original transform.
function normalizedJPEG(input){
 const a=input instanceof Uint8Array?input:new Uint8Array(input),same={orientation:1,bytes:null}
 if(a[0]!==255||a[1]!==216)return same
 const v=new DataView(a.buffer,a.byteOffset,a.byteLength);let pos=2
 while(pos+4<=a.length&&a[pos]===255){
  while(a[pos]===255)pos++
  const mark=a[pos++];if(mark===0xda||mark===0xd9||pos+2>a.length)return same
  if(mark===1||(mark>=0xd0&&mark<=0xd7))continue
  const len=v.getUint16(pos),end=pos+len;if(len<2||end>a.length)return same
  const t=pos+8
  if(mark===225&&t+8<=end&&v.getUint32(pos+2)===0x45786966&&v.getUint16(pos+6)===0){
   const order=v.getUint16(t),le=order===0x4949
   if((le||order===0x4d4d)&&v.getUint16(t+2,le)===42){
    const dir=t+v.getUint32(t+4,le)
    if(dir>=t+8&&dir+2<=end){
     const count=v.getUint16(dir,le)
     for(let i=0;i<count;i++){
      const p=dir+2+i*12;if(p+12>end)break
      if(v.getUint16(p,le)!==0x112||v.getUint16(p+2,le)!==3||v.getUint32(p+4,le)!==1)continue
      const o=v.getUint16(p+8,le);if(o<2||o>8)return same
      const copy=new Uint8Array(a);new DataView(copy.buffer).setUint16(p+8,1,le);return {orientation:o,bytes:copy}
     }
    }
   }
  }
  pos=end
 }
 return same
}
module.exports={crop,move,orient,normalizedJPEG}
