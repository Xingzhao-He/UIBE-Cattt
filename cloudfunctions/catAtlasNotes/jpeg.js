'use strict'
const sharp=require('./vendor/sharp-runtime/node_modules/sharp'),MAX=384*1024
const MAX_SOURCE_PIXELS=12500000,MAX_PROGRESSIVE_PIXELS=4000000,MAX_SOURCE_EDGE=4096,MAX_OUTPUT_EDGE=1440
sharp.cache(false)
sharp.concurrency(1)
// This legacy Node 16-compatible build is used only as a JPEG decoder. Block
// every other loader, including the formats in upstream 2026 advisories.
sharp.block({operation:['VipsForeignLoad']})
sharp.unblock({operation:['VipsForeignLoadJpegBuffer']})

// Bound source dimensions before native decoding. Progressive JPEGs retain
// full-image DCT state, so preserve the old 4MP limit for that format.
function sourceSize(raw){
 let p=2
 while(p+4<=raw.length){
  if(raw[p++]!==255)return null
  while(raw[p]===255)p++
  const marker=raw[p++]
  if(marker===0||marker===216||marker===217||marker===218||marker===1||(marker>=208&&marker<=215))return null
  if(p+2>raw.length)return null
  const length=raw.readUInt16BE(p)
  if(length<2||p+length>raw.length)return null
  if(marker===192||marker===193||marker===194){
   if(length<8||raw[p+2]!==8)return null
   const height=raw.readUInt16BE(p+3),width=raw.readUInt16BE(p+5),components=raw[p+7],maxPixels=marker===194?MAX_PROGRESSIVE_PIXELS:MAX_SOURCE_PIXELS
   if(!width||!height||width>MAX_SOURCE_EDGE||height>MAX_SOURCE_EDGE||width*height>maxPixels)return null
   if(![1,3,4].includes(components)||length!==8+3*components)return null
   const ids=new Set()
   for(let i=0;i<components;i++){
    const start=p+8+3*i,id=raw[start],sampling=raw[start+1],h=sampling>>4,v=sampling&15
    if(ids.has(id)||h<1||h>4||v<1||v>4||raw[start+2]>3)return null
    ids.add(id)
   }
   return {width,height,maxPixels}
  }
  if(marker>=192&&marker<=207&&![196,200,204].includes(marker))return null
  p+=length
 }
 return null
}
async function normalize(encoded){
 if(typeof encoded!=='string'||encoded.length>MAX*4/3||encoded.length<8||encoded.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))return null
 const raw=Buffer.from(encoded,'base64')
 if(raw.length>MAX||raw.toString('base64')!==encoded||raw[0]!==255||raw[1]!==216)return null
 try{
  const size=sourceSize(raw)
  if(!size)return null
  // Keep the resized frame inside libvips instead of retaining a multi-MB
  // raw Buffer in V8 between requests. Rare lower-quality retries re-decode.
  for(const quality of [76,52,30]){
   const {data:bytes,info}=await sharp(raw,{limitInputPixels:size.maxPixels,failOn:'warning',sequentialRead:true})
    .rotate().resize({width:MAX_OUTPUT_EDGE,height:MAX_OUTPUT_EDGE,fit:'inside',withoutEnlargement:true,fastShrinkOnLoad:true})
    .toColourspace('srgb').removeAlpha().jpeg({quality,chromaSubsampling:'4:2:0',progressive:false}).toBuffer({resolveWithObject:true})
   if(!info.width||!info.height||info.width>MAX_OUTPUT_EDGE||info.height>MAX_OUTPUT_EDGE||info.channels!==3)return null
   if(bytes.length<=MAX)return bytes.toString('base64')
  }
 }catch(_){}
 return null
}
// Serialize normalization within a warm instance to bound peak native memory.
let previous=Promise.resolve()
function cleanJpeg(encoded){const next=previous.then(()=>normalize(encoded));previous=next.then(()=>undefined,()=>undefined);return next}
module.exports={cleanJpeg,MAX}
