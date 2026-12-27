'use strict'
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const {makeClient}=require('../图鉴/utils/communityClient'),{makeMine}=require('../图鉴/pages/mine/model')
const A='a'.repeat(32),B='b'.repeat(32),turn=()=>new Promise(r=>setImmediate(r))
function rig(initial='MM-0101'){
 const f={actor:A,displayName:initial,calls:[],rename:null},w={getAccountInfoSync:()=>({miniProgram:{appId:'touristappid',envVersion:'develop'}}),getDeviceInfo:()=>({platform:'devtools'}),
 cloud:{init:()=>{},callFunction:async req=>{const d=req.data.atlasNote;f.calls.push(d);let result
 if(d.action==='login'){result={ok:true,member:true,canModerate:f.actor===A,enrollmentCode:f.actor,displayName:f.displayName};if(f.delayLogin)await f.delayLogin()}
 else if(d.expectedActor!==f.actor)result={ok:false,code:'ACCOUNT_CHANGED'}
 else if(d.action==='mine')result={ok:true,items:[],hasMore:false}
 else if(d.action==='rename')result=f.rename?await f.rename(d):{ok:true,displayName:f.displayName=d.displayName.trim()}
 else throw Error('unexpected action');return {result}}}}
 f.api=makeClient(()=>w)
 f.page=Object.assign(makeMine(f.api,{}),{setData(x){Object.assign(this.data,x)}})
 f.start=async()=>{f.page.onLoad();await f.page.onShow();await f.page.wechatLogin()}
 return f
}
const ev=value=>({detail:{value}})
test('mine displays a public alias only; save updates this session and preserves its permissions, cancel makes no write',async()=>{
 const f=rig(),p=f.page;await f.start();const account=f.api.session()
 assert.equal(p.data.user.displayName,'MM-0101');assert.equal(JSON.stringify(p.data).includes(A),false)
 p.editName();p.inputName(ev('临时'));p.cancelName();assert.equal(p.data.nameDraft,'');assert.equal(f.calls.some(d=>d.action==='rename'),false)
 p.editName();p.inputName(ev(' 猫爪饼干 '));await p.saveName();assert.equal(p.data.user.displayName,'猫爪饼干');assert.equal(p.data.editingName,false)
 assert.deepEqual(f.calls.at(-1),{action:'rename',displayName:'猫爪饼干',expectedActor:A})
 assert.equal(f.api.session().user.displayName,'猫爪饼干');assert.equal(f.api.session().token,account.token);assert.equal(f.api.session().user.role,'moderator')
 p.onHide();await p.onShow();assert.equal(p.data.user.displayName,'猫爪饼干')
})
test('duplicate name error leaves draft retryable; double tap sends one request; late response cannot mutate a switched account',async()=>{
 const f=rig(),p=f.page;await f.start();p.editName();p.inputName(ev('招财猫'))
 f.rename=async()=>({ok:false,code:'NAME_TAKEN',message:'这个署名已有人使用。'});await p.saveName()
 assert.equal(p.data.nameDraft,'招财猫');assert.match(p.data.nameError,/已有人/);assert.equal(p.data.busy,false)
 let finish;f.rename=()=>new Promise(r=>finish=r);p.inputName(ev('猫猫邻居'));const job=p.saveName();await p.saveName()
 while(!finish)await turn();assert.equal(f.calls.filter(d=>d.action==='rename').length,2)
 p.onHide();await f.api.logout();f.actor=B;f.displayName='MM-0202';await p.onShow();await p.wechatLogin()
 finish({ok:true,displayName:'猫猫邻居'});await job;assert.equal(p.data.user.displayName,'MM-0202');assert.equal(p.data.nameDraft,'');assert.equal(f.api.session().user.displayName,'MM-0202')
})
test('legacy endpoint still logs in; no invented identities or rename control without a cloud-assigned alias',async()=>{
 const f=rig();f.displayName=undefined;await f.start();assert.ok(f.page.data.user);assert.ok(!f.page.data.user.displayName)
 assert.ok(!JSON.stringify(f.page.data).includes(A));f.page.editName();assert.equal(f.page.data.editingName,false)
 const t=fs.readFileSync(path.join(__dirname,'../图鉴/pages/mine/mine.wxml'),'utf8')
 for(const token of ['user.displayName','row.authorName','editName','saveName','cancelName','inputName'])assert.ok(t.includes(token),token)
})
test('older restore reply cannot revert an already acknowledged rename on the same account',async()=>{
 const f=rig();await f.start();let resolve
 f.delayLogin=()=>new Promise(r=>resolve=r);const older=f.api.restore()
 while(!resolve)await turn()
 const originalToken=f.api.session().token;await f.api.rename('猫猫来信');resolve()
 assert.equal((await older).user.displayName,'猫猫来信');assert.equal(f.api.session().token,originalToken)
})
