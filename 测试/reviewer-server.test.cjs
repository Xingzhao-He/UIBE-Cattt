'use strict'
const t=require('node:test'),assert=require('node:assert/strict')
const api=require('../cloudfunctions/catAtlasNotesTrial/service'),{makeStore}=require('../cloudfunctions/catAtlasNotesTrial/store')
const actor=api.enroll,ctx=n=>({APPID:api.APP,ENV:api.ENV,OPENID:'fictional-'+n})
const [root,member,invited,attacker]=['owner','member','invited','outsider'].map(ctx)
const cfg={runtime:api.ENV,members:[actor(member)],moderators:[actor(root)]}
function h(){let docs=new Map(),chain=Promise.resolve(),updates=0,hook=null
const op=state=>({where:q=>({limit:()=>({get:async()=>({data:state.has(q._id)?[structuredClone(state.get(q._id))]:[]})})}),add:async({data})=>{if(state.has(data._id))throw Error('duplicate');state.set(data._id,structuredClone(data))},doc:k=>({get:async()=>({data:structuredClone(state.get(k))}),set:async({data})=>{state.set(k,{_id:k,...structuredClone(data)});updates++},remove:async()=>state.delete(k)})})
const db={collection:()=>op(docs),runTransaction:async fn=>{if(hook){const f=hook;hook=null;await f()}const job=chain.then(async()=>{const copy=structuredClone(docs);await fn({collection:()=>op(copy)});docs.clear();for(const [k,v] of copy)docs.set(k,v)});chain=job.catch(()=>{});return job}}
const st=makeStore(db),call=(c,action,data={},time=1000)=>api.run({action,expectedActor:actor(c),...data},c,cfg,st,time)
return {call,store:st,snapshot:()=>structuredClone(docs),updates:()=>updates,interleave:f=>{hook=f}}}
async function grant(a,who=invited){const i=await a.call(root,'reviewerInvite',{label:'猫社同学'});assert.ok(i.ok,JSON.stringify(i));const c=await a.call(who,'reviewerClaim',{token:i.token});assert.equal(c.id,i.id);assert.match(c.codeForOwner,/^\d{6}$/);assert.ok((await a.call(root,'reviewerApprove',{id:i.id,codeForOwner:c.codeForOwner})).ok);return {id:i.id,token:i.token}}
t('邀请领取不赋权、一次性认人、管理员不可连带授权、可撤销且负责人始终保留',async()=>{
 const x=h();assert.equal((await x.call(root,'login')).canManageReviewers,true);assert.equal((await x.call(member,'login')).canManageReviewers,false)
 const i=await x.call(root,'reviewerInvite',{label:'甲同学'});assert.match(i.token,/^[a-f0-9]{32}$/)
 const c=await x.call(invited,'reviewerClaim',{token:i.token});assert.equal(c.id,i.id);assert.equal((await x.call(invited,'reviewerClaim',{token:i.token})).codeForOwner,c.codeForOwner)
 assert.equal((await x.call(attacker,'reviewerClaim',{token:i.token})).ok,false)
 for(const who of [invited,member,attacker]){assert.equal((await x.call(who,'queue')).ok,false);assert.equal((await x.call(who,'reviewerApprove',{id:i.id,codeForOwner:c.codeForOwner})).ok,false);assert.equal((await x.call(who,'reviewerList')).ok,false)}
 let list=await x.call(root,'reviewerList');assert.deepEqual(list.reviewers,[]);assert.doesNotMatch(JSON.stringify(list),new RegExp([i.token,c.codeForOwner,actor(invited)].join('|')))
 assert.equal((await x.call(root,'reviewerApprove',{id:i.id,codeForOwner:c.codeForOwner})).ok,true);assert.equal((await x.call(invited,'login')).canModerate,true);assert.equal((await x.call(invited,'login')).canManageReviewers,false)
 assert.equal((await x.call(invited,'reviewerInvite',{label:'私自授权'})).ok,false)
 const two=await grant(x,member);list=await x.call(root,'reviewerList');assert.equal(list.reviewers.length,2);assert.equal(new Set(list.reviewers.map(r=>r.id)).size,2)
 const r=list.reviewers.find(q=>q.label==='甲同学');assert.equal((await x.call(root,'reviewerRemove',{id:r.id})).ok,true)
 assert.equal((await x.call(invited,'queue')).ok,false);assert.equal((await x.call(invited,'login')).member,true);assert.equal((await x.call(invited,'login')).canModerate,false)
 assert.equal((await x.call(invited,'reviewerClaim',{token:i.token})).ok,false);assert.ok((await x.call(member,'queue')).ok);assert.ok((await x.call(root,'queue')).ok)
 assert.equal((await x.call(root,'reviewerRemove',{id:actor(root)})).ok,false)
})
t('过期、撤销、5次猜码、伪造请求、换号与被转发的确认卡不赋权',async()=>{
 const x=h();for(const k of ['expire','cancel','guesses']){const i=await x.call(root,'reviewerInvite',{label:k});const c=await x.call(invited,'reviewerClaim',{token:i.token})
 assert.equal((await x.call(invited,'reviewerClaim',{token:i.token,expectedActor:actor(member)})).ok,false)
 assert.equal((await x.call(root,'reviewerApprove',{id:i.id,codeForOwner:c.codeForOwner,owner:actor(root)})).ok,false)
 if(k==='expire')assert.equal((await x.call(root,'reviewerApprove',{id:i.id,codeForOwner:c.codeForOwner},i.expiresAt)).ok,false)
 if(k==='cancel'){assert.ok((await x.call(root,'reviewerCancel',{id:i.id})).ok);assert.equal((await x.call(invited,'reviewerClaim',{token:i.token})).ok,false)}
 if(k==='guesses'){const wrong=c.codeForOwner==='000000'?'000001':'000000';for(let j=0;j<5;j++)assert.equal((await x.call(root,'reviewerApprove',{id:i.id,codeForOwner:wrong})).ok,false);assert.equal((await x.call(root,'reviewerApprove',{id:i.id,codeForOwner:c.codeForOwner})).ok,false)}
 };assert.equal((await x.call(invited,'login')).canModerate,false)
})
const note=(v,id)=>({catId:'cat-abc',catName:'测试猫',requestId:id,comment:v,stars:5,images:[]})
t('按真实已通过留言直接选人；重复授权、普通成员读取、未审核留言与冒认作者全部拒绝',async()=>{
 const x=h(),a=await x.call(member,'submit',note('我是作者','one')),b=await x.call(root,'submit',note('负责人','two'))
 assert.equal((await x.call(root,'reviewerPromote',{noteId:a.id})).ok,false);assert.deepEqual((await x.call(root,'reviewerCandidates')).items,[])
 for(const n of [a,b])assert.ok((await x.call(root,'moderate',{id:n.id,decision:'approve',verifiedCatName:'猫'})).ok)
 const list=await x.call(root,'reviewerCandidates');assert.equal(list.items.length,1);assert.deepEqual(Object.keys(list.items[0]).sort(),['authorName','catName','comment','noteId']);assert.equal(list.items[0].noteId,a.id)
 assert.equal((await x.call(member,'reviewerCandidates')).ok,false);assert.equal((await x.call(root,'reviewerPromote',{noteId:a.id,role:'owner'})).ok,false)
 assert.ok((await x.call(root,'reviewerPromote',{noteId:a.id})).ok);assert.equal((await x.call(member,'login')).canModerate,true);assert.deepEqual((await x.call(root,'reviewerCandidates')).items,[]);assert.equal((await x.call(root,'reviewerPromote',{noteId:a.id})).ok,false)
 const info=await x.call(root,'reviewerList');assert.equal((await x.call(root,'reviewerRemove',{id:info.reviewers[0].id})).ok,true);const mine=await x.call(member,'login');assert.equal(mine.member,true);assert.equal(mine.canModerate,false)
})
t('并发领取只锁定一人，撤权先于审核事务时旧权限不能写入',async()=>{
 const x=h();const i=await x.call(root,'reviewerInvite',{label:'评审'});const claims=await Promise.all([invited,attacker].map(c=>x.call(c,'reviewerClaim',{token:i.token})));assert.equal(claims.filter(c=>c.ok).length,1)
 const who=claims[0].ok?invited:attacker,claim=claims.find(c=>c.ok);assert.ok((await x.call(root,'reviewerApprove',{id:i.id,codeForOwner:claim.codeForOwner})).ok)
 const n=await x.call(member,'submit',note('不同步检查','race')),list=await x.call(root,'reviewerList');x.interleave(()=>x.call(root,'reviewerRemove',{id:list.reviewers[0].id}))
 assert.equal((await x.call(who,'moderate',{id:n.id,decision:'approve',verifiedCatName:'猫'})).ok,false);assert.equal((await x.call(root,'queue')).items[0].status,'pending')
})

