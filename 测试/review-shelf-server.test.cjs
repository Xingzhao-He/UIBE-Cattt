'use strict'
const t=require('node:test'),a=require('node:assert/strict'),api=require('../cloudfunctions/catAtlasNotesTrial/service')
const roles=require('../cloudfunctions/catAtlasNotesTrial/reviewers')
const H=48*60*60*1000,T=1750000000000
const [lead,mod,author,other]=['lead','reviewer','student','peer'].map(v=>({APPID:api.APP,ENV:api.ENV,OPENID:'offline-shelf-'+v}))
const cfg={runtime:api.ENV,moderators:[api.enroll(lead)]},N='a'.repeat(32),P='b'.repeat(32)
function sandbox(){
 let s={...api.fresh(),seq:1,roles:{...roles.freshRoles(),owner:api.enroll(lead),grants:[{actor:api.enroll(mod),id:'c'.repeat(32),label:'测试审核'}]}},beforeTx,nullRead
 const v={id:N,owner:api.enroll(author),seq:1,catId:'cat',catName:'猫',comment:'合成单条留言',authorName:'原署名',status:'pending',reason:'',stars:5,images:[P],createdAt:T-1}
 s.notes=[v];s.pics=[{id:P,owner:v.owner,note:N,createdAt:T-2}]
 const st={read:async()=>{if(nullRead){nullRead();nullRead=null}return structuredClone(s)},readRoles:async()=>structuredClone(s.roles),blob:async()=>'/9j/AA==',change:async cb=>{
   if(beforeTx){beforeTx();beforeTx=null}const copy=structuredClone(s),step=cb(copy);if(step.write&&step.reply.ok)s=copy;return step.reply
 }}
 const call=(who,action,p={},now=T)=>api.run({action,expectedActor:api.enroll(who),...p},who,cfg,st,now)
 return {call,state:()=>s,clockOnWrite:f=>beforeTx=f,clockOnRead:f=>nullRead=f}
}
t('全组收起/恢复只移动审核任务；本人文本、图、星与状态不变，多次收起不延长截止',async()=>{
 const r=sandbox(),c=r.call,own=await c(author,'mine')
 const first=await c(mod,'shelve',{id:N});a.equal(first.ok,true);a.equal(first.shelfExpiresAt,T+H)
 a.deepEqual((await c(lead,'queue')).items,[]);a.deepEqual(await c(author,'mine'),own)
 const v=await c(lead,'shelved',{},T+10);a.equal(v.serverNow,T+10);a.equal(v.hasMore,false);a.deepEqual(v.items,[{...own.items[0],shelfExpiresAt:T+H}])
 a.equal((await c(mod,'shelve',{id:N},T+12)).shelfExpiresAt,T+H)
 a.equal((await c(mod,'moderate',{id:N,decision:'reject',reason:'过时操作'})).ok,false)
 a.equal((await c(lead,'moderate',{id:N,decision:'approve',verifiedCatName:'猫'})).ok,false)
 a.equal((await c(lead,'image',{id:P},T+H-1)).ok,true)
 a.equal((await c(other,'image',{id:P})).ok,false)
 a.deepEqual((await c(other,'list',{catId:'cat'})).items,[]);a.deepEqual((await c(other,'ratingSummaries',{catIds:['cat']})).items,[{catId:'cat',count:0,average:null}])
 a.equal((await c(lead,'restoreShelved',{id:N,shelfExpiresAt:T+H},T+H-1)).ok,true)
 a.deepEqual((await c(mod,'queue')).items,own.items)
 const later=await c(mod,'shelve',{id:N},T+H+1);a.equal(later.shelfExpiresAt,T+2*H+1)
 a.equal((await c(lead,'restoreShelved',{id:N,shelfExpiresAt:T+H},T+H+2)).ok,false)
 a.equal((await c(mod,'restoreShelved',{id:N},T+H+3)).ok,true)
 a.equal((await c(lead,'moderate',{id:N,decision:'approve',verifiedCatName:'猫'},T+H+4)).ok,true)
 a.equal((await c(mod,'shelve',{id:N},T+H+5)).ok,false)
})
t('精确到48小时从审核视图自动到期且不可重开；本人保留原图、待审核、打分与删除权；新稿照常',async()=>{
 const r=sandbox(),c=r.call,own=await c(author,'mine')
 a.equal((await c(lead,'shelve',{id:N})).ok,true)
 a.equal((await c(mod,'shelved',{},T+H-1)).items.length,1)
 for(const time of [T+H,T+H+1,T+2*H]){
  for(const m of [mod,lead]){
   a.deepEqual((await c(m,'shelved',{},time)).items,[]);a.deepEqual((await c(m,'queue',{},time)).items,[])
   for(const op of ['restoreShelved','shelve'])a.equal((await c(m,op,{id:N},time)).code,'SHELF_EXPIRED')
   a.equal((await c(m,'image',{id:P},time)).ok,false)
   a.equal((await c(m,'moderate',{id:N,decision:'approve',verifiedCatName:'猫'},time)).ok,false)
  }
  a.deepEqual(await c(author,'mine',{},time),own);a.equal((await c(author,'image',{id:P},time)).ok,true)
  a.deepEqual((await c(lead,'reviewerCandidates',{},time)).items,[])
 }
 const next=await c(author,'submit',{requestId:'another',catId:'cat',catName:'猫',comment:'第二条',stars:4,images:[]},T+H+1)
 a.ok(next.ok);a.deepEqual((await c(mod,'queue',{},T+H+2)).items.map(x=>x.id),[next.id])
 a.ok((await c(author,'deleteOwn',{id:N},T+H+3)).ok);a.deepEqual((await c(author,'mine',{},T+H+4)).items.map(x=>x.id),[next.id])
})
t('未授权、传入伪造时间、切换身份、事务前被撤权不得收起或恢复',async()=>{
 const r=sandbox(),c=r.call
 for(const action of ['shelve','shelved','restoreShelved'])a.equal((await c(author,action,action==='shelved'?{}:{id:N})).code,'FORBIDDEN')
 a.equal((await c(mod,'shelve',{id:N,expectedActor:api.enroll(lead)})).code,'ACCOUNT_CHANGED')
 for(const p of [{id:N,serverNow:0},{id:N,shelfExpiresAt:T+1}])a.equal((await c(lead,'shelve',p)).code,'INVALID')
 r.clockOnWrite(()=>{r.state().roles.grants=[]});a.equal((await c(mod,'shelve',{id:N})).code,'FORBIDDEN');a.equal((await c(lead,'queue')).items.length,1)
})
t('过期判断使用事务重试时的服务端时间，而非请求到达时间',async()=>{
 const r=sandbox();a.ok((await r.call(lead,'shelve',{id:N})).ok)
 let now=T+H-1;r.clockOnWrite(()=>now=T+H)
 a.equal((await r.call(lead,'restoreShelved',{id:N},()=>now)).code,'SHELF_EXPIRED')
 a.ok(!(await r.call(lead,'queue',{},T+H)).items.length)
})
