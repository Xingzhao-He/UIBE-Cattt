'use strict'
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),path=require('path')
const live=require('../图鉴/utils/liveAtlasAccess')
const ID='a'.repeat(24),OTHER='b'.repeat(24),ctx={miniProgram:{appId:'touristappid',envVersion:'develop'}}
function fixture(opts={}){
 const f={id:ID,rows:[{userId:ID,name:'管理员'}],calls:[],writes:[],fail:false}
 const ok={success:true}
 const raw={options:{},atlasAppMismatch:!!opts.mismatch,
 user:{getInfo:async()=>{if(f.fail)throw Error('offline');return {success:true,errCode:f.successCode,result:{user:{userId:f.id}}}}},
 db:{collection:n=>({find:async(q,o)=>{f.calls.push([n,q,o]);if(n==='UIBECATAdministrator'){let val=q.userId;return {success:true,result:f.rows.filter(v=>JSON.stringify(v.userId)===JSON.stringify(val))}}return {result:[]}},
 insertOne:(...x)=>{f.writes.push([n,'insert',...x]);return ok},updateOne:(...x)=>{f.writes.push([n,'update',...x]);return ok},deleteOne:(...x)=>{f.writes.push([n,'delete',...x]);return ok}})},
 file:{uploadFile:(...x)=>{f.writes.push(['file',...x]);return ok}},function:{invoke:(name,x)=>{
 if(name==='uibe-atlas-write'&&x.action==='permission'){const row=f.rows.find(r=>(typeof r.userId==='string'?r.userId:r.userId.$oid).toLowerCase()===f.id.toLowerCase());return {result:{ok:true,canManage:!!row,actor:f.id.toLowerCase(),name:row&&row.name}}}
 if(name==='uibe-atlas-write'){f.writes.push([name,x]);return {result:{ok:true,result:{matchedCount:1}}}}
 if(x.action!=='list')f.writes.push([name,x]);return ok}}}
 f.g=live(raw,{getAccountInfoSync:()=>opts.ctx||ctx});f.role=id=>f.g.db.collection('UIBECATAdministrator').find({userId:id},{limit:1})
 return f
}
const update=g=>g.db.collection('UIBECAT').updateOne({_id:'same-cat',avatarUrl:{$exists:false}},{$set:{avatarUrl:'https://example.com/new.jpg',editRevision:'new'}},{upsert:false})
test('当前工程从原图鉴名单恢复管理员；合法头像更新保留原筛选及字段；分类走原服务',async()=>{
 const f=fixture();a.equal((await f.role(ID)).result[0].name,'管理员');await update(f.g)
 a.deepEqual(f.writes[0],['uibe-atlas-write',{action:'update',filter:{_id:'same-cat',avatarUrl:{$exists:false}},data:{avatarUrl:'https://example.com/new.jpg',editRevision:'new'}}])
 await f.g.function.invoke('uibe-categories',{action:'rename',kind:'fur',key:'old',label:'新分类',revision:1,code:'single-use'});await f.g.file.uploadFile({filePath:'wxfile://tmp/crop.jpg'})
 a.equal(f.writes.length,3);const b=fs.readFileSync(path.join(__dirname,'../图鉴/app.js'),'utf8');a.match(b,/require\('\.\/utils\/liveAtlasAccess'\)\(mpServerless,wx\)/)
})
test('普通微信可以读图鉴、分类；查询别人的身份、写入、上传和调用未知服务均被拒',async()=>{
 const f=fixture();f.id=OTHER;await f.g.db.collection('UIBECAT').find({});await f.g.function.invoke('uibe-categories',{action:'list',kind:'fur'})
 a.equal((await f.role(OTHER)).result.length,0);await a.rejects(f.role(ID));await a.rejects(update(f.g));await a.rejects(f.g.file.uploadFile({filePath:'x'}))
 await a.rejects(f.g.function.invoke('uibe-categories',{action:'add',kind:'status'}));await a.rejects(f.g.db.collection('UIBECATAdministrator').find({}));await a.rejects(f.g.db.collection('UIBECATAdministrator').insertOne({userId:OTHER}))
 await a.rejects(f.g.function.invoke('not-a-service',{}));a.equal(f.writes.length,0)
})
test('名单撤权、账号切换、身份读取失败、错误 AppID 或未知版本，全部阻止真实写操作',async()=>{
 const f=fixture();await f.role(ID);f.rows=[];await a.rejects(update(f.g));f.rows=[{userId:ID}];await f.role(ID);f.id=OTHER;f.rows.push({userId:OTHER});await a.rejects(update(f.g));f.id=ID;await f.role(ID);f.fail=true;await a.rejects(update(f.g));a.equal(f.writes.length,0)
 for(const opts of [{mismatch:true},{ctx:{miniProgram:{appId:'wrong',envVersion:'develop'}}},{ctx:{miniProgram:{...ctx.miniProgram,envVersion:'unknown'}}}]){
 const p=fixture(opts);a.equal((await p.role(ID)).result.length,0);await a.rejects(update(p.g));a.equal(p.writes.length,0)}
})
test('兼容历史 BSON 身份，但只查询当前微信，仍拒绝批量/任意写入',async()=>{
 const f=fixture();f.rows=[{userId:{$oid:ID},name:'老档管理员'}];a.equal((await f.role(ID)).result[0].name,'老档管理员');await update(f.g)
 await a.rejects(f.g.db.collection('UIBECAT').deleteOne({}));await a.rejects(f.g.db.collection('UIBECAT').updateOne({},{$set:{name:'bad'}},{upsert:true}));a.equal(f.writes.length,1)
})
test('裁剪完成与返回编辑页的 onShow 同时核验同一微信，不误拒管理员上传',async()=>{
 const f=fixture();await f.role(ID);const both=await Promise.all([f.role(ID),f.role(ID)])
 a.ok(both.every(r=>r.result[0].userId===ID));await f.g.file.uploadFile({filePath:'wxfile://tmp/result.jpg'});a.equal(f.writes.length,1)
})
test('旧 SDK 成功码与大写身份在首页和头像表单统一处理',async()=>{
 const f=fixture();f.id=ID.toUpperCase();f.successCode='SUCCESS'
 const r=await f.g.user.getInfo({authProvider:'wechat_openapi'});a.equal(r.result.user.userId,ID);a.ok(!r.errCode);a.equal((await f.role(r.result.user.userId)).result[0].userId,ID)
})
