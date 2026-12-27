'use strict'
const {permission,uid,hex,ObjectId,findRows,checked}=require('./identity')
const names=require('./nameKeys')
const obj=o=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&[Object.prototype,null].includes(Object.getPrototypeOf(o))
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k),only=(o,allowed)=>obj(o)&&Object.keys(o).every(k=>allowed.includes(k))
const docFields=('classification status gender nickName furColor isAdoption audioNumber isSterilization character firstSightingLocation firstSightingTime sterilizationTime birthTime location notes deathTime deathReason deliveryTime relationship relatedCats moreInformation missingTime appearance photos relationshipGraphs avatarUrl displayName addPhotoNumber lastEditTime lastEditAdministrator editRevision').split(' ')
const fail=code=>{throw new Error(code)}
function literal(v,d=0){if(d>7)return false;if(v===null||typeof v==='boolean'||Number.isFinite(v))return true;if(typeof v==='string')return v.length<=32768;if(Array.isArray(v))return v.length<=200&&v.every(x=>literal(x,d+1));return obj(v)&&Object.keys(v).length<=40&&Object.keys(v).every(k=>/^[^.$\u0000]{1,100}$/.test(k)&&!['constructor','prototype','__proto__'].includes(k)&&literal(v[k],d+1))}
function data(v,insert,name){
 if(!only(v,insert?[...docFields,'name']:docFields)||!literal(v)||typeof v.editRevision!=='string'||!v.editRevision.trim()||v.editRevision.length>128||JSON.stringify(v).length>300000)fail('INVALID')
 if(insert&&(!['name','classification','status'].every(k=>typeof v[k]==='string'&&v[k].trim())))fail('INVALID')
 const z={...v};delete z.lastEditAdministrator;if(name)z.lastEditAdministrator=name;return z
}
function key(s){return typeof s==='string'&&s&&s===s.trim()&&s.length<=192&&!/[\u0000-\u001f]/.test(s)}
function filter(f,remove,patch){
 if(!obj(f)||!key(f._id)||!only(f,remove?['_id','lastEditTime','editRevision']:['_id',...docFields]))fail('INVALID')
 const keys=Object.keys(f).filter(k=>k!=='_id');if(!keys.length||remove&&keys.length!==2)fail('INVALID')
 for(const k of keys){const v=f[k];if(!obj(v)||Object.keys(v).length!==1||!(own(v,'$eq')&&literal(v.$eq)||own(v,'$exists')&&v.$exists===false))fail('INVALID')}
 if(!remove){const business=Object.keys(patch).filter(k=>!['editRevision','lastEditTime','lastEditAdministrator','addPhotoNumber'].includes(k));if(!business.length||!business.every(k=>own(f,k)))fail('INVALID')}
 return {...f}
}
async function originalID(c,id){
 const vals=hex(id)?[id,new ObjectId(id)]:[id]
 const found=[]
 for(const x of vals){const rows=await findRows(c,{_id:x},{limit:2,projection:{_id:1}});for(const row of rows){if(!row||uid(row._id)!==uid(id))fail('UNVERIFIED');const previous=found.some(o=>typeof o===typeof row._id);if(!previous)found.push(row._id)}}
 if(found.length!==1)fail(found.length?'UNVERIFIED':'NOT_FOUND');return found[0]
}
async function activeAssignment(m,field,key){
 const rs=await findRows(m.db.collection('UIBECATCategories'),{kind:field==='classification'?'fur':'status'},{limit:2})
 if(rs.length!==1||!Array.isArray(rs[0].items)||!rs[0].items.some(r=>r&&r.key===key)||(rs[0].retiredBuiltins||[]).includes(key))fail('INVALID')
}
function count(r,keys){checked(r);for(const k of keys)for(const o of [r.result,r])if(o&&own(o,k)&&Number.isSafeInteger(o[k])&&o[k]>=0&&o[k]<=1)return o[k];fail('UNVERIFIED')}
module.exports=async function main(ctx){
 try{const m=ctx&&ctx.mpserverless,q=ctx&&ctx.args;if(!m||!m.db||!obj(q))fail('INVALID')
 const a=q.action;if(!['permission','insert','update','delete'].includes(a))fail('INVALID')
 if(!only(q,a==='permission'?['action']:a==='delete'?['action','filter']:a==='insert'?['action','data']:['action','filter','data']))fail('INVALID')
 const auth=await permission(m);if(a==='permission'){
  if(auth.reason==='ADMIN')return {ok:true,canManage:true,reason:'ADMIN',actor:auth.actor,name:auth.name}
  if(auth.reason==='NOT_ON_ROSTER')return {ok:true,canManage:false,reason:'NOT_ON_ROSTER',actor:auth.actor}
  return {ok:false,canManage:false,code:'IDENTITY_UNVERIFIED'}
 }
 if(auth.reason!=='ADMIN')fail(auth.reason==='NOT_ON_ROSTER'?'FORBIDDEN':'IDENTITY_UNVERIFIED')
 const c=m.db.collection('UIBECAT')
 if(a==='insert'){const v=data(q.data,true,auth.name);for(const k of ['status','classification'])await activeAssignment(m,k,v[k]);await names.prepareNew(c,v);const saved=checked(await names.save(c.insertOne(v))),r=saved.result||{};const n=uid(r.insertedId||saved.insertedId)?1:count(saved,['insertedCount','affectedDocs','n']);return {ok:true,result:{insertedCount:n}}}
 const v=a==='update'?data(q.data,false,auth.name):null,f=filter(q.filter,a==='delete',v);f._id=await originalID(c,f._id)
 if(a==='update'){for(const k of ['status','classification'])if(own(v,k))await activeAssignment(m,k,v[k]);if(own(v,'displayName'))await names.prepareRename(c,v,f);return {ok:true,result:{matchedCount:count(await names.save(c.updateOne(f,{$set:v},{upsert:false})),['matchedCount','n','affectedDocs','modifiedCount','nModified'])}}}
 return {ok:true,result:{deletedCount:count(await c.deleteOne(f),['deletedCount','n','affectedDocs'])}}
 }catch(e){return {ok:false,code:['FORBIDDEN','IDENTITY_UNVERIFIED','UNVERIFIED','INVALID','NOT_FOUND','DUPLICATE_NAME'].includes(e&&e.message)?e.message:'UNAVAILABLE'}}
}
