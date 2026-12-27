const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs')
const {makeClient}=require('../图鉴/utils/communityClient')
const {makeMine}=require('../图鉴/pages/mine/model')
const A='1234567890abcdef'.repeat(2), B='fedcba9876543210'.repeat(2),I='1'.repeat(32),J='/9j/2Q=='
function fx({platform='devtools',version='develop',appid='touristappid'}={}){
 const calls=[],envs=[],deleted=[],written=[],team={member:true,canModerate:true,enrollmentCode:A}
 const w={env:{USER_DATA_PATH:'wxfile://usr'},getAccountInfoSync:()=>({miniProgram:{appId:appid,envVersion:version}}),getDeviceInfo:()=>({platform}),cloud:{init:r=>envs.push(r.env),async callFunction(r){assert.deepEqual(Object.keys(r.data),['atlasNote']);r={...r,data:r.data.atlasNote};calls.push(r); if(r.data.action==='login')return {result:{ok:true,...team}}
 if(r.data.expectedActor && r.data.expectedActor!==team.enrollmentCode)return {result:{ok:false,code:'ACCOUNT_CHANGED'}}
 if(r.data.action==='upload')return {result:{ok:true,id:I}};if(r.data.action==='image')return {result:{ok:true,data:J}};return {result:{ok:true,items:[],summary:{average:null,count:0}}}}},
 getImageInfo:o=>o.success({width:200,height:120,type:'jpeg'}),compressImage:o=>o.success({tempFilePath:'wxfile://tmp/new.jpg'}),
 getFileSystemManager:()=>({stat:o=>o.success({stats:{size:4}}),readFile:o=>o.success({data:J}),writeFile:o=>{written.push(o);o.success({})},unlink:o=>{deleted.push(o.filePath);if(o.success)o.success({})},readdirSync:()=>[]}),
 switchTab:o=>calls.push(o.url),navigateTo:o=>calls.push(o.url)};return {api:makeClient(()=>w,{}),calls,team,envs,w,deleted,written}
}
test('only original AppID and verified developer previews; never calls remote otherwise',async()=>{for(const args of [{version:'unknown'},{version:'trial'},{version:'release'},{appid:'other'}]){const f=fx(args);assert.equal(f.api.active(),false);await assert.rejects(()=>f.api.login());assert.equal(f.calls.length,0)}})
test('explicit WeChat identity, no profile/password/local bearer; fixed function/environment; public read and own requests',async()=>{
 const f=fx();assert.equal(await f.api.restore(),null);await f.api.list('cat-real',20);assert.deepEqual(f.calls[0].data,{action:'list',catId:'cat-real',offset:20})
 const s=await f.api.login();assert.equal(s.user.role,'moderator');await f.api.mine();assert.deepEqual(f.calls.at(-1).data,{action:'mine',offset:0,expectedActor:A})
 assert.deepEqual(f.envs,['cloud1-d3gy3jpx2a51608c2']);for(const c of f.calls){assert.equal(c.name,'catAtlasNotesTrial');assert.equal(c.config.env,f.envs[0])}
 await f.api.logout();assert.equal(f.api.session(),null);await assert.rejects(()=>f.api.submit({}));assert.equal(await f.api.restore(),null)
})
test('legacy denial never displays an internal identity or enrolls a user on the client',async()=>{const f=fx();f.team.canModerate=false;f.team.member=false;await assert.rejects(()=>f.api.login(),e=>e.code==='UNAVAILABLE'&&!Object.hasOwn(e,'enrollmentCode')&&!e.message.includes(A));assert.equal(f.api.session(),null);await assert.rejects(()=>f.api.queue());assert.equal(f.calls.length,1)})
test('changed WeChat account never silently adopts previous draft; server refuses previous actor before write',async()=>{const f=fx();await f.api.login();f.team.enrollmentCode=B;await assert.rejects(()=>f.api.submit({catId:'cx',comment:'old'}),e=>e.code==='ACCOUNT_CHANGED');assert.equal(f.api.session(),null);const s=await f.api.login();assert.equal(s.user.username,B)})
test('logout invalidates delayed responses including login',async()=>{const f=fx();let finish;f.w.cloud.callFunction=()=>new Promise(r=>finish=r);const p=f.api.login();while(!finish)await new Promise(r=>setImmediate(r));await f.api.logout();finish({result:{ok:true,member:true,canModerate:false,enrollmentCode:A}});await assert.rejects(()=>p);assert.equal(f.api.session(),null)})
test('actual payload is bounded JPEG, stable upload id if reply is lost, image has private path and is cleaned',async()=>{const f=fx();await f.api.login();let drop=true;const old=f.w.cloud.callFunction;f.w.cloud.callFunction=async o=>{const r=await old(o);if(drop && o.data.atlasNote.action==='upload'){drop=false;throw Error('timeout')}return r}
 await assert.rejects(()=>f.api.upload('wxfile://tmp/original'));assert.equal(await f.api.upload('wxfile://tmp/original'),I);const up=f.calls.filter(x=>x.data.action==='upload')
 assert.equal(up.length,2);assert.equal(up[0].data.requestId,up[1].data.requestId);assert.equal(up[1].data.data,J);assert.equal(up[1].data.expectedActor,A)
 await assert.rejects(()=>f.api.image('../trick'));const fp=await f.api.image(I);assert.ok(fp.startsWith('wxfile://usr/'));assert.equal(f.written[0].encoding,'base64');assert.equal(f.written[0].data,J);await f.api.logout();assert.ok(f.deleted.includes(fp))
})
test('mine uses one WeChat control and redirects to exact cat; no other accounts or composer',async()=>{const f=fx();f.api.goLogin('id&3');const p=makeMine(f.api,{});p.setData=function(v){Object.assign(this.data,v)};p.onLoad();await p.onShow();assert.equal(p.data.user,null);await p.wechatLogin();assert.ok(f.calls.includes('/pages/catDetail/catDetail?_id=id%263&tab=comments'))
 const template=fs.readFileSync(path.join(__dirname,'../图鉴/pages/mine/mine.wxml'),'utf8');assert.doesNotMatch(template,/本机账号|密码|注册并登录|sendLocal|textarea|enrollmentCode|测试名单|登记码|检查资格/);assert.match(template,/微信登录/);p.onHide();assert.deepEqual(p.data.rows,[]);assert.equal(p.data.user,null)
})
