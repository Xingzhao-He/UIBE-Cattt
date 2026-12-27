'use strict'
const test=require('node:test'),a=require('node:assert/strict')
const {verify,standardChecks}=require('../上线工具/核对发布条件.cjs'),routes=require('../图鉴/utils/communityRoute')
const cfg={trial:routes.DEV,release:'sh-production-unit-fixture'}
const evidence='合成回归记录，非云端实测'
function receipt(channel='release',deviceChannel='trial'){
 const device=(actorRef,role)=>({actorRef,role,platform:'ios',clientAppid:routes.APP,wechatContextAppid:routes.APP,sessionVerified:true,reopenSameAccount:true,evidence})
 return {schema:2,appid:routes.APP,channel,environment:cfg[channel],buildRef:'2.2.27-synthetic-1',checks:Object.fromEntries(standardChecks.map(k=>[k,{pass:true,evidence}])),
  native:{linkedInOriginalApp:true,environment:cfg[channel],appId:routes.APP,wechatContextAppid:routes.APP,openidPresent:true,service:'catAtlasNotes',evidence},
  phone:{buildRef:'2.2.27-synthetic-1',channel:deviceChannel,environment:cfg[deviceChannel],functionName:'catAtlasNotes',
   mode:'physical-wechat',owner:device('A手机-01','owner'),student:device('B手机-02','student'),
   studentCanPostFiveStarsWithImage:true,studentDeniedReviewAndAtlasWrites:true,studentDeniedOthersPendingImage:true,ownerCanReview:true,approvedVisibleToStudent:true,withdrawUpdatesScore:true,evidence},
  database:{environment:cfg[channel],region:'ap-shanghai',engine:'postgresql',documentApi:'pgdoc',collection:'mm_notes_v1',functionName:'catAtlasNotes',
   imageRoute:'function-private-document',basicPermission:'none',directReadDenied:true,directWriteDenied:true,transactionVerified:true,
   functionImageRoundTrip:true,unauthorizedImageDenied:true,indexesReady:true,evidence}}
}
function ok(r){return verify(r.channel,r,cfg).length===0}
test('two-phone receipt plus independent Shanghai PG evidence is sufficient for pre-release; target phone is accepted too',()=>{
 a.ok(ok(receipt()));a.ok(ok(receipt('release','release')));a.ok(ok(receipt('trial','trial')))
 const old=receipt('trial');Object.assign(old.database,{region:'ap-guangzhou',engine:'document',documentApi:'legacy'});a.ok(ok(old))
})
test('wrong app, device, real-actor distinction, role, channel, build or first phone session is never waived by a free text summary',()=>{
 for(const change of [r=>r.phone.owner.clientAppid='other',r=>r.phone.student.wechatContextAppid=null,r=>r.phone.owner.sessionVerified='true',
  r=>r.phone.student.platform='devtools',r=>r.phone.student.actorRef=r.phone.owner.actorRef,r=>r.phone.owner.role='student',
  r=>r.phone.channel='develop',r=>r.phone.environment=cfg.release,r=>r.phone.buildRef='different',r=>r.phone.studentDeniedOthersPendingImage=false,
  r=>r.phone.studentDeniedReviewAndAtlasWrites=false,r=>r.phone.mode='simulator',r=>r.phone.studentCanPostFiveStarsWithImage=false]){
   const r=receipt();change(r);a.ok(!ok(r),String(change))
 }
})
test('wrong database or release image authorization never passes; legacy trial is explicitly distinct',()=>{
 for(const change of [r=>r.database.region='未知',r=>r.database.documentApi='legacy',r=>r.database.engine='document',
  r=>r.database.collection='old',r=>r.database.imageRoute='storage-bucket',r=>r.database.environment=cfg.trial,
  r=>r.database.basicPermission='all-read',r=>r.database.directReadDenied=false,r=>r.database.directWriteDenied=false,
  r=>r.database.unauthorizedImageDenied=false,r=>r.database.functionImageRoundTrip=false,r=>r.database.transactionVerified=false,r=>r.database.indexesReady=false]){
   const r=receipt();change(r);a.ok(!ok(r),String(change))
 }
 const r=receipt('trial');r.database.engine='unknown';a.ok(!ok(r))
})
test('legacy, template, missing and unbound receipts fail closed, original gates are not weakened',()=>{
 const r=receipt();delete r.phone;delete r.database;a.ok(!ok(r))
 a.ok(verify('release',null,cfg).length>0);a.ok(verify('release',receipt(),{...cfg,release:''}).length>0)
 a.ok(verify('trial',receipt('trial','release'),cfg).length>0)
 const blank={schema:2,channel:'release',appid:routes.APP,environment:cfg.release,checks:{},phone:{},database:{}};a.ok(!ok(blank))
 for(const k of standardChecks){const x=receipt();x.checks[k].pass=false;a.ok(!ok(x),k)}
})
test('release independently verifies original AppID with target environment, not the purchased engine or trial receipt',()=>{
 const r=receipt();Object.assign(r.database,{region:'ap-guangzhou',engine:'document',documentApi:'legacy'});a.ok(ok(r))
 for(const change of [r=>delete r.native,r=>r.native.linkedInOriginalApp=false,r=>r.native.environment=cfg.trial,r=>r.native.wechatContextAppid='other',r=>r.native.appId='other',r=>r.native.openidPresent=false,r=>r.native.service='catAtlasNotesTrial',r=>r.native.evidence='']){const x=receipt();change(x);a.ok(!ok(x))}
})
test('copy rejects pre-refund delivery receipt even if all its checks were filled in',()=>{
 const live=require('../图鉴/config/community-environments'),bad='example-cloud-env'
 const r=receipt();r.environment=r.database.environment=r.native.environment=bad
 a.ok(verify('release',r,live).some(x=>x.includes('与目标环境、AppID 或渠道不一致')));a.ok(verify('release',r,{...live,release:bad}).some(x=>x.includes('尚未绑定专属留言服务')))
})