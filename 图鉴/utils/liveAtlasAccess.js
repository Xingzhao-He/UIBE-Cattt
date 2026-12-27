'use strict'
// The client never writes archive documents or reads the directory of administrators.
// The server derives identity for each operation. Client-side checks only guard UX.
const expected=require('./atlasClient').expectedId
const own=(o,k)=>o&&Object.prototype.hasOwnProperty.call(o,k)
const obj=o=>o!==null&&typeof o==='object'&&!Array.isArray(o)
const only=(o,keys)=>obj(o)&&Object.keys(o).length===keys.length&&keys.every(k=>own(o,k))
const fail=()=>Object.assign(new Error('当前微信未获图鉴管理权限，请返回查猫首页重新确认。'),{code:'ATLAS_ADMIN_REQUIRED'})
const unknown=()=>Object.assign(new Error('暂未核实图鉴管理权限，请稍后重试。'),{code:'ATLAS_ROLE_UNVERIFIED'})
const careFail=code=>Object.assign(new Error(code==='CARE_ROSTER'?'当前微信没有活动公示的编辑权限。':'暂未核实活动公示权限，请稍后重试。'),{code})
const denied=async()=>{throw fail()}
const ok=r=>r&&(r.success===undefined||r.success===true)&&(!r.errCode||r.errCode==='0'||r.errCode==='SUCCESS')
function id(v){
 if(typeof v==='string'&&v===v.trim()&&v.length&&v.length<=192)return /^[a-f\d]{24}$/i.test(v)?v.toLowerCase():v
 return only(v,['$oid'])&&/^[a-f\d]{24}$/i.test(v.$oid)&&typeof v.$oid==='string'?v.$oid.toLowerCase():''
}
const one=q=>obj(q)&&own(q,'_id')&&typeof q._id==='string'&&q._id.trim()!==''&&q._id.length<=256
const categoryKind=s=>s==='fur'||s==='status'
module.exports=function liveAtlasAccess(raw,wxApi){
 let confirmed='',seq=0,pending=null
 // The experience build uses the real activity journal. Keep the source channel
 // separate so a channel change invalidates any permission check already in flight.
 const services={develop:'uibe-care-preview',trial:'uibe-care-live',release:'uibe-care-live'}
 function channel(){try{const info=wxApi.getAccountInfoSync().miniProgram;return !raw.atlasAppMismatch&&info.appId===expected&&own(services,info.envVersion)?info.envVersion:''}catch(_){return ''}}
 function enabled(){return !!channel()}
 async function gateway(args){const r=await raw.function.invoke('uibe-atlas-write',args);if(!ok(r)||!r.result)throw Error('图鉴管理服务暂未就绪，请稍后重试。')
  const v=r.result;if(!v.ok){if(v.code==='FORBIDDEN')throw fail();
   if(v.ok===false&&v.code==='DUPLICATE_NAME'&&['insert','update'].includes(args.action))
    throw Object.assign(new Error('已有猫咪使用这个大名，请换一个'),{code:'DUPLICATE_NAME'});
   throw Error('图鉴管理服务尚未确认保存，请刷新核对。')}return v}
 async function profile(){
  let r;try{r=await raw.user.getInfo({authProvider:'wechat_openapi'})}catch(_){throw unknown()}
  if(!ok(r))throw unknown();const ids=new Set()
  for(const p of [r,r.result,r.user,r.result&&r.result.user]){if(!obj(p))continue
   if(['authType','authorType','authProvider'].some(k=>own(p,k)&&p[k]==='anonymous'))throw unknown()
   if(own(p,'userId')){const v=id(p.userId);if(!v)throw unknown();ids.add(v)}}
  if(ids.size!==1)throw unknown();const userId=[...ids][0]
  return {success:true,result:{user:{userId}}}
 }
 async function current(){return (await profile()).result.user.userId}
 async function lookup(me){
  let v;try{v=await gateway({action:'permission'})}catch(_){throw unknown()}
  if(v.ok!==true||id(v.actor)!==me)throw unknown()
  if(v.canManage===true&&(v.reason===undefined||v.reason==='ADMIN'))return {userId:me,name:typeof v.name==='string'?v.name:''}
  if(v.canManage===false&&(v.reason===undefined||v.reason==='NOT_ON_ROSTER'))return null
  throw unknown()
 }
 async function role(q,o){
  if(!enabled())return {success:true,result:[]}
  if(!only(q,['userId'])||!id(q.userId)||!only(o,['limit'])||o.limit!==1)throw fail()
  const wanted=id(q.userId)
  if(pending&&pending.id===wanted)return pending.result
  if(confirmed!==wanted||pending){seq++;confirmed=''}
  const n=seq,job={id:wanted};pending=job
  job.result=(async()=>{
   try{
    const me=await current();if(!me||me!==wanted)throw unknown()
    const row=await lookup(me);if(seq!==n||pending!==job||!enabled())throw fail()
    if(!row){confirmed='';seq++}else confirmed=me
    return {success:true,result:row?[row]:[]}
   }catch(e){if(pending===job){confirmed='';seq++}throw e}
   finally{if(pending===job)pending=null}
  })()
  return job.result
 }
 async function write(op){
  const me=confirmed,mark=seq
  if(!me||!enabled())throw fail()
  const u=await current()
  if(u!==me||!(await lookup(me))||confirmed!==me||seq!==mark||!enabled())throw fail()
  return op()
 }
 // Consult only the care service fixed to this build. It independently authorizes all
 // content writes; none of its permissions populate confirmed or grant atlas writes.
 async function careCall(mode,job){
  if(!mode||mode!==channel())throw careFail('CARE_CHECK')
  const r=await raw.function.invoke(services[mode],job),v=r&&r.result
  if(!ok(r)||!v||mode!==channel()||(mode==='develop'?own(v,'channel')&&v.channel!=='develop':v.channel!=='release'))throw careFail('CARE_CHECK')
  return r
 }
 async function careCheck(mode){
  let me,r,again
  try{me=await current();r=await careCall(mode,{action:'permission'});again=await current()}catch(_){throw careFail('CARE_CHECK')}
  const v=r.result
  if(!me||me!==again||mode!==channel()||v.ok!==true||typeof v.canManage!=='boolean'||(own(v,'actor')&&id(v.actor)!==me))throw careFail('CARE_CHECK')
  if(v.canManage!== (v.reason==='ADMIN'))throw careFail('CARE_CHECK')
  return r
 }
 async function careWrite(action,send){
  const mode=channel(),r=await careCheck(mode),v=r.result
  if(!v.canManage)throw careFail(v.reason==='NOT_ON_ROSTER'?'CARE_ROSTER':'CARE_CHECK')
  if(action==='statement'&&v.supportsStatements!==true)throw careFail('CARE_CHECK')
  if(action==='deleteRecord'&&v.supportsDeleteRecord!==true)throw careFail('CARE_CHECK')
  if(mode!==channel())throw careFail('CARE_CHECK')
  return send(mode)
 }
 function localPhoto(v){return typeof v==='string'&&v.length<=1200&&/^(?:wxfile:\/\/|https?:\/\/(?:tmp|usr)\/)/i.test(v)&&!/\\|[?#\s\x00-\x1f]|(?:^|\/)\.\.(?:\/|$)|%(?:2e|2f|5c)/i.test(v)&&/\.(?:jpe?g|png|gif|image)$/i.test(v)}
 function statement(o){
  const mime=require('./statementFile').types,format=o&&typeof o.extension==='string'&&o.extension.startsWith('.')?o.extension.slice(1):''
  if(!only(o,['filePath','fileSize','extension','headers'])||!Number.isSafeInteger(o.fileSize)||o.fileSize<1||o.fileSize>5242880||!own(mime,format)||!only(o.headers,['contentType'])||o.headers.contentType!==mime[format]||!wxApi.env||typeof wxApi.env.USER_DATA_PATH!=='string')return false
  const dir=wxApi.env.USER_DATA_PATH+'/'
  return typeof o.filePath==='string'&&o.filePath.startsWith(dir)&&/^mm-statement-[a-z0-9]+-[a-z0-9]+\.(?:pdf|xlsx?|docx?)$/.test(o.filePath.slice(dir.length))&&o.filePath.endsWith(o.extension)
 }
 function coll(n){
  const unavailable={find:denied,insertOne:denied,updateOne:denied,deleteOne:denied,updateMany:denied,deleteMany:denied}
  if(n==='UIBECATAdministrator')return {...unavailable,find:role}
  if(n!=='UIBECAT')return unavailable
  return {...unavailable,find:(...a)=>raw.db.collection(n).find(...a),
   insertOne:v=>obj(v)&&typeof v.name==='string'&&v.name.trim()&&v.editRevision?write(async()=>({success:true,result:(await gateway({action:'insert',data:v})).result})):denied(),
   updateOne:(q,delta,o)=>one(q)&&only(delta,['$set'])&&obj(delta.$set)&&delta.$set.editRevision&&only(o,['upsert'])&&o.upsert===false?write(async()=>({success:true,result:(await gateway({action:'update',filter:q,data:delta.$set})).result})):denied(),
   deleteOne:q=>one(q)&&own(q,'lastEditTime')&&own(q,'editRevision')?write(async()=>({success:true,result:(await gateway({action:'delete',filter:q})).result})):denied()}
 }
 return {careAccessVersion:1,atlasAppMismatch:raw.atlasAppMismatch===true,options:raw.options,user:{getInfo:profile},db:{collection:coll},
  file:{uploadFile:o=>only(o,['filePath'])&&typeof o.filePath==='string'&&o.filePath.length>0?write(()=>raw.file.uploadFile(o)):denied(),
   uploadStatement:o=>statement(o)?write(()=>raw.file.uploadFile(o)):denied(),
   uploadCareStatement:o=>statement(o)?careWrite('statement',()=>raw.file.uploadFile(o)):denied(),
   uploadCareImage:o=>only(o,['filePath'])&&localPhoto(o.filePath)?careWrite('image',()=>raw.file.uploadFile(o)):denied()},
  function:{invoke:(name,args)=>{
   if(name==='atlas-care'&&obj(args)){
    const mode=channel();if(!mode)return denied()
    if(args.action==='read')return careCall(mode,{action:'read'})
    if(args.action==='permission')return careCheck(mode)
    if(args.action==='deleteRecord')return only(args,['action','id','revision'])&&typeof args.id==='string'&&args.id.length===24&&/^[a-f0-9]{24}$/.test(args.id)&&Number.isSafeInteger(args.revision)&&args.revision>=0?careWrite(args.action,mode=>careCall(mode,args)):denied()
    return ['settings','record','icon','statement'].includes(args.action)?careWrite(args.action,mode=>careCall(mode,args)):denied()
   }
   if(name!=='uibe-categories'||!obj(args)||!categoryKind(args.kind))return denied()
   if(args.action==='list')return raw.function.invoke(name,{action:'list',kind:args.kind})
   if(!['add','rename','remove'].includes(args.action))return denied()
   return write(()=>raw.function.invoke(name,args))
  }}}
}
