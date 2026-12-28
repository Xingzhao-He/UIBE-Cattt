'use strict'
const cloud=require('wx-server-sdk')
const {createHash}=require('crypto')
const {verified}=require('./bootstrap')
const reviewers=require('./reviewers')
const {run}=require('./service')
const env='example-cloud-env'
const collection='mm_atlas_v2'
cloud.init({env:cloud.DYNAMIC_CURRENT_ENV})
const db=cloud.database({throwOnNotFound:false})
function identify(c){
 if(!c||typeof c.OPENID!=='string'||!c.OPENID||c.OPENID.length>192||c.OPENID.trim()!==c.OPENID||
 /[\x00-\x1f]/.test(c.OPENID)||c.APPID!=='touristappid'||(c.ENV||process.env.TCB_ENV)!==env||
 process.env.TCB_ENV&&process.env.TCB_ENV!==env||c.FROM_APPID&&c.FROM_APPID!==c.APPID||
 c.FROM_OPENID&&c.FROM_OPENID!==c.OPENID)throw Error('WRONG_CONTEXT')
 // Identical to catAtlasNotes/production.actor. Never trust client login flags.
 return createHash('sha256').update('cat-community-trial-v1\0'+c.APPID+'\0'+c.OPENID).digest('hex').slice(0,32)
}
async function access(store,actor){
 const seed=process.env.MM_NOTES_OWNER_SEED
 if(!/^[0-9a-f]{32}$/.test(seed||''))throw Error('NOT_CONFIGURED')
 const notes=store.collection('mm_notes_v1')
 const r=await notes.doc('roles').get()
 const z=await notes.doc('seal').get()
 const roles=verified(r.data,z.data,{seed,env,channel:'release'})
 if(!roles)throw Error('NOT_CONFIGURED')
 const admin=reviewers.has({roles},actor,seed)
 return {actor,reason:admin?'ADMIN':'NOT_ON_ROSTER',name:admin?(reviewers.current({roles},seed)===actor?'审核组长':'审核员'):''}
}
exports.main=async event=>{
 const actor=identify(cloud.getWXContext())
 const {service,args}=event
 if(service==='self')return {actor}
 if(service==='media')return require('./media').upload(cloud,db.collection(collection),actor,args,async()=>{
  if((await access(db,actor)).reason!=='ADMIN')throw Error('FORBIDDEN')
 })
 if(!['find','uibe-atlas-write','uibe-categories','uibe-care-live'].includes(service)||!args)throw Error('INVALID')
 const permission=service==='uibe-atlas-write'&&args.action==='permission'
 const read=service==='find'||permission||service==='uibe-categories'&&args.action==='list'||
  service==='uibe-care-live'&&['permission','read'].includes(args.action)
 async function execute(store){
  let role={actor,reason:'NOT_ON_ROSTER',name:''}
  if(!read||permission||args.action==='permission')role=await access(store,actor)
  else if(service==='find'){
   try{role=await access(store,actor)}catch(_){ /* public fields only */ }
  }
  const admin=role.reason==='ADMIN'
  if(permission)return {ok:true,actor,reason:role.reason,name:role.name,canManage:admin}
  if(!read&&!admin)return {ok:false,code:'FORBIDDEN'}
  if(!read)await require('./media').verify(store.collection(collection),args)
  const ref=store.collection(collection).doc('catalog')
  const doc=(await ref.get()).data
  if(!doc||!Number.isSafeInteger(doc.version))throw Error('NOT_READY')
  const {result,dirty}=await run(doc,role,event)
  if(dirty){
   if(read||!admin)throw Error('FORBIDDEN')
   const {version,UIBECAT,UIBECATCategories,UIBECATCareLive}=doc
   const saved=await ref.update({data:{UIBECAT,UIBECATCategories,UIBECATCareLive,version:version+1}})
   if(saved?.stats?.updated!==1)throw Error('CONFLICT')
  }
  return result
 }
 if(read)return execute(db)
 // A concurrent revoke or handoff changes the transaction read set. Retry from current roles.
 let result
 await db.runTransaction(async tx=>{result=await execute(tx)})
 if(!result)throw Error('NO_RECEIPT')
 return result
}
