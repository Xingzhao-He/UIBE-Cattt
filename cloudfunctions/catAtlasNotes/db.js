'use strict'
const COLLECTION='mm_notes_v1'
function makeDB(db){const base=db.collection(COLLECTION)
 const one=r=>{if(!r||!Object.prototype.hasOwnProperty.call(r,'data'))throw Error('missing db receipt');if(Array.isArray(r.data))return r.data[0]||null;return r.data||null}
 const wrap=q=>({get:async k=>one(await q.doc(k).get()),put:(k,v)=>{const {_id,...body}=v;return q.doc(k).set({data:body})},del:k=>q.doc(k).remove()})
 return {get:wrap(base).get,async getMany(keys){
   // The only caller supplies <=50 distinct server-derived stat keys; use the built-in _id index.
   if(!Array.isArray(keys)||keys.length>50||new Set(keys).size!==keys.length)throw Error('invalid read batch')
   if(keys.length===1)return [await wrap(base).get(keys[0])]
   const found=new Map()
   for(let i=0;i<keys.length;i+=10){const chunk=keys.slice(i,i+10)
    const r=await base.where({_id:db.command.in(chunk)}).limit(chunk.length).get()
    if(!r||!Array.isArray(r.data))throw Error('missing query receipt')
    for(const d of r.data){if(!d||!chunk.includes(d._id)||found.has(d._id))throw Error('invalid query receipt');found.set(d._id,d)}
   }
   return keys.map(k=>found.get(k)||null)
  },async tx(fn){let result,ran=false;await db.runTransaction(async t=>{result=await fn(wrap(t.collection(COLLECTION)));ran=true});if(!ran)throw Error('missing transaction receipt');return result},
  async find(filters,order=[],limit=21,skip=0){const q={};for(const [k,v] of Object.entries(filters)){if(v&&typeof v==='object'){if('lt'in v)q[k]=db.command.lt(v.lt);else if('gt'in v)q[k]=db.command.gt(v.gt);else throw Error('unknown condition')}else q[k]=v}
   let a=base.where(q);for(const [k,dir] of order)a=a.orderBy(k,dir);const r=await a.skip(skip).limit(limit).get();if(!r||!Array.isArray(r.data))throw Error('query failed');return r.data}}
}
module.exports={COLLECTION,makeDB}
