'use strict'
const t=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),root=path.resolve(__dirname,'../图鉴')
const {posterController,validLocal}=require(root+'/utils/carePoster')
const layout=n=>fs.readFileSync(path.join(root,n),'utf8')
t('voluntary opening poster: off/missing image stays silent, visible only once per cold launch after rendering, repeat visits and errors do not interrupt',async()=>{
 let release,shown=[],app={},cfg={posterEnabled:false,posterUrl:'https://test.edu/poster'},next=()=>Promise.resolve(cfg),obj=()=>posterController(()=>app,()=>next(),data=>shown.push(data))
 const first=obj();await first.open();a.ok(!shown.some(x=>x.visible));cfg.posterEnabled=true;cfg.posterUrl='';await first.open();a.ok(!shown.some(x=>x.visible))
 cfg.posterUrl='https://test.edu/poster';const slow=obj();next=()=>new Promise(r=>release=r);const old=slow.open();slow.close();release(cfg);await old;a.ok(!shown.some(x=>x.visible))
 next=()=>Promise.resolve(cfg);await first.open();first.loaded();a.equal(shown.at(-1).visible,true);first.close();a.equal(shown.at(-1).visible,false)
 const count=shown.length;await obj().open();a.ok(!shown.slice(count).some(x=>x.visible||x.src))
 app={};const s=obj();await s.open();s.failed();a.equal(shown.at(-1).visible,false);await s.open();s.loaded();a.equal(shown.at(-1).visible,true)
})
t('manager preview only accepts a local choice; poster has a text close button, supports no payment action',()=>{
 a.equal(validLocal('http://tmp/test.png'),true);a.equal(validLocal('wxfile://tmp_sample'),true);a.equal(validLocal('https://external.example/img'),false)
 const v=layout('components/care-poster/care-poster.wxml');a.match(v,/关闭/);a.doesNotMatch(v,/requestPayment|web-view|长按支付|长按识别/)
 const h=layout('pages/catCare/catCare.wxml');a.match(h,/wx:if="{{canManage/);a.match(h,/近期活动公示/);a.match(h,/首页海报/);a.match(h,/二维码/);a.match(h,/预览海报/)
})
const ev=(key,id,value)=>({currentTarget:{dataset:{key,id}},detail:{value}})
function mount(settings={},overrides={},wx={}){
 const state={revision:2,settings:{posterEnabled:false,posterImage:'',donationImage:'',...settings},records:[]},calls=[];let page
 const api={canManage:async()=>true,read:async()=>state,saveSettings:async(r,s)=>{calls.push(['settings',r,s]);Object.assign(state.settings,s);state.revision++;return state},
  saveRecord:async(r,s)=>{calls.push(['record',r,s]);if(!s.id)state.records.push({...s,id:'sample'});else Object.assign(state.records.find(x=>x.id===s.id),s);state.revision++;return state},
  chooseImage:()=>new Promise(res=>wx.chooseMedia({success:r=>res(r.tempFiles[0].tempFilePath)})),uploadImage:async(p)=>{calls.push(['upload',p]);return 'https://storage.test/image'},...overrides}
 require('node:vm').runInNewContext(layout('pages/catCare/catCare.js'),{wx,Page:def=>{page=def},require:n=>n.endsWith('/campusContent')?api:require(path.resolve(root,'pages/catCare',n))});page.data=structuredClone(page.data);page.setData=function(v){Object.assign(this.data,v)};page.onLoad({})
 return {page,api,state,calls}
}
t('管理员可离线本机预览同一张海报，取消公开不会上传；上传二维码与首页海报/开关互不串用',async()=>{
 let confirm=false,chosen='wxfile://tmp_demo';const {page,calls}=mount({}, {},{showModal:o=>o.success({confirm}),chooseMedia:o=>o.success({tempFiles:[{tempFilePath:chosen}]})});await page.onShow();page.openEditor(ev('settings'));await page.selectPhoto(ev('newPoster'));page.localPreview();a.equal(page.data.previewSrc,chosen);a.equal(calls.length,0);page.closePreview();await page.save();a.equal(page.data.editor,'settings');a.equal(calls.length,0)
 confirm=true;await page.save();a.equal(calls[0][0],'upload');a.deepEqual(Object.keys(calls[1][2]),['posterImage']);a.equal(page.data.settings.posterEnabled,false);a.equal(page.data.settings.donationImage,'');page.openEditor(ev('settings'));chosen='wxfile://tmp_QR';await page.selectPhoto(ev('newQr'));await page.save();a.equal(calls[2][1],chosen);a.deepEqual(Object.keys(calls[3][2]),['donationImage'])
 page.openEditor(ev('settings'));page.togglePoster(ev('',null,true));await page.save();a.equal(calls[4][2].posterEnabled,true);page.openEditor(ev('settings'));page.clearImage(ev('posterImage'));await page.save();a.equal(calls[5][2].posterEnabled,false);a.equal(calls[5][2].posterImage,'');a.equal(page.data.settings.donationImage,'https://storage.test/image')
})
t('公共读出现故障时允许管理员本机试排、不允许盲写；普通同学不能使用编辑或预览入口',async()=>{
 const {page,calls,api}=mount({}, {read:async()=>{throw Error('offline')}});await page.onShow();a.equal(page.data.readReady,false);page.openEditor(ev('settings'));page.setData({newPoster:'http://tmp/sim.png'});page.localPreview();a.equal(page.data.previewSrc,'http://tmp/sim.png');await page.save();a.equal(calls.length,0);page.closeEditor()
 api.canManage=async()=>false;await page.onShow();page.openEditor(ev('settings'));a.equal(page.data.editor,'');page.localPreview();a.equal(page.data.previewSrc,'');a.equal(calls.length,0)
})
t('新增及编辑一条全校救助记录，失效日期和撤回管理权都不会产生写入',async()=>{
 const {page,calls,api}=mount();await page.onShow();page.openEditor(ev('record'));page.form(ev('title',null,'复诊'));page.form(ev('body',null,'今天已复诊。'));page.form(ev('date',null,'2026-02-31'));await page.save();a.equal(calls.length,0)
 page.form(ev('date',null,'2026-11-12'));await page.save();a.equal(page.data.entries[0].title,'复诊');a.equal(page.data.entries[0].editable,true);a.equal(calls[0][2].catId,'')
 page.openEditor(ev('record','sample'));page.form(ev('body',null,'补记在这里。'));await page.save();a.equal(page.data.entries.length,1);a.equal(page.data.entries[0].body,'补记在这里。')
 page.openEditor(ev('record','sample'));api.canManage=async()=>false;await page.save();a.equal(calls.length,2);a.equal(page.data.canManage,false);a.equal(page.data.editor,'')
})
t('猫详情展示与当前档案 ID 精确对应的最新救助；不会泄露全校或别的猫的记录',async()=>{
 const {cardOnline}=require(root+'/utils/careRecords'),r=(id,catId,date,title)=>({id,catId,date,title,catName:'测试',body:'说明'})
 const read=async()=>({records:[r('a','A/X','2026-11-01','旧记录'),r('b','B','2026-11-15','其他猫'),r('g','','2026-11-15','全校'),r('c','A/X','2026-11-03','新记录')]})
 a.deepEqual(await cardOnline('A/X',read),{date:'2026-11-03',title:'新记录',url:'/pages/catCare/catCare?catId=A%2FX'});a.equal(await cardOnline('n/a',read),null)
})
