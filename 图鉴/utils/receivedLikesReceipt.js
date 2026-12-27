'use strict'
module.exports=function(r,before){
 const num=n=>Number.isSafeInteger(n)&&n>=0;
 if(!r||!num(r.total)||!num(r.read)||!num(r.unread)||r.read>r.total||r.unread!==r.total-r.read||!num(r.historicalCount)||r.historicalCount>r.total||!Array.isArray(r.items)||r.items.length>20||typeof r.hasMore!=='boolean')throw Error('invalid receipt');
 let last=before===undefined?Infinity:before;const ids=new Set();
 for(const x of r.items){if(!x||typeof x.id!=='string'||!x.id||ids.has(x.id)||!num(x.seq)||!x.seq||x.seq>=last||x.seq>r.total||typeof x.actorName!=='string'||typeof x.catId!=='string'||typeof x.catName!=='string'||typeof x.commentExcerpt!=='string'||!Number.isFinite(x.createdAt)||typeof x.canceled!=='boolean'||typeof x.deleted!=='boolean')throw Error('invalid row');ids.add(x.id);last=x.seq}
 if(r.hasMore&&(!r.items.length||r.nextBefore!==last))throw Error('invalid cursor');
 return r
}
