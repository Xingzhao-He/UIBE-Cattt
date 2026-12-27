'use strict'
const test=require('node:test'),a=require('node:assert/strict')
const {makeClient}=require('../图鉴/utils/communityClient')
const APP='touristappid',DEV='cloud1-d3gy3jpx2a51608c2',cfg={trial:'atlas-acceptance-abc123',release:'atlas-live-def456'}, actor='e'.repeat(32)
function fixture(ver,config=cfg,role='member'){
 const state={ver,role,app:APP,storage:new Map(),calls:[],inits:[]}
 const w={getAccountInfoSync:()=>({miniProgram:{appId:state.app,envVersion:state.ver}}),getStorageSync:k=>state.storage.get(k),setStorageSync:(k,v)=>state.storage.set(k,v),removeStorageSync:k=>state.storage.delete(k),cloud:{init:x=>state.inits.push(x.env),async callFunction(q){state.calls.push(q);const x=q.data.atlasNote;let result={ok:true,items:[]};if(x.action==='login') result={ok:true,member:true,enrollmentCode:actor,canModerate:state.role!=='member',canManageReviewers:state.role==='owner'}
 if(x.action==='ratingSummaries')result.items=x.catIds.map(catId=>({catId,count:0,average:null}));return {result}}}}
 state.client=makeClient(()=>w,config);return state
}
test('按微信包渠道分别使用指定环境及函数；同学读图鉴评分、使用微信登录后才能投稿，审核权不从版本产生',async()=>{
 for(const ver of ['develop','trial','release'])for(const role of ['member','owner']){
  const f=fixture(ver,cfg,role),c=f.client; a.ok(c.active());await c.list('cat');await c.ratingSummaries(['cat']);await a.rejects(()=>c.submit({}),{code:'UNAUTHENTICATED'});const s=await c.login();a.equal(s.user.canManageReviewers,role==='owner')
  await c.submit({catId:'cat',catName:'一号猫',comment:'今天见到了',stars:5,images:[],requestId:'u1'})
  if(role==='owner')await c.reviewerList();else await a.rejects(()=>c.reviewerList(),{code:'FORBIDDEN'})
  const env=ver==='develop'?DEV:cfg[ver];a.deepEqual(f.inits,[env]);a.ok(f.calls.every(q=>q.name===(ver==='develop'?'catAtlasNotesTrial':'catAtlasNotes')&&q.config.env===env&&q.data.atlasChannel===(ver==='develop'?undefined:ver)));a.deepEqual(Object.keys(f.calls.at(-1).data).sort(),ver==='develop'?['atlasNote']:['atlasChannel','atlasNote'])
 }})
