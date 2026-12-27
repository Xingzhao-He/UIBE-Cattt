'use strict'
const {rows}=require('./catRead')
// One query preserves ordering and pagination when the same cat matches both names.
const byName=value=>({$or:[{name:value},{displayName:value}]})
function distinct(groups){
 const result=[],seen=new Set()
 for(const group of groups)for(const cat of group)if(cat&&cat._id&&!seen.has(cat._id)){seen.add(cat._id);result.push(cat)}
 return result
}
async function stableRelations(collection,text){
 if(typeof text!=='string'||!text.trim())return text
 const parts=text.split(/(\s+)/),tokens=Array.from(new Set(parts.filter(x=>x&&x.trim()))),resolved=new Map()
 for(let i=0;i<tokens.length;i+=4)await Promise.all(tokens.slice(i,i+4).map(async token=>{
   const matches=rows(await collection.find(byName(token),{limit:2}))
   // An existing legacy name is already stable. Do not guess between ambiguous cats.
   if(matches.length===1&&typeof matches[0].name==='string'&&matches[0].name)resolved.set(token,matches[0].name)
 }))
 return parts.map(x=>resolved.get(x)||x).join('')
}
module.exports={byName,distinct,stableRelations}
