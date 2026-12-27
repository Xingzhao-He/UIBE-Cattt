'use strict'
const test=require('node:test'),a=require('node:assert/strict')
const svc=require('../cloudfunctions/catAtlasNotesTrial/service'),{makeStore,ROLES,OWNER_SEAL}=require('../cloudfunctions/catAtlasNotesTrial/store')
const ctx=n=>({APPID:svc.APP,ENV:svc.ENV,OPENID:'offline-handoff-'+n}),[lead,next,third,outsider]=['original','next','third','member'].map(ctx)
const cfg={runtime:svc.ENV,moderators:[svc.enroll(lead)]},day=86400000,T=1800000000000
function rig(){let docs=new Map(),tail=Promise.resolve(),hook,time=T
 const coll=m=>({where:({_id:k})=>({limit:()=>({get:async()=>({data:m.has(k)?[structuredClone(m.get(k))]:[]})})}),add:async({data})=>{if(m.has(data._id))throw Error('duplicate');m.set(data._id,structuredClone(data))},doc:k=>({get:async()=>({data:structuredClone(m.get(k))}),set:async({data})=>m.set(k,{...structuredClone(data),_id:k}),remove:async()=>m.delete(k)})})
 const db={collection:()=>coll(docs),runTransaction:async cb=>{if(hook){const h=hook;hook=null;await h()}const run=tail.then(async()=>{const clone=structuredClone(docs);await cb({collection:()=>coll(clone)});docs.clear();for(const [k,v] of clone)docs.set(k,v)});tail=run.catch(()=>{});return run}}
 const st=makeStore(db),call=(c,action,fields={})=>svc.run({action,expectedActor:svc.enroll(c),...fields},c,cfg,st,()=>time)
 const grant=async(c,label,by=lead)=>{const i=await call(by,'reviewerInvite',{label});a.ok(i.ok);const p=await call(c,'reviewerClaim',{token:i.token});a.ok(p.ok);a.ok((await call(by,'reviewerApprove',{id:i.id,codeForOwner:p.codeForOwner})).ok);return i.id}
 const start=async(by,g)=>{const v=await call(by,'ownerHandoffStart',{reviewerId:g});a.ok(v.ok);return (await call(by,'ownerHandoffStatus')).pending}
 return {call,grant,start,st,doc:k=>docs.get(k),delete:k=>docs.delete(k),set:(k,v)=>docs.set(k,v),time:t=>time=t,between:h=>hook=h}
}
test('only addressed WeChat accepts; owner changes atomically, former owner becomes removable reviewer, old invites void',async()=>{
 const x=rig(),c=x.call,g=await x.grant(next,'接任同学');await x.grant(third,'第三位')
 a.equal((await c(outsider,'ownerHandoffStatus')).ok,false);const i=await c(lead,'reviewerInvite',{label:'交接前的邀请'})
 const h=await x.start(lead,g);a.equal(h.direction,'outgoing');a.equal(h.expiresAt,T+day);a.equal((await c(lead,'ownerHandoffStatus')).serverNow,T);a.equal((await c(next,'ownerHandoffStatus')).pending.direction,'incoming');a.equal((await c(third,'ownerHandoffStatus')).pending,null)
 for(const who of [lead,third,outsider])a.equal((await c(who,'ownerHandoffAccept',{id:h.id})).ok,false)
 a.equal((await c(next,'ownerHandoffAccept',{id:h.id,expectedActor:svc.enroll(lead)})).ok,false)
 a.equal((await c(next,'login')).canManageReviewers,false);a.equal((await c(lead,'login')).canManageReviewers,true)
 const accepted=await Promise.all([c(next,'ownerHandoffAccept',{id:h.id}),c(next,'ownerHandoffAccept',{id:h.id})]);a.equal(accepted.filter(x=>x.ok).length,1)
 const old=await c(lead,'login'),now=await c(next,'login');a.ok(old.canModerate&&!old.canManageReviewers&&now.canModerate&&now.canManageReviewers)
 a.ok((await c(lead,'queue')).ok);a.equal((await c(lead,'reviewerInvite',{label:'旧权限'})).ok,false)
 a.equal((await c(outsider,'reviewerClaim',{token:i.token})).ok,false);const roles=await c(next,'reviewerList');a.deepEqual(roles.invites,[]);a.equal(roles.reviewers.length,2)
 const former=x.doc(ROLES).roles.grants.find(x=>x.actor===svc.enroll(lead));a.ok(former);a.ok((await c(next,'reviewerRemove',{id:former.id})).ok)
 a.equal((await c(lead,'queue')).ok,false);a.equal((await c(lead,'login')).canModerate,false)
 const g3=x.doc(ROLES).roles.grants.find(x=>x.actor===svc.enroll(third));const h2=await x.start(next,g3.id);a.ok((await c(third,'ownerHandoffAccept',{id:h2.id})).ok);a.ok((await c(third,'login')).canManageReviewers);a.ok(!(await c(next,'login')).canManageReviewers)
})
test('cancel/expire/demote/replace and fake targets cannot be accepted; retries cannot extend deadline',async()=>{
 const x=rig(),c=x.call,g=await x.grant(next,'接任同学'),g2=await x.grant(third,'审阅员')
 a.equal((await c(lead,'ownerHandoffStart',{reviewerId:svc.enroll(outsider)})).ok,false);a.equal((await c(next,'ownerHandoffStart',{reviewerId:g2})).ok,false)
 let h=await x.start(lead,g);x.time(T+1000);a.equal((await x.start(lead,g)).expiresAt,h.expiresAt);a.equal((await c(lead,'ownerHandoffStart',{reviewerId:g2})).ok,false)
 a.equal((await c(third,'ownerHandoffCancel',{id:h.id})).ok,false);a.ok((await c(lead,'ownerHandoffCancel',{id:h.id})).ok)
 a.equal((await c(next,'ownerHandoffAccept',{id:h.id})).ok,false);h=await x.start(lead,g)
 x.between(()=>x.time(h.expiresAt));a.equal((await c(next,'ownerHandoffAccept',{id:h.id})).ok,false);a.equal((await c(next,'ownerHandoffStatus')).pending,null)
 h=await x.start(lead,g2);a.ok((await c(lead,'reviewerRemove',{id:g2})).ok);a.equal((await c(lead,'ownerHandoffStatus')).pending,null);a.equal((await c(third,'ownerHandoffAccept',{id:h.id})).ok,false)
})
test('stale original owner writes reauthorize inside transaction; corrupt/absent migrated registry does not re-bootstrap',async()=>{
 const x=rig(),c=x.call,g=await x.grant(next,'接任'),h=await x.start(lead,g)
 x.between(async()=>{a.ok((await c(next,'ownerHandoffAccept',{id:h.id})).ok)})
 a.equal((await c(lead,'reviewerInvite',{label:'已不在位'})).ok,false)
 const role=structuredClone(x.doc(ROLES)),seal=structuredClone(x.doc(OWNER_SEAL));a.ok(seal)
 const closed=async()=>{for(const who of [lead,next]){let res;try{res=await c(who,'ownerHandoffStatus')}catch(_){continue}a.equal(res.ok,false)}}
 x.delete(ROLES);await closed();x.set(ROLES,role);x.delete(OWNER_SEAL);await closed();x.set(OWNER_SEAL,seal)
 const bad=structuredClone(role);bad.roles.owner=svc.enroll(third);x.set(ROLES,bad);await closed()
})
test('new lead can revoke original lead during a pending photo read; a stale prior login confers no review or invite access',async()=>{
 const x=rig(),c=x.call,g=await x.grant(next,'下任'),h=await x.start(lead,g)
 const bytes=require('../cloudfunctions/catAtlasNotesTrial/vendor/jpeg-js').encode({width:1,height:1,data:Buffer.alloc(4,210)},80).data.toString('base64')
 const pic=await c(outsider,'upload',{data:bytes,requestId:'pending-image'}),n=await c(outsider,'submit',{catId:'cat',catName:'小猫',comment:'一张测试图片',stars:5,images:[pic.id],requestId:'hello'})
 a.ok(n.ok);a.ok((await c(lead,'login')).canManageReviewers);a.ok((await c(next,'ownerHandoffAccept',{id:h.id})).ok)
 const prev=x.doc(ROLES).roles.grants.find(q=>q.actor===svc.enroll(lead));const file=x.st.blob;x.st.blob=async key=>{x.st.blob=file;a.ok((await c(next,'reviewerRemove',{id:prev.id})).ok);return file(key)}
 a.equal((await c(lead,'image',{id:pic.id})).ok,false);a.equal((await c(lead,'moderate',{id:n.id,decision:'reject',reason:'测试'})).ok,false)
 a.equal((await c(lead,'reviewerInvite',{label:'重新申请'})).ok,false);a.ok((await c(next,'image',{id:pic.id})).ok);a.deepEqual((await c(outsider,'mine')).items.map(r=>r.status),['pending'])
})
