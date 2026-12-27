'use strict'
const {test}=require('node:test'),a=require('node:assert/strict')
const {makeClient}=require('../图鉴/utils/communityClient')
function rig(platform='devtools',envVersion='develop'){const x={enrollmentCode:'a'.repeat(32),member:true,canModerate:true,canManageReviewers:true},calls=[]
 const c=makeClient(()=>({getAccountInfoSync:()=>({miniProgram:{appId:'touristappid',envVersion}}),getDeviceInfo:()=>({platform}),cloud:{init(){},async callFunction(r){const e=r.data.atlasNote;calls.push(e);return {result:e.action==='login'?{ok:true,...x}:{ok:true,id:'b'.repeat(32),codeForOwner:'123456',expiresAt:Date.now()+60000}}}}}),{});return {c,x,calls}}
test('负责人从可信登录字段确认，降权后刷新令牌；普通审核员无人员管理调用',async()=>{
 const {c,x,calls}=rig(),s=await c.login();a.equal(s.user.canManageReviewers,true);await c.reviewerList()
 await c.reviewerPromote({noteId:'x',actor:'forged'});a.deepEqual(calls.at(-1),{action:'reviewerPromote',noteId:'x',expectedActor:x.enrollmentCode})
 x.canManageReviewers=false;const t=await c.restore();a.notEqual(t.token,s.token);a.equal(t.user.canManageReviewers,false);const n=calls.length
 await a.rejects(()=>c.reviewerList());a.equal(calls.length,n)
})
test('收到审核邀请的同学无需手填身份编号：绑定自己的微信并等负责人确认',async()=>{
 const {c,x,calls}=rig();x.member=true;x.canModerate=false;x.canManageReviewers=false
 const token='b'.repeat(32);await c.reviewerClaim({token,role:'owner',expectedActor:'fake'});a.deepEqual(calls,[{action:'login'},{action:'reviewerClaim',token,expectedActor:x.enrollmentCode}]);a.equal(c.session(),null)
 await a.rejects(()=>c.reviewerClaim({token:'invalid'}));a.equal(calls.length,2)
})
test('原 AppID 的手机开发预览可操作；公开版和体验版不进入测试云',async()=>{
 for(const p of ['ios','android']){const f=rig(p);a.equal(f.c.active(),true);await f.c.login()}
 for(const v of ['release','trial']){const f=rig('ios',v);a.equal(f.c.active(),false);await a.rejects(()=>f.c.reviewerClaim({token:'b'.repeat(32)}));a.equal(f.calls.length,0)}
})
