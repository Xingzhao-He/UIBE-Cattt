'use strict'
const {fresh}=require('./service')
const {assertRegistry}=require('./aliases')
const {freshRoles,assertRoles}=require('./reviewers')
const ROLES='N227v2_atlas_reviewers_1',ROLE_SCOPE='N227v2-reviewers'
// Both the seal and registry move in one database transaction. A missing/wrong member
// of the pair after a handoff is corruption, not a reason to re-enable the bootstrap owner.
const OWNER_SEAL='N227v2_atlas_owner_seal_1',SEAL_SCOPE='N227-owner-seal'
const COLLECTION='cat_community_trial_v1', ROOT='N227v2_atlas_notes_state'
// Separate document in the existing PRIVATE test collection: pre-alias handlers
// replace the known fields on ROOT. They must never erase the name registry.
const ALIASES='N227v2_atlas_aliases_1',SCOPE='N227v2-authors'
function blobKey(id){if(!/^[a-f0-9]{32}$/.test(id))throw Error('bad blob key');return 'N227'+id.slice(0,28)}
function unpack(d){const doc=Array.isArray(d)?d[0]:d
 if(!doc||doc._id!==ROOT||doc.scope!=='N227v2'||!Number.isSafeInteger(doc.v)||doc.v<0||!Number.isSafeInteger(doc.seq)||!Array.isArray(doc.notes)||!Array.isArray(doc.pics))throw Error('invalid private test state')
 return {scope:doc.scope,v:doc.v,seq:doc.seq,notes:doc.notes,pics:doc.pics,...(doc.likeInboxes?{likeInboxes:doc.likeInboxes}:{})}
}
function makeStore(db){
 const coll=db.collection(COLLECTION)
 async function lookup(){const result=await coll.where({_id:ROOT}).limit(1).get();if(!result||!Array.isArray(result.data))throw Error('private test database unavailable');return result.data.length?unpack(result.data):null}
 function unpackAliases(d){const doc=Array.isArray(d)?d[0]:d
  if(!doc||doc._id!==ALIASES||doc.scope!==SCOPE)throw Error('invalid private aliases document')
  return assertRegistry(doc.profiles)
 }
 async function lookupAliases(){const result=await coll.where({_id:ALIASES}).limit(1).get()
  if(!result||!Array.isArray(result.data))throw Error('private registry unavailable')
  return result.data.length?unpackAliases(result.data):null
 }
 async function seedAliases(){
  if(await lookupAliases())return
  try{await coll.add({data:{_id:ALIASES,scope:SCOPE,profiles:[]}})}catch(err){if(!(await lookupAliases()))throw err}
 }
 function unpackRoles(d){const doc=Array.isArray(d)?d[0]:d;if(!doc||doc._id!==ROLES||doc.scope!==ROLE_SCOPE)throw Error('invalid private reviewer document');return assertRoles(doc.roles)}
 async function lookupRoles(){const result=await coll.where({_id:ROLES}).limit(1).get();if(!result||!Array.isArray(result.data))throw Error('reviewer registry unavailable');return result.data.length?unpackRoles(result.data):null}
 function checkPair(r,value){const seal=Array.isArray(value)?value[0]:value
  if(!seal&&!(r&&r.handoffEpoch))return r
  if(!r||!r.handoffEpoch||!seal||seal._id!==OWNER_SEAL||seal.scope!==SEAL_SCOPE||seal.epoch!==r.handoffEpoch||seal.owner!==r.owner||seal.origin!==r.origin)throw Error('invalid owner seal')
  return r
 }
 async function pairedRoles(){const [r,res]=await Promise.all([lookupRoles(),coll.where({_id:OWNER_SEAL}).limit(1).get()])
  if(!res||!Array.isArray(res.data))throw Error('owner seal unavailable')
  return checkPair(r,res.data)
 }
 async function seedRoles(){if(await pairedRoles())return;try{await coll.add({data:{_id:ROLES,scope:ROLE_SCOPE,roles:freshRoles()}})}catch(e){if(!(await pairedRoles()))throw e}}
 async function seed(){
  if(await lookup())return
  // Only create our own isolated namespace; never set/replace an existing record.
  try{await coll.add({data:{_id:ROOT,...fresh()}})}catch(err){if(!(await lookup()))throw err}
 }
 async function blob(id){const result=await coll.doc(blobKey(id)).get();const v=Array.isArray(result.data)?result.data[0]:result.data
  return v&&v.scope==='N227v2-photo'&&v.photoId===id?v.data:null}
 // Each erased request receives one small private document; do not grow a registry array
 // inside the legacy ROOT. The document path encodes the synthetic id, never comment/photo data.
 const compact=id=>Buffer.from(id,'hex').toString('base64').replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
 const receiptDoc=k=>{if(typeof k!=='string'||!(/^[np][a-f0-9]{32}$/).test(k))throw Error('invalid erase key');return 'N227d'+k[0]+compact(k.slice(1))}
 async function change(fn,useAliases=false,useRoles=false,receipt){
  await seed();if(useAliases)await seedAliases();if(useRoles)await seedRoles()
  let reply
  await db.runTransaction(async tx=>{
   const scoped=tx.collection(COLLECTION),doc=scoped.doc(ROOT),s=unpack((await doc.get()).data)
   const authors=useAliases&&scoped.doc(ALIASES)
   if(authors)s.profiles=unpackAliases((await authors.get()).data)
   const roleDoc=useRoles&&scoped.doc(ROLES);if(roleDoc)s.roles=unpackRoles((await roleDoc.get()).data)
   const sealDoc=roleDoc&&scoped.doc(OWNER_SEAL);if(roleDoc)checkPair(s.roles,(await sealDoc.get()).data)
   const beforeRoles=roleDoc&&JSON.stringify(s.roles)
   const keyOf=typeof receipt==='string'?receipt:receipt&&receipt.key
   if(keyOf){const key=receiptDoc(keyOf),data=(await scoped.doc(key).get()).data,marker=Array.isArray(data)?data[0]:data
    if(marker){if(marker._id!==key||marker.scope!=='N227v2-removed'||!(/^[a-f0-9]{32}$/).test(marker.owner))throw Error('invalid erase receipt');s.erasedBy=marker.owner}
   }
   let meter=null,times=[],cutoff
   if(receipt&&typeof receipt==='object'){
    if(!(/^[a-f0-9]{32}$/).test(receipt.owner)||!Number.isFinite(receipt.at))throw Error('invalid send window')
    const k='N227w'+compact(receipt.owner);meter=scoped.doc(k)
    const data=(await meter.get()).data,v=Array.isArray(data)?data[0]:data
    if(v&&(v._id!==k||v.scope!=='N227v2-erase-window'||!Array.isArray(v.times)||v.times.length>40||!v.times.every(Number.isFinite)))throw Error('invalid send window state')
    cutoff=receipt.at-86400000;times=v?v.times.filter(n=>n>cutoff):[];s.recentErasedCount=times.length
   }
   const before=authors&&JSON.stringify(s.profiles),step=fn(s);delete s.erasedBy;delete s.recentErasedCount
   reply=step.reply
   if(!reply.ok||!step.write)return reply
   if(roleDoc){const roles=s.roles;delete s.roles;if(beforeRoles!==JSON.stringify(roles))await roleDoc.set({data:{scope:ROLE_SCOPE,roles:assertRoles(roles)}})
    if(step.transfer)await sealDoc.set({data:{scope:SEAL_SCOPE,origin:roles.origin,owner:roles.owner,epoch:roles.handoffEpoch}})
   }
   if(step.roleOnly)return reply
   if(authors){
    const profiles=s.profiles;delete s.profiles
    if(before!==JSON.stringify(profiles))await authors.set({data:{scope:SCOPE,profiles:assertRegistry(profiles)}})
   }
   if(step.profilesOnly)return reply
   if(step.erase){
    const {owner,noteId,pics,createdAt}=step.erase
    if(keyOf!=='n'+noteId||!meter||receipt.owner!==owner||!Array.isArray(pics)||pics.length>3)throw Error('invalid removal')
    if(Number.isFinite(createdAt)&&createdAt>cutoff){times.push(createdAt);await meter.set({data:{scope:'N227v2-erase-window',times:times.sort((a,b)=>b-a).slice(0,40)}})}
    const stamps=['n'+noteId,...pics.map(id=>'p'+id)]
    for(const k of stamps)await scoped.doc(receiptDoc(k)).set({data:{scope:'N227v2-removed',owner}})
    for(const id of pics)await scoped.doc(blobKey(id)).remove()
   }
   if(step.put){const p=step.put;await scoped.doc(blobKey(p.id)).set({data:{scope:'N227v2-photo',photoId:p.id,data:p.data}})}
   if(step.rm&&(!step.put||blobKey(step.put.id)!==blobKey(step.rm)))await scoped.doc(blobKey(step.rm)).remove()
   s.v++;await doc.set({data:s});return reply
  })
  if(!reply)throw Error('transaction missing reply')
  return reply
 }
 return {readRoles:async()=>(await pairedRoles())||freshRoles(),read:async(useAliases=false,useRoles=false)=>{
  const [doc,rows,roles]=await Promise.all([lookup(),useAliases&&lookupAliases(),useRoles&&pairedRoles()]);return {...doc||fresh(),...(useAliases?{profiles:rows||[]}:{}),...(useRoles?{roles:roles||freshRoles()}:{})}
 },change,blob}
}
module.exports={makeStore,COLLECTION,ROOT,ALIASES,ROLES,OWNER_SEAL,blobKey}
