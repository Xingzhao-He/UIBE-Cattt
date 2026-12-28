'use strict'
const APP=require('./atlasClient').expectedId,DEV='example-dev-env'
const approvedLive='example-cloud-env'
const isRetiredEnv=s=>s==='example-cloud-env'||s==='retired-env' // 已退款且微信原生关联不兼容；拒绝旧配置被再次导入。
function validEnv(s){
 return !isRetiredEnv(s)&&typeof s==='string'&&s.length>=3&&s.length<=64&&/^[a-z][a-z0-9-]*[a-z0-9]$/.test(s)&&!/(^|-)(?:example|placeholder|changeme|todo)(?:-|$)/.test(s)
}
// Trust WeChat's channel and the shipped configuration only. URLs, storage, query strings and user roles do not select environments.
function resolve(w,c){
 let a;try{a=w.getAccountInfoSync().miniProgram}catch(_){}
 if(!a||!a.appId)return {enabled:false,hint:'暂未识别小程序版本，请重新打开。'}
 if(a.appId!==APP)return {enabled:false,hint:'当前不是贸猫猫图鉴，请从本图鉴进入。'}
 const ch=a.envVersion
 if(ch==='develop')return {enabled:true,channel:ch,env:DEV,name:'catAtlasNotesTrial',hint:''}
 if(ch!=='trial'&&ch!=='release')return {enabled:false,hint:'暂未识别小程序版本，请重新打开。'}
 // Keep the real WeChat channel for local login consent; the formal cloud gateway
 // validates its own deployment label separately from that client-side preference.
 if(c&&c.shareReleaseWithTrial===true&&c.trial===approvedLive&&c.release===approvedLive)
  return {enabled:true,channel:ch,serviceChannel:'release',env:approvedLive,name:'catAtlasNotes',hint:''}
 if(!c||!validEnv(c[ch])||c.trial===c.release||(ch==='release'&&c[ch]===DEV))return {enabled:false,hint:'本版本的留言服务尚未开放，仍可浏览猫咪档案。'}
 return {enabled:true,channel:ch,env:c[ch],name:'catAtlasNotes',hint:''}
}
module.exports={APP,DEV,isRetiredEnv,validEnv,resolve}
