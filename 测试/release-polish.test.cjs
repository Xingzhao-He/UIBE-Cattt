'use strict'
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path')
const root=path.join(__dirname,'../图鉴'),read=n=>fs.readFileSync(path.join(root,n),'utf8')
test('更新下载失败或微信没有更新接口时静默保留当前版本；准备好只询问一次，须经确认才重启',()=>{
 const setup=require(path.join(root,'utils/appUpdate')),appjs=read('app.js')
 a.match(appjs,/require\(['"]\.\/utils\/appUpdate['"]\)\(wx\)/)
 const modals=[],callbacks={};let restarts=0
 const fake={getUpdateManager:()=>({onUpdateReady:f=>{callbacks.ready=f},onUpdateFailed:f=>{callbacks.failed=f},applyUpdate:()=>restarts++}),showModal:x=>modals.push(x)}
 a.doesNotThrow(()=>setup({}));a.doesNotThrow(()=>setup({getUpdateManager(){throw Error()}}));setup(fake)
 if(callbacks.failed)callbacks.failed();a.equal(modals.length,0)
 callbacks.ready();callbacks.ready();a.equal(modals.length,1);a.equal(restarts,0)
 modals[0].success({confirm:false});a.equal(restarts,0)
 setup({...fake});callbacks.ready();modals.at(-1).success({confirm:true});a.equal(restarts,1)
})
test('选择毛色图片后，切组、刷新、改名、新增、删除及再选图片均不抢走待保存的照片；放弃后可改名',async()=>{
 let page,n=0;const app={globalData:{isAdministrator:true}},mock={list:async()=>{n++;return {items:[],available:true}}}
 vm.runInNewContext(read('pages/categories/categories.js'),{getApp:()=>app,Page:x=>page=x,wx:{showModal(){n++}},require:p=>p.endsWith('/categories')?mock:{chooseImage:async()=>{n++},read:async()=>({revision:1,icons:{}})}})
 page.setData=x=>Object.assign(page.data,x);Object.assign(page.data,{allowed:true,available:true,supportsRemove:true,imageDraftKey:'one',imageDraftPath:'tmp/pic',items:[{key:'one',label:'三花'},{key:'two',label:'狸花'}]})
 const ev=data=>({currentTarget:{dataset:data}})
 await page.switchKind(ev({kind:'status'}));a.equal(page.data.kind,'fur');await page.refresh()
 page.start(ev({key:'one'}));page.start(ev({}));a.equal(page.data.editor,false)
 await page.remove(ev({key:'one'}));await page.pickIcon(ev({key:'two'}));a.equal(n,0);a.equal(page.data.imageDraftPath,'tmp/pic')
 page.cancelIcon();page.start(ev({key:'one'}));a.equal(page.data.editor,true);a.equal(page.data.draft,'三花')
})
test('正式界面无电脑选图提示，海报操作说明区分保存、公开和预览；猫的活动页在空列表时不会显示全校标题',()=>{
 a.doesNotMatch(read('utils/avatarForm.js'),/开发者工具后面/);const care=read('pages/catCare/catCare.wxml')
 a.match(care,/预览海报/);a.match(care,/「查猫」首页/);a.doesNotMatch(care,/本机预览|本机看效果/)
 a.match(care,/这只猫的近期活动/);a.match(care,/保存|开启/)
})
test('正式小程序包不带废弃的本机账号服务与只读演示适配器，实际接入仍是原微信与图鉴',()=>{
 for(const old of ['utils/localAccount.js','utils/communityAtlasReadOnly.js'])a.equal(fs.existsSync(path.join(root,old)),false,old)
 a.match(read('app.js'),/liveAtlasAccess/);a.ok(fs.existsSync(path.join(root,'utils/wechatAccount.js')))
 for(const config of ['project.config.json','project.private.config.json'])a.equal(JSON.parse(read(config)).projectname,'贸猫猫 2.2.27')
})
test('发布检查必须要求核实正式库的旧名回填与并发唯一性，不能用本地模拟充当云端证据',()=>{
 const {standardChecks,verify}=require('../上线工具/核对发布条件.cjs')
 a.ok(standardChecks.includes('atlasNameUniquenessVerified'))
 const example=require('../上线工具/真机验收模板.json')
 a.equal(example.checks.atlasNameUniquenessVerified.pass,false)
 a.ok(verify('release',example).some(s=>s.includes('atlasNameUniquenessVerified')))
})
