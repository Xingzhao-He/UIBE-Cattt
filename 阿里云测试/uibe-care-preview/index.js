'use strict'
// EMAS MPServerless: this function writes only its own private test collection.
const crypto=require('crypto')
const {ObjectId}=require('./bson/objectid')
const COLLECTION='UIBECATCarePreview',DOC='637072657669657700000001'
const host='example-space.cdn.bspapp.com'
const defaults={title:'',intro:'',inquiry:'',donationText:'',donationImage:'',posterImage:'',posterEnabled:false}
const initial=()=>({revision:0,settings:{...defaults},records:[],icons:[],statements:[]})
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const fail=code=>{throw Object.assign(new Error(code),{careCode:code})}
function text(v,n,needed=false){if(typeof v!=='string'||(needed&&!v.trim())||Array.from(v).length>n||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v))fail('INVALID');return v.trim()}
function asset(v){return typeof v==='string'&&v.startsWith('https://'+host+'/')&&v.length<=1200&&v.length>host.length+9&&!/[\s\\?#\x00-\x1f]/.test(v)&&!/(?:^|\/)\.{1,2}(?:\/|$)|%2e|%2f|%5c/i.test(v)?v:''}
const image=v=>v===''||asset(v)?v:fail('IMAGE')
function checked(v){if(!obj(v)||v.success===false||(v.errCode&&v.errCode!=='0'&&v.errCode!=='SUCCESS'))fail('UNAVAILABLE');return v}
// Same normalization as the live uibe-categories function. The cloud DB may return
// a native BSON ObjectId (with a byte buffer and prototype method), not JSON {$oid}.
// Used only on getInfo/DB responses. Never deserialize an arbitrary request as an ID.
function uid(v){
 const hex=/^[a-f\d]{24}$/i
 if(typeof v==='string'&&v.trim()===v&&v&&v.length<=192)return hex.test(v)?v.toLowerCase():v
 if(!obj(v))return ''
 const keys=Object.keys(v);let value
 if(keys.length===1&&keys[0]==='$oid')value=v.$oid
 else if(typeof v.toHexString==='function'&&!keys.some(k=>k[0]==='$')&&(v._bsontype==null||/^ObjectID$/i.test(v._bsontype))){
  try{value=v.toHexString()}catch(_){return ''}
 }else return ''
 return typeof value==='string'&&hex.test(value)?value.toLowerCase():''
}
async function find(db,n,q,opt){const rows=checked(await db.collection(n).find(q,opt)).result;if(!Array.isArray(rows))fail('UNAVAILABLE');return rows}
// EMAS 435928 documents result.user.userId; EMAS 435859 also consumes the bare
// getInfo response's userId. Accept wrappers of that same documented field only.
// uid/openId/oAuthUserId/service appId have no established equivalence to this roster.
function inspect(raw){
 const own=(o,k)=>obj(o)&&Object.prototype.hasOwnProperty.call(o,k)
 const kind=v=>v==null?(v===null?'null':'missing'):Array.isArray(v)?'array':typeof v
 const p=raw&&raw.result,u=raw&&raw.user
 const candidates=[raw,p,u,p&&p.user],keys=['root','result','user','resultUser']
 const ids=new Set(),shape={};let anonymous=false,malformed=false
 for(let i=0;i<candidates.length;i++){
  const o=candidates[i],s={type:kind(o)};shape[keys[i]]=s
  if(!obj(o))continue
  for(const k of ['userId','uid','userID','_id','oAuthUserId','authProvider','authType','success','errCode','data']){
   if(own(o,k))s[k]=kind(o[k])
  }
  if(own(o,'userId')){const id=uid(o.userId);if(id)ids.add(id);else malformed=true}
  for(const k of ['authType','authProvider','authorType'])if(own(o,k)&&o[k]==='anonymous')anonymous=true
 }
 if(anonymous)return {reason:'ANONYMOUS',shape}
 if(malformed||ids.size>1)return {reason:'AMBIGUOUS_IDENTITY',shape}
 if(ids.size===1)return {reason:'IDENTIFIED',id:[...ids][0],shape}
 return {reason:'NO_IDENTITY',shape}
}
async function permission(m){
 let a
 try{const raw=await m.user.getInfo();a=inspect(raw==null?null:checked(raw))}catch(_){a={reason:'PROFILE_ERROR',shape:{call:'failed'}}}
 const shape={default:a.shape}
 if(a.reason==='NO_IDENTITY'||a.reason==='PROFILE_ERROR'){
  try{const raw=await m.user.getInfo({authProvider:'wechat_openapi'});a=inspect(raw==null?null:checked(raw))}catch(_){a={reason:'PROFILE_ERROR',shape:{call:'failed'}}}
  shape.wechat=a.shape
 }
 if(a.reason!=='IDENTIFIED')return {reason:a.reason,shape}
 const id=a.id
 const variants=/^[a-f\d]{24}$/i.test(id)?[id,new ObjectId(id),{$regex:'^'+id+'$',$options:'i'}]:[id]
 for(const value of variants){
  const rows=await find(m.db,'UIBECATAdministrator',{userId:value},{projection:{userId:1},limit:1})
  if(rows.some(r=>r&&uid(r.userId)===id))return {reason:'ADMIN',shape}
 }
 return {reason:'NOT_ON_ROSTER',shape}}
function fields(o,keys){return obj(o)&&Object.keys(o).every(k=>keys.includes(k))}
function settings(old,patch){if(!fields(patch,Object.keys(defaults))||!Object.keys(patch).length)fail('INVALID');const next={...old}
 for(const [k,v] of Object.entries(patch)){
  if(k==='posterEnabled'){if(typeof v!=='boolean')fail('INVALID');next[k]=v}
  else if(k==='donationImage'||k==='posterImage')next[k]=image(v)
  else next[k]=text(v,k==='title'?32:500)
 }
 if(next.posterEnabled&&!asset(next.posterImage))fail('POSTER_REQUIRED')
 return next}
function record(v){if(!fields(v,['id','catId','catName','date','title','body']))fail('INVALID')
 const date=text(v.date,10,true),d=new Date(date+'T00:00:00Z')
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==date)fail('INVALID')
 const catId=text(v.catId||'',192),catName=text(v.catName||'',60);if(!!catId!==!!catName)fail('INVALID')
 return {id:v.id?text(v.id,32,true):crypto.randomBytes(12).toString('hex'),date,title:text(v.title,80,true),body:text(v.body,1600,true),catId,catName}}
const statementFormats=['pdf','xlsx','xls','docx','doc']
function statement(v,stored=false){
 if(!fields(v,['id','date','title','fileUrl','format','bytes']))fail('INVALID')
 const hasId=Object.prototype.hasOwnProperty.call(v,'id')
 if((stored||hasId)&&!(typeof v.id==='string'&&/^[0-9a-f]{24}$/.test(v.id)))fail('INVALID')
 const date=text(v.date,10,true),d=new Date(date+'T00:00:00Z')
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==date)fail('INVALID')
 const title=text(v.title,80,true),fileUrl=asset(v.fileUrl)
 if(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(title)||!fileUrl||!statementFormats.includes(v.format)||!fileUrl.toLowerCase().endsWith('.'+v.format)||!Number.isSafeInteger(v.bytes)||v.bytes<1||v.bytes>5242880)fail('INVALID')
 return {id:hasId?v.id:crypto.randomBytes(12).toString('hex'),date,title,fileUrl,format:v.format,bytes:v.bytes}
}
function view(doc){if(!doc)return initial()
 if(!Number.isSafeInteger(doc.revision)||doc.revision<1||!obj(doc.settings)||!Array.isArray(doc.records)||!Array.isArray(doc.icons))fail('UNAVAILABLE')
 const rows=doc.statements===undefined?[]:doc.statements
 if(!Array.isArray(rows)||rows.length>100)fail('UNAVAILABLE')
 return {revision:doc.revision,settings:settings(defaults,doc.settings),records:doc.records,icons:doc.icons,statements:rows.map(v=>statement(v,true))}}
