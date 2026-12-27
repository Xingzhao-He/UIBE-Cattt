const test=require('node:test'), assert=require('node:assert/strict')
const {makeClient}=require('../图鉴/utils/communityClient'),{build}=require('../图鉴/components/cat-community/definition')
const lib=require('../cloudfunctions/catAtlasNotesTrial/service')
const ACTOR_A='1'.repeat(32),ACTOR_B='2'.repeat(32),tick=()=>new Promise(r=>setImmediate(r))
function fixture(){
 const db=new Map(),f={actor:ACTOR_A,mod:true,env:'develop',calls:0,offline:false,switched:0}
 const w={getAccountInfoSync:()=>({miniProgram:{appId:lib.APP,envVersion:f.env}}),getStorageSync:k=>db.get(k),setStorageSync:(k,v)=>db.set(k,structuredClone(v)),removeStorageSync:k=>db.delete(k),switchTab:()=>f.switched++,cloud:{init(){},async callFunction({data}){const a=data.atlasNote.action;if(a==='list')return {result:{ok:true,items:[],hasMore:false}};assert.equal(a,'login');f.calls++;if(f.pause)await f.pause;if(f.offline)throw Error('offline');return {result:{ok:true,enrollmentCode:f.actor,member:true,canModerate:f.mod,canManageReviewers:f.mod,displayName:f.mod?'组长':'同学'}}}}}
 return Object.assign(f,{db,newClient:()=>makeClient(()=>w,{})})
}
function component(api){const d=build(api),p={...d.methods,data:{...d.data,catId:'cat'},setData(v){Object.assign(this.data,v)}};d.lifetimes.attached.call(p);return p}
test('首次匿名，记住登录但不在本机保留权限、署名或令牌；冷启动重新向云核对角色，双重恢复只询问一次',async()=>{
 const f=fixture(),a=f.newClient();assert.equal(await a.restore(),null);const first=await a.login();assert.equal(f.db.size,1);assert.doesNotMatch(JSON.stringify([...f.db.values()]),new RegExp('token|moderator|canManageReviewers|组长|'+first.token));f.mod=false
 const b=f.newClient();assert.equal(b.session(),null);const [r,s]=await Promise.all([b.restore(),b.restore()]);assert.equal(r.user.role,'member');assert.equal(r.token,s.token);assert.equal(f.calls,2)
})
test('断网不显示缓存权限；换微信后不沿用旧号，退出后冷启动继续匿名；体验和正式版从不访问测试云',async()=>{
 const f=fixture();await f.newClient().login();const b=f.newClient();f.offline=true;await assert.rejects(()=>b.restore(),{code:'UNAVAILABLE'});assert.equal(b.session(),null)
 f.offline=false;f.actor=ACTOR_B;f.mod=false;await assert.rejects(()=>b.restore(),{code:'ACCOUNT_CHANGED'});assert.equal(b.session(),null);assert.equal(await b.restore(),null)
 assert.equal((await b.login()).user.username,ACTOR_B);for(const env of ['trial','release']){f.env=env;const before=f.calls;await assert.rejects(()=>f.newClient().restore(),{code:'DISABLED'});assert.equal(f.calls,before)}f.env='develop'
 await b.logout();assert.equal(await f.newClient().restore(),null);assert.equal(f.db.size,0)
})
test('从猫页直接打开会自动核验；等待中的恢复被退出打断，不能恢复旧草稿',async()=>{
 const f=fixture();await f.newClient().login();const api=f.newClient(),p=component(api);await tick();assert.equal(api.session()?.user.username,ACTOR_A);await p.openWriter();assert.equal(p.data.writing,true);assert.equal(f.switched,0)
 let go;const cold=f.newClient();f.pause=new Promise(r=>go=r);const v=cold.restore();await tick();await cold.logout();go();await assert.rejects(()=>v,{code:'STALE'});assert.equal(cold.session(),null)
})
test('留言簿与我的使用同一条投稿时间，显示到分钟；缺失时间不显示 1970 年',async()=>{
 const stamp=Date.UTC(2026,10,13,5,7),api={session:()=>null,active:()=>true,list:async()=>({items:[{id:'r1',status:'approved',createdAt:stamp}],summary:{},hasMore:false})},p=component(api);await tick()
 const {timeText}=require('../图鉴/pages/mine/records');assert.equal(timeText(stamp),'2026-11-13 13:07');assert.equal(p.data.items[0].day,timeText(stamp));assert.equal(timeText(null),'')
})
test('23条投稿跨两页：审核逆序且提交时间相同仍是后发在前；未公开的只出现在自己的投稿顺序里',async()=>{
 const c=k=>({APPID:lib.APP,ENV:lib.ENV,OPENID:k}),a=c('student'),owner=c('owner'),str=lib.enroll,cfg={runtime:lib.ENV,moderators:[str(owner)]};let state=lib.fresh()
 const store={read:async()=>structuredClone(state),change:async fn=>{const n=structuredClone(state),r=fn(n);if(r.write&&r.reply.ok)state=n;return r.reply}}
 const call=(c,action,data={})=>lib.run({action,expectedActor:str(c),...data},c,cfg,store,()=>1700000000000),ids=[]
 for(let i=0;i<23;i++){const r=await call(a,'submit',{requestId:'r'+i,catId:'cat',catName:'猫',comment:'同学'+i,images:[],stars:null});assert.equal(r.ok,true);ids.push(r.id)}
 for(const id of ids.slice(0,-1).reverse()){assert.equal((await call(owner,'moderate',{id,decision:'approve',verifiedCatName:'猫'})).ok,true)}
 for(const action of ['mine','list']){const rows=[];for(const offset of [0,20]){const r=await call(a,action,action==='list'?{offset,catId:'cat'}:{offset});assert.equal(r.hasMore,offset===0);rows.push(...r.items.map(x=>x.id))}assert.deepEqual(rows,(action==='mine'?ids:ids.slice(0,-1)).slice().reverse())}
})
