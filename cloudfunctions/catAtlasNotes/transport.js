'use strict'
const own=(obj,key)=>Object.prototype.hasOwnProperty.call(obj,key)
const plain=o=>o&&typeof o==='object'&&!Array.isArray(o)&&[Object.prototype,null].includes(Object.getPrototypeOf(o))
// Legacy flat requests: strip only runtime metadata. Other keys still pass to strict service validation.
const metadata=new Set(['userInfo','tcbContext','cloudbaseContext','requestContext','tcbTrace'])
// Never mix a business/identity field outside the envelope with the user's business payload.
const reserved=new Set(['action','expectedActor','displayName','authorName','catId','catIds','catName','comment','stars','images','requestId','offset','id','data','decision','reason','verifiedCatName','openid','appid','unionid','role','member','canModerate','canManageReviewers','codeForOwner','label','noteId','owner','token','reviewerId','direction','pending','origin','handoffEpoch','enrollmentCode','shelfExpiresAt','serverNow','__proto__','constructor','prototype'].map(k=>k.toLowerCase()))
function unpack(event){
 if(!plain(event))return null
 if(own(event,'atlasNote')){
   if(!plain(event.atlasNote)||Object.keys(event).some(k=>k!=='atlasNote'&&reserved.has(k.toLowerCase())))return null
   return event.atlasNote
 }
 const body=Object.create(null)
 for(const key of Object.keys(event))if(!metadata.has(key))body[key]=event[key]
 return body
}
module.exports={unpack}
