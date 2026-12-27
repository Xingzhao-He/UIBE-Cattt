'use strict'
// Rehearsal with a bundled image: no network, database, admin role or durable writes.
const samplePath='/pages/images/等放饭.png'
const owner=require('../../utils/avatarOwner')
function permitted(){try{return wx.getDeviceInfo().platform==='devtools'&&wx.getAccountInfoSync().miniProgram.envVersion==='develop'}catch(_){return false}}
Page({
 data:{enabled:false,preview:'',samplePath,busy:false,notice:''},
 onLoad(){owner.register(this);this._serial=0;this.setData({enabled:permitted()})},
 onUnload(){this._serial++;owner.unregister(this)},
 sample(){if(this.data.enabled&&permitted()&&!this.data.busy)this.crop(samplePath)},
 choose(){if(!this.data.enabled||!permitted()||this.data.busy)return
   const seq=++this._serial;this.setData({busy:true,notice:''})
   wx.chooseMedia({count:1,mediaType:['image'],sourceType:['album'],sizeType:['compressed','original'],success:r=>{
     if(seq!==this._serial)return;this.setData({busy:false});const f=r.tempFiles&&r.tempFiles[0];if(f&&f.tempFilePath)this.crop(f.tempFilePath)
   },fail:e=>{if(seq===this._serial)this.setData({busy:false,notice:/cancel/i.test(e.errMsg||'')?'':'选图失败，请重试。'})}})
 },
 crop(path){
   if(!this.data.enabled||!permitted()||this.data.busy)return
   const seq=++this._serial;this.setData({busy:true,notice:''})
   const finish=v=>{if(seq!==this._serial)return;this._serial++;this.setData(Object.assign({busy:false},v))}
   wx.navigateTo({url:'/pages/avatarCrop/avatarCrop',events:{
     avatarCropped:r=>{if(r&&typeof r.path==='string'&&r.path&&r.width===512&&r.height===512)finish({preview:r.path,notice:'头像已在本机更新，图鉴里的照片没变。'});else finish({notice:'裁剪结果无效，原头像已保留。'})},
     avatarCropCancelled:()=>finish({})
   },success:r=>r.eventChannel.emit('avatarSource',{path}),fail:()=>finish({notice:'裁剪页未打开，请重试。'})})
 },
 reset(){if(this.data.enabled&&!this.data.busy)this.setData({preview:'',notice:'已恢复原头像。'})}
})
