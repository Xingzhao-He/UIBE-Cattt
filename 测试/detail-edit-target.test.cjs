'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const root=path.resolve(__dirname,'../图鉴/pages/catDetail')
function rig(){
 const app={globalData:{isAdministrator:true,url:'https://cats.example/'},mpServerless:{user:{getInfo:async()=>({result:{user:{userId:'checked-self'}}})},db:{collection(n){return {find:async q=>({result:n==='UIBECATAdministrator'?app.roleResult||[{userId:'checked-self'}]:[{_id:q._id,name:'局妈',photos:[]}]})}}}}}
 let p,urls=[],nav;global.getApp=()=>app;global.Page=d=>{p=d};global.wx={navigateTo:r=>{nav=r;urls.push(r.url)}}
 delete require.cache[require.resolve(root+'/catDetail.js')];require(root+'/catDetail.js');p.setData=o=>Object.assign(p.data,o)
 return {p,app,urls,fail:()=>nav.fail&&nav.fail()}
}
test('详情编辑按钮只取正在浏览的档案编号；二次点击、关联猫及账号变化均不跳错',async()=>{
 const r=rig(),p=r.p;await p.onLoad({_id:'cat/A'});await p.onShow()
 assert.equal(p.data.canEditCat,true);p.editThisCat({currentTarget:{dataset:{id:'wrong'}}});p.editThisCat()
 assert.deepEqual(r.urls,['/pages/editCat/editCat?_id=cat%2FA']);await p.onShow()
 p.data.cat._id='wrong';p.editThisCat();assert.equal(r.urls.length,1);p.data.cat._id='cat/A'
 r.app.globalData.isAdministrator=false;p.onShow();assert.equal(p.data.canEditCat,false);p.editThisCat();assert.equal(r.urls.length,1)
})
test('先前已确认的管理员缓存不让后来的普通同学看到详情编辑入口',async()=>{
 const {p,app}=rig();await p.onLoad({_id:'cat01'});await p.onShow();assert.equal(p.data.canEditCat,true)
 p.onHide();app.roleResult=[];const pending=p.onShow();assert.equal(p.data.canEditCat,false);await pending;assert.equal(p.data.canEditCat,false)
})
test('同学看不到编辑按钮；关联猫和本猫编辑入口不嵌套',()=>{
 const t=fs.readFileSync(root+'/catDetail.wxml','utf8')
 assert.match(t,/<button[^>]*wx:if="{{canEditCat}}"[^>]*catchtap="editThisCat"/);assert.match(t,/相关猫咪/);assert.match(t,/hover-class="none"[^>]*wx:for="{{relatedCatsId}}"/)
})
