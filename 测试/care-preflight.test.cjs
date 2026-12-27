'use strict'
const test=require('node:test'),a=require('node:assert/strict')
const api=require('../图鉴/utils/campusContent'),src='wxfile://tmp/care.jpg',url='https://example-space.cdn.bspapp.com/fixture.jpg'
async function withApp(role,permission,fn){
 const calls=[],prevApp=global.getApp,prevWx=global.wx
 const app={mpServerless:{user:{getInfo:async()=>({success:true,result:{user:{userId:'fixture-me'}}})},db:{collection:()=>({find:async()=>({result:role?[{userId:'fixture-me'}]:[]})})},
 function:{invoke:async(name,args)=>{a.equal(name,'atlas-care');calls.push(args.action);if(args.action==='permission')return await permission(args);return {result:{ok:true,revision:args.revision+1,settings:{posterEnabled:false},icons:[],records:[]}}}},file:{uploadFile:async()=>{calls.push('file');return {url}}}}}
 global.getApp=()=>app;global.wx={};try{await fn(calls)}finally{if(prevApp)global.getApp=prevApp;else delete global.getApp;if(prevWx)global.wx=prevWx;else delete global.wx}
}
const ops=[()=>api.uploadImage(src),()=>api.saveSettings(0,{posterEnabled:false}),()=>api.saveRecord(0,{}),()=>api.setIcon(0,'毛色',url)]
test('照护权限：本机管理员仍可打开草稿，云端未认出微信时四个写入口均停止，零上传零写入',async()=>{await withApp(true,async()=>({result:{ok:true,canManage:false,reason:'NO_IDENTITY'}}),async calls=>{a.equal(await api.canManage(),true);for(const op of ops)await a.rejects(op,e=>/微信/.test(e.message)&&/重试/.test(e.message));a.deepEqual(calls,Array(4).fill('permission'))})})
test('普通同学不显示编辑入口；越过前端按钮也不查询写权限、不发图',async()=>{await withApp(false,()=>{throw Error('unexpected')},async calls=>{a.equal(await api.canManage(),false);for(const op of ops)await a.rejects(op,{code:'FORBIDDEN'});a.deepEqual(calls,[])})})
test('照护权限：云端明确认可当前微信后，文件、设置、救助记录、分类图均可提交',async()=>{await withApp(true,async q=>{a.deepEqual(q,{action:'permission'});return {result:{ok:true,canManage:true,reason:'ADMIN'}}},async calls=>{for(const op of ops)await op();a.deepEqual(calls,['permission','file','permission','settings','permission','record','permission','icon'])})})
test('照护权限：网络失败/旧函数/名单变动/畸形回执都不发文件，不保存；下次重新核验可成功',async()=>{let i=0;const replies=[()=>{throw Error('offline')},()=>({result:{ok:false,code:'INVALID'}}),()=>({result:{ok:true,canManage:false,reason:'NOT_ON_ROSTER'}}),()=>({result:{ok:true,canManage:true,reason:'NO_IDENTITY'}}),()=>({result:{ok:true,canManage:true,reason:'ADMIN'}})];await withApp(true,()=>replies[i++](),async calls=>{for(let j=0;j<4;j++)await a.rejects(()=>api.uploadImage(src),e=>/重试/.test(e.message));a.deepEqual(calls,Array(4).fill('permission'));a.equal(await api.uploadImage(src),url);a.deepEqual(calls.slice(-2),['permission','file'])})})