test('空环境、生产复用开发联测环境、填写示例、体验与正式同库或非法值均不访问云；体验可只复用资源、不复用函数与身份缓存',async()=>{
 const nope=['','https://bad.example',' TEST ','YOUR_ENV_ID','example-project','changeme','__proto__']
 for(const mode of ['trial','release']){for(const x of [...nope,cfg[mode==='release'?'trial':'release']]){const f=fixture(mode,{...cfg,[mode]:x});a.equal(f.client.active(),false);await a.rejects(()=>f.client.login(),{code:'DISABLED'});a.deepEqual(f.calls,[]);a.deepEqual(f.inits,[])}}
 const t=fixture('trial',{trial:DEV,release:''});a.ok(t.client.active());await t.client.login();a.equal(t.calls[0].name,'catAtlasNotes');a.equal(t.calls[0].config.env,DEV);t.ver='develop';a.equal(t.client.hasRememberedLogin(),false)
 const badProd=fixture('release',{trial:'',release:DEV});await a.rejects(()=>badProd.client.login(),{code:'DISABLED'});a.deepEqual(badProd.calls,[])
 for(const t of [fixture('unknown'),fixture('release')]){if(t.ver==='release')t.app='other';a.equal(t.client.active(),false);await a.rejects(()=>t.client.list('cat'),{code:'DISABLED'});a.deepEqual(t.calls,[])}
})
test('同一进程切换渠道不带走会话、审核权或免登意愿；恢复登录须由目标环境再次授权',async()=>{
 const f=fixture('trial',cfg,'owner'),c=f.client;await c.login();a.ok(c.hasRememberedLogin());f.ver='release';f.role='member'
 a.equal(c.session(),null);a.equal(c.hasRememberedLogin(),false);await a.rejects(()=>c.submit({}),{code:'UNAUTHENTICATED'});a.equal(await c.restore(),null)
 const s=await c.login();a.equal(s.user.canManageReviewers,false);a.deepEqual(f.inits,[cfg.trial,cfg.release]);a.equal(f.storage.size,2)
 f.ver='trial';await c.logout();a.deepEqual([...f.storage.keys()],['mm_notes_login_v1_'+APP+'_release_'+cfg.release])
})
test('未配置渠道：普通同学进入首页、关于、我的，不展示管理入口或开发工具；不调腾讯云',async()=>{
 const fs=require('node:fs'),p=require('node:path'),{makeMine}=require('../图鉴/pages/mine/model'),app={globalData:{isAdministrator:false},ensureSession:async()=>{},mpServerless:{user:{getInfo:async()=>({success:true,result:{user:{userId:'normal'}}})},db:{collection:()=>({find:async()=>({success:true,result:[]})})}}}
 global.getApp=()=>app;let page;global.Page=x=>{page=x;page.setData=v=>Object.assign(page.data,v)}
 for(const ch of ['trial','release']){
  const f=fixture(ch,{});global.wx={getAccountInfoSync:()=>({miniProgram:{appId:APP,envVersion:ch}}),getDeviceInfo:()=>({platform:'devtools'})}
  const load=id=>{const mod=require.resolve('../图鉴/pages/'+id+'/'+id);delete require.cache[mod];require(mod);return page}
  const home=load('index');home.onLoad({});await home.resolveRole(home._seq);a.equal(home.data.isAdmin,false)
  const wxml=fs.readFileSync(p.join(__dirname,'../图鉴/pages/index/index.wxml'),'utf8')
  a.match(wxml,/<block wx:if="{{isAdmin}}">[\s\S]*?bindtap="manageCategories"[\s\S]*?<\/block>/);a.doesNotMatch(wxml,/试裁|测试图鉴/)
  const about=load('about');if(about.onLoad)about.onLoad();if(about.onShow)await about.onShow();a.ok(!('trialEnabled' in about.data)&&!('avatarDemoEnabled' in about.data))
  const mine=makeMine(f.client,{});mine.setData=x=>Object.assign(mine.data,x);mine.onLoad();await mine.onShow();a.ok(!mine.data.enabled&&!mine.data.canReview&&!mine.data.canManageReviewers);a.match(mine.data.loginHint,/仍可浏览/);a.doesNotMatch(mine.data.loginHint,/测试|开发工具|管理员/);a.deepEqual(f.calls,[])
 }
})
test('前一渠道的微信恢复仍在等待时切换渠道：新渠道没有旧审核权，不会引用已释放的请求',async()=>{
 let ver='trial',release,delayed=false;const saved=new Map(),w={getAccountInfoSync:()=>({miniProgram:{appId:APP,envVersion:ver}}),setStorageSync:(k,v)=>saved.set(k,v),getStorageSync:k=>saved.get(k),cloud:{init(){},async callFunction(){if(delayed)await new Promise(r=>release=r);return {result:{ok:true,member:true,enrollmentCode:actor,canModerate:true}}}}}
 const c=makeClient(()=>w,cfg);await c.login();delayed=true;const prev=c.restore();const denied=a.rejects(prev,{code:'STALE'});while(!release)await new Promise(r=>setImmediate(r))
 ver='release';try{a.equal(await c.restore(),null);a.equal(c.session(),null)}finally{release();await denied}
})
