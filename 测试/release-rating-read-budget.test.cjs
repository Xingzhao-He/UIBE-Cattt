'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {settings,makeService,APP,actor,key}=require('../cloudfunctions/catAtlasNotes/production')
const {makeDB}=require('../cloudfunctions/catAtlasNotes/db')
const {initial}=require('../cloudfunctions/catAtlasNotes/bootstrap')
function fixture(opt={}){
 const vars={MM_NOTES_ENV:'trial-example-fixture',MM_NOTES_CHANNEL:'trial'},w={ENV:vars.MM_NOTES_ENV,APPID:APP,OPENID:'reader'}
 vars.MM_NOTES_OWNER_SEED=actor(w);const c=settings(w,vars)
 const seed=initial(c.seed,c.env,c.channel,{owner:c.seed,grants:[],invites:[]}),rows=new Map(seed.map(d=>[d._id,d]))
 const gets=[],batches=[]
 const db=makeDB({command:{in:ids=>({op:'in',ids})},collection(name){assert.equal(name,'mm_notes_v1');return {
  doc:id=>({get:async()=>{gets.push(id);return {data:rows.get(id)||null}}}),
  where(filter){assert.deepEqual(Object.keys(filter),['_id']);assert.equal(filter._id.op,'in');const keys=filter._id.ids;batches.push(keys);return {limit(n){assert.equal(n,keys.length);return this},async get(){if(opt.corrupt)return {};if(opt.failure)throw Error('interrupted');return {data:keys.filter(id=>rows.has(id)).reverse().map(id=>rows.get(id))}}}}
 }}})
 return {vars,w,c,rows,gets,batches,query:ids=>makeService(db)({action:'ratingSummaries',catIds:ids},w,c)}
}
test('50 cats: at most five ten-ID batches; 2 authority reads; reverse DB order and missing records preserve output',async()=>{
 const h=fixture(),ids=Array.from({length:50},(_,i)=>'cat-'+i)
 ids.forEach((id,i)=>{if(i%2)h.rows.set(key('stat',id),{_id:key('stat',id),type:'stat',count:i,sum:3*i})})
 const out=await h.query(ids)
 assert.equal(out.ok,true);assert.deepEqual(out.items,ids.map((catId,i)=>({catId,count:i%2?i:0,average:i%2?3:null})))
 assert.deepEqual(h.gets,['roles','seal']);assert.equal(h.batches.length,5);assert.deepEqual(h.batches.flat(),ids.map(id=>key('stat',id)))
})
test('failed/truncated database receipt never appears as a 0-star result',async()=>{
 for(const mode of [{corrupt:true},{failure:true}]){const h=fixture(mode);await assert.rejects(h.query(['1','2']))}
})
test('server refuses retired refunded environment for both trial and release even if old config and scope match',()=>{
 const h=fixture(),env='example-cloud-env'
 for(const ch of ['trial','release']) assert.equal(settings({...h.w,ENV:env},{...h.vars,TCB_ENV:env,MM_NOTES_ENV:env,MM_NOTES_CHANNEL:ch}),null)
 assert.ok(settings(h.w,h.vars))
})