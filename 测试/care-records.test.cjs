'use strict'
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const p=path.resolve(__dirname,'../图鉴'),read=r=>fs.readFileSync(path.join(p,r),'utf8')
test('入口在关于、详情卡由有无本猫记录决定；首页和留言评分不附带支持入口',()=>{
 a.ok(JSON.parse(read('app.json')).pages.includes('pages/catCare/catCare'))
 a.match(read('pages/about/about.wxml'),/url="\/pages\/catCare\/catCare"/)
 a.match(read('pages/catDetail/catDetail.wxml'),/wx:if="{{careCard}}"[^>]*url="{{careCard.url}}"/)
 a.doesNotMatch(read('pages/index/index.wxml'),/catCare|扫码|捐款/)
 a.doesNotMatch(read('components/cat-community/cat-community.wxml'),/catCare|扫码|捐款/)
})
test('只读版无捏造记录、无收款目的地；用准确档案编号匹配，不能跨猫显示',()=>{
 const m=require(p+'/utils/careRecords')
 a.deepEqual(m.list(),{entries:[],accounts:[]});a.equal(m.card('local-cat'),null)
 const entry={id:'story-a',catId:'cat&A',catName:'例猫',date:'2026-10-10',title:'记录甲',body:'这是自动化测试输入。',verified:true}
 const doc={entries:[entry,{...entry,id:'z',date:'2026-11-08',title:'较新的记录'},
  {...entry,id:'b',catId:'cat-B'},{...entry,id:'draft',verified:false},{...entry,id:'bad-date',date:'2026-02-30'}],accounts:[{id:'exp-a',date:'2026-10-10',purpose:'测试明细',direction:'out',amountFen:1234,verified:true,person:'不应暴露'},{id:'no',date:'2026-10-11',purpose:'草稿',direction:'in',amountFen:5,verified:false}]}
 const library=m.fromPublicData(doc)
 a.equal(library.card('cat&A').url,'/pages/catCare/catCare?catId=cat%26A')
 a.equal(library.card('cat&A').title,'较新的记录');a.equal(library.card('wrong'),null)
 const v=library.list('cat&A');a.deepEqual(v.entries.map(e=>e.id),['z','story-a']);a.deepEqual(v.accounts,[])
 a.equal(library.list().accounts.length,1);a.equal(library.list().accounts[0].person,undefined)
 a.deepEqual(library.list('').entries,[]);a.equal(library.list().entries.length,3)
})
