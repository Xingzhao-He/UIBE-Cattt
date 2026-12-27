'use strict'
const photos=require('./photos')
// In-memory notices only for a returning page or read already in flight. New database reads win.
const recent=new Map();let version=0
function stamp(){return version}
function record(id,url){
 if(typeof id!=='string'||!id||typeof url!=='string'||(url&&!photos.customAvatar(url)))return
 recent.delete(id);recent.set(id,{version:++version,url})
 if(recent.size>64)recent.delete(recent.keys().next().value)
}
function apply(rows,base,after){
 let out=rows
 rows.forEach((row,i)=>{const e=recent.get(row._id);if(!e||e.version<=after)return
   const patched=Object.assign({},row,{avatarUrl:e.url});patched.avatarCandidates=photos.avatarCandidates(patched,base)
   if(out===rows)out=rows.slice();out[i]=patched
 });return out
}
module.exports={stamp,record,apply}
