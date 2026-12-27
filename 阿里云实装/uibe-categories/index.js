'use strict';
const crypto = require('crypto');
const GROUPS='UIBECATCategories', ADMINS='UIBECATAdministrator', IDENTITIES='UIBECATCategoryIdentity';
const protectedKeys={fur:['玳瑁及三花','橘猫及橘白','纯色','奶牛','狸花'],status:['健康','送养','失踪','离世']};
const bad=code=>({ok:false,code});
function checked(x){if(!x||x.success===false||x.errCode) throw Error('service unavailable');return x;}
function validId(x){return typeof x==='string'&&x.length>0&&x.length<=192;}
const objectHex=/^[0-9a-f]{24}$/i;
// Only for values obtained from getInfo() / the database, never request arguments.
// Never coerce arbitrary objects into authorization strings, or accept query operators.
function trustedId(x){
  if(validId(x))return objectHex.test(x)?x.toLowerCase():x;
  if(!x||typeof x!=='object'||Array.isArray(x))return null;
  const keys=Object.keys(x);
  let hex;
  if(keys.length===1&&keys[0]==='$oid')hex=x.$oid;
  else if(typeof x.toHexString==='function'&&!keys.some(k=>k[0]==='$')&&
          (x._bsontype==null||/^ObjectID$/i.test(x._bsontype))){
    try{hex=x.toHexString();}catch(_){return null;}
  }else return null;
  return typeof hex==='string'&&objectHex.test(hex)?hex.toLowerCase():null;
}
function trimLabel(x){return typeof x==='string'?x.trim():'';}
function goodLabel(s){return s.length>0&&Array.from(s).length<=20&&!/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/.test(s);}
function rowOK(row,kind){
  if(!row||!trustedId(row._id)||!Number.isSafeInteger(row.revision)||row.revision<1||row.revision>=Number.MAX_SAFE_INTEGER||
    !Array.isArray(row.items)||row.items.length>40||row.items.some(i=>!i||!validId(i.key)||!goodLabel(trimLabel(i.label))))return false;
  const keys=new Set(row.items.map(i=>i.key)),labels=new Set(row.items.map(i=>i.label.trim().toLowerCase()));
  const retired=row.retiredBuiltins===undefined?[]:row.retiredBuiltins;
  return keys.size===row.items.length&&labels.size===row.items.length&&protectedKeys[kind].every(k=>keys.has(k))&&
    Array.isArray(retired)&&retired.length<=protectedKeys[kind].length&&new Set(retired).size===retired.length&&
    retired.every(k=>protectedKeys[kind].includes(k))&&row.items.length>retired.length;
}
function pack(items,revision,requiresLoginCode){return{ok:true,revision,items:items.map(i=>({key:i.key,label:i.label})),requiresLoginCode,supportsRemove:true};}
// Retired built-ins retain their stable keys in the stored row so the previous cloud
// function still validates the row on rollback. Custom removals need no tombstones.
function storedItems(original,active,retired){
  const used=new Set(active.map(i=>i.label.trim().toLowerCase())),byKey=new Map(active.map(i=>[i.key,i])),raw=[];
  for(const item of original){
    if(byKey.has(item.key)){raw.push(byKey.get(item.key));byKey.delete(item.key);continue;}
    if(!retired.includes(item.key))continue;
    let label=item.label;
    for(let n=1;used.has(label.trim().toLowerCase());n++){
      const suffix=n===1?'（旧）':'（旧'+n+'）';
      label=Array.from(item.label).slice(0,20-suffix.length).join('')+suffix;
    }
    used.add(label.trim().toLowerCase());raw.push({key:item.key,label});
  }
  return raw.concat(Array.from(byKey.values()));
}
async function usage(adapter,kind,key){
  try{
    const rows=await adapter.referenced(kind==='fur'?'classification':'status',key);
    // An error, a missing result, or an unexpected singleton is never proof of emptiness.
    return !Array.isArray(rows)?'USAGE_UNKNOWN':rows.length?'IN_USE':null;
  }catch(_){return 'USAGE_UNKNOWN';}
}
async function remove(p,adapter,row,items,retired){
  const target=items.find(i=>i.key===p.key);
  if(!target)return bad('NOT_FOUND');
  if(items.length<=1)return bad('LAST_ITEM');
  const blocked=await usage(adapter,p.kind,target.key);
  if(blocked)return bad(blocked);
  const next=items.filter(i=>i.key!==target.key),nextRetired=protectedKeys[p.kind].includes(target.key)?retired.concat(target.key):retired;
  const raw=storedItems(row.items,next,nextRetired);
  // No delete/update is ever performed on the cat collection.
  let n;
  try{n=await adapter.cas(row._id,row.revision,raw,nextRetired);}
  catch(_){return bad('UNVERIFIED');}
  if(n!==1)return bad(n===0?'CONFLICT':'UNVERIFIED');
  // Existing clients can write cats directly, independently of catalog revisions.
  // Recheck after the catalog write and compensate without overwriting a later edit.
  const late=await usage(adapter,p.kind,target.key);
  if(late){
    try{return bad(await adapter.cas(row._id,row.revision+1,row.items,retired)===1?late:'UNVERIFIED');}
    catch(_){return bad('UNVERIFIED');}
  }
  return pack(next,row.revision+1,adapter.requiresLoginCode);
}
async function handle(input,adapter){
  const p=input||{},kind=p.kind;
  if(!['fur','status'].includes(kind)||!['list','add','rename','remove'].includes(p.action)) return bad('INVALID');
  try{
    // No caller-supplied administrator flag, user id, OpenID or list is trusted.
    if(p.action!=='list'){
      const auth=await adapter.authorize(p.code);
      if(auth!==true)return bad(auth||'FORBIDDEN');
    }
    const rows=await adapter.readRows(kind);
    if(!Array.isArray(rows)||rows.length!==1||!rowOK(rows[0],kind))return bad('NOT_READY');
    const row=rows[0],retired=row.retiredBuiltins||[],items=row.items.filter(i=>!retired.includes(i.key)).map(i=>({key:i.key,label:i.label}));
    if(p.action==='list') return pack(items,row.revision,adapter.requiresLoginCode);
    if(!Number.isSafeInteger(p.revision)||p.revision!==row.revision) return bad('CONFLICT');
    if(p.action==='remove')return await remove(p,adapter,row,items,retired);
    const label=trimLabel(p.label);
    if(!goodLabel(label)||(kind==='fur'&&['所有','全部'].includes(label))) return bad('INVALID');
    const found=items.find(i=>i.key===p.key);
    if(p.action==='rename'&&!found)return bad('NOT_FOUND');
    if(items.some(i=>(p.action!=='rename'||i.key!==p.key)&&i.label.trim().toLowerCase()===label.toLowerCase()))return bad('DUPLICATE');
    if(p.action==='add'){
      if(row.items.length>=40)return bad('LIMIT');
      items.push({key:kind+'_'+crypto.randomBytes(12).toString('hex'),label});
    }else{
      if(found.label===label)return pack(items,row.revision,adapter.requiresLoginCode);
      found.label=label;
    }
    const n=await adapter.cas(row._id,row.revision,storedItems(row.items,items,retired),retired);
    return n===1?pack(items,row.revision+1,adapter.requiresLoginCode):bad(n===0?'CONFLICT':'UNVERIFIED');
  }catch(_){return bad('UNAVAILABLE');}
}
function emasError(code){return code!=null&&![0,'0','SUCCESS',''].includes(code);}
function mpChecked(res){if(!res||res.success===false||emasError(res.errCode))throw Error('service unavailable');return res;}
function mpRows(res){return mpChecked(res).result;}
function mpHits(res){
  mpChecked(res);
  const r=res.result||{};
  for(const v of [r.matchedCount,r.n,res.affectedDocs,r.modifiedCount,r.nModified])if(Number.isInteger(v))return v;
  return null;
}
// Interpret only the SDK's server-originated profile. The same EMAS userId
// can be wrapped differently depending on the deployed runtime/provider.
const {permission:rosterPermission}=require('./identity');
async function legacy(ctx){
  const m=ctx&&ctx.mpserverless;if(!m||!m.db||!m.user)return bad('NOT_READY');
  const db=m.db;
  return handle(ctx.args,{
    requiresLoginCode:false,
    async authorize(){
      const access=await rosterPermission(m);
      return access.reason==='ADMIN'?true:access.reason==='PROFILE_ERROR'?'UNAVAILABLE':'FORBIDDEN';
    },
    async readRows(kind){return mpRows(await db.collection(GROUPS).find({kind},{limit:2}));},
    async referenced(field,key){return mpRows(await db.collection('UIBECAT').find({[field]:key},{limit:1,projection:{_id:1}}));},
    async cas(id,rev,items,retiredBuiltins){return mpHits(await db.collection(GROUPS).updateOne({_id:id,revision:rev},{$set:{items,revision:rev+1,retiredBuiltins}}));}
  });
}
module.exports=legacy;