// Read by scope, CAS by the database's original BSON _id. Fixed _id also serializes simultaneous first inserts.
async function load(db){const rows=await find(db,COLLECTION,{scope:'campus-preview'},{limit:2});if(rows.length>1)fail('UNAVAILABLE');return rows[0]}
async function main(ctx){try{
 const m=ctx&&ctx.mpserverless,q=ctx&&ctx.args;if(!m||!m.db||!obj(q))fail('NOT_READY')
 const action=q.action;if(!['read','permission','settings','record','icon','statement','deleteRecord'].includes(action))fail('INVALID')
 if(action!=='read'){const access=m.user?await permission(m):{reason:'NO_IDENTITY',shape:{api:'missing'}}
  if(action==='permission')return {ok:true,canManage:access.reason==='ADMIN',supportsStatements:true,supportsDeleteRecord:true,...access}
  if(access.reason!=='ADMIN')fail('FORBIDDEN')}
 const db=m.db,old=await load(db),s=view(old)
 if(action==='read')return {ok:true,supportsStatements:true,supportsDeleteRecord:true,...s}
 if(!Number.isSafeInteger(q.revision)||s.revision!==q.revision)fail('CONFLICT')
 if(action==='deleteRecord'){
  // The original id survives edits and reordering. Never delete by index, title or cat.
  if(!fields(q,['action','revision','id'])||typeof q.id!=='string'||q.id.length!==24||!/^[0-9a-f]{24}$/.test(q.id))fail('INVALID')
  if(!old)fail('NOT_FOUND')
  if(!old._id||old.scope!=='campus-preview'||q.revision<1||q.revision>=Number.MAX_SAFE_INTEGER||s.records.some(row=>!obj(row)))fail('UNVERIFIED')
  const matches=s.records.filter(row=>row.id===q.id)
  if(!matches.length)fail('NOT_FOUND')
  if(matches.length!==1)fail('UNVERIFIED')
  const records=s.records.filter(row=>row.id!==q.id),revision=s.revision+1
  // Only the activity array is changed; leave files, settings and future fields intact.
  const r=checked(await db.collection(COLLECTION).updateOne({_id:old._id,scope:'campus-preview',revision:q.revision},{$set:{records,revision}},{upsert:false}))
  const x=r.result||{},counts=[x.matchedCount,x.n,r.affectedDocs,x.modifiedCount,x.nModified,r.matchedCount,r.modifiedCount].filter(k=>k!==undefined)
  if(counts.length&&counts.every(k=>k===0))fail('CONFLICT')
  if(!counts.length||!counts.every(k=>k===1))fail('UNVERIFIED')
  return {ok:true,supportsStatements:true,supportsDeleteRecord:true,...s,records,revision,removedId:q.id}
 }
 if(action==='settings')s.settings=settings(s.settings,q.patch)
 if(action==='statement'){
  if(!fields(q,['action','revision','statement']))fail('INVALID')
  const v=statement(q.statement),i=s.statements.findIndex(row=>row.id===v.id)
  if(q.statement.id&&i<0)fail('NOT_FOUND')
  if(s.statements.some(row=>row.id!==v.id&&row.fileUrl===v.fileUrl))fail('DUPLICATE')
  if(i<0){if(s.statements.length>=100)fail('LIMIT');s.statements.unshift(v)}else s.statements[i]=v
  s.statements.sort((a,b)=>b.date.localeCompare(a.date))
 }
 if(action==='record'){
  const r=record(q.record),i=s.records.findIndex(x=>x.id===r.id)
  if(q.record.id&&i<0)fail('NOT_FOUND')
  if(!q.record.id&&s.records.length>=150)fail('LIMIT')
  if(i<0)s.records.unshift(r);else s.records[i]=r
  s.records.sort((a,b)=>b.date.localeCompare(a.date))
 }
 if(action==='icon'){
  const key=text(q.key,192,true),url=image(q.image);if(!url)fail('IMAGE')
  const fur=await find(db,'UIBECATCategories',{kind:'fur'},{limit:2})
  if(fur.length!==1||!Array.isArray(fur[0].items))fail('NOT_READY')
  const retired=Array.isArray(fur[0].retiredBuiltins)?fur[0].retiredBuiltins:[],keys=fur[0].items.map(r=>r&&r.key).filter(k=>!retired.includes(k));if(!keys.includes(key))fail('NOT_FOUND')
  s.icons=s.icons.filter(i=>keys.includes(i.key)&&i.key!==key);s.icons.push({key,image:url})
 }
 s.revision+=1;const col=db.collection(COLLECTION)
 if(!old){
  let r;try{r=checked(await col.insertOne({_id:DOC,scope:'campus-preview',...s}))}catch(e){if(await load(db))fail('CONFLICT');throw e}
  if(!((r.result&&r.result.insertedId)||r.insertedId||r.affectedDocs===1||(r.result&&r.result.insertedCount===1)))fail('UNVERIFIED')
 }else{
  const r=checked(await col.updateOne({_id:old._id,revision:q.revision},{$set:s})),x=r.result||{}
  const hits=[x.matchedCount,x.n,r.affectedDocs,x.modifiedCount,x.nModified].find(Number.isInteger)
  if(hits===0)fail('CONFLICT');if(hits!==1)fail('UNVERIFIED')
 }
 return {ok:true,supportsStatements:true,supportsDeleteRecord:true,...s}
 }catch(e){return {ok:false,code:e&&e.careCode||'UNAVAILABLE'}}}
module.exports=main
