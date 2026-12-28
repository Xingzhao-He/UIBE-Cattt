'use strict'
const crypto=require('crypto'),aliases=require('./aliases')
const ok=(x={})=>({ok:true,...x}),err=(code,message)=>({ok:false,code,message}),pass=reply=>({reply}),no=()=>err('FORBIDDEN','当前微信没有这项权限。')
const old=()=>err('INVITE_UNAVAILABLE','邀请已失效或不属于当前微信。'),bad=()=>err('INVALID','请核对这次操作的信息。'),quota=()=>err('REVIEWER_LIMIT','审核员名额或待处理邀请已满。')
const id=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s),tokenHash=s=>crypto.createHash('sha256').update('review-invite-v1\0'+s).digest('hex')
const rand=()=>crypto.randomBytes(16).toString('hex'),validLabel=s=>typeof s==='string'&&s===s.trim()&&Array.from(s).length>=1&&Array.from(s).length<=32&&!/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/.test(s)
const keys={reviewerDirect:['label'],reviewerAccept:['token'],reviewerList:[],reviewerInvite:['label'],reviewerClaim:['token'],reviewerApprove:['id','codeForOwner'],reviewerRemove:['id'],reviewerCancel:['id'],reviewerCandidates:[],reviewerPromote:['noteId'],ownerHandoffStatus:[],ownerHandoffStart:['reviewerId'],ownerHandoffCancel:['id'],ownerHandoffAccept:['id']}
const unavailable=()=>err('HANDOFF_UNAVAILABLE','这次交接已失效或不属于当前微信，请刷新。')
const freshRoles=()=>({owner:'',grants:[],invites:[]})
function assertRoles(r){
 if(!r||!Array.isArray(r.grants)||r.grants.length>12||!Array.isArray(r.invites)||r.invites.length>12||!(id(r.owner)||r.owner===''&&!r.grants.length&&!r.invites.length))throw Error('invalid reviewer registry')
 const ids=new Set(),actors=new Set(),hashes=new Set()
 for(const g of r.grants){if(!g||g.sourceCatName!==undefined&&(typeof g.sourceCatName!=='string'||g.sourceCatName.length>240)||g.sourceExcerpt!==undefined&&(typeof g.sourceExcerpt!=='string'||g.sourceExcerpt.length>240)||!id(g.actor)||g.actor===r.owner||!id(g.id)||!validLabel(g.label)||ids.has(g.id)||actors.has(g.actor))throw Error('invalid reviewer grant');ids.add(g.id);actors.add(g.actor)}
 for(const i of r.invites){
 if(i&&Object.hasOwn(i,'target')&&(!id(i.target)||i.target===r.owner||i.actor||i.proof||i.misses))throw Error('invalid invitation target')
 if(!i||!id(i.id)||ids.has(i.id)||typeof i.key!=='string'||!/^[a-f0-9]{64}$/.test(i.key)||hashes.has(i.key)||!validLabel(i.label)||!Number.isSafeInteger(i.expiresAt)||(!id(i.actor)&&i.actor!=='')||i.actor===r.owner||!(i.actor?/^\d{6}$/.test(i.proof):i.proof==='')||!Number.isInteger(i.misses)||i.misses<0||i.misses>=5)throw Error('invalid reviewer invite');ids.add(i.id);hashes.add(i.key)
 }
 if(Object.prototype.hasOwnProperty.call(r,'handoffEpoch')&&(!Number.isSafeInteger(r.handoffEpoch)||r.handoffEpoch<1||!id(r.owner)||!id(r.origin)))throw Error('invalid owner generation')
 if(Object.prototype.hasOwnProperty.call(r,'origin')&&!Object.prototype.hasOwnProperty.call(r,'handoffEpoch'))throw Error('unbound owner origin')
 if(Object.prototype.hasOwnProperty.call(r,'handoff')){const h=r.handoff;if(!h||!id(h.id)||!id(h.by)||h.by!==r.owner||ids.has(h.id)||!id(h.target)||!id(h.grant)||!Number.isSafeInteger(h.expiresAt)||h.expiresAt<=0||!r.grants.some(g=>g.id===h.grant&&g.actor===h.target))throw Error('invalid pending owner handoff')}
 return r
}
const registry=s=>assertRoles(s.roles===undefined?freshRoles():s.roles)
// Legacy owner is allowed only on an untransferred registry bound to this seed.
// A migrated private registry has a paired seal checked by the store for every role read/write.
function current(s,seed){const r=registry(s);return !id(seed)?'':r.handoffEpoch?(r.origin===seed?r.owner:''):(!r.owner||r.owner===seed?seed:'')}
function delegated(s,me,seed){const r=registry(s);return !!(current(s,seed)&&r.grants.some(g=>g.actor===me))}
function snapshot(store){return store.readRoles?store.readRoles().then(roles=>({roles})):store.read(false,true)}
const has=(s,me,seed)=>current(s,seed)===me||delegated(s,me,seed)
function noteLabel(s,n){
 const p=aliases.profile(s,n.owner)
 const name=validLabel(n.authorName)?n.authorName:p&&validLabel(p.defaultName)?p.defaultName:'该留言的作者'
 return name
}
function candidates(s,r,owner){const skip=new Set([owner,...r.grants.map(g=>g.actor)]),items=[]
 for(const n of s.notes.slice().sort((a,b)=>b.seq-a.seq)){
  if(n.status!=='approved'||!id(n.id)||!id(n.owner)||skip.has(n.owner))continue
  items.push({noteId:n.id,authorName:noteLabel(s,n),catName:n.catName,comment:n.comment});skip.add(n.owner);if(items.length===20)break
 };return items
}
async function manage(e,me,seed,store,clock){
 const a=e.action
 if(!id(seed))return no()
 if(e.expectedActor!==me)return err('ACCOUNT_CHANGED','当前微信已变化，请重新登录。')
 if(['reviewerApprove','reviewerCancel','reviewerRemove','ownerHandoffCancel','ownerHandoffAccept'].includes(a)&&!id(e.id)||a==='reviewerApprove'&&(typeof e.codeForOwner!=='string'||!/^\d{6}$/.test(e.codeForOwner))||a==='reviewerPromote'&&!id(e.noteId)||a==='reviewerInvite'&&!validLabel(e.label)||a==='ownerHandoffStart'&&!id(e.reviewerId))return bad()
 const ownAction=a!=='reviewerAccept'&&a!=='reviewerClaim'&&a!=='ownerHandoffAccept'&&a!=='ownerHandoffStatus'
 const s=a==='reviewerCandidates'?await store.read(true,true):await snapshot(store),r=registry(s),owner=current(s,seed),now=clock()
 if(!owner||ownAction&&me!==owner)return no()
 if(a==='ownerHandoffStatus'){
  if(!has(s,me,seed))return no()
  const h=r.handoff,g=h&&r.grants.find(g=>g.id===h.grant),visible=h&&h.expiresAt>now&&(owner===me||h.target===me)
  return ok({available:true,serverNow:now,pending:visible?{id:h.id,label:g.label,expiresAt:h.expiresAt,direction:me===owner?'outgoing':'incoming'}:null})
 }
 if(a==='reviewerList'||a==='reviewerCandidates'){
  if(a==='reviewerCandidates')return ok({items:candidates(s,r,owner)})
  return ok({reviewers:r.grants.map(({id,label,sourceCatName,sourceExcerpt})=>({id,label,reference:r.grants.some(g=>g.id!==id&&g.id.slice(-8)===id.slice(-8))?id:id.slice(-8),...(sourceCatName?{sourceCatName,sourceExcerpt}: {})})),invites:r.invites.filter(i=>i.expiresAt>now).map(({id,label,expiresAt,actor})=>({id,label,expiresAt,status:actor?'claimed':'open'}))})
 }
 if(a==='reviewerDirect'&&(!validLabel(e.label)||Array.from(e.label).length>16))return bad()
 if(a==='reviewerAccept'&&(!id(e.token)||me===owner))return old()
 if(a==='reviewerClaim'){
  if(!id(e.token)||me===owner||r.owner!==owner||!r.invites.some(i=>i.expiresAt>now&&i.key===tokenHash(e.token)))return old()
 }
 if(a==='ownerHandoffAccept'&&(!r.handoff||r.handoff.id!==e.id||r.handoff.target!==me||r.handoff.expiresAt<=now))return unavailable()
 const reply=await store.change(s=>{
  const r=registry(s),owner=current(s,seed),now=clock()
  if(!owner||ownAction&&me!==owner)return pass(no())
  r.owner=owner;s.roles=r
  r.invites=r.invites.filter(i=>i.expiresAt>now)
  if(r.handoff&&r.handoff.expiresAt<=now)delete r.handoff
  const commit=reply=>({write:true,roleOnly:true,reply}),add=(actor,label,grantId,source={})=>{r.grants.push({id:grantId,actor,label,...source});r.invites=r.invites.filter(i=>i.actor!==actor&&i.target!==actor)}
  if(a==='ownerHandoffStart'){
   const g=r.grants.find(g=>g.id===e.reviewerId);if(!g||g.actor===owner)return pass(unavailable())
   if(r.handoff)return pass(r.handoff.grant===g.id?ok():err('HANDOFF_PENDING','已有交接待确认，请先撤销旧邀请。'))
   r.handoff={id:rand(),by:owner,target:g.actor,grant:g.id,expiresAt:now+86400000}
   return commit(ok())
  }
  if(a==='ownerHandoffCancel'){
   if(!r.handoff||r.handoff.id!==e.id)return pass(unavailable())
   delete r.handoff;return commit(ok())
  }
  if(a==='ownerHandoffAccept'){
   const h=r.handoff,g=h&&r.grants.find(g=>g.id===h.grant&&g.actor===me)
   if(!h||!g||h.id!==e.id||h.target!==me||h.by!==owner||me===owner)return pass(unavailable())
   r.grants=r.grants.filter(x=>x.id!==g.id);const previous=aliases.profile(s,owner)
   r.grants.push({id:rand(),actor:owner,label:previous&&validLabel(previous.displayName)?previous.displayName:'前任负责人'})
   r.owner=me;r.origin=seed;r.handoffEpoch=(r.handoffEpoch||0)+1;r.invites=[];delete r.handoff
   return {write:true,roleOnly:true,transfer:true,reply:ok()}
  }
  if(a==='reviewerDirect'){
   const target=s.recipient
   if(!id(target)||target===owner||has(s,target,seed))return pass(err('NOT_ELIGIBLE','请核对当前署名，对方须登录过且还不是审核员。'))
   if(r.invites.some(i=>i.target===target))return pass(err('INVITE_PENDING','已经邀请过这位成员，请先撤销旧邀请。'))
   if(r.invites.length>=12||r.grants.length>=12)return pass(quota())
   // Separate token domain prevents legacy clients from claiming a direct invitation.
   const token=rand(),i={id:rand(),key:tokenHash('direct:'+token),target,label:e.label,expiresAt:now+86400000,actor:'',proof:'',misses:0}
   r.invites.push(i);return commit(ok({id:i.id,token,expiresAt:i.expiresAt}))
  }
  if(a==='reviewerAccept'){
   const i=r.invites.find(x=>x.target===me&&x.key===tokenHash('direct:'+e.token))
   if(!i||me===owner||has(s,me,seed))return pass(old())
   if(r.grants.length>=12)return pass(quota())
   add(me,i.label,i.id);return commit(ok({accepted:true}))
  }
  if(a==='reviewerInvite'){
   if(r.invites.length>=12||r.grants.length>=12)return pass(quota())
   const token=rand(),i={id:rand(),key:tokenHash(token),label:e.label,expiresAt:now+86400000,actor:'',proof:'',misses:0}
   r.invites.push(i);return commit(ok({id:i.id,token,expiresAt:i.expiresAt}))
  }
  if(a==='reviewerClaim'){
   const i=r.invites.find(x=>x.key===tokenHash(e.token));if(!i||i.actor&&i.actor!==me||r.grants.some(g=>g.actor===me))return pass(old())
   const response=()=>ok({id:i.id,codeForOwner:i.proof,expiresAt:i.expiresAt})
   if(i.actor===me)return pass(response())
   i.actor=me;i.proof=String(crypto.randomInt(1000000)).padStart(6,'0');return commit(response())
  }
  if(a==='reviewerApprove'){
   const i=r.invites.find(x=>x.id===e.id)
   if(!i||!i.actor||r.grants.some(g=>g.actor===i.actor))return pass(old())
   if(i.proof!==e.codeForOwner){
    if(++i.misses>=5)r.invites=r.invites.filter(x=>x!==i)
    // Persist attempts atomically without turning the API outcome into an approval.
    return commit(ok({wrongProof:true}))
   }
   if(r.grants.length>=12)return pass(quota());add(i.actor,i.label,i.id);return commit(ok())
  }
  if(a==='reviewerCancel'){
   if(!r.invites.some(x=>x.id===e.id))return pass(old());r.invites=r.invites.filter(x=>x.id!==e.id);return commit(ok())
  }
  if(a==='reviewerPromote'){
   const n=s.notes.find(x=>x.id===e.noteId&&x.status==='approved')
   if(!n||!id(n.owner)||n.owner===owner||r.grants.some(g=>g.actor===n.owner))return pass(err('NOT_ELIGIBLE','这条留言的作者不在可添加名单中。'))
   if(r.grants.length>=12)return pass(quota());add(n.owner,noteLabel(s,n),rand(),{sourceNoteId:n.id,sourceCatName:Array.from(n.catName||'').slice(0,64).join(''),sourceExcerpt:Array.from(n.comment||'').slice(0,48).join('')});return commit(ok())
  }
  if(a==='reviewerRemove'){
   if(!r.grants.some(g=>g.id===e.id))return pass(err('NOT_FOUND','该成员已不在名单中。'));r.grants=r.grants.filter(g=>g.id!==e.id);if(r.handoff&&r.handoff.grant===e.id)delete r.handoff;return commit(ok())
  }
  return pass(bad())
 },a==='reviewerPromote'||a==='ownerHandoffAccept',true)
 return reply.wrongProof?err('CONFIRM_MISMATCH','核对信息不匹配。请确认私聊对象；多次错误后需重新邀请。'):reply
}
module.exports={keys,manage,has,current,delegated,snapshot,freshRoles,assertRoles}

