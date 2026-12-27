'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm')
const p=path.resolve(__dirname,'../图鉴/pages/catCare/catCare')
function sample(){
 const entries=[{id:'1',catId:'a/b',catName:'测试甲',date:'2026-01-01',title:'示例 A',body:'记录甲'},{id:'2',catId:'b',catName:'测试乙',date:'2026-01-02',title:'示例 B',body:'记录乙'}]
 return {entries,accounts:[{id:'inc',date:'2026-01-01',purpose:'测试收入',amountFen:1001,direction:'in'},{id:'out',date:'2026-01-02',purpose:'测试支出',amountFen:2,direction:'out'}]}
}
function mount(dataset=sample(),wx={}){
 let page
 const calls=[];vm.runInNewContext(fs.readFileSync(p+'.js','utf8'),{Page(def){page=def},wx,require(name){if(name.endsWith('/campusContent'))return {read:async()=>{throw Error('offline')},canManage:async()=>false};if(name.endsWith('/careWorkspace')||name.endsWith('/carePoster'))return require(path.resolve(path.dirname(p),name));assert.equal(name,'../../utils/careRecords');return {list(...args){calls.push(args);return dataset}}}})
 page.data=structuredClone(page.data);page.setData=function(v){Object.assign(this.data,v)}
 return {page,calls}
}
test('关于→全校视图：如实展示已公开记录与分为单位的校级账目，无记录时不虚构余额',()=>{
 const {page,calls}=mount();page.onLoad({});assert.deepEqual(calls,[[]]);assert.equal(page.data.entries.length,2);assert.equal(page.data.scoped,false)
 assert.equal(page.data.accounts[0].money,'10.01');assert.equal(page.data.accounts[1].money,'0.02')
 const e=mount({entries:[],accounts:[]});e.page.onLoad({});assert.deepEqual(Array.from(e.page.data.accounts),[])
 const view=fs.readFileSync(p+'.wxml','utf8');assert.match(view,/暂无已公开的收支文件/);assert.match(view,/暂无近期活动公示/);assert.ok(!view.includes('余额为 0'))
})
test('详情链接只展示指定猫；不存在、空或无效的 ID 不退回全校、不展示其他经费',()=>{
 for(const [id,expected] of [['a%2Fb',['1']],['b',['2']],['unknown',[]],['',[]],['%zz',[]]]){
  const {page,calls}=mount();page.onLoad({catId:id,catName:'随意填写'});assert.equal(page.data.scoped,true);assert.deepEqual(Array.from(page.data.entries,row=>row.id),expected)
  assert.equal(page.data.accounts.length,0);assert.ok(calls.every(a=>a.length===1&&a[0]))
 }
 const view=fs.readFileSync(p+'.wxml','utf8');assert.match(view,/wx:if="{{!scoped}}"/)
})
test('旧咨询文字及复制动作已经移除，未清理历史账目',()=>{
 const {page}=mount();page.onLoad({});assert.equal(page.copyInquiry,undefined);assert.equal('inquiry' in page.data,false);assert.equal(page.data.accounts.length,2)
})
