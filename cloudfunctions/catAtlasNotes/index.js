'use strict'
const cloud=require('wx-server-sdk'),{settings,makeService}=require('./production'),{makeDB}=require('./db'),{unpack}=require('./transport')
cloud.init({env:cloud.DYNAMIC_CURRENT_ENV})
exports.main=async event=>{
 try{const c=cloud.getWXContext(),cfg=settings(c,process.env)
  if(cfg&&c.OPENID&&event&&event.checkRuntime===true&&!event.atlasNote){
   try{require('./jpeg');return {ready:true}}catch(_){return {ready:false}}
  }
  if(!cfg||!event||event.atlasChannel!==cfg.channel||!event.atlasNote)return {ok:false,code:'NOT_CONFIGURED',message:'留言服务尚未就绪。'}
  const {atlasChannel,...envelope}=event,payload=unpack(envelope)
  return await makeService(makeDB(cloud.database({throwOnNotFound:false})))(payload,c,cfg)
 }catch(_){return {ok:false,code:'BACKEND_UNAVAILABLE',message:'留言服务暂未确认操作，请刷新后重试。'}}
}
