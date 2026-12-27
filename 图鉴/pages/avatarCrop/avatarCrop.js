'use strict'
const geom=require('../../utils/avatarCropGeometry')
const owner=require('../../utils/avatarOwner')
const OUTPUT=512,MAX_BYTES=20*1024*1024
function call(obj,method,args){return new Promise((resolve,reject)=>obj[method]({...args,success:resolve,fail:reject}))}
function touch(e){const t=e.touches&&e.touches[0];return t&&Number.isFinite(t.clientX)&&Number.isFinite(t.clientY)?{x:t.clientX,y:t.clientY}:null}
function draw(page,n,guide){
 const cv=page._canvas,img=page._img,c=page._crop,mat=page._orient.matrix
 if(cv.width!==n||cv.height!==n){cv.width=n;cv.height=n}
 const ctx=cv.getContext('2d');ctx.setTransform(1,0,0,1,0,0)
 // JPEG cannot store transparency; place the actual transparent source on white.
 ctx.fillStyle='#fff';ctx.fillRect(0,0,n,n);ctx.save()
 const k=n/c.size
 ctx.setTransform(k,0,0,k,-c.x*k,-c.y*k);ctx.transform(mat[0],mat[1],mat[2],mat[3],mat[4],mat[5])
 ctx.drawImage(img,0,0,img.width,img.height);ctx.restore()
 if(guide){
  ctx.save();ctx.fillStyle='rgba(0,0,0,.30)';ctx.beginPath();ctx.rect(0,0,n,n);ctx.moveTo(n,n/2);ctx.arc(n/2,n/2,n/2,0,Math.PI*2,true);ctx.fill()
  ctx.beginPath();ctx.arc(n/2,n/2,n/2-1.5,0,Math.PI*2);ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.stroke();ctx.restore()
 }
}
async function decoded(page,path){
 // Never fetch a remote URL or accept a user-supplied writable destination.
 if(typeof path!=='string'||!path||/^(?:https?:\/\/(?!tmp(?:[:/]|$)|usr(?:[:/]|$))|cloud:|data:|javascript:)/i.test(path))throw Error('请重新从相册选择一张图片。')
 const info=await call(wx,'getImageInfo',{src:path})
 if(!(info.width>0&&info.height>0)||info.width*info.height>50000000)throw Error('图片尺寸过大，请选择稍小的照片。')
 const type=String(info.type||'').toLowerCase()
 if(!['png','jpeg','jpg','webp'].includes(type))throw Error('请先选择 JPG、PNG 或 WebP 照片。')
 let actual=path,orientation=1
 if(type==='jpeg'||type==='jpg'){
  const fs=wx.getFileSystemManager(),st=await call(fs,'stat',{path})
  if(!st.stats||st.stats.size>MAX_BYTES)throw Error('图片超过 20 MB，请先压缩。')
  const r=await call(fs,'readFile',{filePath:path}),out=geom.normalizedJPEG(new Uint8Array(r.data))
  if(page._gone)throw Error('已取消')
  orientation=out.orientation
  if(out.bytes){actual=wx.env.USER_DATA_PATH+'/atlas_crop_'+Date.now()+'_'+Math.random().toString(36).slice(2)+'.jpg'
   page._copy=actual;await call(fs,'writeFile',{filePath:actual,data:out.bytes.buffer})
   if(page._gone){fs.unlink({filePath:actual,fail(){}});throw Error('已取消')}
  }
 }
 if(page._gone)throw Error('已取消')
 const img=page._canvas.createImage()
 await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('图片解码失败，请换一张照片。'));img.src=actual})
 if(!img.width||!img.height)throw Error('没有读到有效的图片尺寸。')
 return {img,orientation}
}
const definition={
 data:{catName:'',ready:false,busy:false,error:'',zoom:100},
 onLoad(){
  owner.register(this)
  this._gone=false;this._emitted=false;this._closed=false
  try{this._ec=this.getOpenerEventChannel()}catch(_){}
  if(!this._ec||typeof this._ec.on!=='function'){this.setData({error:'请从头像设置中选择照片。'});return}
  this._sourceListener=v=>{if(this._source||this._gone)return;this._source=v&&v.path;this._ownerClaim=v&&v.owner||null
   if(this._ownerClaim)this.setData({catName:this._ownerClaim.name})
   this.prepare()}
  this._ec.on('avatarSource',this._sourceListener)
 },
 onReady(){
  this._opener=owner.parent(this)
  this.createSelectorQuery().select('#cropFrame').fields({node:true,size:true}).exec(res=>{
   if(this._gone)return
   const f=res&&res[0];if(!f||!f.node||!(f.width>0)){this.setData({error:'画布未准备好，请返回后重试。'});return}
   this._canvas=f.node;this._side=f.width
   let dpr=1;try{dpr=(wx.getWindowInfo?wx.getWindowInfo():wx.getSystemInfoSync()).pixelRatio||1}catch(_){}
   this._back=Math.max(1,Math.min(1536,Math.round(this._side*Math.max(1,dpr))))
   this.prepare()
  })
 },
 atSource(){return !!(owner.top(this)&&this._opener&&owner.parent(this)===this._opener&&this._ownerClaim&&owner.active(this._opener,this._ownerClaim))},
 async prepare(){
  if(this._loading||!this._source||!this._canvas||this._gone)return
  if(!this.atSource()){this.setData({ready:false,error:'原档案已变化，请返回后重新选择。'});return}
  this._loading=true
  try{const {img,orientation}=await decoded(this,this._source);if(this._gone||this._closed)return
   this._img=img;this._orient=geom.orient(img.width,img.height,orientation)
   this._crop=geom.crop(this._orient.width,this._orient.height,1)
   draw(this,this._back,true);this.setData({ready:true,error:''})
  }catch(e){if(!this._gone&&!this._closed)this.setData({ready:false,error:e&&e.message||'图片未能读取，请返回并重新选图。'})}
 },
 touchStart(e){if(this.data.ready&&!this.data.busy)this._last=touch(e)},
 touchMove(e){if(!this._last||this.data.busy||!this.data.ready)return
  const p=touch(e);if(!p)return;this._crop=geom.move(this._crop,p.x-this._last.x,p.y-this._last.y,this._side);this._last=p;draw(this,this._back,true)
 },
 touchEnd(){this._last=null},
 changeZoom(e){if(!this.data.ready||this.data.busy)return
  const z=Number(e.detail&&e.detail.value);if(!Number.isFinite(z))return
  const c=this._crop;this._crop=geom.crop(c.width,c.height,z/100,c.cx,c.cy);this.setData({zoom:Math.round(this._crop.zoom*100)});draw(this,this._back,true)
 },
 async confirmCrop(){
  if(!this.data.ready||this.data.busy||this._gone||this._closed||!this._ec||!this.atSource())return
  this._last=null;this.setData({busy:true,error:''})
  try{
   draw(this,OUTPUT,false)
   const out=await new Promise((resolve,reject)=>wx.canvasToTempFilePath({canvas:this._canvas,x:0,y:0,width:OUTPUT,height:OUTPUT,destWidth:OUTPUT,destHeight:OUTPUT,fileType:'jpg',quality:.9,success:resolve,fail:reject},this))
   if(this._gone||this._closed)return
   if(!this.atSource()){this.setData({busy:false,error:'原档案已变化，未采用裁剪结果。'});return}
   if(!out||!out.tempFilePath)throw Error('输出为空')
   const info=await call(wx,'getImageInfo',{src:out.tempFilePath});if(this._gone||this._closed)return
   if(info.width!==OUTPUT||info.height!==OUTPUT||!/^jpe?g$/i.test(info.type||''))throw Error('输出格式不正确')
   if(!this.atSource()){this.setData({busy:false,error:'原档案已变化，未采用裁剪结果。'});return}
   this._closed=true;this._emitted=true
   const result={path:out.tempFilePath,width:OUTPUT,height:OUTPUT};if(this._ownerClaim)result.owner=this._ownerClaim
   this._ec.emit('avatarCropped',result)
   this.goBack()
  }catch(_){if(!this._gone&&!this._closed){draw(this,this._back,true);this.setData({busy:false,error:'头像未能生成，请重试或换一张照片。'})}}
 },
 goBack(){if(!owner.top(this)||!this._opener||owner.parent(this)!==this._opener)return;wx.navigateBack({delta:1,fail:()=>{if(!this._gone)this.setData({busy:false,ready:false,error:'请点左上角返回。'})}})},
 emitCancel(){if(this._emitted)return;this._emitted=true;if(this._ec&&this._ec.emit)this._ec.emit('avatarCropCancelled',{})},
 cancelCrop(){if(this._closed||this._gone||!owner.top(this)||!this._opener||owner.parent(this)!==this._opener)return;this._closed=true;this.emitCancel();this.goBack()},
 onUnload(){this._gone=true;this._closed=true;owner.unregister(this);this.emitCancel()
  if(this._ec&&this._ec.off&&this._sourceListener)this._ec.off('avatarSource',this._sourceListener)
  if(this._copy){try{wx.getFileSystemManager().unlink({filePath:this._copy,fail(){}})}catch(_){}}
  this._canvas=this._img=null
 }
}
Page(definition)
