'use strict'
// Offline only. No SDK, credentials, cloud reads or writes. Never overwrite a file.
const fs=require('node:fs'),path=require('node:path'),{initial}=require('../../cloudfunctions/catAtlasNotes/bootstrap'),{assertRoles}=require('../../cloudfunctions/catAtlasNotes/reviewers')
const ROLE='N227v2_atlas_reviewers_1',SEAL='N227v2_atlas_owner_seal_1'
function prepare(admin,seal,{env,channel,seed,expectedOwner,allowEmptyRoles=false}){
 if(!/^[a-z0-9][a-z0-9-]{2,63}$/i.test(env)||channel==='release'&&env==='cloud1-d3gy3jpx2a51608c2')throw Error('目标环境不正确')
 if(!/^[a-f0-9]{32}$/.test(seed)||!/^[a-f0-9]{32}$/.test(expectedOwner))throw Error('请先独立核对测试环境的原始组长和现任组长')
 if(!admin||admin._id!==ROLE||admin.scope!=='N227v2-reviewers')throw Error('缺少真实的旧审核组文档；请核对导出，不要手工补空表')
 const raw=admin.roles,has=(r,k)=>Object.prototype.hasOwnProperty.call(r,k)
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||!Array.isArray(raw.grants)||!Array.isArray(raw.invites))throw Error('旧审核组名单格式异常')
 // A pending (even apparently expired) handoff must be resolved by the live source of truth.
 if(has(raw,'handoff'))throw Error('源审核组仍有未结交接：请先在旧服务完成或撤销，再重新导出')
 if(raw.owner===''&&(raw.grants.length||raw.invites.length||has(raw,'handoffEpoch')||has(raw,'origin')||seal!=null))throw Error('缺少组长但有审核员、邀请、交接记录或封印，禁止重建')
 const r=assertRoles(raw);if(seal!=null&&(!r.handoffEpoch||seal._id!==SEAL||seal.scope!=='N227-owner-seal'||seal.epoch!==r.handoffEpoch||seal.owner!==r.owner||seal.origin!==r.origin))throw Error('旧交接封印不匹配')
 if(r.handoffEpoch&&!seal)throw Error('已交接的旧组缺少配对封印')
 if(!r.owner&&(seal||!allowEmptyRoles||expectedOwner!==seed))throw Error('请先在旧函数用现任微信核验负责人，不能静默重置空组')
 const owner=r.owner||seed
 if(owner!==expectedOwner||(r.handoffEpoch?r.origin:owner)!==seed)throw Error('源权属与单独核实的现任组长不一致')
 // Rebuild from known fields; never persist old mentions, note pointers, invitation tokens or new private extensions.
 const roles={owner,grants:r.grants.map(({id,actor,label})=>({id,actor,label})),invites:[],
  ...(r.handoffEpoch?{handoffEpoch:r.handoffEpoch,origin:r.origin}:{})}
 return initial(seed,env,channel,roles)}
function read(p){const s=fs.readFileSync(p,'utf8').replace(/^\uFEFF/,'').trim();if(!s)return [];try{const j=JSON.parse(s);return Array.isArray(j)?j:[j]}catch(_){return s.split(/\r?\n/).filter(Boolean).map(x=>JSON.parse(x))}}
if(require.main===module){try{const [rolesFile,sealFile,target]=process.argv.slice(2);if(!rolesFile||!sealFile||!target)throw Error('用法 node 准备原审核组.cjs 旧审核组.json 旧封印.json 或 - 输出.jsonl');const roles=read(rolesFile),seals=sealFile==='-'?[]:read(sealFile);if(roles.length!==1||seals.length>1)throw Error('只接受单个审核组和至多一个交接封印');const e=process.env,rows=prepare(roles[0],seals[0],{env:e.MM_NOTES_ENV,channel:e.MM_NOTES_CHANNEL,seed:e.MM_NOTES_OWNER_SEED,expectedOwner:e.MM_VERIFIED_CURRENT_OWNER,allowEmptyRoles:e.MM_CONFIRMED_NO_HANDOFF==='yes'});fs.writeFileSync(path.resolve(target),rows.map(r=>JSON.stringify(r)).join('\n')+'\n',{flag:'wx',mode:0o600});console.log('已生成两条私有引导记录。保留现任负责人及 '+rows[0].roles.grants.length+' 名审核员；未连接云端。')}catch(ex){console.error(ex.message);process.exitCode=1}}
module.exports={prepare}
