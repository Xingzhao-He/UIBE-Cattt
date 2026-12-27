'use strict'
const test=require('node:test'),assert=require('node:assert/strict'),{prepare}=require('../上线工具/留言/准备原审核组.cjs')
const owner='1'.repeat(32),next='2'.repeat(32),ref='3'.repeat(32)
const options={env:'independent-release',channel:'release',seed:owner,expectedOwner:owner,allowEmptyRoles:true}
const admin=(r)=>({_id:'N227v2_atlas_reviewers_1',scope:'N227v2-reviewers',roles:r})
const blank=()=>({owner:'',grants:[],invites:[]})
const grant={actor:next,id:ref,label:'审核员'}
const waiting={id:'4'.repeat(32),by:owner,target:next,grant:ref,expiresAt:1}
const seal={_id:'N227v2_atlas_owner_seal_1',scope:'N227-owner-seal',origin:owner,owner:next,epoch:1}
test('现任组长导出有未结交接时停止，包括看起来已过期且仍未清理的交接',()=>{
 for(const expiresAt of [1,Date.now()+86400000]){
  const roles={owner,grants:[grant],invites:[],handoff:{...waiting,expiresAt}}
  assert.throws(()=>prepare(admin(roles),null,options),/交接/);assert.ok(roles.handoff)
 }
})
test('无组长的源文档只允许显式核对过、确属全空的未交接角色表',()=>{
 assert.equal(prepare(admin(blank()),null,options)[0].roles.owner,owner)
 assert.throws(()=>prepare(admin(blank()),null,{...options,allowEmptyRoles:false}))
 for(const fragment of [{grants:[grant]},{grants:{}},{invites:{}},{invites:[{id:ref}]},{handoff:waiting},{handoff:null},{handoffEpoch:1,origin:owner},{handoffEpoch:0},{origin:owner}]){
  assert.throws(()=>prepare(admin({...blank(),...fragment}),null,options))
 }
 assert.throws(()=>prepare(admin(blank()),seal,options))
})
test('存在已确认交接时只可迁移持匹配封印的当前组长与原审核员',()=>{
 const roles={owner:next,origin:owner,handoffEpoch:1,grants:[{actor:owner,id:ref,label:'前任'}],invites:[]}
 const opt={...options,expectedOwner:next}
 assert.throws(()=>prepare(admin(roles),null,opt))
 assert.throws(()=>prepare(admin(roles),{...seal,owner},opt))
 const r=prepare(admin(roles),seal,opt);assert.equal(r[0].roles.owner,next);assert.deepEqual(r[0].roles.grants,roles.grants);assert.equal(r[1].epoch,1)
})
