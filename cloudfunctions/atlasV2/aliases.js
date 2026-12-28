'use strict'
const {createHash}=require('crypto')
const actor=id=>typeof id==='string'&&/^[0-9a-f]{32}$/.test(id)
const system=/^MM-[0-9]{4}$/
const capacity=()=>Object.assign(new Error('test alias registry at capacity'),{code:'ALIAS_CAPACITY'})
const canonical=s=>s.toLowerCase()
const failure=(code,message)=>({ok:false,code,message})
function normalize(input){
 if(typeof input!=='string'||input.length>64)return ''
 const s=input.trim().normalize('NFKC').trim()
 // Restricted alphabet blocks bidi overrides, control characters and invisible lookalikes.
 return /^[\u3400-\u4dbf\u4e00-\u9fffA-Za-z0-9_-]{2,16}$/u.test(s)?s:''
}
function profiles(s){return s.profiles || (s.profiles=[])}
function assertRegistry(rows){
 if(!Array.isArray(rows)||rows.length>10000)throw Error('invalid alias registry')
 const ids=new Set(),defaults=new Set(),names=new Set()
 for(const p of rows){
  if(!p||!actor(p.owner)||!system.test(p.defaultName)||typeof p.displayName!=='string'||normalize(p.displayName)!==p.displayName||ids.has(p.owner)||defaults.has(p.defaultName)||names.has(canonical(p.displayName)))throw Error('invalid alias registry')
  if(/^mm[-_]?\d+$/i.test(p.displayName)&&p.displayName!==p.defaultName)throw Error('misbound system alias')
  if(p.priorDefault!==undefined){
   if(!system.test(p.priorDefault)||defaults.has(p.priorDefault)||p.priorDefault===p.defaultName)throw Error('invalid prior alias')
   defaults.add(p.priorDefault)
  }
  ids.add(p.owner);defaults.add(p.defaultName);names.add(canonical(p.displayName))
 }
 return rows
}
// Allocate from the isolated namespace, storing even the default (collision resolution never changes later).
// Registration order within a single transaction is fixed. Historical owners may already be off-roster.
function ensure(s,owners){
 const rows=profiles(s),before=rows.length,existing=new Set(rows.map(p=>p.owner)),used=new Set(rows.flatMap(p=>p.priorDefault?[p.defaultName,p.priorDefault]:[p.defaultName]))
 for(const id of [...new Set(owners)].sort()){
  if(!actor(id))throw Error('invalid author identity')
  if(existing.has(id))continue
  if(used.size>=10000)throw capacity()
  const seed=createHash('sha256').update('atlas-public-name-v1\0'+id).digest().readUInt32BE(0)
  let name,n=0;do{name='MM-'+String((seed+n++)%10000).padStart(4,'0')}while(used.has(name))
  rows.push({owner:id,defaultName:name,displayName:name});existing.add(id);used.add(name)
 }
 // Keep the original single private test document bounded, including future longer aliases.
 // Existing identities need no allocation and continue to work at this limit.
 if(rows.length!==before&&Buffer.byteLength(JSON.stringify(rows),'utf8')+rows.length*72>900*1024)throw capacity()
 return rows.length!==before
}
function profile(s,owner){return profiles(s).find(p=>p.owner===owner)}
function rename(s,owner,input){
 const p=profile(s,owner),v=normalize(input)
 if(!v)return failure('NAME_INVALID','署名请用 2–16 个汉字、字母、数字、下划线或短横线。')
 const name=canonical(v)===canonical(p.defaultName)?p.defaultName:v
 if(name!==p.defaultName&&(/^(?:mm[-_]?\d+)$/i.test(v)||/(?:官方|管理员|审核员|版主|客服|系统|admin|moderator|official|system)/i.test(v.replace(/[-_]/g,''))))return failure('NAME_RESERVED','这个署名是保留名称，请换一个。')
 if(profiles(s).some(other=>other.owner!==owner&&canonical(other.displayName)===canonical(name)))return failure('NAME_TAKEN','这个署名已经有人用了，请换一个。')
 p.displayName=name;return {ok:true,displayName:name}
}
function personal0227(s,owner){
 const p=profile(s,owner),name='MM-0227'
 if(profiles(s).some(o=>o.owner!==owner&&(o.defaultName===name||o.priorDefault===name||canonical(o.displayName)===canonical(name))))return failure('NAME_TAKEN','这个编号已经分配，保留原有署名。')
 if(p.defaultName!==name){p.priorDefault=p.defaultName;p.defaultName=name}
 p.displayName=name;return {ok:true,displayName:name}
}
module.exports={assertRegistry,ensure,profile,rename,personal0227}
