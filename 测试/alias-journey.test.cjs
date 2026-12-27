'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const lib=require('../cloudfunctions/catAtlasNotesTrial/service'),{unpack}=require('../cloudfunctions/catAtlasNotesTrial/transport')
const {makeClient}=require('../图鉴/utils/communityClient')
const {makeMine}=require('../图鉴/pages/mine/model'),{makeReview}=require('../图鉴/pages/communityReview/model')
const {build}=require('../图鉴/components/cat-community/definition')
test('跨层联测：页面改名，微信账号不变，审核员见到的是提交时署名，读者只看到通过的记录',async()=>{
 const contexts=['member-a','member-b','moderator'].map(key=>({APPID:lib.APP,OPENID:'local-journey-'+key,ENV:lib.ENV}))
 const cfg={members:contexts.slice(0,2).map(lib.enroll),moderators:[lib.enroll(contexts[2])],runtime:lib.ENV}
 let saved=lib.fresh();const store={read:async()=>structuredClone(saved),change:async f=>{const s=structuredClone(saved),op=f(s);if(op.reply.ok&&op.write)saved=s;return op.reply}}
 const [a,b,m]=contexts.map(ctx=>makeClient(()=>({getDeviceInfo:()=>({platform:'devtools'}),getAccountInfoSync:()=>({miniProgram:{appId:lib.APP,envVersion:'develop'}}),getFileSystemManager:()=>({readdirSync:()=>[]}),cloud:{init(){},callFunction:async e=>({result:await lib.run(unpack({...e.data,userInfo:{}}),ctx,cfg,store)})}})))
 const view=def=>({...def.methods||def,data:structuredClone(def.data),setData(p){Object.assign(this.data,p)}})
 const me=view(makeMine(a,{}));me.onLoad();await me.onShow();await me.wechatLogin()
 const initial=me.data.user.displayName;assert.match(initial,/^MM-\d{4}$/)
 const setName=async name=>{me.editName();me.inputName({detail:{value:name}});await me.saveName();assert.equal(me.data.user.displayName,name)}
 async function submit(name,stars,requestId){return a.submit({catId:'cat-x',catName:'测试猫',comment:name,stars,images:[],requestId})}
 const first=await submit('树下遇到了它',4,'initial')
 await setName('猫爪饼干');await b.login();assert.notEqual(b.session().user.displayName,initial)
 await assert.rejects(b.rename('猫爪饼干'),e=>e.code==='NAME_TAKEN')
 assert.equal((await submit('树下遇到了它',4,'initial')).id,first.id)
 await submit('今天它在晒太阳',5,'after-rename')
 await m.login();const review=view(makeReview(m,{}));review.onLoad();await review.onShow()
 assert.deepEqual(review.data.rows.map(r=>r.authorName),['猫爪饼干',initial])
 const d=build(b),wall=view(d);Object.assign(wall.data,{enabled:true});Object.assign(wall,{_alive:true,_rev:1,_read:0,_cat:'cat-x'})
 await wall.fetchList(false);assert.deepEqual(wall.data.items,[])
 await m.moderate({id:first.id,decision:'approve',verifiedCatName:'测试猫'})
 await wall.fetchList(false);assert.deepEqual(wall.data.items.map(r=>r.user),[initial]);assert.equal(wall.data.average,'4.0')
 await me.reload();assert.deepEqual(me.data.rows.map(r=>[r.authorName,r.statusText]),[['猫爪饼干','待审核'],[initial,'已通过']])
})
