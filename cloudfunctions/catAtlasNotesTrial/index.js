'use strict'
const cloud=require('wx-server-sdk'),{run,ENV}=require('./service'),{makeStore}=require('./store'),{unpack}=require('./transport'),roster=require('./trial-roster')
cloud.init({env:cloud.DYNAMIC_CURRENT_ENV})
const codes=(s,fallback)=>s===undefined?fallback:String(s).split(',').map(v=>v.trim()).filter(Boolean)
exports.main=async event=>{
 try{
  const ctx=cloud.getWXContext(),env=process.env,runtime=env.TCB_ENV||ctx.ENV
  if(runtime!==ENV)return {ok:false,code:'TEST_ENV_REQUIRED',message:'测试环境不匹配。'}
  const payload=unpack(event)
  return await run(payload,ctx,{runtime,moderators:codes(env.TRIAL_MODERATOR_CODES,roster.moderators)},makeStore(cloud.database({throwOnNotFound:false})))
 }catch(err){
  // Keep logs useful for diagnosing SDK/database failures without exposing actors, payloads or photos.
  const code=String(err&&err.errCode||err&&err.code||'BACKEND').replace(/[^A-Za-z0-9_-]/g,'').slice(0,48)
  console.error('atlas-notes-store',code)
  return {ok:false,code:'BACKEND_UNAVAILABLE',message:'独立测试数据库暂未确认操作，请稍后重试。'}
 }
}
