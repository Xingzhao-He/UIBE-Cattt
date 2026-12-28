'use strict'
const native=require('./uploadReason')
const error=code=>Object.assign(new Error(code),{code})
const ext=path=>typeof path==='string'&&((/\.([a-z\d]{1,12})$/i.exec(path)||[])[1]||'').toLowerCase()
const compatible=s=>['jpeg','jpg','png','gif','image'].includes(s)
const failFormat=()=>error('UPLOAD_FORMAT')
const call=(wxApi,name,params)=>new Promise((resolve,reject)=>wxApi[name]({...params,success:resolve,fail:reject}))
async function prepare(wxApi,path){
 // SDK 3.1.5 checks both the temporary path suffix and the type reported
 // by getImageInfo. Changing just the suffix does not convert an image.
 let change=!compatible(ext(path))
 if(!change&&typeof wxApi.getImageInfo==='function'){
  try{const info=await call(wxApi,'getImageInfo',{src:path});if(info&&info.type&&!compatible(String(info.type).toLowerCase()))change=true}catch(_){}
 }
 if(!change)return path
 if(typeof wxApi.compressImage!=='function'||typeof wxApi.getImageInfo!=='function')throw failFormat()
 try{
  const r=await call(wxApi,'compressImage',{src:path,quality:88}),out=r&&r.tempFilePath
  if(typeof out!=='string'||!compatible(ext(out)))throw failFormat()
  const info=await call(wxApi,'getImageInfo',{src:out});if(!info||!compatible(String(info.type||'').toLowerCase()))throw failFormat()
  return out
 }catch(_){throw failFormat()}
}
// Return only a fixed local message or a validated HTTP status. Never
// retain a raw response, signing URL, storage key, system path or nickname.
function describe(err){
 const code=err&&err.code,status=err&&err.statusCode
 if(code==='ATLAS_ADMIN_REQUIRED')return '本次图鉴管理权限未核实，请返回查猫首页后重试'
 if(code==='UPLOAD_FORMAT')return '这张图片未能转换为兼容格式，请选 JPG 或 PNG'
 if(code==='UPLOAD_READBACK')return '图片已上传，暂未能显示；点重试仅重新读取'
 if(code==='UPLOAD_RECEIPT')return '未收到有效图片地址，尚未加入档案'
 if(code==='UPLOAD_NO_STATUS')return '微信未返回上传状态，尚未确认成功'
 if(code==='InterfaceError')return '阿里云未确认上传请求，请重试并核对云服务'
 if(code==='UPLOAD_NETWORK')return err.reason==='WX_DOMAIN'?'微信拦截了上传域名，请核对上传合法域名':native.reasonText(err.reason)
 if(code==='UPLOAD_HTTP'&&Number.isInteger(status)&&status>=100&&status<=599){
  if(err.ossReason==='EXPIRED')return '上传凭证已过期，请重试获取新凭证'
  if(err.ossReason==='SIZE'||status===413)return '上传服务提示 '+status+'：图片过大，请压缩后再试'
  if(err.ossReason==='SIGN')return '存储服务未接受上传签名或凭证，请核对上传配置'
  if(status===401||status===403)return '上传服务返回 '+status+'：拒绝了这次请求，请核对存储响应'
  return '上传服务返回 '+status+'，本次上传未确认'
 }
 return '图片上传未确认，请重试；若重复出现，请记下版本和时间'
}
function receipt(r){
 if(r&&r.success===true&&typeof r.fileUrl==='string'&&r.fileUrl.startsWith(require('./storageRoot')))return r.fileUrl
 if(!r||r.success===false||typeof (r.fileUrl||r.url)!=='string'||!/^https:\/\/[^\s/?#]+(?:\/[^\s]*)?$/i.test((r.fileUrl||r.url).trim()))throw error('UPLOAD_RECEIPT')
 return (r.fileUrl||r.url).trim()
}
module.exports={describe,prepare,receipt}
