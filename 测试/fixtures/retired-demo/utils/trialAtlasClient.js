'use strict'
const APP='touristappid',ENV='cloud1-d3gy3jpx2a51608c2',FN='catAtlasAdminTrial',MAX=384*1024
const edits={categoryAdd:['kind','name'],categoryRename:['kind','id','name'],categoryDelete:['kind','id'],saveCat:['id','name','furId','statusId','avatarData']}
function fault(code,message){return Object.assign(new Error(message),{code})}
function jpeg(s){return typeof s==='string'&&s.length>0&&s.length<=4*Math.ceil(MAX/3)&&s.length%4===0&&/^\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(s)}
function local(s){return typeof s==='string'&&s.length>0&&!/^(?:https?:\/\/(?!tmp(?:[:/]|$)|usr(?:[:/]|$))|cloud:|data:|javascript:)/i.test(s)}
function validate(r){
 const group=x=>Array.isArray(x)&&x.length<=100&&x.every(v=>v&&typeof v.id==='string'&&typeof v.name==='string')
 if(!r||r.ok!==true||typeof r.isAdmin!=='boolean'||!Number.isSafeInteger(r.revision)||r.revision<0||!/^\w{32}$/.test(r.actor)||!r.categories||!group(r.categories.fur)||!group(r.categories.status)||!r.cat||r.cat.id!=='trial-cat-1'||typeof r.cat.name!=='string'||!r.categories.fur.some(x=>x.id===r.cat.furId)||!r.categories.status.some(x=>x.id===r.cat.statusId)||!(r.cat.avatarData===''||jpeg(r.cat.avatarData)))throw fault('INVALID_REPLY','没有读到完整的测试档案，请重试。')
 return r
}
function makeClient(getwx){
 let init=null
 function active(){try{const w=getwx(),a=w.getAccountInfoSync().miniProgram,d=(w.getDeviceInfo||w.getSystemInfoSync).call(w);return a.appId===APP&&a.envVersion==='develop'&&d.platform==='devtools'}catch(_){return false}}
 function native(obj,k,args){return new Promise((res,rej)=>obj[k](Object.assign({},args,{success:res,fail:rej})))}
 async function call(body){
   if(!active())throw fault('DISABLED','测试图鉴只在本机微信开发者工具开发版开放。')
   let r;try{const w=getwx();if(!init)init=Promise.resolve(w.cloud.init({env:ENV,traceUser:false})).catch(e=>{init=null;throw e});await init
     r=(await w.cloud.callFunction({name:FN,config:{env:ENV},data:{atlasAdmin:body}})).result
   }catch(_){throw fault('NETWORK','未收到腾讯测试云的确认，请刷新后核对。')}
   if(!r||r.ok!==true)throw fault(r&&r.code||'UNAVAILABLE',r&&typeof r.message==='string'?r.message.slice(0,128):'腾讯测试云暂不可用，请重试。')
   return validate(r)
 }
 async function write(action,fields,s){
   if(!s||!s.isAdmin||!Object.prototype.hasOwnProperty.call(edits,action))throw fault('FORBIDDEN','当前微信没有编辑权限。')
   const b={action,expectedActor:s.actor,revision:s.revision};for(const k of edits[action])if(Object.prototype.hasOwnProperty.call(fields,k))b[k]=fields[k]
   return call(b)
 }
 async function readAvatar(path){
   if(!local(path))throw fault('IMAGE','请重新裁剪一张本机照片。')
   const w=getwx(),fs=w.getFileSystemManager(),info=await native(w,'getImageInfo',{src:path}),st=await native(fs,'stat',{path})
   if(!info||info.width!==512||info.height!==512||!/^jpe?g$/i.test(info.type||'')||!st.stats||!st.stats.size||st.stats.size>MAX)throw fault('IMAGE','头像须为 512×512 的 JPEG，且不超过 384 KB。')
   const {data}=await native(fs,'readFile',{filePath:path,encoding:'base64'});if(!jpeg(data))throw fault('IMAGE','裁剪结果未能读取，请重选。');return data
 }
 function forget(path){try{const w=getwx(),prefix=w.env.USER_DATA_PATH+'/atlas_sandbox_avatar_';if(typeof path==='string'&&path.startsWith(prefix))w.getFileSystemManager().unlink({filePath:path,fail(){}})}catch(_){}}
 async function showAvatar(data){
  if(!jpeg(data))throw fault('IMAGE','测试头像格式不正确。')
  const w=getwx(),filename=w.env.USER_DATA_PATH+'/atlas_sandbox_avatar_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2)+'.jpg'
  try{await native(w.getFileSystemManager(),'writeFile',{filePath:filename,data,encoding:'base64'});return filename}catch(_){forget(filename);throw fault('IMAGE','测试头像未显示，请刷新重试。')}
 }
 return {active,view:()=>call({action:'view'}),write,readAvatar,showAvatar,forget}
}
module.exports={makeClient,local}
