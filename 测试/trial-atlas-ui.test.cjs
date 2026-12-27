'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const root=path.resolve(__dirname,'../图鉴'),fixtureRoot=path.resolve(__dirname,'fixtures/retired-demo'),apiPath=fixtureRoot+'/utils/trialAtlasClient.js',pagePath=fixtureRoot+'/pages/trialAtlas/model.js'
const actor='a'.repeat(32),other='b'.repeat(32),base={ok:true,actor,isAdmin:true,revision:1,categories:{fur:[{id:'fur-1',name:'三花'}],status:[{id:'status-1',name:'在校'}]},cat:{id:'trial-cat-1',name:'测试猫·等放饭',furId:'fur-1',statusId:'status-1',avatarData:''}}
const mock=(reply,version='develop')=>({getDeviceInfo:()=>({platform:'devtools'}),getAccountInfoSync:()=>({miniProgram:{appId:'touristappid',envVersion:version}}),cloud:{init(){},callFunction:reply},showToast(){}})
function modules(){assert.ok(fs.existsSync(apiPath)&&fs.existsSync(pagePath),'应有独立的云客户端和管理页');return [require(apiPath),require(pagePath)]}
function fixture(cli){const [,m]=modules(),p=m.makePage(cli,()=>({}));p.data=structuredClone(p.data);p.setData=o=>Object.assign(p.data,o);p.onLoad();return p}
test('首页真实管理只对图鉴管理员，退役样例只能存在于包外测试夹具',()=>{
 const config=JSON.parse(fs.readFileSync(root+'/app.json'));assert.ok(!config.pages.includes('pages/trialAtlas/trialAtlas'))
 const home=fs.readFileSync(root+'/pages/index/index.wxml','utf8'),markup=fs.readFileSync(fixtureRoot+'/pages/trialAtlas/trialAtlas.wxml','utf8')
 assert.doesNotMatch(home,/trialAtlas|测试图鉴/);const about=fs.readFileSync(root+'/pages/about/about.wxml','utf8');assert.doesNotMatch(about,/trialAtlas|trialEnabled|测试图鉴/);assert.match(home,/<block wx:if="{{isAdmin}}">[\s\S]*?bindtap="manageCategories"[\s\S]*?bindtap="imageTap"[\s\S]*?正式图鉴[\s\S]*?<\/block>/);assert.match(markup,/wx:if="{{canEdit/);assert.match(markup,/保存测试档案/)
})
test('固定腾讯测试云和独立信封；体验和正式版不发任何请求',async()=>{
 const [m]=modules(),calls=[];const cb=async e=>{calls.push(e);return {result:base}}
 for(const v of ['trial','release']){const c=m.makeClient(()=>mock(cb,v));await assert.rejects(c.view());assert.equal(calls.length,0)}
 const c=m.makeClient(()=>mock(cb)),s=await c.view();assert.equal(s.actor,actor);assert.equal(calls[0].name,'catAtlasAdminTrial');assert.equal(calls[0].config.env,'cloud1-d3gy3jpx2a51608c2');assert.deepEqual(calls[0].data,{atlasAdmin:{action:'view'}})
 await c.write('categoryRename',{id:'fur-1',kind:'fur',name:'新三花'},s);assert.deepEqual(calls[1].data.atlasAdmin,{action:'categoryRename',id:'fur-1',kind:'fur',name:'新三花',expectedActor:actor,revision:1})
})
test('分类改名结果由云返回、保持猫咪分类关联；普通微信只读无写调用',async()=>{
 const [m]=modules();let current=structuredClone(base),writes=0;const c=m.makeClient(()=>mock(async e=>{const b=e.data.atlasAdmin;if(b.action!=='view'){writes++;current.categories.fur[0].name=b.name;current.revision++}return {result:structuredClone(current)}}))
 const p=fixture(c);await p.onShow();assert.equal(p.data.canEdit,true)
 p.openCategory({currentTarget:{dataset:{kind:'fur',id:'fur-1'}}});p.categoryInput({detail:{value:'校园三花'}});await p.saveCategory();assert.equal(p.data.furName,'校园三花');assert.equal(writes,1)
 current.actor=other;current.isAdmin=false;await p.onShow();assert.equal(p.data.furName,'校园三花');assert.equal(p.data.canEdit,false);p.startEdit();await p.saveCat();assert.equal(writes,1);assert.equal(p.data.editing,false)
})
test('页面刷新绑定当前微信与版本；普通微信不能继承管理员草稿',async()=>{
 const [m]=modules();let current=structuredClone(base);const c=m.makeClient(()=>mock(async()=>({result:structuredClone(current)})));const p=fixture(c);await p.onShow();p.startEdit();p.catNameInput({detail:{value:'前一个账号的草稿'}});assert.equal(p.data.editing,true)
 p.onHide();current={...current,actor:other,isAdmin:false};await p.onShow();assert.equal(p.data.canEdit,false);assert.equal(p.data.editing,false);assert.notEqual(p.data.draftName,'前一个账号的草稿')
})
test('只有点保存才发送裁剪结果，返回512像素JPEG；无选图不传avatarData',async()=>{
 const [,m]=modules(),calls=[],jpeg='/9j/2Q==',c={active:()=>true,view:async()=>structuredClone(base),write:async(action,fields,s)=>{calls.push({action,fields,s});return {...base,revision:2}},readAvatar:async()=>jpeg,close(){}}
 let nav;const page=m.makePage(c,()=>({navigateTo:e=>{nav=e;e.success({eventChannel:{emit(){}}})}}));page.data=structuredClone(page.data);page.setData=o=>Object.assign(page.data,o);page.onLoad();await page.onShow();page.startEdit();page.sampleCrop();assert.equal(nav.url,'/pages/avatarCrop/avatarCrop');nav.events.avatarCropped({path:'wxfile://tmp/mock.jpg',width:512,height:512});assert.equal(calls.length,0);await page.saveCat();assert.equal(calls[0].fields.avatarData,jpeg);assert.equal(calls[0].fields.id,'trial-cat-1');page.startEdit();await page.saveCat();assert.ok(!Object.hasOwn(calls[1].fields,'avatarData'))
})
test('新头像读取失败后刷新，不能重用旧头像；晚返回的旧头像副本要丢弃',async()=>{
 const [,m]=modules(),old='/9j/YQ==',next='/9j/Yg==',third='/9j/Yw==';let current={...base,cat:{...base.cat,avatarData:old}},fails=1,slowResolve,slow=false,forgot=[]
 const c={view:async()=>structuredClone(current),showAvatar:async b=>{if(b===next&&fails-->0)throw Error('暂时写入失败');if(slow&&b===old)return new Promise(r=>{slowResolve=r});return 'file-'+b},forget:f=>forgot.push(f)}
 const p=fixture(c);await p.onShow();assert.equal(p.data.avatarSrc,'file-'+old)
 current={...current,revision:2,cat:{...current.cat,avatarData:next}};await p.refresh();assert.match(p.data.avatarError,/刷新/);await p.refresh();assert.equal(p.data.avatarSrc,'file-'+next);assert.equal(p.data.avatarError,'')
 current.cat.avatarData=old;current.revision++;slow=true;const pending=p.refresh();await new Promise(r=>setImmediate(r));current.cat.avatarData=third;current.revision++;await p.refresh();slowResolve('late-file-old');await pending;assert.equal(p.data.avatarSrc,'file-'+third);assert.ok(forgot.includes('late-file-old'))
})
test('系统相册回到图鉴后，先核验当前账号再接着裁；切换账号直接丢弃选图',async()=>{
 const [,m]=modules();let current=structuredClone(base),chooser,nav=[],delay=null;const cli={view:()=>delay||Promise.resolve(structuredClone(current))}
 const wx={chooseMedia:cfg=>{chooser=cfg},navigateTo:cfg=>{nav.push(cfg.url);cfg.success({eventChannel:{emit(){}}})}}
 const p=m.makePage(cli,()=>wx);p.data=structuredClone(p.data);p.setData=s=>Object.assign(p.data,s);p.onLoad();await p.onShow()
 p.startEdit();p.selectCrop();p.onHide();chooser.success({tempFiles:[{tempFilePath:'wxfile://tmp/first'}]});await p.onShow();assert.equal(nav.length,1);p.cancel()
 p.startEdit();p.selectCrop();p.onHide();let finish;delay=new Promise(r=>{finish=r});const reload=p.onShow();chooser.success({tempFiles:[{tempFilePath:'wxfile://tmp/second'}]});current={...current,isAdmin:false,actor:other};finish(current);await reload;assert.equal(nav.length,1);assert.equal(p.data.editing,false)
})
test('跨层：测试管理员改分类并保存头像，另一微信刷新能看到同一像素内容且写操作被云拒绝',async()=>{
 const [ui]=modules(),lib=require('../cloudfunctions/catAtlasAdminTrial/service'),{unpack}=require('../cloudfunctions/catAtlasAdminTrial/transport'),jpeg=require('../cloudfunctions/catAtlasAdminTrial/vendor/jpeg-js')
 const admin={APPID:lib.APP,ENV:lib.ENV,OPENID:'imaginary-admin-for-transport'},reader={...admin,OPENID:'imaginary-reader-for-transport'}
 const cfg={runtime:lib.ENV,admins:[lib.tag(admin)]};let current=lib.fresh()
 const store={read:async()=>structuredClone(current),change:async change=>{const snapshot=structuredClone(current),ret=change(snapshot);if(ret.ok)current=snapshot;return ret}}
 const call=(ctx)=>async opts=>({result:await lib.run(unpack(opts.data),ctx,cfg,store)})
 const pixels=Buffer.alloc(512*512*4);for(let i=0;i<pixels.length;i+=4){pixels[i]=180;pixels[i+1]=32;pixels[i+2]=40;pixels[i+3]=255}
 const img=Buffer.from(jpeg.encode({width:512,height:512,data:pixels},85).data).toString('base64')
 const getW=ctx=>()=>({...mock(call(ctx)),env:{USER_DATA_PATH:'wxfile://usr'},getImageInfo:e=>e.success({width:512,height:512,type:'jpg'}),getFileSystemManager:()=>({stat:e=>e.success({stats:{size:Buffer.from(img,'base64').length}}),readFile:e=>e.success({data:img}),writeFile:e=>e.success({}),unlink(){}})})
 const ad=fixture(ui.makeClient(getW(admin))),rd=fixture(ui.makeClient(getW(reader)));await ad.onShow();await rd.onShow()
 assert.equal(ad.data.canEdit,true);assert.equal(rd.data.canEdit,false)
 ad.openCategory({currentTarget:{dataset:{kind:'fur',id:'fur-calico'}}});ad.categoryInput({detail:{value:'新三花'}});await ad.saveCategory();ad.startEdit();ad._draft.photo='wxfile://tmp/test-crop.jpg';await ad.saveCat();await rd.refresh()
 assert.equal(rd.data.furName,'新三花');assert.equal(rd.data.canEdit,false);assert.match(rd.data.avatarSrc,/atlas_sandbox_avatar/);const decoded=jpeg.decode(Buffer.from(rd._snap.cat.avatarData,'base64'));assert.equal(decoded.width,512);assert.ok(decoded.data[0]>175&&decoded.data[1]<37)
 const denied=await lib.run({action:'saveCat',expectedActor:rd._snap.actor,revision:rd._snap.revision,id:'trial-cat-1',name:'冒名改写'},reader,cfg,store);assert.equal(denied.code,'FORBIDDEN');assert.equal(current.cat.name,'测试猫·等放饭')
})
