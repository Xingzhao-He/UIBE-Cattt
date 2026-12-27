'use strict'
const {test}=require('node:test'),a=require('node:assert/strict'),{prepare}=require('../上线工具/留言/准备原审核组.cjs')
const owner='a'.repeat(32),next='b'.repeat(32),gid='c'.repeat(32),opt={channel:'release',env:'production-z',seed:owner,expectedOwner:next}
const seal={_id:'N227v2_atlas_owner_seal_1',scope:'N227-owner-seal',origin:owner,owner:next,epoch:2,archivedComments:'source-private'}
const r={_id:'N227v2_atlas_reviewers_1',scope:'N227v2-reviewers',roles:{owner:next,origin:owner,handoffEpoch:2,grants:[{id:gid,actor:owner,label:'原组长',sourceCatName:'source-private',sourceNoteId:'f'.repeat(32),sourceExcerpt:'source-private',privateContact:{text:'source-private'},custom:'source-private'}],invites:[{id:'e'.repeat(32),key:'1'.repeat(64),label:'邀请',actor:'',proof:'',expiresAt:123,misses:0}],oldAudit:{note:'source-private'},rawPersonal:'source-private'}}
test('转组后仍保留有效管理员，导出只包含明确允许的角色字段，不传私人备注、旧邀请及未知扩展',()=>{
 const before=JSON.stringify(r),out=prepare(r,seal,opt);a.equal(JSON.stringify(r),before)
 a.deepEqual(out,[{_id:'roles',type:'role',roles:{owner:next,origin:owner,handoffEpoch:2,invites:[],grants:[{id:gid,actor:owner,label:'原组长'}]}},{_id:'seal',type:'seal',env:opt.env,channel:opt.channel,seed:owner,owner:next,epoch:2}]);a.doesNotMatch(JSON.stringify(out),/source-private/)
})
test('空组须显式确认，构建新文档时不改动来源且不拷贝扩展',()=>{
 const old={...r,roles:{owner:'',grants:[],invites:[],oldEmail:'source-private'}},before=JSON.stringify(old),out=prepare(old,null,{...opt,expectedOwner:owner,allowEmptyRoles:true})
 a.deepEqual(out[0].roles,{owner,grants:[],invites:[]});a.equal(before,JSON.stringify(old))
})