'use strict'
const plain=x=>x&&typeof x==='object'&&(Object.getPrototypeOf(x)===Object.prototype||Object.getPrototypeOf(x)===null)
// The platform may add runtime metadata. Read business and role data ONLY inside atlasAdmin;
// reject attempts to mix identity or operation fields into a valid request from outside it.
const reserved=new Set(('action expectedActor actor role owner token userId openid appid unionid env runtime admins moderator member enrollmentCode isAdmin canModerate revision id kind name avatarData catId furId statusId categories cat __proto__ constructor prototype').toLowerCase().split(' '))
function unpack(event){
 if(!plain(event)||!Object.prototype.hasOwnProperty.call(event,'atlasAdmin')||!plain(event.atlasAdmin)||Object.keys(event).some(k=>k!=='atlasAdmin'&&reserved.has(k.toLowerCase())))return null
 return event.atlasAdmin
}
module.exports={unpack,plain}
