'use strict'
// No permanent storage object is created or overwritten by the mini program.
module.exports=function protectedUpload(wx,call,root){
 let pending=Promise.resolve()
 async function send({filePath,extension,fileSize}){
  const fs=wx.getFileSystemManager(),read=(method,args)=>new Promise((success,fail)=>fs[method]({...args,success,fail}))
  const {stats}=await read('stat',{path:filePath})
  const bytes=stats&&stats.size
  if(!Number.isSafeInteger(bytes)||bytes<1||bytes>5*1024*1024||fileSize!==undefined&&bytes!==fileSize)throw Error('UPLOAD_SIZE')
  const {data}=await read('readFile',{filePath,encoding:'base64'})
  if(typeof data!=='string'||data.length!==Math.ceil(bytes/3)*4)throw Error('UPLOAD_SIZE')
  const size=512*1024,count=Math.ceil(data.length/size)
  let batch=''
  try{
   for(let part=0;part<count;part++){
    const r=await call('media',{part,batch,bytes,format:extension?extension.slice(1):'image',data:data.slice(part*size,(part+1)*size)})
    if(!r||!r.ok||r.part!==part)throw Error('UPLOAD_RECEIPT')
    if(part===count-1){
     if(typeof r.fileID!=='string'||!r.fileID.startsWith(root+'media/')||r.bytes!==bytes)throw Error('UPLOAD_RECEIPT')
     return {success:true,fileUrl:r.fileID}
    }
    if(!/^[a-f0-9]{32}$/.test(r.batch)||batch&&batch!==r.batch)throw Error('UPLOAD_RECEIPT')
    batch=r.batch
   }
  }catch(e){
   if(batch)try{await call('media',{cancel:true,batch})}catch(_){}
   throw e
  }
 }
 return input=>{
  const result=pending.then(()=>send(input))
  pending=result.catch(()=>{})
  return result
 }
}
