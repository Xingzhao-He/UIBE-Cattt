'use strict'
const {assertRoles}=require('./reviewers')
const sid=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s)
function initial(seed,env,channel,r){if(!sid(seed)||typeof env!=='string'||!env||!['release','trial'].includes(channel))throw Error('invalid deployment');assertRoles(r);if(!r.owner||((r.handoffEpoch?r.origin:r.owner)!==seed))throw Error('missing or unverified operator authority')
 return [{_id:'roles',type:'role',roles:r},{_id:'seal',type:'seal',env,channel,seed,owner:r.owner,epoch:r.handoffEpoch||0}]}
function verified(r,z,c){if(!r||r.type!=='role'||!z||z.type!=='seal'||z.env!==c.env||z.channel!==c.channel||z.seed!==c.seed)return null
 const roles=assertRoles(r.roles);if(!roles.owner||roles.owner!==z.owner||(roles.handoffEpoch||0)!==z.epoch||(roles.handoffEpoch?roles.origin:roles.owner)!==c.seed)return null;return roles}
module.exports={initial,verified}
