'use strict'
module.exports=function create(wx,env){
 const config={env},root=require('./storageRoot')
 const development=wx.getAccountInfoSync().miniProgram.envVersion==='develop'
 const init=require('./wxInit')
 const ready=()=>init(wx,env)
 async function call(service,args){
  if(development&&!['find','self'].includes(service)&&!['permission','read','list'].includes(args.action))throw Error('READ_ONLY')
  await ready()
  const {result}=await wx.cloud.callFunction({name:'atlasV2',config,data:{service,args}})
  if(result==null)throw Error('NO_RECEIPT')
  return result
 }
 return {ready,
  user:{async getInfo(){const {actor}=await call('self',{});return {success:true,result:{user:{userId:actor}}}}},
  db:{collection(name){
   if(name!=='UIBECAT')throw Error('UNKNOWN_COLLECTION')
   return {async find(q={},options={}){return {success:true,result:await call('find',{q,options})}}}
  }},
  function:{async invoke(name,args){
   const preview=name==='uibe-care-preview'
   const result=await call(preview?'uibe-care-live':name,args)
   if(preview)result.channel='develop'
   if(development&&args.action==='permission'&&result.ok){result.canManage=false;result.reason='NOT_ON_ROSTER'}
   return {success:true,result}
  }},
  file:{uploadFile:development?async()=>{throw Error('READ_ONLY')}:require('./protectedUpload')(wx,call,root)}
 }
}
