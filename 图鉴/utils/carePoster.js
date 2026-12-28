'use strict'
const used=new WeakSet(),attempt=new WeakMap()
const validLocal=s=>typeof s==='string'&&/^(?:wxfile:\/\/|https?:\/\/(?:tmp|usr)\/)/i.test(s)
function posterController(appFn,fetchSettings,patch){
 let epoch=0,app=null,url='',showing=false,busy=false;const owner={}
 const close=()=>{++epoch;if(app&&attempt.get(app)===owner)attempt.delete(app);url='';showing=false;busy=false;patch({visible:false,src:''})}
 const open=async()=>{if(busy||showing)return;app=appFn();if(!app||used.has(app)||attempt.has(app))return;const n=++epoch;busy=true
  try{const s=await fetchSettings();if(n!==epoch||used.has(app)||attempt.has(app)||!s||s.posterEnabled!==true||typeof s.posterUrl!=='string'||!s.posterUrl.startsWith(require('./storageRoot')))return
   attempt.set(app,owner);url=s.posterUrl;patch({src:url,visible:false})
  }catch(_){}finally{if(n===epoch)busy=false}}
 const loaded=()=>{if(url&&attempt.get(app)===owner&&!showing){used.add(app);showing=true;patch({visible:true})}}
 return {close,open,loaded,failed:close}
}
module.exports={posterController,validLocal}
