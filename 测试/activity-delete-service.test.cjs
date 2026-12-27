'use strict'
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path')
const clone=structuredClone,a='ab'.repeat(12),b='ba'.repeat(12)
const contexts=[['release','UIBECATCareLive','阿里云实装/uibe-care-live'],['trial','UIBECATCareTrial','阿里云实装/uibe-care-trial'],['preview','UIBECATCarePreview','阿里云测试/uibe-care-preview']]
const row=(id,title)=>({id,title,date:'2026-11-11',catId:'',catName:'',body:'公示正文'})
for(const [channel,col,folder] of contexts){
 const run=require(channel==='release'&&process.env.CARE_ZIP_ROOT?path.resolve(process.env.CARE_ZIP_ROOT,'index.js'):path.join(__dirname,'..',folder,'index.js')),scope='campus-'+channel
 function setup(){
  let doc={_id:'private',scope,revision:1,settings:{title:'校园',posterEnabled:false},icons:[{key:'旧图'}],statements:[],records:[row(a,'同名活动'),row(b,'同名活动')],extra:{keep:1}}
  const state={writes:[],reads:0}
  const db={collection(n){if(n==='UIBECATAdministrator')return {find:async q=>({result:q.userId==='manager'?[{userId:'manager'}]:[]})}
   assert.equal(n,col);return {find:async()=>{state.reads++;return {result:doc?[clone(doc)]:[]}},updateOne:async(q,p,o)=>{
    state.writes.push({q,p,o});if(state.race||!doc||q.revision!==doc.revision||q._id!==doc._id||(q.scope&&q.scope!==scope))return {result:{matchedCount:0}}
    if(state.receipt)return state.receipt
    Object.assign(doc,clone(p.$set));return {result:{matchedCount:1}}
   },insertOne:async()=>{state.inserts=(state.inserts||0)+1;throw Error('must not insert')}}}}
  const call=(args,user='manager')=>run({args,mpserverless:{db,user:{getInfo:async()=>({user:{userId:user}})}}})
  return {state,call,get doc(){return doc},empty:()=>doc=null,del:(id=a,revision=1,extra={},user='manager')=>call({action:'deleteRecord',revision,id,...extra},user)}
 }
 test(channel+' advertise read / permission; no auth bypass by passing canManage',async()=>{
  const r=setup()
  for(const user of ['manager','ordinary']){const p=await r.call({action:'permission'},user);assert.equal(p.supportsDeleteRecord,true);assert.equal(p.canManage,user==='manager')}
  assert.equal((await r.del(a,1,{},'ordinary')).code,'FORBIDDEN');assert.equal((await r.del(a,1,{canManage:true},'ordinary')).code,'FORBIDDEN');assert.equal(r.state.reads,0);assert.deepEqual(r.state.writes,[])
  const read=await r.call({action:'read'},'ordinary');assert.equal(read.supportsDeleteRecord,true);assert.equal(read.supportsStatements,true)
 })
 test(channel+' edit then exact delete; no collateral data loss; repetition does not delete a neighbour',async()=>{
  const r=setup(),edit=await r.call({action:'record',revision:1,record:{...row(a,'编辑后的活动'),body:'已编辑'}});assert.equal(edit.ok,true)
  const before=clone(r.doc),res=await r.del(a,2);assert.equal(res.ok,true);assert.equal(res.removedId,a);assert.equal(res.revision,3)
  assert.equal(res.supportsDeleteRecord,true);assert.deepEqual(res.records,[row(b,'同名活动')]);assert.deepEqual(res.statements,before.statements)
  assert.deepEqual(r.doc,{...before,records:[row(b,'同名活动')],revision:3});assert.deepEqual(r.state.writes[1],{q:{_id:before._id,scope,revision:2},p:{$set:{records:res.records,revision:3}},o:{upsert:false}})
  assert.deepEqual((await r.call({action:'read'},'ordinary')).records,res.records);assert.equal((await r.del(a,3)).code,'NOT_FOUND');assert.equal(r.state.writes.length,2)
 })
 test(channel+' stale revision, racing update, malformed id, duplicate id and missing data',async()=>{
  for(const id of [a+'\n',a+' ',a.toUpperCase(),'other',{id:a},null]){const s=setup();assert.equal((await s.del(id)).code,'INVALID');assert.equal(s.state.writes.length,0)}
  const r=setup();assert.equal((await r.del(a,0)).code,'CONFLICT');assert.equal((await r.del('ef'.repeat(12))).code,'NOT_FOUND');assert.equal((await r.del(a,1,{all:true})).code,'INVALID');assert.equal(r.state.writes.length,0)
  r.doc.records.push(row(a,'重复'));assert.equal((await r.del()).code,'UNVERIFIED');assert.equal(r.state.writes.length,0)
  r.doc.records.pop();r.state.race=true;assert.equal((await r.del()).code,'CONFLICT');assert.equal(r.doc.revision,1)
  const u=setup();u.state.receipt={result:{}};assert.equal((await u.del()).code,'UNVERIFIED')
  const ex=setup();ex.state.receipt={result:{matchedCount:1,modifiedCount:0}};assert.equal((await ex.del()).code,'UNVERIFIED')
  const v=setup();v.empty();assert.equal((await v.del(a,0)).code,'NOT_FOUND');assert.equal(v.state.writes.length,0);assert.equal(v.state.inserts||0,0)
 })
}
