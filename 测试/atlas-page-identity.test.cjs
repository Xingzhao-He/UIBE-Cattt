'use strict'
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const base=path.join(__dirname,'../图鉴')
function rig(){
 const calls=[],nav=[]
 const f={id:'wx-me',mode:'admin',app:{globalData:{isAdministrator:false,url:'https://example.org/'},ensureSession:async()=>{},mpServerless:{
  user:{getInfo:async()=>({success:true,result:{user:{userId:f.id}}})},db:{collection:n=>({find:async(q,o)=>{
   if(n==='UIBECATAdministrator'){calls.push([q,o]);if(f.mode==='offline')throw Error('SECRET');if(f.hook)return f.hook(q);
    return {success:true,result:f.mode==='member'?[]:[{userId:f.mode==='mismatch'?'someone-else':q.userId,name:'verified'}]}}
   return {success:true,result:[{_id:q._id,name:'M',photos:[]}]}
  }})}}}}
 global.getApp=()=>f.app;global.wx={getDeviceInfo:()=>({platform:'devtools'}),navigateTo:o=>nav.push(o.url)}
 f.load=id=>{let page;global.Page=o=>page=o;const m=require.resolve(path.join(base,'pages',id,id));delete require.cache[m];require(m);page.setData=v=>Object.assign(page.data,v);return page}
 return Object.assign(f,{calls,nav})
}
test('从分享直达的真实管理员无需先去首页，详情自查后只编辑当前猫',async()=>{
 const f=rig(),p=f.load('catDetail');await p.onLoad({_id:'cat/A'});await p.onShow()
 a.equal(p.data.canEditCat,true);a.equal(f.app.globalData.isAdministrator,true);a.deepEqual(f.calls[0],[{userId:'wx-me'},{limit:1}])
 p.editThisCat();a.deepEqual(f.nav,['/pages/editCat/editCat?_id=cat%2FA'])
})
test('身份服务暂不可用与普通同学分别处理：首页仅前者有中性重试，重试后管理员恢复',async()=>{
 const f=rig(),p=f.load('index');p.onLoad({});f.mode='offline';await p.resolveRole(p._seq)
 a.equal(p.data.isAdmin,false);a.equal(p.data.roleUnavailable,true);a.ok(!f.app.globalData.isAdministrator)
 f.mode='admin';await p.retryRole();a.equal(p.data.isAdmin,true);a.equal(p.data.roleUnavailable,false)
 f.mode='member';await p.resolveRole(p._seq);a.equal(p.data.isAdmin,false);a.equal(p.data.roleUnavailable,false)
 const w=fs.readFileSync(path.join(base,'pages/index/index.wxml'),'utf8');a.match(w,/wx:if="{{roleUnavailable[^}]*}}"[^>]*bindtap="retryRole"/)
})
test('返回其他用户的行、过期账号和隐藏页迟到的查询都不会授权',async()=>{
 const f=rig(),h=f.load('index');h.onLoad({});f.mode='mismatch';await h.resolveRole(h._seq)
 a.equal(h.data.isAdmin,false);a.equal(f.app.globalData.isAdministrator,false)
 let ready,release;const touched=new Promise(r=>ready=r)
 f.hook=q=>new Promise(r=>{release=()=>r({success:true,result:[{userId:q.userId,name:'old'}]});ready()})
 const pending=h.resolveRole(h._seq);await touched
 h.onHide();f.hook=null;f.id='student';f.mode='member';const d=f.load('catDetail');await d.onLoad({_id:'b'});await d.onShow()
 release();await pending;a.equal(h.data.isAdmin,false);a.equal(f.app.globalData.isAdministrator,false);a.equal(d.data.canEditCat,false)
})
test('隐私：不是管理员时详情无编辑入口，无错误提示；权限临时中断提供自由重试且可恢复',async()=>{
 const f=rig(),p=f.load('catDetail');f.mode='member';await p.onLoad({_id:'alpha'});await p.onShow()
 a.equal(p.data.canEditCat,false);a.equal(p.data.roleUnavailable,false);p.editThisCat();a.deepEqual(f.nav,[])
 f.mode='offline';await p.onShow();a.equal(p.data.canEditCat,false);a.equal(p.data.roleUnavailable,true)
 f.mode='admin';await p.retryRole();a.equal(p.data.canEditCat,true);a.equal(p.data.roleUnavailable,false)
})
test('四个列表长按通过当前微信复核，不依赖首页缓存；普通同学和离页后的回执不能打开编辑',async()=>{
 for(const n of ['all','colors','index','search']){
  const f=rig(),p=f.load(n),e={currentTarget:{dataset:{catId:'A'}}};p.data.cat=[{_id:'A'}];p.resumeCatRows()
  p.startCatRow(e);await p.holdCatRow(e);a.deepEqual(f.nav,['/pages/editCat/editCat?_id=A'],n)
  p.pauseCatRows();p.resumeCatRows();f.mode='member';p.startCatRow(e);await p.holdCatRow(e);a.equal(f.nav.length,1)
  let ready,release;const touched=new Promise(r=>ready=r);f.hook=q=>new Promise(r=>{release=()=>r({success:true,result:[q]});ready()})
  p.startCatRow(e);const pending=p.holdCatRow(e);await touched;p.onUnload();release();await pending
  a.equal(f.nav.length,1);a.equal(f.app.globalData.isAdministrator,false)
 }
})
