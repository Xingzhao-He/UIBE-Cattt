'use strict'
const test=require('node:test'),a=require('node:assert/strict')
const api=require('../cloudfunctions/catAtlasNotesTrial/service'),{makeStore,ROOT,ROLES,blobKey}=require('../cloudfunctions/catAtlasNotesTrial/store')
const jpeg=require('../cloudfunctions/catAtlasNotesTrial/vendor/jpeg-js')
const image=jpeg.encode({width:2,height:2,data:Buffer.alloc(16,99)},76).data.toString('base64')
const [author,peer,reviewer]=['author','peer','reviewer'].map(s=>({OPENID:'mock-removal-'+s,APPID:api.APP,ENV:api.ENV}))
const cfg={runtime:api.ENV,members:[api.enroll(author),api.enroll(peer)],moderators:[api.enroll(reviewer)]}
const note=(tag,stars=3,images=[])=>({catId:'cat-fixture',catName:'猫甲',comment:'离线测试文'+tag,requestId:'post-'+tag,stars,images})
function rig(){
 let docs=new Map(),tail=Promise.resolve(),breakRoot=false,dbOptions={}
 const coll=(m,atomic)=>({where:({_id})=>({limit:()=>({get:async()=>({data:m.has(_id)?[structuredClone(m.get(_id))]:[]})})}),
 add:async({data})=>{if(m.has(data._id))throw Error('duplicate');m.set(data._id,structuredClone(data))},
 doc:k=>({get:async()=>{if(!m.has(k)&&dbOptions.throwOnNotFound)throw Error('document with _id '+k+' does not exist');return {data:structuredClone(m.get(k))}},set:async({data})=>{a.ok(atomic);if(k===ROOT&&breakRoot)throw Error('rollback fixture');m.set(k,{...structuredClone(data),_id:k})},
 remove:async()=>{a.ok(atomic);m.delete(k)}})})
 const db={collection:()=>coll(docs,false),runTransaction:fn=>{const job=tail.then(async()=>{const copy=structuredClone(docs);await fn({collection:()=>coll(copy,true)});docs.clear();for(const [k,v] of copy)docs.set(k,v)});tail=job.catch(()=>{});return job}}
 const store=makeStore(db),call=(c,action,args={},now=1717000000000)=>api.run({action,expectedActor:api.enroll(c),...args},c,cfg,store,now)
 return {call,docs:()=>structuredClone(docs),breakRoot:b=>{breakRoot=b},store,sdkDatabase:(options={})=>{dbOptions={throwOnNotFound:true,...options};return db}}
}
const approve=(r,id)=>r.call(reviewer,'moderate',{id,decision:'approve',verifiedCatName:'猫甲'})
test('本人待审/退回/已通过均可删除；他人和负责人无越权删除、删后重试同一回执',async()=>{
 for(const which of ['pending','rejected','approved']){
  const r=rig(),form=note(which),n=await r.call(author,'submit',form);if(which==='approved')await approve(r,n.id);if(which==='rejected')await r.call(reviewer,'moderate',{id:n.id,decision:'reject',reason:'测试退回'})
  const notFound=await r.call(peer,'deleteOwn',{id:'0'.repeat(32)})
  for(const visitor of [peer,reviewer])a.deepEqual(await r.call(visitor,'deleteOwn',{id:n.id}),notFound)
  a.equal(notFound.code,'NOT_FOUND');a.equal((await r.call(peer,'deleteOwn',{id:n.id,expectedActor:api.enroll(author)})).code,'ACCOUNT_CHANGED')
  a.equal((await r.call(author,'deleteOwn',{id:n.id,owner:'x'})).ok,false)
  const ok={ok:true,deleted:true,id:n.id};a.deepEqual(await r.call(author,'deleteOwn',{id:n.id}),ok)
  const snapshot=r.docs();a.deepEqual(await r.call(author,'deleteOwn',{id:n.id}),ok);a.deepEqual(r.docs(),snapshot);a.deepEqual(await r.call(peer,'deleteOwn',{id:n.id}),notFound)
  a.deepEqual((await r.call(author,'mine')).items,[]);a.deepEqual((await r.call(reviewer,'queue')).items,[]);a.deepEqual((await r.call(peer,'list',{catId:'cat-fixture'})).items,[]);a.equal((await approve(r,n.id)).ok,false)
  a.equal((await r.call(author,'submit',form)).ok,false);a.doesNotMatch(JSON.stringify([...r.docs()]),new RegExp(form.comment))
  a.equal((await r.call(author,'login')).canDeleteOwn,true)
 }
})
test('已通过带三图留言删除后，待审列表、候选、评分及各图片读回一致，授权仍保留且摘录擦除',async()=>{
 const r=rig(),prior=await r.call(author,'submit',note('prior',2)),other=await r.call(peer,'submit',note('peer',4));await approve(r,prior.id);await approve(r,other.id)
 const fileJobs=[0,1,2].map(i=>({requestId:'pic'+i,data:image})),pics=[];for(const f of fileJobs)pics.push((await r.call(author,'upload',f)).id)
 const form=note('erase',5,pics),n=await r.call(author,'submit',form);await approve(r,n.id);a.equal((await r.call(reviewer,'reviewerPromote',{noteId:n.id})).ok,true)
 a.equal((await r.call(peer,'list',{catId:form.catId})).summary.average,4.5);a.ok(r.docs().get(ROLES).roles.grants[0].sourceExcerpt)
 await r.call(author,'deleteOwn',{id:n.id});const docs=r.docs(),g=docs.get(ROLES).roles.grants[0];a.equal((await r.call(author,'login')).canModerate,true);a.equal(g.sourceExcerpt,undefined)
 a.ok(!JSON.stringify([...docs]).includes(form.comment));a.deepEqual((await r.call(peer,'list',{catId:form.catId})).summary,{average:3,count:2});a.ok(!(await r.call(reviewer,'reviewerCandidates')).items.some(x=>x.noteId===n.id))
 for(let i=0;i<pics.length;i++){a.equal(docs.has(blobKey(pics[i])),false);a.ok(!docs.get(ROOT).pics.some(p=>p.id===pics[i]));a.equal((await r.call(author,'image',{id:pics[i]})).ok,false);a.equal((await r.call(author,'upload',fileJobs[i])).ok,false)}
 a.equal((await r.call(author,'submit',{...form,requestId:'fresh',images:[]})).ok,true)
})
test('删除是一笔事务：中途失败不损伤留言配图；审核抢先或删除抢先均不会复活',async()=>{
 const r=rig(),pic=(await r.call(author,'upload',{data:image,requestId:'p'})).id,n=await r.call(author,'submit',note('fault',3,[pic]));await r.call(reviewer,'reviewerInvite',{label:'仅为初始化模拟角色表'});const before=r.docs()
 r.breakRoot(true);await a.rejects(()=>r.call(author,'deleteOwn',{id:n.id}));r.breakRoot(false);a.deepEqual(r.docs(),before)
 await Promise.all([approve(r,n.id),r.call(author,'deleteOwn',{id:n.id}),r.call(author,'deleteOwn',{id:n.id})]);a.deepEqual((await r.call(author,'mine')).items,[]);a.equal((await r.call(author,'submit',note('fault',3,[pic]))).ok,false);a.equal(r.docs().has(blobKey(pic)),false)
})
test('发了就删仍计入既有24小时发送限额，其他人不受影响，次日可再次发表',async()=>{
 const r=rig(),now=1717000000000
 for(let i=0;i<40;i++){const x=await r.call(author,'submit',note('daily'+i),now+i);a.ok(x.ok);a.ok((await r.call(author,'deleteOwn',{id:x.id},now+i)).ok)}
 a.equal((await r.call(author,'submit',note('limit'),now+100)).code,'TEST_QUOTA')
 a.equal((await r.call(peer,'submit',note('peer'),now+100)).ok,true)
 a.equal((await r.call(author,'submit',note('nextday'),now+86400100)).ok,true)
})
test('真实入口显式支持微信数据库缺失文档返回空；首次发帖/删除/重试不依赖现有收据',async()=>{
 const Module=require('node:module'),path=require('node:path'),fs=require('node:fs'),r=rig()
 const source=path.resolve(__dirname,'../cloudfunctions/catAtlasNotesTrial/index.js'),mod=new Module(source,module)
 mod.filename=source;mod.paths=Module._nodeModulePaths(path.dirname(source))
 const wxSdk={init(){},getWXContext:()=>author,DYNAMIC_CURRENT_ENV:'dynamic-test',database:options=>{a.deepEqual(options,{throwOnNotFound:false});return r.sdkDatabase(options)}}
 mod.require=name=>name==='wx-server-sdk'?wxSdk:name==='./trial-roster'?{members:cfg.members,moderators:cfg.moderators}:Module.prototype.require.call(mod,name)
 mod._compile(fs.readFileSync(source,'utf8'),source)
 const live=(action,body)=>mod.exports.main({atlasNote:{action,expectedActor:api.enroll(author),...body}})
 const n=await live('submit',note('sdk-boundary'));a.ok(n.ok);const ack={ok:true,deleted:true,id:n.id}
 a.deepEqual(await live('deleteOwn',{id:n.id}),ack);a.deepEqual(await live('deleteOwn',{id:n.id}),ack)
 for(const key of r.docs().keys())a.ok(key.length<=32)
})
