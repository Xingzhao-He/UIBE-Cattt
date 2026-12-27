'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {createPage}=require('../图鉴/utils/catForm')
const copy=v=>structuredClone(v),tick=()=>new Promise(r=>setImmediate(r))
const old={_id:'cat-1',name:'测试猫',photos:['https://a.test/album.jpg'],relationshipGraphs:[{image:'https://a.test/old.jpg',description:'原文'}],notes:'原文'}
const next='https://a.test/crop.jpg'
function rig(row=old,opts={}){
 let source,events,picker,uploads=0,reads=0,writes=[],inserts=[],flashes=[],admin=true
 const app={globalData:{isAdministrator:opts.gate!==false,url:'https://a.test/'},ensureSession:async()=>{},mpServerless:{
  function:{invoke:async(_,o)=>({result:{ok:true,revision:1,items:o.kind==='fur'?[{key:'狸花',label:'狸花'}]:[{key:'健康',label:'在校'}]}})},
  user:{getInfo:async()=>({success:true,result:{user:{userId:'admin1'}}})},db:{collection:name=>({
   find:async q=>({success:true,result:name==='UIBECAT'?[row]:admin?[{userId:'admin1',name:'测试管理员'}]:[]}),
   updateOne:async(q,u)=>{writes.push([q,u]);return {affectedDocs:opts.conflict?0:1}},insertOne:async x=>{inserts.push(x);return {affectedDocs:1}}
  })}}}
 global.getApp=()=>app;global.wx={showToast:o=>flashes.push(o.title),showModal:o=>o.success({confirm:true}),chooseMedia:o=>picker=o,navigateBack(){},
  navigateTo:o=>{events=o.events;o.success({eventChannel:{emit(type,p){source=p;assert.equal(type,'avatarSource');assert.equal(p.path,'wxfile://tmp/cat.png')}}})}}
 const def=createPage(!!opts.isNew,{upload:async path=>{assert.equal(path,'wxfile://tmp/crop.jpg');uploads++;return {fileUrl:next}},
  read:async(p,url)=>{assert.equal(url,next);reads++;if(opts.read)await opts.read()}})
 const p={...def,data:copy(def.data),setData(obj){for(const [key,value] of Object.entries(obj)){const keys=key.split('.');let x=this.data;for(const k of keys.slice(0,-1))x=x[k];x[keys.at(-1)]=value}}}
 let stack=[p];global.getCurrentPages=()=>stack
 return {p,app,stack:s=>stack=s,start:()=>p.onLoad({_id:'cat-1'}),begin:async()=>{await p.chooseAvatar();return picker},
  pick(){assert.equal(picker.count,1);picker.success({tempFiles:[{tempFilePath:'wxfile://tmp/cat.png'}]});return events},
  send(alternate){return events.avatarCropped({owner:alternate||source.owner,path:'wxfile://tmp/crop.jpg',width:512,height:512})},
  admin(v){admin=v},get ev(){return events},get uploads(){return uploads},get reads(){return reads},writes,inserts,flashes}
}
test('专用头像草稿经回读后才可提交，未保存不写，缺字段走并发保护且相册/关系图保持原样',async()=>{
 const r=rig();await r.start();await r.begin();r.pick();await r.send();assert.equal(r.reads,1);assert.equal(r.uploads,1)
 assert.equal(r.p.data.avatarPreviewUrl,next);assert.equal(r.writes.length,0);assert.deepEqual(r.p.data.cat.photos,old.photos)
 await r.p.upload();await tick();assert.equal(r.writes.length,1);let [q,u]=r.writes[0]
 assert.deepEqual(q,{_id:'cat-1',avatarUrl:{$exists:false}});assert.equal(u.$set.avatarUrl,next)
 assert.ok(!('photos' in u.$set)&&!('relationshipGraphs' in u.$set)&&!('addPhotoNumber' in u.$set))
 assert.deepEqual(r.p._raw.relationshipGraphs,old.relationshipGraphs)
 assert.ok(r.flashes.includes('已保存'));assert.equal(r.p.data.avatarChanged,false)
})
test('旧档案普通编辑、先设后恢复时保持原字段缺失或原值；新档案按需添加头像',async()=>{
 for(const row of [old,{...old,avatarUrl:'https://a.test/original.jpg'}]){
  const r=rig(row);await r.start()
  if(!row.avatarUrl){await r.begin();r.pick();await r.send();await r.p.resetAvatar()}
  r.p.inputText({detail:{value:'新备注'},currentTarget:{dataset:{key:'notes'}}});r.p.upload();await tick()
  assert.deepEqual(r.writes[0][0],{_id:'cat-1',notes:{$eq:'原文'}})
  assert.ok(!('avatarUrl' in r.writes[0][1].$set))
 }
 for(const withAvatar of [false,true]){
  const r=rig(old,{isNew:true});await r.start();await r.p.onShow();r.p.inputText({detail:{value:'新猫'},currentTarget:{dataset:{key:'name'}}})
  if(withAvatar){await r.begin();r.pick();await r.send()}
  r.p.upload();await tick();assert.equal(r.inserts.length,1);assert.deepEqual(r.inserts[0].photos,[])
  assert.deepEqual(r.inserts[0].relationshipGraphs,[]);assert.equal(r.inserts[0].avatarUrl,withAvatar?next:undefined)
 }
})
test('取消、回读失败、陈旧导出及双击均不能覆盖原头像；上传进行中不能提交',async()=>{
 let finish;const r=rig({...old,avatarUrl:'https://a.test/original.jpg'},{read:()=>new Promise((_,rej)=>finish=()=>rej(Error('broken')))})
 await r.start();await r.begin();let stale=r.pick();stale.avatarCropCancelled();await stale.avatarCropped({path:'wxfile://tmp/crop.jpg',width:512,height:512});assert.equal(r.uploads,0)
 await r.begin();r.pick();const task=r.send();await tick();await r.send();r.p.upload();assert.equal(r.writes.length,0);assert.equal(r.uploads,1)
 finish();await task;assert.equal(r.p.data.avatarPreviewUrl,'https://a.test/original.jpg');assert.ok(r.p.data.avatarError)
 r.p.upload();await tick();assert.equal(r.writes.length,0)
})
test('恢复默认只清独立字段，不删除文件；服务端冲突不声称保存成功',async()=>{
 const r=rig({...old,avatarUrl:'https://a.test/old.jpg'},{conflict:true});await r.start()
 await r.p.resetAvatar();await tick();r.p.upload();await tick()
 assert.deepEqual(r.writes[0][0],{_id:'cat-1',avatarUrl:{$eq:'https://a.test/old.jpg'}})
 assert.equal(r.writes[0][1].$set.avatarUrl,'');assert.equal(r.p._raw.avatarUrl,'https://a.test/old.jpg');assert.ok(!r.flashes.includes('已保存'))
})
test('普通成员深链/伪造事件、权限中途撤回、通用表单伪造字段均不产生头像写入',async()=>{
 let r=rig(old,{gate:false});await r.start();assert.ok(!r.p.data.loaded);assert.equal(await r.begin(),undefined)
 r=rig();await r.start();r.admin(false);assert.ok(await r.begin());r.pick();await r.send();assert.equal(r.uploads,0);assert.equal(r.p.data.avatarChanged,false);assert.equal(r.writes.length,0)
 r=rig();await r.start();await r.begin();r.pick();await r.send();r.admin(false);r.p.upload();await tick();assert.equal(r.writes.length,0)
 r=rig();await r.start();r.p.inputText({detail:{value:next},currentTarget:{dataset:{key:'avatarUrl'}}})
 r.p.cancelDate({currentTarget:{dataset:{key:'avatarUrl'}}});r.p.upload();await tick();assert.equal(r.writes.length,0)
})

