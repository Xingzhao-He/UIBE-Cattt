'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),Module=require('node:module')
const service=require('../cloudfunctions/catAtlasNotesTrial/service')
const dir=path.resolve(__dirname,'../cloudfunctions/catAtlasNotesTrial')
const member={APPID:service.APP,ENV:service.ENV,OPENID:'only-server-knows-the-student'},mod={...member,OPENID:'only-server-knows-the-reviewer'}
const memberId=service.enroll(member),modId=service.enroll(mod)
function entry(ctx=member){
 // Exercise the actual entrypoint, including its SDK-over-event identity boundary.
 const filename=path.join(dir,'index.js'),m=new Module(filename,module);m.filename=filename;m.paths=Module._nodeModulePaths(dir)
 const docs=new Map(), coll=()=>({where:({_id})=>({limit:()=>({get:async()=>({data:docs.has(_id)?[structuredClone(docs.get(_id))]:[]})})}),add:async({data})=>docs.set(data._id,structuredClone(data)),
  doc:key=>({get:async()=>({data:structuredClone(docs.get(key))}),set:async({data})=>docs.set(key,{_id:key,...structuredClone(data)})})})
 const db={collection:coll,runTransaction:async f=>f({collection:coll})}
 m.require=s=>s==='wx-server-sdk'?{init(){},getWXContext:()=>ctx,database:()=>db}:s==='./trial-roster'?{members:[memberId],moderators:[modId]}:Module.createRequire(filename)(s)
 m._compile(fs.readFileSync(filename,'utf8'),filename);return m.exports.main
}
test('真实云入口：业务信封与平台额外字段隔离，微信身份只认SDK',async()=>{
 const main=entry(),r=await main({atlasNote:{action:'login'},userInfo:{openId:mod.OPENID},tcbContext:{},extraPlatformMarker:'opaque'})
 assert.equal(r.ok,true,'cloud entry returned '+r.code);assert.equal(r.enrollmentCode,memberId);assert.equal(r.member,true);assert.equal(r.canModerate,false)
})
test('旧平铺协议：忽略已知平台包装，未知/伪造字段仍按业务白名单拒绝',async()=>{
 const main=entry(),r=await main({action:'login',userInfo:{openId:mod.OPENID},tcbContext:{}})
 assert.equal(r.ok,true,'legacy entry returned '+r.code);assert.equal(r.enrollmentCode,memberId)
 assert.equal((await main({action:'login',unknown:userFake()})).code,'INVALID')
 assert.equal((await main({action:'login',OPENID:mod.OPENID})).code,'INVALID')
})
function userFake(){return {actor:modId}}
test('恶意身份、混搭或无效信封、跨账号与无审核权限均不放行',async()=>{
 const main=entry()
 for(const e of [{atlasNote:{action:'login',role:'moderator'}},{atlasNote:{action:'login',openId:mod.OPENID}},
   {atlasNote:{action:'login'},action:'moderate'},{atlasNote:{action:'login'},displayName:'冒名'},{atlasNote:{action:'login'},OPENID:mod.OPENID},{atlasNote:null},{atlasNote:['login']}])
   assert.equal((await main(e)).code,'INVALID')
 assert.equal((await main({atlasNote:{action:'queue',expectedActor:modId},userInfo:{role:'moderator'}})).code,'ACCOUNT_CHANGED')
 assert.equal((await main({atlasNote:{action:'queue',expectedActor:memberId},userInfo:{role:'moderator'}})).code,'FORBIDDEN')
 assert.equal((await entry({...member,APPID:'other'})({atlasNote:{action:'login'},userInfo:mod})).code,'WECHAT_ONLY')
})
