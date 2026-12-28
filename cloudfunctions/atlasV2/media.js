'use strict'
const {randomBytes,createHash}=require('crypto')
const root=require('./storageRoot')
const width=512*1024,max=5*1024*1024
const invalid=()=>{throw Error('INVALID_MEDIA')}
const unique=()=>randomBytes(16).toString('hex')
function extension(b,f){
 if(f==='image'){
  if(b.subarray(0,3).toString('hex')==='ffd8ff')return 'jpg'
  if(b.subarray(0,8).toString('hex')==='89504e470d0a1a0a')return 'png'
  if(['GIF89a','GIF87a'].includes(b.subarray(0,6).toString()))return 'gif'
 }else if(['xlsx','xls','docx','doc','pdf'].includes(f)&&require('./documentType').isType(b,f))return f
 invalid()
}
// Bounded private staging, at most 13 reusable slots per actor. No public temp URLs.
async function upload(cloud,table,actor,q,authorize){
 if(!q||typeof q.batch!=='string')invalid()
 const {part,bytes,format,data}=q
 const batch=part===0&&q.batch===''?unique():q.batch
 if(!/^[a-f0-9]{32}$/.test(batch))invalid()
 const cleanup=()=>table.where({type:'atlasPart',actor,batch}).remove().catch(()=>{})
 // Even after revocation the caller may discard only their own unfinished parts.
 if(q.cancel===true&&q.part===undefined){await cleanup();return {ok:true}}
 await authorize()
 const length=Math.ceil(bytes/3)*4,n=Math.ceil(length/width)
 if(!Number.isSafeInteger(bytes)||bytes<1||bytes>max||!Number.isSafeInteger(part)||part<0||part>=n||
  (part===0)!==(q.batch==='')||!['image','pdf','doc','docx','xls','xlsx'].includes(format)||
  typeof data!=='string'||data.length!==Math.min(width,length-part*width)||Buffer.from(data,'base64').toString('base64')!==data)invalid()
 const ref=i=>table.doc(createHash('sha256').update('atlasPart:'+actor+':'+i).digest('hex').slice(0,32))
 if(part<n-1){
  if(data.includes('='))invalid()
  await ref(part).set({data:{type:'atlasPart',actor,batch,bytes,format,part,data,until:Date.now()+900000}})
  return {ok:true,part,batch}
 }
 try{
  const parts=await Promise.all(Array.from({length:part},async(_,i)=>{
   const v=(await ref(i).get()).data
   if(!v||v.type!=='atlasPart'||v.actor!==actor||v.batch!==batch||v.part!==i||v.bytes!==bytes||v.format!==format||v.until<=Date.now())invalid()
   return v.data
  }))
  const fileContent=Buffer.from(parts.join('')+data,'base64')
  if(fileContent.length!==bytes)invalid()
  const cloudPath='atlas-v2/media/'+unique()+'.'+extension(fileContent,format)
  await authorize()
  const {fileID}=await cloud.uploadFile({cloudPath,fileContent})
  if(fileID!==root+cloudPath.slice("atlas-v2/".length))throw Error('INVALID_RECEIPT')
  await table.doc(receipt(fileID)).set({data:{type:'mediaReceipt',fileID,bytes}})
  return {ok:true,part,fileID,bytes}
 }finally{if(part)await cleanup()}
}
const archive=new Set(require('./archive.json'))
const receipt=fileID=>createHash('sha256').update('v2-file:'+fileID).digest('hex').slice(0,32)
function check(q){
 const pending=new Set()
 const valid=v=>{
  if(v===undefined||v===null||v==='')return
  if(typeof v!=='string'||!v.startsWith(root)||!/^((archive\/[A-Za-z0-9_-]+)|(media\/[a-f0-9]{32}))\.(jpg|jpeg|png|gif|pdf|xlsx?|docx?)$/i.test(v.slice(root.length)))invalid()
  const path=v.slice(root.length)
  if(path.startsWith('archive/')){
   if(!archive.has(path.slice(8)))invalid()
  }else pending.add(v)
 }
 const list=v=>{if(v==null)return;if(!Array.isArray(v))invalid();v.forEach(valid)}
 if(q.data){
  valid(q.data.avatarUrl);list(q.data.photos)
  if(q.data.relationshipGraphs!=null){
   if(!Array.isArray(q.data.relationshipGraphs))invalid()
   for(const g of q.data.relationshipGraphs){valid(g.image);list(g.images)}
  }
 }
 if(q.patch){valid(q.patch.donationImage);valid(q.patch.posterImage)}
 if(q.statement)valid(q.statement.fileUrl)
 valid(q.image)
 return pending
}
async function verify(table,q){
 for(const fileID of check(q)){
  const {data}=await table.doc(receipt(fileID)).get()
  if(!data||data.type!=='mediaReceipt'||data.fileID!==fileID)invalid()
 }
}
module.exports={upload,check,verify}
