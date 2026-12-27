'use strict'
const t=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm')
const api=require('../图鉴/utils/campusContent'),preview=require('../阿里云测试/uibe-care-preview'),base=path.resolve(__dirname,'../图鉴/pages/catCare')
const uri='https://example-space.cdn.bspapp.com/proof.jpg'
function using(app,run){const old=global.getApp,w=global.wx;global.getApp=()=>app;global.wx={};return Promise.resolve().then(run).finally(()=>{if(old)global.getApp=old;else delete global.getApp;if(w)global.wx=w;else delete global.wx})}
const publicData={ok:true,revision:0,settings:{posterEnabled:false},icons:[],statements:[],records:[]}
function fixed(){let role={ok:true,reason:'ADMIN',canManage:true,supportsStatements:true},ready=false;const ops=[]
 const app={ensureSession:async()=>{ready=true},mpServerless:{careAccessVersion:1,get user(){throw Error('generic user flow')},get db(){throw Error('atlas gateway offline')},
 file:{uploadCareImage:async q=>{ops.push('image');return {url:uri}},uploadFile(){throw Error('wrong gate')}},
 function:{invoke:async(n,q)=>{a.ok(ready);a.equal(n,'atlas-care');ops.push(q.action);if(q.action==='permission'){if(role instanceof Error)throw role;return {result:role}}return {result:{...publicData,revision:q.action==='read'?0:q.revision+1}}}}}}
 return {ops,app,set:v=>role=v}
}
t('活动服务确认当前图鉴管理员即可看到并保存活动、上传活动图片；不依赖猫档案网关或本地缓存',async()=>{
 const f=fixed();await using(f.app,async()=>{a.equal(await api.canManage(),true);a.equal((await api.saveRecord(0,{title:'活动'})).revision,1);a.equal(await api.uploadImage('wxfile://tmp/album.jpg'),uri)})
 a.deepEqual(f.ops,['permission','permission','record','permission','image'])
})
t('明确成员不显示编辑权限；异常不是移出名单，严格拒绝写入和上传，重试恢复',async()=>{
 const f=fixed();await using(f.app,async()=>{f.set({ok:true,canManage:false,reason:'NOT_ON_ROSTER'});a.equal(await api.canManage(),false);await a.rejects(()=>api.saveRecord(0,{}),{code:'FORBIDDEN'})
 for(const reply of [new Error('service not deployed'),{ok:true,canManage:false,reason:'PROFILE_ERROR'},{ok:true,canManage:true,reason:'NOT_ON_ROSTER'},{ok:false,code:'UNAVAILABLE'}]){f.set(reply);await a.rejects(()=>api.canManage(),{code:'CARE_CHECK'});await a.rejects(()=>api.uploadImage('wxfile://a.jpg'))}
 f.set({ok:true,canManage:false,reason:'NO_IDENTITY'});await a.rejects(()=>api.canManage(),{code:'CARE_IDENTITY'});a.ok(f.ops.every(x=>x==='permission'))
 f.set({ok:true,canManage:true,reason:'ADMIN'});a.equal(await api.canManage(),true)})
})
function pageRig(){const f=fixed();let access='unknown',def
 const api={read:async()=>publicData,canManage:async()=>{if(access==='unknown')throw Error('offline');return access==='admin'}}
 vm.runInNewContext(fs.readFileSync(path.join(base,'catCare.js'),'utf8'),{Page:x=>def=x,wx:{},require:n=>n.endsWith('/campusContent')?api:require(path.resolve(base,n))})
 def.data=structuredClone(def.data);def.setData=function(d){Object.assign(this.data,d)};def.onLoad({})
 return {p:def,set:v=>access=v}
}
t('活动页当前微信核验失败时保留只读公示、有中性重试；确认普通同学后不见提示、按钮；已编辑的活动遇瞬时故障保留草稿',async()=>{
 const {p,set}=pageRig();await p.onShow();a.equal(p.data.readReady,true);a.equal(p.data.canManage,false);a.match(p.data.accessNote||'',/重试/);a.doesNotMatch(p.data.accessNote,/管理|编辑|权限|名单/)
 set('member');await p.refresh();a.equal(p.data.canManage,false);a.equal(p.data.accessNote,'')
 set('admin');await p.refresh();a.equal(p.data.canManage,true);p.openEditor({currentTarget:{dataset:{key:'record'}}});Object.assign(p.data.draftRecord,{title:'原草稿',date:'2026-11-01',body:'原内容'});set('unknown');await p.save()
 a.equal(p.data.editor,'record');a.equal(p.data.draftRecord.title,'原草稿');a.equal(p.data.busy,false)
 a.match(p.data.editorMsg,/重试/);set('member');await p.save();a.equal(p.data.canManage,false);a.equal(p.data.editor,'')
 const w=fs.readFileSync(path.join(base,'catCare.wxml'),'utf8');a.match(w,/<[^>]*wx:if="{{[^}]*accessNote[^}]*}}"[^>]*bindtap="refresh"/)
})
t('开发渠道名单第 65 位或更后面的 BSON 管理员：仅按本人定向查、不枚举，确实在名单才允许',async()=>{
 const id='a1'.repeat(12),result={result:{user:{userId:id}}};const queries=[];let listed=true
 const rig={user:{getInfo:async()=>result},db:{collection:n=>({find:async(q,opt)=>{a.equal(n,'UIBECATAdministrator');queries.push(q);const row=q.userId&&typeof q.userId.toHexString==='function'&&q.userId.toHexString()===id&&listed?[{userId:{$oid:id}}]:[];return {result:row}}})}}
 const act=()=>preview({args:{action:'permission'},mpserverless:rig})
 a.equal((await act()).canManage,true);listed=false;a.equal((await act()).canManage,false);a.ok(queries.every(q=>Object.prototype.hasOwnProperty.call(q,'userId')))
})
for(const [channel,fn,table] of [['develop','uibe-care-preview','UIBECATCarePreview'],['trial','uibe-care-live','UIBECATCareLive'],['release','uibe-care-live','UIBECATCareLive']])t(channel+'：真实模块连接到约定的照护集合副本，猫写网关离线时公示与带图/文件仍按云端同一份名单核权',async()=>{
 const id='cb'.repeat(12),C=channel==='develop'?preview:require('../阿里云实装/'+fn),live=require('../图鉴/utils/liveAtlasAccess'),appId=require('../图鉴/utils/atlasClient').expectedId
 let actor=id,stores=0;const files=[],docs=[],history=[],lookup=v=>v&&typeof v.toHexString==='function'&&v.toHexString()===id,profile=async()=>({success:true,result:{user:{userId:actor,authProvider:'wechat_openapi'}}})
 const fakeDB={collection(n){return {find:async(q)=>{if(n==='UIBECATAdministrator')return {result:lookup(q.userId)?[{userId:{$oid:id}}]:[]};a.equal(n,table);return {result:structuredClone(docs)}},
 insertOne:async r=>{a.equal(n,table);a.equal(docs.length,0);stores++;docs.push(structuredClone(r));return {result:{insertedId:r._id}}},
 updateOne:async(q,u)=>{a.equal(n,table);a.equal(q.revision,docs[0].revision);Object.assign(docs[0],structuredClone(u.$set));stores++;return {result:{matchedCount:1}}}}}}
 const platform={env:{USER_DATA_PATH:'wxfile://usr'},getAccountInfoSync:()=>({miniProgram:{appId,envVersion:channel}})}
 const g=live({user:{getInfo:profile},function:{invoke:async(n,q)=>{history.push(n);if(n!==fn)throw Error('atlas gateway offline');return {success:true,result:await C({args:q,mpserverless:{user:{getInfo:profile},db:fakeDB}})}}},file:{uploadFile:async o=>{files.push(o);return {url:o.extension?uri.replace('.jpg','.pdf'):uri}}}},platform)
 await using({mpServerless:g,ensureSession:async()=>{}},async()=>{
  await a.rejects(g.db.collection('UIBECATAdministrator').find({userId:id},{limit:1}))
  history.length=0;const img=await api.uploadImage('wxfile://tmp/one.jpg');a.equal(img,uri)
  const base=await api.read();a.equal(base.revision,0);a.equal(await api.canManage(),true)
  const saved=await api.saveRecord(base.revision,{catId:'',catName:'',date:'2026-11-13',title:'模拟测试',body:'独立的内存记录'});a.equal(saved.records[0].title,'模拟测试')
  const bytes=Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF'),data=Uint8Array.from(bytes).buffer
  global.wx={...platform,getFileSystemManager:()=>({stat:o=>o.success({stats:{size:bytes.length}}),copyFile:o=>o.success({}),readFile:o=>o.success({data}),unlink:o=>o.success({})})}
  const doc=await api.uploadStatement({name:'活动.pdf',path:'wxfile://tmp/ledger',size:bytes.length});a.equal(doc.format,'pdf')
  const second=await api.saveStatement(saved.revision,{title:'模拟公示',date:'2026-11-13',fileUrl:doc.fileUrl,bytes:doc.bytes,format:doc.format});a.equal(second.statements[0].title,'模拟公示')
  actor='ad'.repeat(12);a.equal(await api.canManage(),false);a.equal((await api.read()).records[0].title,'模拟测试');await a.rejects(()=>api.saveRecord(2,{}));await a.rejects(()=>api.uploadImage('wxfile://tmp/one.jpg'))
  a.equal(stores,2);a.equal(files.length,2);a.deepEqual([...new Set(history)],[fn])
 })
})
