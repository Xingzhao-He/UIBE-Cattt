'use strict'
const test=require('node:test'),a=require('node:assert/strict'),make=require('../图鉴/utils/liveAtlasAccess'),gw=require('../阿里云实装/uibe-atlas-write')
const appId=require('../图鉴/utils/atlasClient').expectedId,actor='a'.repeat(24),other='b'.repeat(24)
function fixture(ch='develop'){const h={me:actor,ch,logs:[],reader:()=>({user:{userId:h.me}}),care:q=>q.action==='permission'?{ok:true,canManage:true,reason:'ADMIN',supportsStatements:true}:{ok:true},gate:()=>{throw Error('FUNCTION_UNAVAILABLE')}}
 const env={getAccountInfoSync:()=>({miniProgram:{appId,envVersion:h.ch}}),env:{USER_DATA_PATH:'wxfile://usr'}}
 h.g=make({user:{getInfo:async()=>h.reader()},function:{invoke:async(n,q)=>{h.logs.push(n+':'+q.action);if(n==='uibe-atlas-write')return {result:await h.gate(q)}; const r=await h.care(q);return {success:true,result:{...(ch==='develop'?{}:{channel:'release'}),...r}}}},file:{uploadFile:o=>{h.logs.push('file:'+o.filePath);return {success:true}}},db:{collection:()=>{throw Error('direct database disallowed')}}},env)
 h.role=()=>h.g.db.collection('UIBECATAdministrator').find({userId:actor},{limit:1});h.call=q=>h.g.function.invoke('atlas-care',q);return h}
test('图鉴只有明确同一微信不在名单才返回空；临时异常/矛盾/不认识的回执不等于非管理员',async()=>{
 const h=fixture()
 for(const r of [{ok:true,canManage:true,actor:other},{ok:true,canManage:false,reason:'PROFILE_ERROR'},{ok:true,canManage:false},{ok:true,canManage:false,actor:other,reason:'NOT_ON_ROSTER'}]){
  h.gate=()=>r;await a.rejects(h.role(),e=>e.code==='ATLAS_ROLE_UNVERIFIED')}
 h.gate=()=>({ok:true,canManage:false,actor,reason:'NOT_ON_ROSTER'});a.equal((await h.role()).result.length,0)
 h.gate=()=>{throw Error('not deployed')};await a.rejects(h.role(),e=>e.code==='ATLAS_ROLE_UNVERIFIED')
})
test('固定照护函数确认管理员时，即使图鉴网关不可用，活动、图片、公示文件仍可独立工作，不能借此写猫',async()=>{
 for(const ch of ['develop','trial','release']){
 const h=fixture(ch),g=h.g,fixed={develop:'uibe-care-preview',trial:'uibe-care-live',release:'uibe-care-live'}[ch]
 a.equal(g.careAccessVersion,1);await h.call({action:'permission'});await h.call({action:'record',revision:1,record:{}})
 await g.file.uploadCareImage({filePath:'wxfile://tmp-cat_photo.jpg'});await g.file.uploadCareStatement({filePath:'wxfile://usr/mm-statement-a-b.pdf',fileSize:10,extension:'.pdf',headers:{contentType:'application/pdf'}})
 a.deepEqual(h.logs,[fixed+':permission',fixed+':permission',fixed+':record',fixed+':permission','file:wxfile://tmp-cat_photo.jpg',fixed+':permission','file:wxfile://usr/mm-statement-a-b.pdf'])
 await a.rejects(g.db.collection('UIBECAT').updateOne({_id:'x'},{$set:{notes:'x',editRevision:'1'}},{upsert:false}))
 }})
test('普通、撤权、串号及错误渠道均不能发表公示或上传；鉴权期间账号变化的回执作废',async()=>{
 const h=fixture('release'),photo=()=>h.g.file.uploadCareImage({filePath:'wxfile://tmp-cat.jpg'}),bad={ok:true,canManage:false,reason:'NOT_ON_ROSTER'}
 await h.call({action:'permission'});for(const v of [bad,{ok:true,canManage:true,reason:'ADMIN',actor:other},{ok:true,canManage:true,reason:'ADMIN',channel:'trial'}]){
 h.care=()=>v;await a.rejects(photo());await a.rejects(h.call({action:'record'}))}
 h.care=()=>{h.me=other;return {ok:true,canManage:true,reason:'ADMIN'}};await a.rejects(photo())
 a.ok(!h.logs.some(x=>x.includes(':record')||x.startsWith('file:')))
})
test('照护上传仅可用相册本地图片和已校验的暂存公示，拒绝任意路径与额外参数',async()=>{
 const h=fixture()
 for(const src of ['https://external.test/test.png','wxfile://tmp/../usr/secret.jpg','wxfile://usr/x.doc','wxfile://tmp/a.jpg?auth=1'])await a.rejects(h.g.file.uploadCareImage({filePath:src}))
 await a.rejects(h.g.file.uploadCareImage({filePath:'wxfile://tmp-a.jpg',grant:'ADMIN'}));await a.rejects(h.g.file.uploadCareStatement({filePath:'wxfile://usr/outside.pdf'}))
 a.equal(h.logs.length,0)
})
test('图鉴服务：身份读取异常与不在名单分开返回；非管理员查不到他人信息',async()=>{
 let me=()=>{throw Error()}; const m={user:{getInfo:()=>me()},db:{collection:n=>({find:async(q)=>{a.equal(n,'UIBECATAdministrator');a.ok(q.userId);return {result:[]}}})}}
 const run=()=>gw({mpserverless:m,args:{action:'permission'}})
 let res=await run();a.equal(res.ok,false);a.equal(res.code,'IDENTITY_UNVERIFIED')
 me=()=>({user:{userId:actor}});res=await run();a.equal(res.reason,'NOT_ON_ROSTER');a.equal(res.canManage,false);a.equal(res.actor,actor);a.ok(!res.name)
})
test('客户端取不到已登录的微信身份，或正在确认的对象与账号不一致，均报告尚未核实，而非说名单没收录',async()=>{
 const h=fixture();for(const f of [()=>{throw Error('offline')},()=>({errCode:'FAILED'}),()=>({user:{authType:'anonymous',userId:actor}}),()=>({user:{userId:other}})]){
  h.reader=f;await a.rejects(h.role(),e=>e.code==='ATLAS_ROLE_UNVERIFIED')
 }
})
