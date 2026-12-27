'use strict'
const test=require('node:test'),a=require('node:assert/strict'),api=require('../图鉴/utils/campusContent'),gateway=require('../图鉴/utils/liveAtlasAccess'),appId=require('../图鉴/utils/atlasClient').expectedId
const id='a1'.repeat(12),other='b2'.repeat(12)
function setup(mode,answer={}){
 const seen=[],perm={ok:true,channel:mode==='develop'?'develop':'release',reason:'ADMIN',canManage:true,supportsDeleteRecord:true},state={ok:true,channel:mode==='develop'?'develop':'release',revision:8,settings:{posterEnabled:false},icons:[],records:[{id:other}],supportsDeleteRecord:true,removedId:id}
 const raw={user:{getInfo:async()=>({result:{user:{userId:'test-admin'}}})},function:{invoke:async(name,args)=>{
 seen.push([name,args]);return {success:true,result:args.action==='permission'?perm:{...state,...answer}}
 }}},wx={getAccountInfoSync:()=>({miniProgram:{appId,envVersion:mode}})}
 const app={mpServerless:gateway(raw,wx)};return {app,seen,perm,state}
}
async function use(app,f){const prev=global.getApp;global.getApp=()=>app;try{await f()}finally{if(prev)global.getApp=prev;else delete global.getApp}}
for(const [mode,fn] of [['develop','uibe-care-preview'],['release','uibe-care-live'],['trial','uibe-care-live']])test(mode+' 按渠道删除一条已编辑活动，核对云端回执',async()=>{
 const g=setup(mode);await use(g.app,async()=>{a.equal((await api.read()).supportsDeleteRecord,true);const res=await api.deleteRecord(7,id);a.equal(res.removedId,id);a.deepEqual(res.records,[{id:other}])})
 a.ok(g.seen.every(([n])=>n===fn));a.deepEqual(g.seen.filter(([,q])=>q.action==='deleteRecord'),[[fn,{action:'deleteRecord',revision:7,id}]])
})
test('无删除能力、无权限、格式异常都不发出删除；服务降级后不能绕过数据适配器',async()=>{
 const g=setup('release');await use(g.app,async()=>{
   delete g.perm.supportsDeleteRecord
   await a.rejects(()=>api.deleteRecord(7,id),{code:'DELETE_UNAVAILABLE'})
   await a.rejects(()=>g.app.mpServerless.function.invoke('atlas-care',{action:'deleteRecord',id,revision:7}))
   Object.assign(g.perm,{canManage:false,reason:'NOT_ON_ROSTER',supportsDeleteRecord:true})
   await a.rejects(()=>api.deleteRecord(7,id),{code:'FORBIDDEN'})
   const n=g.seen.length;for(const [rev,k] of [[7,''],[-1,id],['7',id],[7,{id}],[7,'seed-one'],[7,id.toUpperCase()]])await a.rejects(()=>api.deleteRecord(rev,k))
   a.equal(g.seen.length,n);a.equal(g.seen.some(([,q])=>q.action==='deleteRecord'),false)
 })
})
test('作废、错误或未删净的回执均不报成功',async()=>{
 for(const answer of [{removedId:other},{removedId:undefined},{records:[{id}]},{records:[null]},{supportsDeleteRecord:false},{revision:7},{revision:9}]){
   const g=setup('release',answer);await use(g.app,async()=>{await a.rejects(()=>api.deleteRecord(7,id),{code:'UNVERIFIED'})})
 }
})
