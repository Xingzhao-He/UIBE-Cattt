'use strict'
const {randomBytes}=require('crypto')
const equal=require('util').isDeepStrictEqual
const write=require('./uibe-atlas-write')
const categories=require('./uibe-categories')
const care=require('./uibe-care-live')
const root=require('./storageRoot')
const fail=()=>{throw Error('INVALID')}
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k)
const id=()=>randomBytes(12).toString('hex')
const allowedFields=new Set(['name','displayName','_id','status','classification','editRevision'])
// Match only the literal and ordered substring searches produced by the client.
// No arbitrary user-supplied regular expressions or Mongo operators are evaluated.
function search(value,pattern){
 if(typeof pattern!=='string'||!pattern.startsWith('(?i)')||pattern.length>500)fail()
 let needle=pattern.slice(4).replace(/\\(.)|\.\*/gu,(_,literal)=>literal||'').toLowerCase()
 if(!needle)fail()
 let start=0,s=String(value||'').toLowerCase()
 for(const c of needle){const n=s.indexOf(c,start);if(n<0)return false;start=n+c.length}
 return true
}
function matches(row,filter,external=false,depth=0){
 if(depth>1||!filter||typeof filter!=='object'||Array.isArray(filter))fail()
 return Object.keys(filter).every(k=>{
  const q=filter[k]
  if(k==='$or')return Array.isArray(q)&&q.length<=3&&q.some(x=>matches(row,x,external,depth+1))
  if(external&&!allowedFields.has(k))fail()
  if(!own(row,k))return !external&&q&&q.$exists===false
  const v=row[k]
  if(q&&typeof q==='object'){
   if(!external&&own(q,'$eq'))return equal(v,q.$eq)
   if(!external&&k==='_id'&&typeof q.toHexString==='function')return false
   if(k==='_id'&&typeof q.$ne==='string')return v!==q.$ne
   if(['name','displayName'].includes(k)&&own(q,'$regex'))return search(v,q.$regex)
   return false
  }
  return Array.isArray(v)?v.includes(q):v===q
 })
}
function find(rows,q,opt={},external=false){
 let items=rows.filter(r=>matches(r,q,external))
 let keys=Object.entries(opt.sort||{})
 for(const [k,d] of keys)if(!['_id','isAdoption','lastEditTime','deliveryTime','deathTime','missingTime'].includes(k)||![1,-1].includes(d))fail()
 // Cloud calls may reorder object keys. The original lists use _id only to break ties.
 keys.sort(([a],[b])=>Number(a==='_id')-Number(b==='_id'))
 items.sort((a,b)=>{
  for(const [k,d] of keys){
   const x=a[k],y=b[k]
   // Legacy database orders missing/null below strings, including an empty string.
   if(x==null&&y==null)continue
   if(x==null)return -d
   if(y==null)return d
   if(x!==y)return (x>y?1:-1)*d
  }
  return 0
 })
 const off=opt.skip||0,len=opt.limit||20
 if(!Number.isSafeInteger(off)||off<0||!Number.isSafeInteger(len)||len<1||len>20)fail()
 return items.slice(off,off+len)
}
// Operate on a detached snapshot. Persist it only after the existing business
// validators succeed and the version in CloudBase still matches.
async function run(doc,role,event){
 const {service,args}=event
 const admin=role.reason==='ADMIN'
 let dirty=false
 function mutate(){if(!admin)fail();dirty=true}
 const db={collection(name){
  if(!['UIBECAT','UIBECATCategories','UIBECATCareLive'].includes(name))fail()
  const rows=doc[name]
  return {
   // Match database snapshot semantics. A later update must not advance a previous read.
   async find(q,o){return {success:true,result:JSON.parse(JSON.stringify(find(rows,q,o)))}},
   async insertOne(v){mutate();const key=v._id||id();if(rows.some(r=>r._id===key))fail();rows.push({...v,_id:key});return {result:{insertedId:key,insertedCount:1}}},
   async updateOne(q,patch){const row=rows.find(r=>matches(r,q));if(row){mutate();Object.assign(row,patch.$set)}return {result:{matchedCount:row?1:0}}},
   async deleteOne(q){const i=rows.findIndex(r=>matches(r,q));if(i>=0){mutate();rows.splice(i,1)}return {result:{deletedCount:i>=0?1:0}}}
  }
 }}
 if(service==='find'){
  let rows=find(doc.UIBECAT,args.q,args.options,true)
  if(!admin)rows=rows.map(({lastEditAdministrator,nameKeys,editRevision,...row})=>row)
  return {result:rows,dirty:false}
 }
 const fn={'uibe-atlas-write':write,'uibe-categories':categories,'uibe-care-live':care}[service]
 if(![write,categories,care].includes(fn)||!args||args.action==='retireAcceptanceRecord')fail()
 if(!admin&&!['read','list','permission'].includes(args.action))return {result:{ok:false,code:'FORBIDDEN'}}
 const result=await fn({args,mpserverless:{db,user:{},role}})
 if(dirty&&result.ok){
  const names=new Map()
  for(const r of doc.UIBECAT){
   for(const name of [r.name,r.displayName].filter(Boolean)){
    if(names.has(name)&&names.get(name)!==r._id)return {result:{ok:false,code:'DUPLICATE_NAME'}}
    names.set(name,r._id)
   }
  }
  if(Buffer.byteLength(JSON.stringify(doc))>800000)fail()
 }
 return {result,dirty:dirty&&result.ok===true}
}
module.exports={run,find}