t('独立私有名单的保留、旧明细不扩散与过期配额释放',async()=>{
 const x=h();const rec=await x.call(member,'submit',note('这条公开留言用于确认对象','archive'));await x.call(root,'moderate',{id:rec.id,decision:'approve',verifiedCatName:'测试猫'})
 assert.ok((await x.call(root,'reviewerPromote',{noteId:rec.id})).ok)
 const roster=await x.call(root,'reviewerList'),g=roster.reviewers[0];assert.match(g.reference,/^[a-f0-9]+$/);assert.equal(g.sourceCatName,'测试猫');assert.equal(g.sourceExcerpt,'这条公开留言用于确认对象')
 const old=x.snapshot(),{ROOT,ROLES,ALIASES}=require('../cloudfunctions/catAtlasNotesTrial/store');assert.ok(old.has(ROLES));assert.equal('roles' in old.get(ROOT),false);assert.equal('roles' in old.get(ALIASES),false)
 await x.store.change(s=>{s.seq++;return {write:true,reply:{ok:true}}});assert.deepEqual(x.snapshot().get(ROLES),old.get(ROLES));assert.equal((await x.call(member,'login')).canModerate,true)
 await x.call(root,'reviewerRemove',{id:g.id})
 const invitations=[];for(let i=0;i<12;i++){const v=await x.call(root,'reviewerInvite',{label:'同名备注'});assert.ok(v.ok);invitations.push(v)}
 assert.equal((await x.call(root,'reviewerInvite',{label:'超出'})).ok,false);const snapshot=await x.call(root,'reviewerList')
 for(const v of invitations)assert.doesNotMatch(JSON.stringify(snapshot),new RegExp(v.token))
 assert.ok((await x.call(root,'reviewerInvite',{label:'过期后'},invitations[0].expiresAt)).ok)
 const f=await x.call(attacker,'login');assert.equal(f.member,true);assert.equal(f.canManageReviewers,false);assert.ok(!('invites' in f));assert.ok(!('reviewers' in f))
})
t('活动上传、撤权后私有图与队列、确认身份包体不能越权',async()=>{
 const x=h();const {unpack}=require('../cloudfunctions/catAtlasNotesTrial/transport')
 for(const k of ['role','label','noteId','codeForOwner','canManageReviewers'])assert.equal(unpack({atlasNote:{action:'reviewerList'},[k]:true}),null)
 const pr=await x.call(member,'upload',{requestId:'photo',data:require('../cloudfunctions/catAtlasNotesTrial/vendor/jpeg-js').encode({width:1,height:1,data:Buffer.alloc(4,255)},70).data.toString('base64')})
 const item=await x.call(member,'submit',{...note('审核配图','picture'),images:[pr.id]});assert.ok(item.ok)
 await grant(x);const list=await x.call(root,'reviewerList');assert.ok((await x.call(invited,'image',{id:pr.id})).ok)
 assert.deepEqual((await x.call(root,'reviewerCandidates')).items,[]);assert.equal((await x.call(root,'reviewerPromote',{noteId:item.id})).ok,false)
 await x.call(root,'reviewerRemove',{id:list.reviewers[0].id});assert.equal((await x.call(invited,'image',{id:pr.id})).ok,false);assert.equal((await x.call(invited,'queue')).ok,false)
})
