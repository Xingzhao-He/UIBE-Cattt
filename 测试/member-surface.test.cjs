'use strict'
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const root=path.resolve(__dirname,'../图鉴');const read=(n)=>fs.readFileSync(path.join(root,n),'utf8')
function roleRig(){
 const r={mode:'member',platform:'devtools',calls:[]}
 r.app={globalData:{isAdministrator:true},ensureSession:async()=>{},mpServerless:{user:{getInfo:async()=>({success:true,result:{user:{userId:'own-identity'}}})},db:{collection:name=>({find:async q=>{r.calls.push(name);a.deepEqual(q,{userId:'own-identity'});return {result:r.delayed?await r.delayed:r.mode==='admin'?[q]:[]}}})}}}
 global.getApp=()=>r.app;global.wx={getDeviceInfo:()=>({platform:r.platform}),getAccountInfoSync:()=>({miniProgram:{appId:'touristappid',envVersion:'develop'}})}
 global.Page=p=>r.page=p;const f=require.resolve(root+'/pages/about/about');delete require.cache[f];require(f);r.page.setData=function(x){Object.assign(this.data,x)};return r
}
test('关于对所有人保持相同公开信息，切换账号也不查询管理名单或展示测试入口',async()=>{
 for(const who of ['member','admin']){const r=roleRig(),p=r.page;r.mode=who;if(p.onLoad)p.onLoad();if(p.onShow)await p.onShow();if(p.onHide)p.onHide();a.deepEqual(r.calls,[]);a.ok(!('trialEnabled' in p.data)&&!('avatarDemoEnabled' in p.data));a.doesNotMatch(read('pages/about/about.wxml'),/trialAtlas|avatarDemo|测试图鉴|试裁/)}
})
test('我的：移除图鉴编号入口；保留微信登录、本人留言状态与按角色显示的审核入口',()=>{
 const t=read('pages/mine/mine.wxml')
 a.doesNotMatch(t,/图鉴账号编号|copyAtlasId|copyingAtlasId|atlasIdNotice|登记码|测试成员|测试审核员/)
 a.match(t,/bindtap="wechatLogin"/);a.match(t,/row\.statusText/);a.match(t,/row\.reason/)
 a.match(t,/wx:if="{{canReview}}"[^>]*bindtap="openReview"/)
 a.match(t,/wx:if="{{canManageReviewers}}"[^>]*bindtap="openReviewTeam"/)
 a.doesNotMatch(read('pages/catDetail/catDetail.wxml'),/lastEditAdministrator/)
})
test('我的：访客、普通成员、审核员和负责人均无复制编号方法或状态；登录及管理角色独立',async()=>{
 const {makeMine}=require(root+'/pages/mine/model')
 for(const [role,owner] of [['member',false],['moderator',false],['moderator',true]]){
  let session=null;const routes=[],privateId='private-account-identity'
  const api={active:()=>true,hasLoginTarget:()=>false,restore:async()=>null,session:()=>session,
   login:async()=>session={token:'token',user:{username:privateId,role,canManageReviewers:owner,displayName:'同学甲'}},
   returnToCat:()=>false,mine:async()=>({items:[],hasMore:false}),logout:async()=>{session=null}}
  const p=makeMine(api,{open:url=>routes.push(url)});p.setData=function(x){Object.assign(this.data,x)}
  const noCopy=()=>{a.equal(typeof p.copyAtlasId,'undefined');a.equal('atlasIdNotice' in p.data,false);a.equal('copyingAtlasId' in p.data,false);a.doesNotMatch(JSON.stringify(p.data),/private-account-identity/)}
  p.onLoad();await p.onShow();noCopy();a.equal(p.data.user,null)
  await p.wechatLogin();noCopy();a.equal(p.data.user.displayName,'同学甲');a.equal(p.data.ready,true)
  a.equal(p.data.canReview,role==='moderator');a.equal(p.data.canManageReviewers,owner)
  p.openReview();p.openReviewTeam();a.deepEqual(routes,[...(role==='moderator'?['/pages/communityReview/communityReview']:[]),...(owner?['/pages/reviewTeam/reviewTeam']:[])])
  await p.leaveWechat();noCopy();a.equal(p.data.user,null);p.onHide();noCopy()
 }
})
