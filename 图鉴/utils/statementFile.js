'use strict'
// The signed OSS form uses the temporary file's basename, not the original picker name.
// Stage only a verified local document under an opaque basename and remove it after upload.
const types={pdf:'application/pdf',doc:'application/msword',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xls:'application/vnd.ms-excel',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}
const max=5*1024*1024,fail=s=>{throw Error(s)}
const native=(o,k,v)=>new Promise((res,rej)=>o[k]({...v,success:res,fail:rej}))
const local=v=>typeof v==='string'&&/^(?:wxfile:\/\/|https?:\/\/(?:tmp|usr)\/)/i.test(v)&&!/[\\?#\x00-\x1f]|(?:^|\/)\.\.(?:\/|$)|%2e/i.test(v)
function input(v){
 const format=(typeof (v&&v.name)==='string'&&/\.([a-z\d]+)$/i.exec(v.name)||[])[1]
 if(!format||!Object.prototype.hasOwnProperty.call(types,format.toLowerCase())||!local(v.path))fail('请选择 PDF、Excel 或 Word 公示文件。')
 if(!Number.isSafeInteger(v.size)||v.size<1||v.size>max)fail('公示文件须大于 0 字节且不超过 5 MB。')
 return format.toLowerCase()
}
function zipMain(b,wanted){
 // Read only the central directory; do not extract or execute archive contents.
 const d=new DataView(b.buffer,b.byteOffset,b.byteLength),u16=i=>d.getUint16(i,true),u32=i=>d.getUint32(i,true),end=b.length
 let e=end-22;for(;e>=Math.max(0,end-65557);e--)if(u32(e)===0x06054b50&&e+22+u16(e+20)===end)break
 if(e<0||e<end-65557||u16(e+4)||u16(e+6))return false
 let at=u32(e+16),content=false,main=false
 if(at+u32(e+12)!==e||u16(e+10)>4096)return false
 for(let j=0;j<u16(e+10);j++){
  if(at+46>e||u32(at)!==0x02014b50)return false
  const n=u16(at+28),after=at+46+n+u16(at+30)+u16(at+32);if(after>e)return false
  if(n===wanted.length||n===19){let name='';for(let k=0;k<n;k++)name+=String.fromCharCode(b[at+46+k]);if(name===wanted)main=true;if(name==='[Content_Types].xml')content=true}
  at=after
 }
 return at===e&&content&&main
}
function isType(buffer,format){const b=new Uint8Array(buffer)
 if(format==='pdf')return [37,80,68,70,45].every((n,i)=>b[i]===n)
 if(format==='docx'||format==='xlsx')return b[0]===80&&b[1]===75&&zipMain(b,format==='docx'?'word/document.xml':'xl/workbook.xml')
 return b.length>=512&&[208,207,17,224,161,177,26,225].every((n,i)=>b[i]===n)
}
async function send(wxApi,file,sendVerified){
 const format=input(file),fs=wxApi.getFileSystemManager(),dest=wxApi.env.USER_DATA_PATH+'/mm-statement-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)+'.'+format
 let made=false
 try{const st=await native(fs,'stat',{path:file.path})
  if(!st.stats||st.stats.size!==file.size)fail('公示文件的大小已变化，请重新选择。')
  await native(fs,'copyFile',{srcPath:file.path,destPath:dest});made=true
  const {data}=await native(fs,'readFile',{filePath:dest})
  if(!data||data.byteLength!==file.size||!isType(data,format))fail('文件内容与格式不符，请选择有效的 PDF、Excel 或 Word 文件。')
  const response=await sendVerified({filePath:dest,fileSize:file.size,extension:'.'+format,headers:{contentType:types[format]}})
  return {response,format,bytes:file.size}
 }finally{if(made){try{await native(fs,'unlink',{filePath:dest})}catch(_){}}}
}
module.exports={input,send,types,isType}
