'use strict'
// One fixed acceptance record, not a general announcement deletion API.
const date='2026-11-13',body='功能验证用；不是实际活动，无须报名。核验编号：963fc68a635dbbe0b020f429'
const title='活动发布权限验证（临时）',scope='campus-release'
const fail=code=>({ok:false,code}),keys=(s,x)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===s
function match(r,id){return keys('body,catId,catName,date,id,title',r)&&r.id===id&&typeof id==='string'&&/^[a-f0-9]{24}$/.test(id)&&r.body===body&&r.catId===''&&r.catName===''&&r.title===title&&r.date===date}
function valid(r){return r&&typeof r==='object'&&r.success!==false&&(!r.errCode||['0','SUCCESS'].includes(r.errCode))}
module.exports=async function(ctx,permission){
 const q=ctx.args,p=q.record,rev=q.revision
 if(!keys('action,record,revision',q)||!p||!match(p,p.id)||!Number.isSafeInteger(rev)||rev<1||rev>=Number.MAX_SAFE_INTEGER)return fail('INVALID')
 const m=ctx.mpserverless;if(!m||!m.user||!m.db||(await permission(m)).reason!=='ADMIN')return fail('FORBIDDEN')
 const c=m.db.collection('UIBECATCareLive'),ret=await c.find({scope},{limit:2})
 if(!valid(ret)||!Array.isArray(ret.result)||ret.result.length!==1)return fail('UNVERIFIED')
 const d=ret.result[0];if(!d||!d._id||d.scope!==scope||!Array.isArray(d.records)||!Number.isSafeInteger(d.revision)||d.records.some(x=>!x||typeof x!=='object'))return fail('UNVERIFIED')
 if(d.revision!==rev)return fail('CONFLICT')
 if(!d.records.some(x=>x.id===p.id))return fail('NOT_FOUND')
 if(d.records.filter(x=>x.id===p.id).length!==1||d.records.filter(x=>x.body===body).length!==1||!d.records.some(x=>match(x,p.id)))return fail('DRIFT')
 const next=await c.updateOne({_id:d._id,scope,revision:rev},{$set:{records:d.records.filter(x=>x.id!==p.id),revision:rev+1}},{upsert:false})
 if(!valid(next))return fail('UNVERIFIED')
 const x=next.result||{},hits=[x.matchedCount,x.n,next.affectedDocs,x.modifiedCount,x.nModified].find(Number.isInteger)
 return hits===1?{ok:true,removedId:p.id,revision:rev+1}:fail(hits===0?'CONFLICT':'UNVERIFIED')
}
