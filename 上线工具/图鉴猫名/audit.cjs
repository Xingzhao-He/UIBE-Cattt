'use strict'
// Offline pre-migration only; never mutate production. No names, IDs or notes printed.
const fs=require('node:fs'),path=require('node:path'),{isDeepStrictEqual:eq}=require('node:util')
const bad=why=>{throw Error(why)},isObj=x=>x&&typeof x==='object'&&!Array.isArray(x)
function key(x){if(typeof x==='string'&&x)return 'str:'+x;if(isObj(x)&&Object.keys(x).length===1&&typeof x.$oid==='string'&&/^[a-f0-9]{24}$/i.test(x.$oid))return 'oid:'+x.$oid.toLowerCase();bad('UNVERIFIED_ID')}
function analyse(rows){if(!Array.isArray(rows)||!rows.length)bad('EMPTY_OR_INVALID_EXPORT');const ids=new Set(),claims=new Map(),writes=[];let duplicates=0,invalid=0,withKeys=0
 for(const r of rows){if(!isObj(r))bad('INVALID_DOCUMENT');const id=key(r._id);if(ids.has(id))bad('DUPLICATE_DOCUMENT');ids.add(id)
 if(typeof r.name!=='string'||!r.name.trim()||(r.displayName!=null&&typeof r.displayName!=='string')){invalid++;continue}
 const keys=[...new Set([r.name.trim(),...(r.displayName&&r.displayName.trim()?[r.displayName.trim()]:[])])];for(const k of keys){if(claims.has(k)&&claims.get(k)!==id)duplicates++;else claims.set(k,id)}
 if(eq(r.nameKeys,keys)){withKeys++;continue}
 const pred=k=>Object.hasOwn(r,k)?{$eq:r[k]}:{$exists:false}
 writes.push({filter:{_id:r._id,name:pred('name'),displayName:pred('displayName'),nameKeys:pred('nameKeys')},update:{$set:{nameKeys:keys}},upsert:false})
 }return {summary:{rows:rows.length,invalid,duplicates,alreadyIndexed:withKeys,needsBackfill:writes.length,canBackfill:!invalid&&!duplicates},writes}}
function main(args){const [input,output]=args;if(!input||args.length>2)bad('USAGE: node audit.cjs private_export.json [private_cas_plan.jsonl]')
 const raw=fs.readFileSync(input,'utf8').replace(/^\uFEFF/,'').trim();let rows;try{const x=JSON.parse(raw);rows=Array.isArray(x)?x:[x]}catch(_){rows=raw.split(/\r?\n/).filter(Boolean).map(s=>JSON.parse(s))}
 const {summary,writes}=analyse(rows);if(output){if(!summary.canBackfill)bad('BACKFILL_REFUSED_CONFLICT_OR_INVALID');fs.writeFileSync(path.resolve(output),writes.map(r=>JSON.stringify(r)).join('\n')+(writes.length?'\n':''),{flag:'wx',mode:0o600})}return summary}
if(require.main===module)try{const s=main(process.argv.slice(2));console.log(JSON.stringify(s));if(!s.canBackfill)process.exitCode=2}catch(e){console.error(/^[A-Z_]+$/.test(e.message)?e.message:'INVALID_EXPORT_OR_OUTPUT_EXISTS');process.exitCode=1}
module.exports={analyse}