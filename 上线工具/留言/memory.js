'use strict'
function memory(){let docs=new Map(),serial=Promise.resolve();const clone=v=>v===undefined?null:structuredClone(v)
 return {seed:v=>docs.set(v._id,clone(v)),all:()=>[...docs.values()].map(clone),get:async k=>clone(docs.get(k)),getMany:async keys=>keys.map(k=>clone(docs.get(k))),tx(fn){const go=async()=>{const m=new Map(docs);const r=await fn({get:async k=>clone(m.get(k)),put:async(k,v)=>m.set(k,clone({...v,_id:k})),del:async k=>m.delete(k)});docs=m;return r};const p=serial.then(go,go);serial=p.catch(()=>{});return p},find:async(f,o=[],n=21,s=0)=>[...docs.values()].filter(d=>Object.entries(f).every(([k,v])=>v&&typeof v==='object'?'lt'in v?d[k]<v.lt:d[k]>v.gt:d[k]===v)).sort((a,b)=>{for(const [k,dir]of o)if(a[k]!==b[k])return (a[k]<b[k]?-1:1)*(dir==='asc'?1:-1);return 0}).slice(s,s+n).map(clone)}
}
module.exports={memory}
