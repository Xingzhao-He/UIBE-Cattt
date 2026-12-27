'use strict'
const test=require('node:test'),a=require('node:assert/strict'),{makeClient}=require('../图鉴/utils/communityClient')
const {APP,actor,settings,makeService}=require('../cloudfunctions/catAtlasNotes/production'),{unpack}=require('../cloudfunctions/catAtlasNotes/transport')
const {memory}=require('../上线工具/留言/memory'),{initial}=require('../cloudfunctions/catAtlasNotes/bootstrap')
const jpeg=require('../cloudfunctions/catAtlasNotes/vendor/jpeg-js').encode({width:2,height:2,data:Buffer.alloc(16,160)},85).data.toString('base64')
for(const channel of ['trial','release'])test(channel+' 实装闭环：微信写带图五星、幂等、跨用户私图、审核员撤权、公开评分、作者删除',async()=>{
 const cfg={trial:'cloud1-d3gy3jpx2a51608c2',release:'independent-live-a1b2'},env=cfg[channel]
 const db=memory(),ctx=u=>({APPID:APP,OPENID:'local-'+u,ENV:env}),seed=actor(ctx('boss')),vars={MM_NOTES_ENV:env,MM_NOTES_CHANNEL:channel,TCB_ENV:env,MM_NOTES_OWNER_SEED:seed}
 const boot=initial(seed,env,channel,{owner:seed,grants:[],invites:[]});boot.forEach(x=>db.seed(x));const run=makeService(db)
 function client(u){const w={getAccountInfoSync:()=>({miniProgram:{appId:APP,envVersion:channel}}),env:{USER_DATA_PATH:'/wx-test'},getStorageSync(){},setStorageSync(){},removeStorageSync(){},getImageInfo:o=>o.success({width:2,height:2,type:'jpeg'}),getFileSystemManager:()=>({readdirSync:()=>[],stat:o=>o.success({stats:{size:600}}),readFile:o=>o.success({data:jpeg}),writeFile:o=>o.success({}),unlink:o=>o.success&&o.success({})}),cloud:{init:({env:e})=>a.equal(e,env),callFunction:async q=>{a.equal(q.name,'catAtlasNotes');a.equal(q.config.env,env);const {atlasChannel,...wrapped}=q.data;a.equal(atlasChannel,channel);const trusted=ctx(u);return {result:await run(unpack(wrapped),trusted,settings(trusted,vars))}}}};return makeClient(()=>w,cfg)}
 const [boss,reviewer,student,other,reader]=['boss','review','student','other','reader'].map(client)
 for(const c of [boss,reviewer,student,other])await c.login()
 const form=(id,msg,images=[])=>({catId:'cat1',catName:'花花',requestId:id,comment:msg,stars:5,images})
 const app=async id=>boss.moderate({id,decision:'approve',verifiedCatName:'花花'})
 const historic=await reviewer.submit(form('welcome','今日见过花花'));await app(historic.id)
 await boss.reviewerPromote({noteId:historic.id});const grant=(await boss.reviewerList()).reviewers[0].id;await reviewer.restore();a.equal(reviewer.session().user.role,'moderator')
 const pid=await student.upload('wxfile://tmp/cat.jpg'),note=form('same-id','今天又遇到它！',[pid]),[n1,n2]=await Promise.all([student.submit(note),student.submit(note)])
 a.equal(n1.id,n2.id);await a.rejects(()=>student.submit({...note,comment:'重用编号改内容'}),{code:'REQUEST_CONFLICT'});a.equal((await student.mine()).items.length,1)
 a.ok(!(await reader.list('cat1')).items.some(x=>x.id===n1.id));a.equal((await student.mine()).items[0].status,'pending');await a.rejects(()=>other.image(pid));await a.rejects(()=>other.deleteOwn(n1.id));await a.rejects(()=>other.queue(),{code:'FORBIDDEN'});await a.rejects(()=>reader.image(pid));a.ok(await reviewer.image(pid));a.ok((await reviewer.queue()).items.some(x=>x.id===n1.id))
 await boss.reviewerRemove({id:grant});await a.rejects(()=>reviewer.image(pid));await a.rejects(()=>reviewer.queue(),{code:'FORBIDDEN'});await a.rejects(()=>reviewer.moderate({id:n1.id,decision:'approve',verifiedCatName:'花花'}),{code:'FORBIDDEN'})
 await app(n1.id);a.ok(await reader.image(pid));a.ok((await reader.list('cat1')).items.some(x=>x.id===n1.id&&x.status==='approved'));a.deepEqual((await reader.ratingSummaries(['cat1'])).items,[{catId:'cat1',count:2,average:5}])
 await student.deleteOwn(n1.id,[pid]);await a.rejects(()=>reader.image(pid));a.deepEqual((await reader.ratingSummaries(['cat1'])).items,[{catId:'cat1',count:1,average:5}])
})
