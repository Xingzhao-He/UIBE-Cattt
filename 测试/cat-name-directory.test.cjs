'use strict'
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const root=path.join(__dirname,'../图鉴')
const cat={_id:'atlas-A',name:'旧名字',displayName:'新大名',nickName:'小名',audioNumber:1,photos:[]}
const related={_id:'atlas-B',name:'老二',displayName:'二宝',photos:[]}
function match(row,q){if(q.$or)return q.$or.some(part=>match(row,part));return Object.entries(q).every(([k,v])=>v&&v.$regex?new RegExp(v.$regex.replace(/^\(\?i\)/,''),'i').test(row[k]||''):row[k]===v)}
function db(rows){return {find:async(q,o)=>({result:rows.filter(r=>match(r,q)).slice(o.skip||0,(o.skip||0)+(o.limit||99))})}}
function rig(page,rows){const app={globalData:{url:'https://example.test/',isAdministrator:false},ensureSession:async()=>{},mpServerless:{db:{collection:()=>db(rows)}}};let p;const nav=[];global.getApp=()=>app;global.Page=d=>{p=d};global.wx={navigateTo:r=>nav.push(r.url),showToast(){}};const f=root+'/pages/'+page+'/'+page+'.js';delete require.cache[require.resolve(f)];require(f);p.setData=o=>Object.assign(p.data,o);return {p,nav}}
test('新旧两个名字都能查到同一个档案；精确搜索用稳定编号跳转，重名不擅自选第一只',async()=>{
 const {p,nav}=rig('search',[cat]);for(const term of ['旧名字','新大名','新名']){p._seq=1;p._done=false;p.data.cat=[];await p.query(term,1);a.deepEqual(p.data.cat.map(r=>r._id),[cat._id]);}
 for(const term of ['旧名字','新大名'])await p.bindconfirmT({detail:{value:term}});a.deepEqual(nav,Array(2).fill('/pages/catDetail/catDetail?_id=atlas-A'))
 const d=rig('search',[cat,{_id:'atlas-C',name:'新大名'}]);await d.p.bindconfirmT({detail:{value:'新大名'}});a.equal(d.nav.length,0)
})
test('详情、分享、列表、留言审核显示新大名，但录音、视频、默认图继续使用旧资源名',async()=>{
 const rows=[{...cat,relatedCats:'老二 二宝'},related];const {p}=rig('catDetail',rows);await p.onLoad({_id:cat._id});a.equal(p.data.cat.name,cat.name);a.equal(p.onShareAppMessage({}).title,cat.displayName);a.equal(p.onShareTimeline({}).title,cat.displayName);a.deepEqual(p.data.relatedCatsId.map(r=>r._id),[related._id]);a.ok(p.data.audioArr[0].src.includes(encodeURIComponent(cat.name)));a.ok(p.data.cover.includes(encodeURIComponent(cat.name)))
 for(const page of ['index','all','colors','search']){const t=fs.readFileSync(root+'/pages/'+page+'/'+page+'.wxml','utf8');a.ok(t.includes('item.displayName || item.name'),page)}
 const t=fs.readFileSync(root+'/pages/catDetail/catDetail.wxml','utf8');a.ok(t.includes('cat-name="{{cat.displayName || cat.name}}"'));a.ok(t.includes('{{url}}{{cat.name}}{{item.num}}.mp4'))
 a.equal((await require(root+'/pages/communityReview/readAtlas').load(getApp(),cat._id)).name,cat.displayName)
})
test('关联猫按老名存储，无匹配的历史词保留；再次改大名后关联仍命中同一只猫',async()=>{
 const directory=require(root+'/utils/catDirectory');a.equal(await directory.stableRelations(db([related]),'二宝  暂未知'), '老二  暂未知')
 const {p}=rig('catDetail',[{...cat,relatedCats:'老二'},{...related,displayName:'小二'}]);await p.onLoad({_id:cat._id});a.equal(p.data.relatedCatsId[0].displayName,'小二')
})
test('返回原先打开的档案时，如有成功更名，页面按原编号重读',async()=>{
 const rows=[{...cat}];const {p}=rig('catDetail',rows);await p.onLoad({_id:cat._id,tab:'comments'});await p.onShow();rows[0].displayName='又改名';require(root+'/utils/catNames').changed();await p.onShow();a.equal(p.data.cat.displayName,'又改名');a.equal(p.data.openComments,true)
})
