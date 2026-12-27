'use strict'
// Keep references to the actual editor and crop Page instances; never return using a bare relative stack delta.
let counter=0
// Some developer-tool bridges hand out a fresh Page wrapper for every stack
// inspection. Resolve a per-onLoad UI instance key back to the actual page;
// never match on a cat ID, route, array index, or display name alone.
const instances=new Map(),released=new WeakSet(),field='atlasAvatarPageKey'
function register(p){
 const key='avp_'+Date.now().toString(36)+'_'+(++counter).toString(36)+'_'+Math.random().toString(36).slice(2)
 if(p.data&&instances.get(p.data[field])===p)instances.delete(p.data[field])
 released.delete(p);instances.set(key,p);p.setData({[field]:key})
}
function canonical(p){
 if(!p||released.has(p))return null
 const key=p.data&&p.data[field];if(!key)return p // direct instance; never infer identity for an unknown wrapper
 const origin=instances.get(key)
 return origin&&(!origin.route||!p.route||p.route===origin.route)?origin:null
}
function unregister(p){
 const key=p&&p.data&&p.data[field],origin=canonical(p)
 if(origin&&key&&instances.get(key)===origin){instances.delete(key);released.add(origin)}
 if(p)released.add(p)
}
function pages(){try{const xs=getCurrentPages();return Array.isArray(xs)?xs.map(canonical):[]}catch(_){return []}}
function top(p){const xs=pages(),real=canonical(p);return !!real&&xs.length>0&&xs[xs.length-1]===real}
function parent(p){const xs=pages(),real=canonical(p),i=real?xs.indexOf(real):-1;return i>0?xs[i-1]:null}
function owns(p,c){if(!p||p._gone||!c||!p.data||!p.data.cat)return false
 if(c.kind==='new')return p._isNew===true&&c.id===''&&p._newAvatarIdentity===c.form
 return c.kind==='edit'&&!p._isNew&&c.id&&p._id===c.id&&p._raw&&p._raw._id===c.id&&p.data.cat._id===c.id
}
function issue(p){const token=Date.now().toString(36)+'-'+(++counter).toString(36);if(p._isNew&&!p._newAvatarIdentity)p._newAvatarIdentity=token
 const c={kind:p._isNew?'new':'edit',id:p._isNew?'':p._id,token,form:p._isNew?p._newAvatarIdentity:'',name:require('./catNames').display(p.data.cat)||'新猫咪'}
 return owns(p,c)?c:null
}
const same=(a,b)=>!!(a&&b&&['kind','id','token','form','name'].every(k=>a[k]===b[k]))
function active(p,c){return !!(owns(p,c)&&p._avatar&&p._avatar.job&&same(p._avatar.job.owner,c))}
function inFlow(p,c){if(!active(p,c))return false;if(top(p))return true
 const xs=pages(),above=xs[xs.length-1],real=canonical(p);return !!real&&xs.length>=2&&xs[xs.length-2]===real&&above&&above.route==='pages/avatarCrop/avatarCrop'&&same(above._ownerClaim,c)
}
module.exports={register,unregister,pages,top,parent,owns,issue,same,active,inFlow}
