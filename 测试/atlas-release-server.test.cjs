'use strict'
const t=require('node:test'),a=require('node:assert/strict'),base='../阿里云实装/',atlas=require(base+'uibe-atlas-write'),{ObjectId,uid}=require(base+'uibe-atlas-write/identity'),cat=require(base+'uibe-categories'),trial=require(base+'uibe-care-trial'),release=require(base+'uibe-care-live')
const id1='a'.repeat(24),id2='b'.repeat(24),outside='c'.repeat(24),catId='d'.repeat(24),picture='https://example-space.cdn.bspapp.com/files/poster.jpg'
const copy=o=>structuredClone(o)
const fixture=()=>{
 const h={who:id2,rows:[{userId:id1,name:'甲'},...Array.from({length:80},(_,i)=>({userId:'ordinary-'+i})),{userId:new ObjectId(id2),name:'乙'}],writes:[],finds:[],cat:{_id:new ObjectId(catId),name:'猫',status:'健康',classification:'纯色',lastEditTime:'then',editRevision:'v1'}}
 const mem={UIBECATCarePreview:{scope:'campus-preview',revision:5,settings:{posterEnabled:true,posterImage:picture},records:[],icons:[]}}
 const keys={fur:['玳瑁及三花','橘猫及橘白','纯色','奶牛','狸花'],status:['健康','送养','失踪','离世']}
 h.m={user:{getInfo:async()=>h.profile||{user:{userId:h.who}}},db:{collection:n=>({
  find:async(q)=>{h.finds.push([n,q]);if(n==='UIBECATAdministrator'){a.ok(Object.hasOwn(q,'userId'),'no roster enumeration');return {result:h.rows.filter(r=>typeof r.userId===typeof q.userId&&(typeof q.userId==='string'?r.userId===q.userId:q.userId instanceof RegExp?false:r.userId.toHexString&&q.userId.toHexString&&r.userId.toHexString()===q.userId.toHexString()))}}
  if(n==='UIBECATCategories')return {result:[{_id:'grp',kind:q.kind,revision:2,items:keys[q.kind].map(k=>({key:k,label:k})),retiredBuiltins:[]}]}
  if(n==='UIBECAT')return {result:h.cat&&typeof h.cat._id===typeof q._id&&uid(h.cat._id)===uid(q._id)?[{_id:h.cat._id}]:[]}
  return {result:mem[n]&&mem[n].scope===q.scope?[copy(mem[n])]:[]}},
  insertOne:async row=>{h.writes.push([n,'insert',row]);if(n.startsWith('UIBECATCare'))mem[n]=copy(row);return {result:{insertedId:new ObjectId(catId)}}},
  updateOne:async(f,u,o)=>{h.writes.push([n,'update',f,u,o]);return {result:{matchedCount:1}}},
  deleteOne:async f=>{h.writes.push([n,'delete',f]);return {result:{deletedCount:1}}}
 })}}
 h.run=(f,q)=>f({args:q,mpserverless:h.m});return h
}
t('直调云函数也必须重新核名：伪造角色/传入他人身份、匿名、冲突账号无效，撤权立即生效；可查第82位 BSON 成员',async()=>{const h=fixture();for(const actor of [id1,id2]){h.who=actor;const p=await h.run(atlas,{action:'permission'});a.equal(p.canManage,true);a.equal(p.actor,actor)}
 h.who=outside;for(const fn of [atlas,cat,trial,release]){const q=fn===atlas?{action:'insert',data:{name:'造假',status:'健康',classification:'纯色',editRevision:'r'}}:fn===cat?{action:'rename',kind:'status',revision:2,key:'健康',label:'新名'}:{action:'settings',revision:0,patch:{title:'虚构'}};a.equal((await h.run(fn,q)).code,'FORBIDDEN');a.equal((await h.run(fn,{...q,actor:id2,isAdmin:true})).ok,false)}
 h.who=id2;h.profile={authProvider:'anonymous',user:{userId:id2}};a.equal((await h.run(atlas,{action:'permission'})).canManage,false)
 h.profile={userId:id1,user:{userId:id2}};a.equal((await h.run(atlas,{action:'permission'})).canManage,false)
 delete h.profile;h.rows=[];a.equal((await h.run(atlas,{action:'permission'})).canManage,false);a.equal(h.writes.length,0)})
t('云端新增、定向 CAS、删除使用名单/原始 BSON ID；禁止批量、操作符、企图改名单、捏造编辑人',async()=>{const h=fixture();const field={notes:'一条备注',editRevision:'v2',lastEditAdministrator:'伪造'};const f={_id:catId,notes:{$exists:false}};const good=await h.run(atlas,{action:'update',filter:f,data:field});a.equal(good.result.matchedCount,1);a.equal(h.writes.at(-1)[2]._id,h.cat._id);a.equal(h.writes.at(-1)[3].$set.lastEditAdministrator,'乙');a.deepEqual(h.writes.at(-1)[4],{upsert:false})
 const ins=await h.run(atlas,{action:'insert',data:{name:'新猫',classification:'纯色',status:'健康',photos:[],editRevision:'v1'}});a.equal(ins.result.insertedCount,1)
 const del=await h.run(atlas,{action:'delete',filter:{_id:catId,editRevision:{$eq:'v1'},lastEditTime:{$eq:'then'}}});a.equal(del.result.deletedCount,1)
 for(const q of [{action:'delete',filter:{_id:catId}},{action:'update',filter:{_id:{$ne:'x'}},data:field},{action:'update',filter:{_id:catId,notes:{$ne:null}},data:field},{action:'update',filter:f,data:{...field,notes:{$set:'x'}}},{action:'update',filter:f,data:{...field,isAdministrator:true}},{action:'update',filter:f,data:{...field,displayName:'x'}},{action:'insert',data:{name:'猫',_id:catId,editRevision:'x'}}])a.equal((await h.run(atlas,q)).code,'INVALID')
 a.equal(h.writes.length,3);a.ok(h.writes.every(v=>v[0]==='UIBECAT'))})
t('三渠道照护物理分表，生产首次读取永不见样例海报、体验开广告对正式无效，改包名不能串环境',async()=>{const h=fixture();for(const fn of [trial,release]){const r=await h.run(fn,{action:'read'});a.equal(r.settings.posterEnabled,false);a.equal(r.settings.posterImage,'')}
 a.equal((await h.run(trial,{action:'settings',revision:0,patch:{posterEnabled:true,posterImage:picture}})).ok,true)
 a.equal((await h.run(trial,{action:'read'})).settings.posterEnabled,true);const prod=await h.run(release,{action:'read',scope:'campus-trial',collection:'UIBECATCarePreview'});a.equal(prod.channel,'release');a.equal(prod.settings.posterEnabled,false)
 for(const fn of [trial,release])a.equal((await h.run(fn,{action:'permission'})).canManage,true)
 a.ok(!h.finds.some(([n])=>n==='UIBECATCarePreview'));a.deepEqual(h.writes.map(v=>v[0]),['UIBECATCareTrial'])})
t('两组分类同用名单：两位管理员均过；第82位 BSON 也能改，不关联网关、猫档案及名单无写入',async()=>{const h=fixture();for(const who of [id1,id2])for(const [kind,key] of [['fur','纯色'],['status','健康']]){h.who=who;const res=await h.run(cat,{action:'rename',kind,key,label:'换个名字',revision:2});a.equal(res.ok,true)}a.equal(h.writes.length,4);a.ok(h.writes.every(v=>v[0]==='UIBECATCategories'))})
