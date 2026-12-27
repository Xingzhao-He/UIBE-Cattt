'use strict'
const test=require('node:test'),a=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {createPage}=require('../图鉴/utils/catForm')
const copy=structuredClone,tick=()=>new Promise(r=>setImmediate(r))
const old={_id:'one',name:'原名',nickName:'原昵称',photos:['https://test.example/old.png'],relatedCats:'旧称',relationshipGraphs:[]}
function rig(opts={}){
 let row={...copy(old),...opts.row},others=opts.others||[],denied=false,queries=[],writes=[],inserts=[],toasts=[],modals=[]
 const app={globalData:{isAdministrator:opts.admin!==false,url:'https://test.example/'},ensureSession:async()=>{},
 mpServerless:{user:{getInfo:async()=>({result:{user:{userId:'actor'}}})},
 function:{invoke:async(_,o)=>({result:{ok:true,revision:1,items:o.kind==='fur'?[{key:'狸花',label:'狸花'}]:[{key:'健康',label:'在校'}]}})},
 db:{collection:n=>({async find(q){
   if(n==='UIBECATAdministrator')return {result:denied?[]:[{userId:'actor'}]}
   if(q._id==='one')return {result:[copy(row)]}
   queries.push(q)
   if(opts.queryError)throw Error('offline')
   if(opts.badResult)return opts.badResult
   const [x,y]=q.$or
   return {result:[row,...others].filter(c=>(!q._id||c._id!==q._id.$ne)&&(c.name===x.name||c.displayName===y.displayName))}
 },async updateOne(q,u,o){
    writes.push([q,u,o]); if(opts.conflict)return {affectedDocs:0}
    Object.assign(row,u.$set);return {affectedDocs:1}
 },async insertOne(c){inserts.push(c);return {affectedDocs:1}}})}}}
 global.getApp=()=>app;global.wx={showToast:o=>toasts.push(o.title),showModal:o=>{modals.push(o.content);o.success({confirm:opts.confirm!==false})},navigateBack(){}}
 const def=createPage(!!opts.isNew);const p={...def,data:copy(def.data),setData(o){for(const [k,v] of Object.entries(o)){let cur=this.data,parts=k.split('.');for(const key of parts.slice(0,-1))cur=cur[key];cur[parts.at(-1)]=v}}}
 return {p,queries,writes,inserts,toasts,modals,app,deny:()=>denied=true,start:async()=>{await p.onLoad({_id:'one'});if(opts.isNew)await p.onShow()},
 input:(s,k=opts.isNew?'name':'displayName')=>p.inputText({currentTarget:{dataset:{key:k}},detail:{value:s}}),save:async()=>{p.upload();await tick()}}
}
test('姓名展示回退、去空白、长度按字计，非法值拒绝',()=>{
 const n=require('../图鉴/utils/catNames')
 a.equal(n.display(old),'原名');a.equal(n.display({...old,displayName:'新名'}),'新名');a.equal(n.display({...old,displayName:'  '}),'原名')
 a.equal(n.display(null),'');a.equal(n.validate(' 新名 ').value,'新名')
 for(const bad of ['', '   ',null,'猫\n','\t猫','猫\u007f','猫\u202e猫','猫'.repeat(25)])a.ok(n.validate(bad).error)
 a.equal(n.validate('🐈'.repeat(24)).value,'🐈'.repeat(24))
})
test('编辑已有猫只写展示名、旧值作并发条件，昵称、图片路径与原名不改；后续保存无重复写',async()=>{
 const names=require('../图鉴/utils/catNames')
 for(const base of [{},{displayName:'前名'}]){
  const r=rig({row:base});await r.start();a.equal(r.p.data.primaryNameDraft,base.displayName||'原名')
  const mark=names.stamp()
  r.input('  新名  ');await r.save();a.equal(r.writes.length,1)
  const [q,delta,o]=r.writes[0];a.deepEqual(q,{_id:'one',displayName:base.displayName?{$eq:'前名'}:{$exists:false}})
  a.deepEqual(o,{upsert:false});a.deepEqual(Object.keys(delta.$set).filter(k=>!['editRevision','lastEditTime','lastEditAdministrator'].includes(k)),['displayName'])
  a.equal(delta.$set.displayName,'新名');a.equal(r.p._raw.name,'原名');a.equal(r.p._raw.nickName,'原昵称');a.deepEqual(r.p._raw.photos,old.photos)
  a.match(r.modals[0],/新名/);a.ok(r.modals[0].includes(base.displayName||'原名'));a.match(r.toasts.at(-1),/大名/);a.equal(r.p.data.primaryNameDraft,'新名')
  a.equal(names.stamp(),mark+1);await r.save();a.equal(r.writes.length,1);a.equal(names.stamp(),mark+1)
 }
})
test('同名自己可保留，改回自己的原名可行；昵称独立，旧记录无改名写入',async()=>{
 const r=rig();await r.start();r.input(' 原名 ');r.input('另一个昵称','nickName');await r.save();a.equal(r.queries.length,0);a.deepEqual(r.writes[0][0],{_id:'one',nickName:{$eq:'原昵称'}})
 const v=rig({row:{displayName:'后来名'}});await v.start();v.input('原名');await v.save();a.equal(v.writes[0][1].$set.displayName,'原名')
})
test('新增与编辑都拒绝占用他猫原名或新名；失败查询、非法名、取消和冲突不声称保存成功',async()=>{
 for(const isNew of [false,true]){
  for(const key of ['name','displayName']){
   const r=rig({isNew,others:[{_id:'two',name:'二号',[key]:'重名'}]});await r.start();r.input('重名');await r.save()
   a.equal(r.writes.length+r.inserts.length,0);a.match(r.toasts.at(-1),/名字|大名/)
  }
  for(const o of [{queryError:true},{badResult:{success:false,result:[]}},{badResult:{success:'false',result:[]}},{badResult:{errCode:'DB_BROKEN',result:[]}},{badResult:{result:{}}}]){
   const r=rig({...o,isNew});await r.start();r.input('新名');await r.save();a.equal(r.writes.length+r.inserts.length,0);a.match(r.toasts.at(-1),/核对|核实/)
  }
  for(const value of [' ','猫\n','猫'.repeat(25)]){
   const r=rig({isNew});await r.start();r.input(value);await r.save();a.equal(r.modals.length,0);a.equal(r.writes.length+r.inserts.length,0)
  }
 }
 const names=require('../图鉴/utils/catNames'),mark=names.stamp()
 let r=rig({confirm:false});await r.start();r.input('新名');await r.save();a.equal(r.writes.length,0)
 r=rig({conflict:true});await r.start();r.input('新名');await r.save();a.equal(r.p._raw.displayName,undefined);a.match(r.toasts.at(-1),/变更/)
 a.equal(names.stamp(),mark)
})
test('已进入编辑页再被移出图鉴名单：真实开发版写入适配器在改名前复核并拒写',async()=>{
 const live=require('../图鉴/utils/liveAtlasAccess'),appId=require('../图鉴/utils/atlasClient').expectedId
 const r=rig(),raw=r.app.mpServerless,original=raw.function.invoke,server=require('../阿里云实装/uibe-atlas-write')
 raw.function.invoke=async(n,q)=>n==='uibe-atlas-write'?{result:await server({args:q,mpserverless:raw})}:original(n,q)
 r.app.mpServerless=live(raw,{getAccountInfoSync:()=>({miniProgram:{appId,envVersion:'develop'}})})
 await r.start();a.equal(r.p.data.avatarAdmin,true)
 r.deny();r.input('撤权后伪改');await r.save();a.equal(r.writes.length,0);a.equal(r.p._raw.displayName,undefined)
 a.ok(!r.toasts.includes('猫咪大名已保存'))
})
test('没有改名权不给写，新建仍使用稳定 name；编辑区提供独立大名与昵称入口',async()=>{
 const r=rig({admin:false});await r.start();r.input('新名');await r.save();a.equal(r.writes.length,0)
 const v=rig({isNew:true});await v.start();v.input(' 新猫 ');await v.save();a.equal(v.inserts.length,1);a.equal(v.inserts[0].name,'新猫');a.ok(!('displayName' in v.inserts[0]))
 const markup=fs.readFileSync(path.join(__dirname,'../图鉴/pages/editCat/editCat.wxml'),'utf8')
 a.match(markup,/<input[^>]*data-key=['"]displayName['"]/);a.match(markup,/<input[^>]*data-key=['"]nickName['"]/)
})
test('编辑关联可以填猫咪的新大名，档案储存旧版可识别的稳定名',async()=>{
 const r=rig({others:[{_id:'two',name:'二号旧名',displayName:'二号新名'}]});await r.start()
 r.input('二号新名  未知猫','relatedCats');await r.save()
 a.deepEqual(r.writes[0][0],{_id:'one',relatedCats:{$eq:old.relatedCats}})
 a.equal(r.writes[0][1].$set.relatedCats,'二号旧名  未知猫');a.equal(r.p.data.cat.relatedCats,'二号旧名  未知猫')
 a.ok(!('displayName' in r.writes[0][1].$set));await r.save();a.equal(r.writes.length,1)
})

for(const isNew of [true,false])for(const business of [true,false]){
 test((isNew?'新增':'改名')+(business?'——服务端确定重名，保留草稿可更换大名':'——未知服务回执仍不擅自重试'),async()=>{
  const r=rig({isNew}),live=require('../图鉴/utils/liveAtlasAccess'),appId=require('../图鉴/utils/atlasClient').expectedId,raw=r.app.mpServerless,other=raw.function.invoke
  let writes=0;raw.function.invoke=async(n,q)=>{if(n!=='uibe-atlas-write')return other(n,q)
   if(q.action==='permission')return {result:{ok:true,canManage:true,actor:'actor',name:'测试员'}}
   writes++;return {result:{ok:false,code:business?'DUPLICATE_NAME':'UNAVAILABLE',message:'private-internal-token'}}
  }
  r.app.mpServerless=live(raw,{getAccountInfoSync:()=>({miniProgram:{appId,envVersion:'release'}})})
  await r.start();r.input('隔壁正在保存的名');await r.save();await tick();a.equal(writes,1);a.equal(r.p.data.saving,false)
  a.doesNotMatch(r.toasts.join(' '),/private-internal-token/);if(!isNew)a.equal(r.p._raw.displayName,undefined)
  if(business){a.match(r.toasts.at(-1),/这个大名|重名/);a.doesNotMatch(r.toasts.at(-1),/待核对|网络/);a.ok(!r.p._uncertain);a.equal(r.p.data.insertUncertain,false)}
  else{a.doesNotMatch(r.toasts.at(-1),/这个大名|重名/);if(isNew){a.equal(r.p.data.insertUncertain,true);await r.save();a.equal(writes,1)}}
 })
}