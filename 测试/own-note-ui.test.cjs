'use strict'
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const {makeMine}=require('../图鉴/pages/mine/model')
const ev=id=>({currentTarget:{dataset:{id}}}),tick=()=>new Promise(r=>setImmediate(r))
const deferred=()=>{let done;const promise=new Promise(r=>done=r);return {promise,done}}
const demo=(i,status='approved')=>({id:i.toString(16).padStart(32,'0'),catId:'example-cat',catName:'小虎',comment:'小虎在草坪上'+i,stars:5,status,images:[]})
async function rig(rows){
 const session={token:'testA',user:{username:'owner-one',role:'member',displayName:'树叶'}};
 const f={rows:rows.slice(),session,asked:[],deleted:[],offsets:[],confirm:true,readFails:false}
 const api={active:()=>true,session:()=>f.session,restore:async()=>f.session,hasLoginTarget:()=>false,returnToCat:()=>false,
  async mine(offset){f.offsets.push(offset);if(f.readFails)throw Error('刷新暂未完成');return {items:f.rows.slice(offset,offset+20),hasMore:offset+20<f.rows.length}},
  async deleteOwn(id,photos){f.deleted.push(id);f.cleanup=photos;if(f.respond)return f.respond(id);f.rows=f.rows.filter(n=>n.id!==id);return {ok:true,id,deleted:true}},async image(img){return 'wxfile://tmp/'+img}}
 const ui={confirmDelete:async content=>{f.asked.push(content);return f.confirm}}
 const p=f.p=makeMine(api,ui);p.setData=x=>Object.assign(p.data,x);p.onLoad();await p.onShow();return f
}
test('三种状态都可删；确认明确猫、留言、配图、评分，不在公共页面放按钮',async()=>{
 for(const state of ['pending','rejected','approved']){
  const item=Object.assign(demo(1,state),{images:['a'.repeat(32),'b'.repeat(32)]}),f=await rig([item]),p=f.p;await p.deleteOwn(ev(item.id));a.deepEqual(f.cleanup,item.images)
  a.equal(f.asked.length,1);for(const text of ['小虎','小虎在草坪上1','配图','评分'])a.ok(f.asked[0].includes(text));a.deepEqual(f.deleted,[item.id])
  a.equal(p.data.rows.length,0);a.equal(p.data.busy,false);a.match(p.data.notice,/已删除/);a.equal(p.data.canReview,false)
 }
 const root=path.join(__dirname,'../图鉴');a.match(fs.readFileSync(path.join(root,'pages/mine/mine.wxml'),'utf8'),/bindtap="deleteOwn"/)
 for(const file of ['pages/communityReview/communityReview.wxml','components/cat-community/cat-community.wxml'])a.ok(!fs.readFileSync(path.join(root,file),'utf8').includes('bindtap="deleteOwn"'))
})
test('取消、伪造行、确认弹窗期间切换账号都不发删除；双点只弹一次',async()=>{
 const one=demo(2),f=await rig([one]),p=f.p;await p.deleteOwn(ev(demo(6).id));a.deepEqual(f.asked,[])
 const gate=deferred();f.confirm=gate.promise;const del=p.deleteOwn(ev(one.id));await tick();await p.deleteOwn(ev(one.id));await p.more();a.equal(f.asked.length,1);gate.done(false);await del
 a.equal(p.data.rows.length,1);a.deepEqual(f.deleted,[]);a.equal(p.data.notice,'')
 const g=deferred();f.confirm=g.promise;const switched=p.deleteOwn(ev(one.id));await tick();f.session={token:'testB',user:{username:'owner-two',role:'member'}};g.done(true);await switched
 a.deepEqual(f.deleted,[]);a.equal(p.data.user,null);a.deepEqual(p.data.rows,[])
})
test('回执丢失、错误 id 或无确认标记都不报告成功；离开后晚返回不回填',async()=>{
 const item=demo(7);for(const reply of [()=>{throw Error('timeout')},()=>({ok:true,deleted:true,id:demo(8).id}),()=>({ok:true,id:item.id})]){
  const f=await rig([item]);f.respond=reply;await f.p.deleteOwn(ev(item.id));a.equal(f.p.data.rows.length,1);a.doesNotMatch(f.p.data.notice,/已删除/);a.ok(f.p.data.error);a.equal(f.p.data.busy,false)
 }
 const f=await rig([item]),g=deferred();f.respond=()=>g.promise;const del=f.p.deleteOwn(ev(item.id));await tick();f.p.onHide();g.done({ok:true,deleted:true,id:item.id});await del;a.deepEqual(f.p.data.rows,[]);a.equal(f.p.data.notice,'')
})
test('确认后的分页从第一页刷新，不遗漏/不重复；若刷新失败也不把已删除的留言放回',async()=>{
 const rows=Array.from({length:22},(_,i)=>demo(i+1)),f=await rig(rows),p=f.p;await p.more();a.equal(p.data.rows.length,22)
 await p.deleteOwn(ev(rows[2].id));a.deepEqual(f.offsets,[0,20,0]);await p.more();a.deepEqual(p.data.rows.map(x=>x.id),f.rows.map(x=>x.id))
 f.readFails=true;await p.deleteOwn(ev(rows[21].id));a.ok(!p.data.rows.some(x=>x.id===rows[21].id));a.match(p.data.notice,/已删除/);a.match(p.data.error,/刷新/)
})