// Native DCloud entry: standard uniCloud contexts do not guarantee an authenticated
// legacy MPServerless uid. Verify a fresh WeChat code; resolve a server-only mapping.
function wechatConfig(){
  if(process.env.CAT_WECHAT_APPID&&process.env.CAT_WECHAT_SECRET)
    return {appid:process.env.CAT_WECHAT_APPID,secret:process.env.CAT_WECHAT_SECRET};
  try{
    const p=require('./wechat-private.json');
    if(typeof p.appid==='string'&&p.appid.trim()&&typeof p.secret==='string'&&p.secret.trim())return p;
  }catch(_){}
  return null;
}
async function native(event){
  const db=uniCloud.database();
  async function read(n,where,limit){const r=checked(await db.collection(n).where(where).limit(limit).get());return r.data;}
  return handle(event,{
    requiresLoginCode:true,
    async authorize(code){
      const cfg=wechatConfig();if(!cfg)return 'IDENTITY_SETUP';
      if(typeof code!=='string'||!/^[a-zA-Z0-9_-]{5,256}$/.test(code))return 'AUTH_FAILED';
      const resp=await uniCloud.httpclient.request('https://api.weixin.qq.com/sns/jscode2session',{
        method:'GET',dataType:'json',timeout:8000,followRedirect:false,
        data:{appid:cfg.appid,secret:cfg.secret,js_code:code,grant_type:'authorization_code'}
      });
      const data=resp&&resp.data;
      if(!resp||resp.status!==200||!data||data.errcode||!validId(data.openid))return 'AUTH_FAILED';
      const ids=await read(IDENTITIES,{wechatOpenId:data.openid},2);
      if(!Array.isArray(ids)||ids.length!==1||!validId(ids[0].userId))return 'FORBIDDEN';
      const admins=await read(ADMINS,{userId:ids[0].userId},1);
      return Array.isArray(admins)&&admins.some(a=>a.userId===ids[0].userId);
    },
    readRows:kind=>read(GROUPS,{kind},2),
    async referenced(field,key){return checked(await db.collection('UIBECAT').where({[field]:key}).field({_id:true}).limit(1).get()).data;},
    async cas(id,rev,items,retiredBuiltins){
      const r=checked(await db.collection(GROUPS).where({_id:id,revision:rev}).update({items,revision:rev+1,retiredBuiltins}));
      return Number.isInteger(r.updated)?r.updated:null;
    }
  });
}
module.exports.main=native;
