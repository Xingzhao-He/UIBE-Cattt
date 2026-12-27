'use strict'
// name = immutable legacy reference; displayName = optional, editable visible name.
// Cross-document atomicity requires a verified UNIQUE multikey DB index on nameKeys.
const {findRows,uid}=require('./identity')
const bad=c=>{throw new Error(c)},own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k)
function sameId(a,b){return typeof a==='string'||typeof b==='string'?a===b:!!uid(a)&&uid(a)===uid(b)}
function validate(v){if(typeof v!=='string'||!v||v!==v.trim()||Array.from(v).length>24||/[\s\x00-\x1f\x7f-\x9f\u200b\u200e\u200f\u2028-\u202e\u2060\u2066-\u2069\ufeff]/u.test(v))bad('INVALID');return v}
function nameKeys(name,shown){if(typeof name!=='string'||!name||!name.trim())bad('UNVERIFIED')
 const base=name.trim();return [...new Set([base,...(shown?[shown]:[])])]}
async function available(c,v,self){
 const matches=await findRows(c,{$or:[{name:v},{displayName:v},{nameKeys:v}]},{limit:2,projection:{_id:1,name:1,displayName:1,nameKeys:1}})
 for(const row of matches){if(!row||!uid(row._id)||!(row.name===v||row.displayName===v||Array.isArray(row.nameKeys)&&row.nameKeys.includes(v)))bad('UNVERIFIED')
 if(self==null||!sameId(self,row._id))bad('DUPLICATE_NAME')}
}
async function prepareNew(c,row){validate(row.name);if(own(row,'displayName'))validate(row.displayName)
 row.nameKeys=nameKeys(row.name,row.displayName);for(const n of row.nameKeys)await available(c,n,null)}
async function prepareRename(c,row,filter){
 const shown=validate(row.displayName),cats=await findRows(c,{_id:filter._id},{limit:2,projection:{_id:1,name:1}})
 if(cats.length!==1||!cats[0]||!sameId(cats[0]._id,filter._id))bad('UNVERIFIED')
 const original=cats[0].name;row.nameKeys=nameKeys(original,shown)
 // Check requested visible name only: pre-existing duplicate legacy names must be audited on migration, never rewritten automatically.
 await available(c,shown,filter._id);filter.name={$eq:original}
}
function duplicate(err){if(!err)return false
 const parts=[err,err.error,err.result,err.result&&err.result.error].filter(Boolean)
 return parts.some(p=>{const msg=[typeof p==='string'?p:'',p.message,p.errMsg,p.errorMessage,p.errMessage].filter(x=>typeof x==='string').join(' ')
 return /mm_cat_name_keys_unique|(?:index:\s*)nameKeys_1\b/.test(msg)&&(String(p.code||p.errCode)==='11000'||/E11000|duplicate key/i.test(msg))||p.keyPattern&&p.keyPattern.nameKeys===1&&String(p.code||p.errCode)==='11000'})}
async function save(promise){try{const r=await promise;if(duplicate(r))bad('DUPLICATE_NAME');return r}catch(e){if(duplicate(e))bad('DUPLICATE_NAME');throw e}}
module.exports={prepareNew,prepareRename,save}
