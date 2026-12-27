'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {run,enroll,APP,ENV,fresh}=require('../cloudfunctions/catAtlasNotesTrial/service')
const jpeg=require('../cloudfunctions/catAtlasNotesTrial/vendor/jpeg-js')
const {makeClient}=require('../图鉴/utils/communityClient'),{build}=require('../图鉴/components/cat-community/definition'),{makeMine}=require('../图鉴/pages/mine/model')
const {unpack}=require('../cloudfunctions/catAtlasNotesTrial/transport');const src=Buffer.from(jpeg.encode({data:new Uint8Array([220,0,0,255]),width:1,height:1},76).data).toString('base64')
test('名单外同学只点微信登录便能给猫留言：配图、审核与打分；没有审核及管理入口',async()=>{
 const ctx1={OPENID:'mock-student',APPID:APP,ENV},ctx2={OPENID:'mock-moderator',APPID:APP,ENV},config={runtime:ENV,members:[],moderators:[enroll(ctx2)]}
 let state=fresh();const blobs=new Map(),store={read:async()=>structuredClone(state),blob:async k=>blobs.get(k),change:async fn=>{const next=structuredClone(state),op=fn(next);if(op.write){state=next;if(op.put)blobs.set(op.put.id,op.put.data);if(op.rm)blobs.delete(op.rm)}return op.reply}}
 function platform(ctx){
   const traces=[],files=new Map(),w={getDeviceInfo:()=>({platform:'devtools'}),getAccountInfoSync:()=>({miniProgram:{appId:APP,envVersion:'develop'}}),env:{USER_DATA_PATH:'/mock'},cloud:{init:()=>{},callFunction:async ({data})=>({result:await run(unpack({...data,userInfo:{},tcbContext:{},extraPlatformMarker:'added'}),ctx,config,store)})},
     getImageInfo:o=>o.success({width:900,height:620,type:'png'}), getFileSystemManager:()=>({stat:o=>o.success({stats:{size:850}}),readFile:o=>o.success({data:'iVBORw0KGgo='}),writeFile:o=>{files.set(o.filePath,o.data);o.success({})},readdirSync:()=>[],unlink:()=>{}}),
     compressImage:o=>o.success({tempFilePath:'/temp/still-png'}),createOffscreenCanvas:()=>({createImage(){return {set src(x){queueMicrotask(()=>this.onload())}}},getContext:()=>({fillRect(){},drawImage(){}}),toDataURL:()=>('data:image/jpeg;base64,'+src)}),
     switchTab:o=>traces.push(o.url),navigateTo:o=>traces.push(o.url)
   };return {c:makeClient(()=>w),traces,files}
 }
 const {c:a,traces}=platform(ctx1),{c:b,files}=platform(ctx2)
 function view(d){const p=Object.assign({},d.methods||d,{data:structuredClone(d.data),setData(v){Object.assign(this.data,v)}});return p}
 const def=build(a),page=view(def);Object.assign(page.data,{catId:'real-cat-id',catName:'等放饭'});def.lifetimes.attached.call(page)
 const pause=()=>new Promise(r=>setImmediate(r));await pause();page.openWriter();assert.equal(traces[0],'/pages/mine/mine')
 const mine=view(makeMine(a,{}));mine.onLoad();await mine.onShow();await mine.wechatLogin();assert.ok(mine.data.user);assert.equal(mine.data.canReview,false);assert.equal(mine.data.canManageReviewers,false);assert.ok(!Object.hasOwn(mine.data,'enrollmentCode'));assert.match(traces[1],/real-cat-id&tab=comments/)
 page.openWriter();page.typeComment({detail:{value:'晚上遇到了它。'}});page.pickStar({currentTarget:{dataset:{value:'4'}}});await page.addPaths(['/tmp/photo.png']);assert.equal(page.data.images[0].state,'ready');const first=page.data.images[0].id;await page.send();assert.match(page.data.notice,/提交审核/)
 await b.login();const pending=(await b.queue()).items[0];assert.deepEqual((await b.list('real-cat-id')).items,[]);assert.ok(files.get(await b.image(first)).startsWith('/9j/'))
 await b.moderate({id:pending.id,decision:'approve',verifiedCatName:'等放饭'});assert.deepEqual((await a.list('real-cat-id')).summary,{count:1,average:4})
 page.openWriter();page.typeComment({detail:{value:'又见到啦。'}});page.pickStar({currentTarget:{dataset:{value:'5'}}});await page.addPaths(['/tmp/photo.png']);assert.notEqual(page.data.images[0].id,first);await page.send()
 await b.moderate({id:(await b.queue()).items[0].id,decision:'approve',verifiedCatName:'等放饭'});assert.deepEqual((await a.list('real-cat-id')).summary,{count:1,average:5});assert.equal((await a.mine()).items.length,2)
})
