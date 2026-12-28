'use strict'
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
module.exports={isType}
