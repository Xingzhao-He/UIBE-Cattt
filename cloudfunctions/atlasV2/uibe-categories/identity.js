'use strict'
const {ObjectId}=require('./bson/objectid')
const obj=o=>o!==null&&typeof o==='object'&&!Array.isArray(o),own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k),hex=s=>typeof s==='string'&&/^[0-9a-f]{24}$/i.test(s)
function uid(x){
 if(typeof x==='string')return x&&x.trim()===x&&x.length<=192?(hex(x)?x.toLowerCase():x):''
 if(!obj(x))return ''
 let s
 if(Object.keys(x).length===1&&own(x,'$oid'))s=x.$oid
 else if(typeof x.toHexString==='function'&&!Object.keys(x).some(k=>k.startsWith('$'))&&(!x._bsontype||/^objectid$/i.test(x._bsontype)))try{s=x.toHexString()}catch(_){}
 return hex(s)?s.toLowerCase():''
}
function checked(r){if(!obj(r)||r.success===false||(r.errCode&&r.errCode!=='0'&&r.errCode!=='SUCCESS'))throw Error('UNAVAILABLE');return r}
function profile(r){
 if(r==null)return {reason:'NO_IDENTITY'}
 checked(r);const ids=new Set()
 for(const part of [r,r.user,r.result,r.result&&r.result.user]){
  if(!obj(part))continue
  if(['authType','authorType','authProvider'].some(k=>own(part,k)&&part[k]==='anonymous'))return {reason:'ANONYMOUS'}
  if(own(part,'userId')){const s=uid(part.userId);if(!s)return {reason:'AMBIGUOUS_IDENTITY'};ids.add(s)}
 }
 return ids.size===1?{actor:[...ids][0]}:{reason:ids.size?'AMBIGUOUS_IDENTITY':'NO_IDENTITY'}
}
// Exact string and native BSON equality. Never trust a caller's claimed id, read
// the entire list, or truncate the BSON membership check to the first 64 people.
async function findRows(c,q,o){const r=checked(await c.find(q,o));if(!Array.isArray(r.result))throw Error('UNAVAILABLE');return r.result}
async function permission(m){
 if(!m||!m.user)return {reason:'NO_IDENTITY'}
 let p;try{p=profile(await m.user.getInfo())}catch(_){p={reason:'PROFILE_ERROR'}}
 if(p.reason==='NO_IDENTITY'||p.reason==='PROFILE_ERROR')try{p=profile(await m.user.getInfo({authProvider:'wechat_openapi'}))}catch(_){return {reason:'PROFILE_ERROR'}}
 if(p.reason)return p
 const c=m.db.collection('UIBECATAdministrator'),opts={limit:1,projection:{userId:1,name:1}}
 const queries=hex(p.actor)?[p.actor,new ObjectId(p.actor),{$regex:'^'+p.actor+'$',$options:'i'}]:[p.actor]
 for(const v of queries){const rows=await findRows(c,{userId:v},opts),match=rows.find(row=>row&&uid(row.userId)===p.actor);if(match)return {actor:p.actor,reason:'ADMIN',name:typeof match.name==='string'?match.name.slice(0,100):''}}
 return {actor:p.actor,reason:'NOT_ON_ROSTER'}
}
module.exports={permission:async m=>m.role,uid,hex,ObjectId,findRows,checked}
