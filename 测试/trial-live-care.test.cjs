'use strict'
const test=require('node:test'),a=require('node:assert/strict')
const live=require('../图鉴/utils/liveAtlasAccess'),appId=require('../图鉴/utils/atlasClient').expectedId
function client(){
 const h={ch:'trial',actor:'we-chat',marker:'release',admin:true,calls:[],before:null}
 const raw={user:{getInfo:async()=>({success:true,result:{user:{userId:h.actor}}})},function:{invoke:async(name,q)=>{
  h.calls.push([name,q.action]);if(h.before)await h.before(q)
  if(name!=='uibe-care-live')throw Error('missing trial service')
  const v={ok:true,channel:h.marker,settings:{posterEnabled:false},records:[]}
  return {result:q.action==='permission'?{...v,canManage:h.admin,reason:h.admin?'ADMIN':'NOT_ON_ROSTER',actor:h.actor}:v}
 }}}
 h.g=live(raw,{getAccountInfoSync:()=>({miniProgram:{appId,envVersion:h.ch}})})
 h.call=q=>h.g.function.invoke('atlas-care',q);return h
}
test('真实体验渠道只认已部署正式公示；模拟普通微信只读、管理员可编辑，外部传参不选择环境',async()=>{
 const h=client();h.admin=false
 a.equal((await h.call({action:'read',channel:'develop'})).result.channel,'release')
 a.equal((await h.call({action:'permission'})).result.canManage,false)
 await a.rejects(h.call({action:'record',isAdmin:true}),{code:'CARE_ROSTER'})
 a.ok(h.calls.every(x=>x[1]!=='record'))
 h.admin=true;await h.call({action:'record',revision:4,record:{}})
 a.deepEqual(h.calls.at(-1),['uibe-care-live','record'])
 a.ok(h.calls.every(([name])=>name==='uibe-care-live'))
 for(const marker of ['trial','develop',undefined]){h.marker=marker;await a.rejects(h.call({action:'read'}),{code:'CARE_CHECK'})}
})
test('试用与正式共享目的地，但确认权限时若实际微信渠道/身份变化，原请求仍作废',async()=>{
 for(const change of [h=>h.ch='release',h=>h.actor='other-person']){
  const h=client();h.before=async q=>{if(q.action==='permission')change(h)}
  await a.rejects(h.call({action:'record'}),{code:'CARE_CHECK'})
  a.deepEqual(h.calls,[['uibe-care-live','permission']])
 }
})