test('选择器晚返回时不能从另一只猫打开裁剪页；应拒绝串档结果和失效草稿',async()=>{
 const r=rig();await r.start();const picker=await r.begin();r.stack([r.p,{route:'pages/catDetail/catDetail',data:{cat:{_id:'cat-2'}}}])
 picker.success({tempFiles:[{tempFilePath:'wxfile://tmp/cat.png'}]});assert.equal(r.ev,undefined);assert.equal(r.uploads,0)
 const v=rig();await v.start();await v.begin();v.pick();await v.send({id:'cat-2',name:'另一只猫',token:'wrong',kind:'edit'});assert.equal(v.uploads,0)
 const h=rig();await h.start();await h.begin();h.pick();await h.send();assert.equal(h.uploads,1);h.p._id=h.p._raw._id=h.p.data.cat._id='cat-2'
 h.p.upload();await tick();assert.equal(h.writes.length,0)
})
test('点击只打开本地相册：不等网络，当拍摄不可用时仍能选择；取消释放按钮且无上传',async()=>{
 const r=rig();await r.start();let queries=0,request
 r.app.mpServerless.user.getInfo=()=>{queries++;return new Promise(()=>{})}
 global.wx.getDeviceInfo=()=>({platform:'devtools'})
 global.wx.chooseMedia=o=>{request=o}
 r.p.chooseAvatar()
 assert.ok(request,'本次点击应同步打开选图窗口');assert.deepEqual(request.sourceType,['album']);assert.equal(queries,0)
 assert.match(r.p.data.avatarHint,/选图|选择照片/);request.fail({errMsg:'chooseMedia:fail cancel'});assert.equal(r.p.data.avatarBusy,false);assert.equal(r.uploads,0)
})
test('头像入口遇到另一选图任务时解释原因，不静默；权限撤销后即使本地选图也绝不上传',async()=>{
 const r=rig();await r.start();r.p._choosing=true;await r.begin();assert.equal(r.uploads,0);assert.match(r.p.data.avatarError,/照片|选图/);r.p._choosing=false
 const p=await r.begin();assert.ok(p);r.pick();r.admin(false);await r.send();assert.equal(r.uploads,0);assert.equal(r.writes.length,0)
})
