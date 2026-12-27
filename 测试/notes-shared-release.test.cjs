'use strict'
const test=require('node:test'),a=require('node:assert/strict')
const {APP,DEV,resolve}=require('../图鉴/utils/communityRoute'),cfg=require('../图鉴/config/community-environments')
const {makeClient}=require('../图鉴/utils/communityClient')
const {actor,settings,makeService}=require('../cloudfunctions/catAtlasNotes/production'),{unpack}=require('../cloudfunctions/catAtlasNotes/transport')
const {memory}=require('../上线工具/留言/memory'),{initial}=require('../cloudfunctions/catAtlasNotes/bootstrap')
const prod='example-cloud-env'
function runtime(ver,app=APP){return {getAccountInfoSync:()=>({miniProgram:{appId:app,envVersion:ver}})}}
test('真实候选：体验服务命中完成验证的正式环境，开发预览仍独立；输入反射不能改写目标',()=>{
 const v=resolve(runtime('trial'),cfg);a.equal(v.env,prod);a.equal(v.channel,'trial');a.equal(v.serviceChannel,'release')
 a.equal(resolve(runtime('release'),cfg).env,prod)
 a.equal(resolve(runtime('develop'),cfg).env,DEV)
 a.equal(resolve(runtime('trial','wx-other'),cfg).enabled,false)
 const twin={trial:prod,release:prod};a.equal(resolve(runtime('trial'),twin).enabled,false)
 a.equal(resolve(runtime('trial'),{...twin,trial:DEV,release:DEV,shareReleaseWithTrial:true}).enabled,false)
 a.equal(resolve(runtime('trial'),{...twin,trial:'other-env',release:'other-env',shareReleaseWithTrial:true}).enabled,false)
 const isolated={trial:'private-trial',release:'private-release'}
 a.equal(resolve({...runtime('trial'),query:cfg,getStorageSync:()=>cfg},isolated).env,'private-trial')
})
test('体验新包通过正式协议登录；体验与正式看到同一条审核通过的留言，普通同学无审核权，跨渠道不复用本机同意',async()=>{
 const db=memory(),ctx=openid=>({APPID:APP,OPENID:openid,ENV:prod}),seed=actor(ctx('local-owner'))
 const env={MM_NOTES_CHANNEL:'release',MM_NOTES_ENV:prod,TCB_ENV:prod,MM_NOTES_OWNER_SEED:seed}
 initial(seed,prod,'release',{owner:seed,grants:[],invites:[]}).forEach(row=>db.seed(row));const run=makeService(db)
 function client(ch,me){
  const state={ch,me,calls:[],storage:new Map()}
  const wx={getAccountInfoSync:()=>runtime(state.ch).getAccountInfoSync(),getStorageSync:k=>state.storage.get(k),setStorageSync:(k,v)=>state.storage.set(k,v),removeStorageSync:k=>state.storage.delete(k),cloud:{init(){},callFunction:async req=>{
   state.calls.push(req);a.equal(req.config.env,prod);a.equal(req.name,'catAtlasNotes');const {atlasChannel,...envelope}=req.data
   const c=ctx(state.me),config=settings(c,env)
   if(!config||atlasChannel!==config.channel)return {result:{ok:false,code:'NOT_CONFIGURED'}}
   return {result:await run(unpack(envelope),c,config)}
  }}}
  state.client=makeClient(()=>wx);return state
 }
 const tr=client('trial','local-student'),owner=client('release','local-owner'),release=client('release','local-reader')
 a.equal((await tr.client.login()).user.role,'member');a.ok(tr.client.hasRememberedLogin());a.equal((await owner.client.login()).user.canManageReviewers,true)
 await a.rejects(()=>tr.client.reviewerList(),{code:'FORBIDDEN'})
 const note=await tr.client.submit({catId:'cat',catName:'猫',comment:'仅在本地内存测试',stars:5,requestId:'local1',images:[]})
 a.equal((await release.client.list('cat')).items.length,0);await owner.client.moderate({id:note.id,decision:'approve',verifiedCatName:'猫'})
 a.equal((await release.client.list('cat')).items[0].id,note.id)
 tr.ch='release';a.equal(tr.client.session(),null);a.equal(tr.client.hasRememberedLogin(),false)
 a.ok(tr.calls.every(q=>q.data.atlasChannel==='release'))
})
