const t=require('node:test'),assert=require('node:assert/strict')
const {makeStore,ROOT,ROLES,COLLECTION,blobKey}=require('../cloudfunctions/catAtlasNotesTrial/store')
const ALIASES='N227v2_atlas_aliases_1'
const service=require('../cloudfunctions/catAtlasNotesTrial/service')
function dbHarness(){
 let docs=new Map([['trial-cat-001',{_id:'trial-cat-001',ballots:[{status:'pending'}],version:3}]]), fail=false
 const writes=[]
 const op=(lookup,atomic)=>({where:({ _id })=>({limit:n=>({get:async()=>({data:lookup().has(_id)?[structuredClone(lookup().get(_id))]:[]})})}),
 add:async({data})=>{assert.ok(data._id===ROOT||data._id===ROLES||data._id===ALIASES);if(lookup().has(data._id))throw Error('duplicate');lookup().set(data._id,structuredClone(data));writes.push(data._id)},
 doc:key=>({ get:async()=>({data:structuredClone(lookup().get(key))}),
 set:async({data})=>{assert.ok(atomic);assert.ok(key===ROOT||key===ALIASES||/^N227[0-9a-f]{28}$/.test(key));if(fail&&key===ROOT)throw Error('forced conflict');lookup().set(key,{...structuredClone(data),_id:key});writes.push(key)},
 remove:async()=>{assert.ok(atomic);assert.ok(/^N227[0-9a-f]{28}$/.test(key));lookup().delete(key);writes.push(key)} })})
 const db={collection:n=>{assert.equal(n,COLLECTION);return op(()=>docs,false)},runTransaction:async f=>{
   const snap=structuredClone(docs);const out=await f({collection:n=>{assert.equal(n,COLLECTION);return op(()=>snap,true)}});docs=snap;return {result:out}
 }}
 return {store:makeStore(db),before:()=>structuredClone(docs),fail:b=>fail=b,writes}
}
t('真实适配器不触碰 v1，多文档同事务回滚，纯读取不创建种子',async()=>{
 const h=dbHarness(),id='1'.repeat(32)
 assert.deepEqual(await h.store.read(),service.fresh());assert.equal(h.writes.length,0)
 const orig=h.before().get('trial-cat-001')
 const doWrite=()=>h.store.change(s=>{s.pics.push({id});return {reply:{ok:true},write:true,put:{id,data:'opaque-private-bytes'}}})
 h.fail(true);await assert.rejects(doWrite);assert.equal(h.before().has(blobKey(id)),false);assert.deepEqual((await h.store.read()).pics,[])
 h.fail(false);await doWrite();assert.deepEqual((await h.store.read()).pics,[{id}]);assert.equal(await h.store.blob(id),'opaque-private-bytes')
 await h.store.change(s=>{s.pics=[];return {reply:{ok:true},write:true,rm:id}});assert.equal(h.before().has(blobKey(id)),false)
 assert.deepEqual(h.before().get('trial-cat-001'),orig);assert.ok(!h.writes.includes('trial-cat-001'))
})
t('独立署名文档：原版仍能写旧根，重新启用时署名及历史不丢',async()=>{
 const h=dbHarness(),c={OPENID:'fake-rollback-student',APPID:service.APP,ENV:service.ENV}
 const cfg={runtime:service.ENV,members:[service.enroll(c)],moderators:[]},call=(action,p={})=>service.run({action,expectedActor:service.enroll(c),...p},c,cfg,h.store)
 const defaultName=(await call('login')).displayName
 assert.equal((await call('rename',{displayName:'猫爪饼干'})).ok,true)
 const r=await call('submit',{catId:'x',catName:'小猫',requestId:'first',comment:'hello',stars:5,images:[]})
 assert.ok(r.ok);const after=h.before(),aliasDoc=after.get(ALIASES)
 assert.ok(aliasDoc);assert.equal('profiles' in after.get(ROOT),false)
 assert.equal(after.get(ROOT).notes[0].authorName,'猫爪饼干')
 // Old handler only reads & writes scope,v,seq,notes,pics on ROOT; notes' extra fields survive.
 await h.store.change(s=>{delete s.profiles;s.notes.push({...s.notes[0],id:'3'.repeat(32),seq:++s.seq});delete s.notes[1].authorName;return {reply:{ok:true},write:true}})
 assert.deepEqual(h.before().get(ALIASES),aliasDoc)
 assert.equal((await call('login')).displayName,'猫爪饼干')
 assert.deepEqual((await call('mine')).items.map(x=>x.authorName),[defaultName,'猫爪饼干'])
})
t('按猫分页统计稳定；退回与未打星不改变均分，账号不能互见历史',async()=>{
 const h=dbHarness(),member={OPENID:'fake-one',APPID:service.APP,ENV:service.ENV},reviewer={...member,OPENID:'fake-reviewer'}
 const cfg={runtime:service.ENV,members:[service.enroll(member)],moderators:[service.enroll(reviewer)]}
 const call=(who,action,fields={})=>service.run({action,expectedActor:service.enroll(who),...fields},who,cfg,h.store)
 for(let i=0;i<21;i++){const n=await call(member,'submit',{catId:'x',catName:'X',stars:i===0?3:null,comment:'test-'+i,images:[],requestId:'test'+i});assert.equal(n.ok,true);await call(reviewer,'moderate',{id:n.id,decision:'approve',verifiedCatName:'X'})}
 const p=await call(member,'list',{catId:'x'});assert.equal(p.items.length,20);assert.equal(p.hasMore,true);assert.deepEqual(p.summary,{count:1,average:3})
 const q=await call(member,'list',{catId:'x',offset:20});assert.equal(q.items[0].comment,'test-0');assert.equal(q.hasMore,false)
 assert.equal((await call(reviewer,'mine')).items.length,0)
})
