'use strict'
const t=require('node:test'),assert=require('node:assert/strict')
const lib=require('../cloudfunctions/catAtlasNotesTrial/service')
const ctx=name=>({APPID:lib.APP,ENV:lib.ENV,OPENID:'synthetic-alias-'+name})
const [a,b,mod,out]=['a','b','m','not-member'].map(ctx), owner=lib.enroll
const cfg={runtime:lib.ENV,members:[owner(a),owner(b)],moderators:[owner(mod)]}
// Serialize transactions as the database does. Keep immutable independent snapshots on reads.
function harness(initial){let s=initial||lib.fresh(),tail=Promise.resolve(),writes=0;const store={read:async()=>structuredClone(s),change:fn=>{
 const task=tail.then(()=>{const n=structuredClone(s),r=fn(n);if(r.write&&r.reply.ok){s=n;writes++}return r.reply});tail=task.catch(()=>{});return task
 }};const call=(w,action,opts={})=>lib.run({action,expectedActor:owner(w),...opts},w,cfg,store);return {call,store,writes:()=>writes}}
const form=id=>({catId:'x',catName:'测试猫',requestId:id,comment:'树下的猫',stars:5,images:[]})
t('自动分配、重登不改、新同学无需登记，重名并发只成功一次',async()=>{
 const h=harness(),[la,lb]=await Promise.all([h.call(a,'login'),h.call(b,'login')])
 assert.match(la.displayName,/^MM-[0-9]{4}$/);assert.notEqual(la.displayName,lb.displayName);assert.equal((await h.call(a,'login')).displayName,la.displayName)
 assert.match((await h.call(out,'login')).displayName,/^MM-\d{4}$/);assert.equal((await h.call(out,'rename',{displayName:'路过'})).displayName,'路过')
 assert.equal((await h.call(b,'rename',{displayName:'小猫',expectedActor:owner(a)})).code,'ACCOUNT_CHANGED')
 const res=await Promise.all([h.call(a,'rename',{displayName:'CAT123'}),h.call(b,'rename',{displayName:'ｃａｔ１２３'})])
 assert.equal(res.filter(x=>x.ok).length,1);assert.equal(res.find(x=>!x.ok).code,'NAME_TAKEN')
 const w=res[0].ok?a:b;const normalized=res.find(x=>x.ok).displayName
 const before=h.writes();assert.equal((await h.call(w,'rename',{displayName:normalized})).displayName,normalized);assert.equal(h.writes(),before)
 assert.equal((await h.call(w,'login')).displayName,normalized)
 assert.equal((await h.call(w,'rename',{displayName:w===a?la.displayName:lb.displayName})).ok,true)
})
t('系统名、空名、不可见字符、客户端自带署名、身份字段一律不被信任',async()=>{
 const h=harness(),other=(await h.call(b,'login')).displayName
 for(const name of ['管理员','贸猫官方','管_理_员','ｍｍ－０００１',other])assert.equal((await h.call(a,'rename',{displayName:name})).code,'NAME_RESERVED',name)
 for(const name of ['  ','x','猫\u200B咪','猫'.repeat(17),{name:'猫'}])assert.equal((await h.call(a,'rename',{displayName:name})).code,'NAME_INVALID')
 assert.equal((await h.call(a,'rename',{displayName:owner(a)})).ok,false)
 assert.equal((await h.call(a,'submit',{...form('f'),authorName:'冒用'})).ok,false)
 assert.equal((await h.call(a,'rename',{displayName:'甲同学',owner:owner(b)})).ok,false)
})
t('A提交后改成B：待审、重试、审核、公开、退回和评分沿用原记录',async()=>{
 const h=harness();assert.equal((await h.call(a,'rename',{displayName:'旧名字'})).ok,true)
 const x=await h.call(a,'submit',form('old'));assert.ok(x.ok);await h.call(a,'rename',{displayName:'新名字'})
 assert.deepEqual(await h.call(a,'submit',form('old')),x)
 assert.deepEqual((await h.call(b,'list',{catId:'x'})).summary,{average:null,count:0});assert.equal((await h.call(b,'mine')).items.length,0)
 assert.equal((await h.call(mod,'queue')).items[0].authorName,'旧名字')
 await h.call(mod,'moderate',{id:x.id,decision:'approve',verifiedCatName:'测试猫'})
 const y=await h.call(a,'submit',form('new'));await h.call(mod,'moderate',{id:y.id,decision:'reject',reason:'测试退回'})
 const mine=(await h.call(a,'mine')).items;assert.deepEqual(mine.map(v=>[v.authorName,v.status]),[['新名字','rejected'],['旧名字','approved']])
 const pub=await h.call(b,'list',{catId:'x'});assert.equal(pub.items.length,1);assert.equal(pub.items[0].authorName,'旧名字');assert.deepEqual(pub.summary,{average:5,count:1})
 assert.equal(JSON.stringify(pub).includes(owner(a)),false);assert.equal('owner' in pub.items[0],false)
})
t('无署名的旧待审五星永远使用该人的默认编号，不随改名漂移',async()=>{
 const legacy={scope:'N227v2',v:3,seq:1,pics:[],notes:[{id:'1'.repeat(32),owner:owner(a),comment:'上次',stars:5,images:['2'.repeat(32)],catId:'x',catName:'旧猫',status:'pending',createdAt:11,seq:1}]}
 const h=harness(legacy),name=(await h.call(mod,'queue')).items[0].authorName
 assert.match(name,/^MM-\d{4}$/);assert.equal((await h.call(a,'login')).displayName,name)
 await h.call(a,'rename',{displayName:'后来改名'});const [old]=(await h.call(a,'mine')).items
 assert.equal(old.authorName,name);assert.equal(old.status,'pending');assert.equal(old.stars,5);assert.deepEqual(old.images,['2'.repeat(32)])
})
