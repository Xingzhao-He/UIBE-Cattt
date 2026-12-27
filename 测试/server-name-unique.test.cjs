'use strict'
const t=require('node:test'),a=require('node:assert/strict'),fn=require('../阿里云实装/uibe-atlas-write'),{uid}=require('../阿里云实装/uibe-atlas-write/identity')
function harness(initial=[]){const rows=structuredClone(initial);let seq=0,held=0,release,bypass=false,failCheck=false,indexErrorMode='throw',conflicts=0;const gate=new Promise(r=>release=r),writes=[]
 const eq=(x,y)=>x===y,filter=(row,f)=>Object.entries(f).every(([k,v])=>k==='$or'?v.some(e=>filter(row,e)):v&&typeof v==='object'?'$eq'in v?eq(row[k],v.$eq):'$exists'in v?(k in row)===v.$exists:false:eq(row[k],v))
 const db={collection(n){return {async find(q,o){if(n==='UIBECATAdministrator')return {result:q.userId==='operator'?[{userId:'operator',name:'值班同学'}]:[]};if(n==='UIBECATCategories')return {result:[{items:[{key:q.kind==='fur'?'纯色':'健康'}]}]};a.equal(n,'UIBECAT')
 let out=rows.filter(r=>filter(r,q));if(q.$or){if(failCheck)throw Error('unavailable');const snap=structuredClone(out);if(bypass){held++;if(held>=2)release();await gate}out=snap}
 return {result:out.slice(0,o?.limit||100).map(x=>o?.projection?Object.fromEntries(Object.keys(o.projection).filter(k=>k in x).map(k=>[k,x[k]])):x)}},
 async insertOne(v){const bad=conflict(v,null);if(bad)return bad;const _id='cat-'+ ++seq;rows.push({_id,...structuredClone(v)});writes.push('insert');return {result:{insertedId:_id}}},
 async updateOne(f,u){const r=rows.find(x=>filter(x,f));if(!r)return {result:{matchedCount:0}};const fail=conflict(u.$set,r);if(fail)return fail;Object.assign(r,structuredClone(u.$set));writes.push('update');return {result:{matchedCount:1}}},
 async deleteOne(f){const ix=rows.findIndex(r=>filter(r,f));if(ix===-1)return {result:{deletedCount:0}};rows.splice(ix,1);writes.push('delete');return {result:{deletedCount:1}}}
 }}}
 function conflict(v,own){if(!Array.isArray(v.nameKeys)||!rows.some(r=>r!==own&&(r.nameKeys||[]).some(n=>v.nameKeys.includes(n))))return
 conflicts++;const err={code:11000,message:'E11000 duplicate key error index: mm_cat_name_keys_unique dup key: ...'};if(indexErrorMode==='throw')throw Object.assign(Error(err.message),err);return {success:false,error:err}}
 const call=args=>fn({mpserverless:{user:{getInfo:async()=>({user:{userId:'operator'}})},db},args})
 const ins=(n,extra={})=>call({action:'insert',data:{name:n,classification:'纯色',status:'健康',editRevision:'v1',...extra}})
 const rename=(id,to,old)=>call({action:'update',filter:{_id:id,displayName:old===undefined?{$exists:false}:{$eq:old}},data:{displayName:to,editRevision:'v2'}})
 const del=id=>call({action:'delete',filter:{_id:id,editRevision:{$eq:'v2'},lastEditTime:{$exists:false}}})
 return {rows,ins,rename,del,call,writes,drain(){bypass=true;setTimeout(release,120)},get conflicts(){return conflicts},badRead(){failCheck=true},returned(){indexErrorMode='return'}}
}
t('云端拒绝跨字段/旧数据重名、非法新名、客户端伪造索引；自身改回原名允许，历史原名一直保留',async()=>{
 const h=harness([{_id:'old',name:'甲',displayName:'乙'}]);for(const n of ['甲','乙'])a.equal((await h.ins(n)).code,'DUPLICATE_NAME')
 for(const n of [' A ','换 行','\u200b','超'.repeat(25)])a.equal((await h.ins(n)).code,'INVALID')
 a.equal((await h.ins('新猫',{nameKeys:['伪造']})).code,'INVALID')
 a.equal((await h.rename('old','甲','乙')).ok,true);a.deepEqual(h.rows[0].nameKeys,['甲']);a.equal((await h.rename('old','丙','甲')).ok,true);a.deepEqual(h.rows[0].nameKeys,['甲','丙'])
 a.equal((await h.ins('乙')).ok,true);a.equal((await h.ins('丙')).code,'DUPLICATE_NAME');a.equal((await h.ins('甲')).code,'DUPLICATE_NAME')
 a.equal((await h.del('old')).result.deletedCount,1);a.equal((await h.ins('甲')).ok,true);a.equal((await h.ins('丙')).ok,true)
})
t('同步起跑的新增对新增/新增对改名/改名对改名：数据库唯一键只准一份，不合并不同猫。识别抛错和失败回执',async()=>{
 for(const fn of [0,1,2])for(const mode of ['throw','return']){const h=harness([{_id:'x',name:'小花',nameKeys:['小花']},{_id:'y',name:'小白',nameKeys:['小白']}]);if(mode==='return')h.returned();h.drain()
 const both=await Promise.all([fn===0?h.ins('待认领'):h.rename('x','待认领'),fn===2?h.rename('y','待认领'):h.ins('待认领')])
 a.equal(both.filter(v=>v.ok).length,1);a.equal(both.filter(v=>v.code==='DUPLICATE_NAME').length,1);a.equal(h.conflicts,1);a.equal(h.rows.filter(r=>(r.nameKeys||[]).includes('待认领')).length,1)}
})
t('名字预查失效则名字写入失败关闭，非名字变动和删除仍不依赖名字可变性；改名保留历史内部名而非重写',async()=>{
 const h=harness([{_id:'q',name:'旧 名',notes:'旧',editRevision:'v1'}]);a.equal((await h.rename('q','新大名')).ok,true);a.deepEqual(h.rows[0].nameKeys,['旧 名','新大名']);a.equal(h.rows[0].name,'旧 名');h.badRead()
 a.equal((await h.ins('未核实')).ok,false);a.equal((await h.rename('q','备用','新大名')).ok,false)
 const out=await h.call({action:'update',filter:{_id:'q',notes:{$eq:'旧'}},data:{notes:'新',editRevision:'v2'}});a.equal(out.result.matchedCount,1);a.equal(h.rows[0].name,'旧 名')
})
t('十六进制字符串型猫 ID 大小写不同仍然是两份不同档案',async()=>{
 const x='A'.repeat(24),y='a'.repeat(24),h=harness([{_id:x,name:'猫甲'},{_id:y,name:'猫乙',displayName:'占用名'}])
 a.equal((await h.rename(x,'占用名')).code,'DUPLICATE_NAME')
 a.equal(h.writes.length,0)
})
