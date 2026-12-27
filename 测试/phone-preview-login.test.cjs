'use strict'
const test=require('node:test'),a=require('node:assert/strict')
const {makeClient}=require('../图鉴/utils/communityClient'),{makeMine}=require('../图鉴/pages/mine/model')
const id='touristappid'
function rig(mp,device,allowed=true){
 const requests=[],w={getAccountInfoSync:()=>({miniProgram:mp}),getDeviceInfo:device,cloud:{init(){},async callFunction(e){requests.push(e.data.atlasNote.action);return {result:e.data.atlasNote.action==='login'?{ok:true,member:typeof allowed==='function'?allowed():allowed,canModerate:false,enrollmentCode:'c'.repeat(32)}:e.data.atlasNote.action==='likeNotifications'?{ok:true,total:0,read:0,unread:0}:{ok:true,items:[],hasMore:false}}}}}
 const api=makeClient(()=>w,{}),page=makeMine(api,{});page.setData=o=>Object.assign(page.data,o);page.onLoad();return {api,page,requests}
}
test('手机预览不依赖平台字符串或机型 API：入口显示，点击发起微信身份核验',async()=>{
 for(const dev of [undefined,()=>({}),()=>({platform:'harmonyos'}),()=>{throw Error('device info not available')}]){
  const {page,requests}=rig({appId:id,envVersion:'develop'},dev);await page.onShow();a.equal(page.data.enabled,true);a.equal(Object.hasOwn(page.data,'loginBuild'),false);a.deepEqual(requests,[]);await page.wechatLogin();a.ok(page.data.user);a.deepEqual(requests,['login','mine','likeNotifications']);a.equal(page.data.canManageReviewers,false)
 }
})
test('未配置体验或正式环境时给出可继续看猫的提示，错误 AppID 或未知版本绝不连接留言云',async()=>{
 for(const [mp,reason] of [[{appId:id,envVersion:'trial'},/尚未开放/],[{appId:id,envVersion:'release'},/尚未开放/],[{appId:'other',envVersion:'develop'},/当前不是贸猫猫图鉴/],[undefined,/版本|识别/]]){
  const {page,requests}=rig(mp,()=>({platform:'ios'}));await page.onShow();a.equal(page.data.enabled,false);a.match(page.data.loginHint,reason);a.equal(Object.hasOwn(page.data,'loginBuild'),false);await page.wechatLogin();a.deepEqual(requests,[])
 }
})
test('过期测试云答复不得展现登记码或名单提示，也不凭客户端猜测权限',async()=>{
 const {page,requests}=rig({appId:id,envVersion:'develop'},()=>({}),false);await page.onShow();await page.wechatLogin();a.equal(page.data.enabled,true);a.equal(page.data.user,null);a.equal(page.data.canReview,false);a.equal(page.data.canManageReviewers,false);a.deepEqual(requests,['login']);a.match(page.data.error,/重试/);a.doesNotMatch(page.data.error,/登记码|资格|名单|[a-f0-9]{32}/);a.ok(!Object.hasOwn(page.data,'enrollmentCode'))
})

test('未登录时点登录错误旁的重试会重新核验微信；云端确认后直接进入我的留言',async()=>{
 let allowed=false;const {page,requests}=rig({appId:id,envVersion:'develop'},undefined,()=>allowed)
 await page.onShow();await page.wechatLogin();a.equal(page.data.user,null);allowed=true;await page.reload()
 a.deepEqual(requests,['login','login','mine','likeNotifications']);a.ok(page.data.user);a.equal(page.data.ready,true);a.equal(page.data.canManageReviewers,false)
})

test('我的不展示常驻手机预览版本标注，微信登录入口保留',()=>{const view=require('node:fs').readFileSync(require('node:path').join(__dirname,'../图鉴/pages/mine/mine.wxml'),'utf8');a.doesNotMatch(view,/loginBuild|手机预览|2\.2\.27/);a.match(view,/bindtap="wechatLogin"/)})
