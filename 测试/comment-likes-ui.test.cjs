const test=require('node:test'),a=require('node:assert/strict');
const {build}=require('../图鉴/components/cat-community/definition');
const {makeMine}=require('../图鉴/pages/mine/model');
const ev=id=>({currentTarget:{dataset:{id}}});
test('likes require login and lock repeat taps; late account response is ignored',async()=>{
 let s=null,called=0,go=0,done;const api={session:()=>s,goLogin:()=>go++,like:()=>{called++;return new Promise(r=>done=r)}};
 const d=build(api),p={...d.methods,data:{enabled:true,items:[{id:'n',liked:false,likeCount:0}]},_alive:true,_rev:1,_cat:'cat',setData(x){Object.assign(this.data,x)}};
 await p.like(ev('n'));a.equal(go,1);a.equal(called,0);s={token:'A'};const job=p.like(ev('n'));await p.like(ev('n'));a.equal(called,1);s={token:'B'};done({id:'n',liked:true,likeCount:1});await job;a.equal(p.data.items[0].liked,false);
});
test('mine shows unread likes and clears only acknowledged snapshot',async()=>{
 const s={token:'A',user:{username:'u',role:'member'}};let through;
 const api={active:()=>true,session:()=>s,restore:async()=>s,hasLoginTarget:()=>false,returnToCat:()=>false,mine:async()=>({items:[]}),likeNotifications:async()=>({total:4,read:1,unread:3}),readLikes:async n=>{through=n;return {total:5,read:4,unread:1}}};
 const p=makeMine(api,{});p.setData=x=>Object.assign(p.data,x);p.onLoad();await p.onShow();a.equal(p.data.likeUnread,3);await p.readLikes();a.equal(through,4);a.equal(p.data.likeUnread,1);p.onHide();a.equal(p.data.likeUnread,0);
});

test('list arriving before a like reply cannot release pending lock',async()=>{
 let ld,kd,n=0;const api={session:()=>({token:'A'}),list:()=>new Promise(r=>ld=r),like:()=>{n++;return new Promise(r=>kd=r)}};
 const p={...build(api).methods,data:{enabled:true,items:[{id:'n',liked:false,likeCount:0}]},_alive:true,_rev:1,_read:0,_cat:'cat',setData(x){Object.assign(this.data,x)}};
 const f=p.fetchList(false),k=p.like(ev('n'));ld({items:[{id:'n',status:'approved',liked:false,likeCount:0,images:[]}]});await f;p.like(ev('n'));a.equal(n,1);kd({id:'n',liked:true,likeCount:1});await k;a.equal(p.data.items[0].liked,true);
});


test('list arriving after successful like cannot overwrite it; hide drops pending result',async()=>{
 for(const hide of [false,true]){
 let ld,kd,lists=0;const api={session:()=>({token:'A'}),list:()=>{lists++;return new Promise(r=>ld=r)},like:()=>new Promise(r=>kd=r)};
 const d=build(api),p={...d.methods,data:{enabled:true,items:[{id:'n',liked:false,likeCount:0}]},_alive:true,_rev:1,_read:0,_cat:'cat',setData(x){Object.assign(this.data,x)}};
 const f=p.fetchList(false),k=p.like(ev('n'));await p.fetchList(false);a.equal(lists,1);if(hide)d.pageLifetimes.hide.call(p);kd({id:'n',liked:true,likeCount:1});await k;ld({items:[{id:'n',status:'approved',liked:false,likeCount:0,images:[]}]});await f;a.equal(p.data.items[0].liked,!hide);a.equal(p.data.items[0].likeBusy,false);
 }
});
test('failed like keeps old count and releases retry lock',async()=>{
 let calls=0;const api={session:()=>({token:'A'}),like:async()=>{calls++;throw Error('未确认')}};
 const p={...build(api).methods,data:{enabled:true,items:[{id:'n',liked:false,likeCount:0}]},_alive:true,_rev:1,_cat:'cat',setData(x){Object.assign(this.data,x)}};
 await p.like(ev('n'));a.equal(p.data.items[0].likeCount,0);a.equal(p.data.items[0].likeBusy,false);a.match(p.data.notice,/未确认/);await p.like(ev('n'));a.equal(calls,2);
});

test('client authenticates intent and rejects malformed like and notification receipts',async()=>{
 const {makeClient}=require('../图鉴/utils/communityClient'),id='1'.repeat(32),actor='2'.repeat(32),calls=[];let response;
 const w={getAccountInfoSync:()=>({miniProgram:{appId:'touristappid',envVersion:'develop'}}),env:{USER_DATA_PATH:'wxfile://usr'},getFileSystemManager:()=>({readdirSync:()=>[]}),cloud:{init(){},async callFunction(v){const e=v.data.atlasNote;calls.push(e);return {result:e.action==='login'?{ok:true,member:true,canModerate:false,enrollmentCode:actor}:response}}}};
 const api=makeClient(()=>w,{});await a.rejects(()=>api.like(id,true),e=>e.code==='UNAUTHENTICATED');await api.login();
 response={ok:true,id,liked:true,likeCount:2};await api.like(id,true);a.deepEqual(calls.at(-1),{action:'like',id,liked:true,expectedActor:actor});
 for(const bad of [{...response,id:'bad'},{...response,liked:false},{...response,likeCount:-1}]){response=bad;await a.rejects(()=>api.like(id,true),e=>e.code==='UNAVAILABLE');}
 response={ok:true,total:4,read:2,unread:2};a.equal((await api.likeNotifications()).unread,2);await api.readLikes(4);a.deepEqual(calls.at(-1),{action:'readLikes',through:4,expectedActor:actor});
 response={ok:true,total:4,read:2,unread:0};await a.rejects(()=>api.likeNotifications(),e=>e.code==='UNAVAILABLE');await a.rejects(()=>api.readLikes(-1),e=>e.code==='INVALID');await a.rejects(()=>api.like('../bad',true),e=>e.code==='INVALID');
});
