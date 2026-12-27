'use strict'
const {test}=require('node:test'),a=require('node:assert/strict'),{makeClient}=require('../图鉴/utils/communityClient'),{build}=require('../图鉴/components/cat-community/definition')
const id='c'.repeat(32),actor='a'.repeat(32)
function rig(){let result;const calls=[];const wx={getAccountInfoSync:()=>({miniProgram:{appId:'touristappid',envVersion:'develop'}}),cloud:{init(){},async callFunction({data}){const q=data.atlasNote;calls.push(q);return {result:q.action==='login'?{ok:true,member:true,canModerate:false,enrollmentCode:actor}:result}}}}
 return {client:makeClient(()=>wx),calls,set:r=>result=r}}
test('删除绑定当前微信、只提交一个留言编号，缺失或错配回执不确认',async()=>{
 const {client:c,calls,set}=rig();await a.rejects(()=>c.deleteOwn(id));a.equal(calls.length,0);await c.login()
 for(const response of [{ok:true},{ok:true,id,deleted:false},{ok:true,id:actor,deleted:true}]){set(response);await a.rejects(()=>c.deleteOwn(id));a.equal(c.noteRevision(),0)}
 await a.rejects(()=>c.deleteOwn({id,owner:actor}));set({ok:true,id,deleted:true});await c.deleteOwn(id)
 a.deepEqual(calls.at(-1),{id,action:'deleteOwn',expectedActor:actor});a.equal(c.noteRevision(),1)
})
test('本人删除后返回猫档案：清掉旧图、留言和星级，不接受之前较慢的响应',async()=>{
 let v=0,req=[];const api={active:()=>true,noteRevision:()=>v,list:()=>new Promise(res=>req.push(res))}
 const d=build(api),p={...d.methods,data:{...structuredClone(d.data),catId:'cat'},setData(b){Object.assign(this.data,b)}}
 d.lifetimes.attached.call(p);a.equal(req.length,1);p.setData({items:[{id}],count:1,average:'5.0'});v++;d.pageLifetimes.show.call(p)
 a.deepEqual(p.data.items,[]);a.equal(p.data.count,0);a.equal(req.length,2);req[1]({items:[],summary:{count:0}});await new Promise(r=>setImmediate(r))
 req[0]({items:[{id,status:'approved',comment:'已删除'}],summary:{count:1,average:5}});await new Promise(r=>setImmediate(r));a.deepEqual(p.data.items,[]);a.equal(p.data.count,0)
})
test('晚到的图片响应不会在删除后重新写入手机缓存；无关留言图片保留',async()=>{
 const pic='d'.repeat(32),other='f'.repeat(32),pending='e'.repeat(32),writes=[],unlinks=[];let release
 const c=makeClient(()=>({getAccountInfoSync:()=>({miniProgram:{appId:'touristappid',envVersion:'develop'}}),env:{USER_DATA_PATH:'/mock'},getFileSystemManager:()=>({readdirSync:()=>[],writeFile:x=>{writes.push(x.filePath);x.success({})},unlink:x=>{unlinks.push(x.filePath);if(x.success)x.success({})}}),cloud:{init(){},async callFunction(r){const e=r.data.atlasNote
   if(e.action==='login')return {result:{ok:true,member:true,canModerate:false,enrollmentCode:actor}}
   if(e.action==='deleteOwn')return {result:{ok:true,id,deleted:true}}
   if(e.id===pending)await new Promise(done=>release=done)
   return {result:{ok:true,data:'/9j/AAAA'}}
 }}}));await c.login();const mine=await c.image(pic),elsewhere=await c.image(other),stale=c.image(pending);await new Promise(r=>setImmediate(r))
 await c.deleteOwn(id,[pic,pending]);release();await a.rejects(stale);a.deepEqual(unlinks,[mine]);a.deepEqual(writes,[mine,elsewhere])
})
