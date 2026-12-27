'use strict'
const t=require('node:test'),a=require('node:assert/strict'),lib=require('../cloudfunctions/catAtlasNotesTrial/service')
const ctx=n=>({APPID:lib.APP,ENV:lib.ENV,OPENID:'open-test-'+n}),[owner,student,other]=['owner','student','other'].map(ctx)
const cfg={runtime:lib.ENV,moderators:[lib.enroll(owner)]}
function rig(config=cfg,state=lib.fresh()){let writes=0
 const st={read:async()=>structuredClone(state),change:async fn=>{const next=structuredClone(state),step=fn(next);if(step.write&&step.reply.ok){state=next;writes++}return step.reply}}
 return {run:(c,action,p={})=>lib.run({action,expectedActor:lib.enroll(c),...p},c,config,st),writes:()=>writes}}
t('no enrollment: new WeChat logs in, keeps identity, posts privately, owner alone assigns reviewers',async()=>{
 const x=rig(),log=await x.run(student,'login');a.equal(log.member,true);a.equal(log.registrationRequired,false);a.match(log.displayName,/^MM-\d{4}$/);a.equal(log.enrollmentCode,lib.enroll(student))
 a.equal(log.canModerate,false);a.equal(log.canManageReviewers,false);a.equal((await x.run(student,'login')).displayName,log.displayName)
 a.equal((await x.run(student,'queue')).code,'FORBIDDEN');a.equal((await x.run(student,'reviewerInvite',{label:'同学'})).code,'FORBIDDEN')
 const n=await x.run(student,'submit',{catId:'test-open-cat',catName:'猫猫',comment:'未登记同学的测试留言',stars:5,images:[],requestId:'new'});a.ok(n.ok)
 a.equal((await x.run(student,'mine')).items[0].status,'pending');a.equal((await x.run(other,'list',{catId:'test-open-cat'})).items.length,0)
 a.equal((await x.run(other,'deleteOwn',{id:n.id})).code,'NOT_FOUND');a.equal((await x.run(other,'mine',{expectedActor:lib.enroll(student)})).code,'ACCOUNT_CHANGED')
 a.equal((await x.run(owner,'login')).canManageReviewers,true);a.ok((await x.run(owner,'moderate',{id:n.id,decision:'approve',verifiedCatName:'猫猫'})).ok)
 a.equal((await x.run(other,'list',{catId:'test-open-cat'})).summary.average,5)
 a.ok((await x.run(owner,'reviewerPromote',{noteId:n.id})).ok);a.equal((await x.run(student,'login')).canModerate,true);a.equal((await x.run(student,'reviewerPromote',{noteId:n.id})).code,'FORBIDDEN')
 const g=(await x.run(owner,'reviewerList')).reviewers[0];a.ok((await x.run(owner,'reviewerRemove',{id:g.id})).ok);const again=await x.run(student,'login');a.equal(again.member,true);a.equal(again.canModerate,false)
})
t('retired ordinary list is ignored; fake source or principal, malformed owner config never gains entry or privileges',async()=>{
 const x=rig({...cfg,members:['obsolete','unexpected','legacy','ignored']})
 a.equal((await x.run(student,'login')).member,true);a.equal((await x.run(student,'login',{canModerate:true})).code,'INVALID')
 for(const c of [{...student,APPID:'wrong'},{...student,OPENID:''},{...student,OPENID:'   '},{...student,FROM_APPID:'wrong'},{...student,FROM_OPENID:'spoof'}])a.equal((await x.run(c,'login')).code,'WECHAT_ONLY')
 for(const r of [rig({...cfg,runtime:'wrong'}),rig({...cfg,moderators:['invalid']}),rig({...cfg,moderators:[lib.enroll(owner),lib.enroll(other)]})])a.equal((await r.run(student,'login')).code,'TEST_ENV_REQUIRED')
 a.equal((await x.run({...student,ENV:'wrong'},'login')).code,'TEST_ENV_REQUIRED')
})
t('existing aliases survive full test registry; newcomers get an explicit capacity result, never a registration code',async()=>{
 const profiles=Array.from({length:10000},(_,i)=>{const defaultName='MM-'+String(i).padStart(4,'0');return {owner:i.toString(16).padStart(32,'0'),defaultName,displayName:defaultName}})
 profiles[0].owner=lib.enroll(owner);profiles[1].owner=lib.enroll(other);profiles[1].displayName='旧署名'
 const x=rig(cfg,{...lib.fresh(),profiles});a.equal((await x.run(owner,'login')).canManageReviewers,true);a.equal((await x.run(other,'login')).displayName,'旧署名')
 const n=await x.run(student,'login');a.equal(n.code,'TEST_QUOTA');a.equal('enrollmentCode' in n,false);a.equal(x.writes(),0)
})
