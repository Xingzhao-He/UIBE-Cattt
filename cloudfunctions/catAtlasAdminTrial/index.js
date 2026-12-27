'use strict'
const cloud=require('wx-server-sdk'),{run,ENV}=require('./service'),{makeStore}=require('./store'),{unpack}=require('./transport'),admins=require('./trial-roster')
cloud.init({env:cloud.DYNAMIC_CURRENT_ENV})
exports.main=async event=>{
 try{
  const ctx=cloud.getWXContext(),runtime=process.env.TCB_ENV||ctx.ENV
  if(runtime!==ENV)return {ok:false,code:'TEST_ENV_REQUIRED',message:'仅支持贸猫猫的腾讯云测试环境。'}
  return await run(unpack(event),ctx,{runtime,admins},makeStore(cloud.database()))
 }catch(err){
  const code=String(err&&err.errCode||err&&err.code||'STORE').replace(/[^a-zA-Z0-9_-]/g,'').slice(0,48)
  console.error('atlas-admin-fixture',code)
  return {ok:false,code:'BACKEND_UNAVAILABLE',message:'尚未确认测试资料，请刷新后核对。'}
 }
}
