'use strict'
// Front-end display only. The adapter checks the signed-in identity on the server,
// including on each mutation; neither local state nor a forum role grants access.
const latest=new WeakMap()
const ok=r=>r&&r.success!==false&&(!r.errCode||r.errCode==='0'||r.errCode==='SUCCESS')
function userKey(v){
 if(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===1&&typeof v.$oid==='string'&&/^[\da-f]{24}$/i.test(v.$oid))return v.$oid.toLowerCase()
 return typeof v==='string'&&v.trim()===v&&v.length&&v.length<=192&&!/[\x00-\x1f\x7f]/.test(v)?(/^[\da-f]{24}$/i.test(v)?v.toLowerCase():v):''
}
async function checkSelf(app,visible=()=>true){
 const g=app.globalData,job={};latest.set(app,job)
 const current=()=>latest.get(app)===job&&visible()
 g.isAdministrator=false;g.Administrator=undefined
 let session,id=''
 try{
  if(app.ensureSession){session=app.ensureSession();await session}
  const u=await app.mpServerless.user.getInfo({authProvider:'wechat_openapi'})
  if(!current())return {state:'superseded'}
  id=userKey(u&&u.result&&u.result.user&&u.result.user.userId);if(!ok(u)||!id)throw Error()
  // The public adapter routes this exact self-only query to uibe-atlas-write.
  const r=await app.mpServerless.db.collection('UIBECATAdministrator').find({userId:id},{limit:1})
  if(!current())return {state:'superseded'}
  if(!ok(r)||!Array.isArray(r.result)||r.result.length>1)throw Error()
  if(!r.result.length)return {state:'member',userId:id}
  const row=r.result[0];if(!row||userKey(row.userId)!==id)throw Error()
  g.isAdministrator=true;g.Administrator=typeof row.name==='string'?row.name:''
  return {state:'admin',userId:id}
 }catch(_){
  if(!current())return {state:'superseded'}
  if(!id&&session&&app._session===session)app._session=null
  return {state:'unavailable'}
 }
}
module.exports={checkSelf}
