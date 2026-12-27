'use strict'
const {fresh,readState}=require('./service')
// Existing private test collection, dedicated new document. No other collection or record accepted.
const COLLECTION='cat_community_trial_v1',ROOT='A227_fixture_admin_v1'
function makeStore(db){
 const col=db.collection(COLLECTION)
 function unpack(raw){const doc=Array.isArray(raw)?raw[0]:raw
  if(!doc||doc._id!==ROOT)throw Error('Unexpected fixture document')
  return readState(doc)
 }
 async function lookup(){const r=await col.where({_id:ROOT}).limit(1).get()
  if(!r||!Array.isArray(r.data))throw Error('Failed private lookup')
  return r.data.length?unpack(r.data):null
 }
 async function change(fn){
  if(!(await lookup())){
   const first=fn(fresh());if(!first.ok)return first
   // Simultaneous first writes use create-only add; never replace prior fixture data.
   try{await col.add({data:{_id:ROOT,...fresh()}})}catch(e){if(!(await lookup()))throw e}
  }
  let reply
  await db.runTransaction(async tx=>{
   const doc=tx.collection(COLLECTION).doc(ROOT),s=unpack((await doc.get()).data)
   reply=fn(s)
   if(reply.ok)await doc.set({data:readState(s)})
   return reply.ok
  })
  if(!reply)throw Error('No transaction result')
  return reply
 }
 return {read:async()=>(await lookup())||fresh(),change}
}
module.exports={makeStore,COLLECTION,ROOT}
