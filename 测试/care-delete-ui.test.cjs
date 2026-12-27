'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path')
const p=path.resolve(__dirname,'../图鉴/pages/catCare/catCare'),a='a'.repeat(24),b='b'.repeat(24)
const row=(id,title)=>({id,title,body:'活动详情',date:'2026-11-14',catId:'',catName:''})
const event=(key,id,value)=>({currentTarget:{dataset:{key,id}},detail:{value}})
async function mount({allowed=true,supports=true}={}){
 let page,reads=0;const modals=[],writes=[],state={settings:{posterEnabled:false},records:[row(a,'猫屋清洁'),row(b,'募粮')],revision:6,supportsDeleteRecord:supports}
 const api={read:async()=>{reads++;return structuredClone(state)},canManage:async()=>allowed,deleteRecord:async(rev,id)=>{writes.push({rev,id});return {...structuredClone(state),revision:rev+1,removedId:id,records:state.records.filter(x=>x.id!==id)}}}
 vm.runInNewContext(fs.readFileSync(p+'.js','utf8'),{Page:def=>{page=def},wx:{showModal:m=>{modals.push(m)}},require:n=>n.endsWith('/campusContent')?api:n.endsWith('/careRecords')?{list:()=>({entries:[row('archive','本地归档')],accounts:[]})}:require(path.resolve(path.dirname(p),n))});page.data=structuredClone(page.data);page.setData=function(v){Object.assign(this.data,v)};page.onLoad({});await page.onShow()
 return {page,api,state,modals,writes,reads:()=>reads,open:(id=a)=>page.openEditor(event('record',id))}
}
test('删除入口仅在管理员编辑已载入的活动时显示；普通同学、未发布、归档及旧服务无删除操作',async()=>{
 const w=fs.readFileSync(p+'.wxml','utf8'),button=(w.match(/<button\b[^>]*bindtap="deleteRecord"[^>]*>/)||[])[0]||''
 for(const k of ['canManage','draftRecord.id','supportsDeleteRecord','readReady'])assert.ok(button.includes(k),'delete button missing guard '+k)
 for(const [opts,target] of [[{allowed:false},a],[{supports:false},a],[{},''],[{},'archive']]){
  const h=await mount(opts);h.open(target);await h.page.deleteRecord();assert.equal(h.modals.length,0);assert.equal(h.writes.length,0)
 }
})
test('删除确认显示原已发布标题；仅点取消不更改草稿、公示或版本',async()=>{
 const h=await mount();h.open();h.page.form(event('title',null,'草稿的新标题'));const pending=h.page.deleteRecord();assert.equal(h.modals.length,1);assert.match(h.modals[0].content,/猫屋清洁/);assert.doesNotMatch(h.modals[0].content,/草稿的新标题/);h.modals[0].success({cancel:true});await pending
 assert.equal(h.page.data.editor,'record');assert.equal(h.page.data.draftRecord.title,'草稿的新标题');assert.equal(h.page.data.revision,6);assert.equal(h.page.data.busy,false);assert.deepEqual(h.writes,[])
})
test('确认删除只提交一次并按已选 ID 删除；无需先保存无关草稿，其他活动不变',async()=>{
 const h=await mount();h.open();h.page.form(event('body',null,''));const pending=h.page.deleteRecord();await h.page.deleteRecord();assert.equal(h.modals.length,1);h.modals[0].success({confirm:true});await pending
 assert.deepEqual(h.writes,[{rev:6,id:a}]);assert.equal(h.page.data.editor,'');assert.equal(h.page.data.revision,7);assert.deepEqual(Array.from(h.page.data.entries,x=>x.id).sort(),[b,'archive'].sort());assert.match(h.page.data.manageNote,/已删除/)
})
test('冲突保留草稿并提供刷新，不会根据新版本自动重删',async()=>{
 const h=await mount();h.open();h.state.revision=7;h.api.deleteRecord=async(rev,id)=>{h.writes.push({rev,id});throw Object.assign(Error('conflict'),{code:'CONFLICT'})};const pending=h.page.deleteRecord();h.modals[0].success({confirm:true});await pending
 assert.deepEqual(h.writes,[{rev:6,id:a}]);assert.equal(h.page.data.editor,'record');assert.ok(h.page.data.entries.some(x=>x.id===a));assert.match(h.page.data.editorMsg,/刷新/);await h.page.deleteRecord();assert.equal(h.modals.length,1);await h.page.closeEditor();assert.equal(h.reads(),2);assert.equal(h.page.data.revision,7)
})
test('缺失、仍含原活动、或错 ID 回执均不显示删除成功',async()=>{
 for(const reply of [{removedId:b,records:[]},{removedId:a,records:[row(a,'未删除')]},{records:[]},{removedId:a,records:[],revision:100}]){const h=await mount();h.open();h.api.deleteRecord=async()=>({...h.state,revision:7,...reply});const pending=h.page.deleteRecord();h.modals[0].success({confirm:true});await pending;assert.equal(h.page.data.editor,'record');assert.match(h.page.data.editorMsg,/刷新/);assert.ok(h.page.data.entries.some(x=>x.id===a))}
})
test('确认时已离开编辑页或权限撤销不会提交删除；异步旧回执不修改新打开的界面',async()=>{
 const h=await mount();h.open();const pending=h.page.deleteRecord();h.page.onHide();h.modals[0].success({confirm:true});await pending;assert.deepEqual(h.writes,[])
 const x=await mount();x.open();x.api.canManage=async()=>false;const q=x.page.deleteRecord();x.modals[0].success({confirm:true});await q;assert.deepEqual(x.writes,[]);assert.equal(x.page.data.canManage,false)
 const y=await mount();let resolve,start;const began=new Promise(ok=>start=ok);y.api.deleteRecord=async()=>{start();return new Promise(ok=>resolve=ok)};y.open();const finish=y.page.deleteRecord();y.modals[0].success({confirm:true});await began;y.page.onHide();await y.page.onShow();y.open(b);resolve({...y.state,revision:7,removedId:a,records:[]});await finish;assert.equal(y.page.data.editor,'record');assert.equal(y.page.data.draftRecord.id,b);assert.equal(y.page.data.revision,6)
})
