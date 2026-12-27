'use strict'
const test=require('node:test'),a=require('node:assert/strict')
const fn=require('../阿里云测试/uibe-care-preview/index'),client=require('../图鉴/utils/campusContent')
const url='https://example-space.cdn.bspapp.com/public/photo.jpg'
function rig(){let state=null,admin=false,anon=false,writes=0
return {isAdmin:v=>admin=v,anon:v=>anon=v,writes:()=>writes,run:async args=>fn({args,mpserverless:{user:{getInfo:async()=>({success:true,result:{user:{userId:'abc',authProvider:anon?'anonymous':'wechat_openapi'}}})},db:{collection:n=>({
find:async q=>({success:true,result:n==='UIBECATCarePreview'?(state?[structuredClone(state)]:[]):n==='UIBECATAdministrator'?(admin?[{userId:'abc'}]:[]):[{kind:'fur',items:[{key:'三花'}],retiredBuiltins:[]}]}),
insertOne:async x=>{if(state)throw Error('duplicate');state=structuredClone(x);writes++;return {success:true,result:{insertedId:x._id}}},
updateOne:async(q,u)=>{if(state&&q._id===state._id&&q.revision===state.revision){Object.assign(state,u.$set);writes++;return {success:true,result:{matchedCount:1}}}return {success:true,result:{matchedCount:0}}}
})}}})}}
test('救助、文字、二维码与海报独立；管理员方可写；常规访问绝不写',async()=>{const x=rig(),orig=await x.run({action:'read'});a.equal(orig.settings.posterEnabled,false);a.equal(x.writes(),0)
const settings={action:'settings',revision:0,patch:{posterImage:url,donationImage:url,donationText:'自愿支持'}};
a.equal((await x.run({...settings,isAdmin:true})).ok,false);a.equal((await x.run(settings)).ok,false);x.isAdmin(true);x.anon(true);a.equal((await x.run(settings)).ok,false);x.anon(false);
a.equal((await x.run({...settings,patch:{posterEnabled:true}})).ok,false);a.equal((await x.run({...settings,patch:{donationImage:'https://evil.example/a.png'}})).ok,false)
let v=await x.run(settings);a.ok(v.ok);a.equal(v.settings.posterEnabled,false);a.equal((await x.run(settings)).code,'CONFLICT')
v=await x.run({action:'settings',revision:v.revision,patch:{posterEnabled:true}});a.equal(v.settings.posterEnabled,true)
v=await x.run({action:'record',revision:v.revision,record:{date:'2026-11-13',title:'校园救助记录',body:'已经记录本次救助。',catId:'',catName:''}});a.ok(v.records[0].id)
v=await x.run({action:'record',revision:v.revision,record:{...v.records[0],title:'复查记录'}});a.equal(v.records.length,1);a.equal(v.records[0].title,'复查记录')
a.equal((await x.run({action:'icon',revision:v.revision,key:'不存在',image:url})).ok,false);v=await x.run({action:'icon',revision:v.revision,key:'三花',image:url});a.deepEqual(v.icons,[{key:'三花',image:url}])
x.isAdmin(false);const pub=await x.run({action:'read'});a.deepEqual(pub.records,v.records);a.equal((await x.run({action:'settings',revision:v.revision,patch:{posterEnabled:false}})).ok,false);a.equal(x.writes(),5)
})
test('上传服务仅认可原图鉴专属HTTPS永久地址',()=>{a.equal(client.asset(url),url);for(const v of ['/tmp/qr','https://evil.example/qr.png',url+'?signature=stale',url.replace('https:','http:')])a.equal(client.asset(v),'')})
test('服务端不同 getInfo 信封/微信重试；拒绝 uid猜测、匿名、冲突、客户端伪造；诊断没有标识值',async()=>{
 const who='test-fixture-care-user',other='other-fixture-care-user'
 async function probe(a1,a2){let calls=0;const mpserverless={user:{getInfo:async o=>{calls++;if(o)a.deepEqual(o,{authProvider:'wechat_openapi'});return o?a2:a1}},db:{collection:()=>({find:async q=>({result:q.userId===who?[{userId:who}]:[]})})}}
 const ans=await fn({args:{action:'permission',userId:who,uid:who,authProvider:'wechat_openapi'},mpserverless})
 a.ok(!JSON.stringify(ans).includes(who)&&!JSON.stringify(ans).includes(other));return [ans,calls]}
 for(const v of [{userId:who},{result:{userId:who}},{user:{userId:who}},{result:{user:{userId:who}}}]){const [r,n]=await probe(v,null);a.equal(r.reason,'ADMIN');a.equal(n,1)}
 let [r,n]=await probe({result:{}},{result:{userId:who}});a.equal(r.reason,'ADMIN');a.equal(n,2)
 ;[r,n]=await probe({user:{uid:who}},{uid:who});a.equal(r.reason,'NO_IDENTITY');a.equal(n,2);a.ok(r.shape)
 ;[r,n]=await probe({result:{user:{userId:who},userId:other}},null);a.equal(r.reason,'AMBIGUOUS_IDENTITY');a.equal(n,1)
 ;[r,n]=await probe({result:{userId:who},authProvider:'anonymous'},null);a.equal(r.reason,'ANONYMOUS');a.equal(n,1)
})
test('原云函数 BSON ObjectID ctx 与名单形态：真实方法/字典可过，假身份和匿名不过，负版本只探权限不写',async()=>{
 const h='ab'.repeat(12);class ObjectId{constructor(v){this._bsontype='ObjectID';this.id=Buffer.from(v,'hex')}toHexString(){return this.id.toString('hex')}}
 async function run(me,stored,anon=false){let scans=0;const r=await fn({args:{action:'settings',revision:-1,patch:{title:'绝不写入'}},mpserverless:{user:{getInfo:async()=>({success:true,result:{user:{userId:me,authProvider:anon?'anonymous':'wechat_openapi'}}})},db:{collection:n=>({find:async q=>({success:true,result:n==='UIBECATAdministrator'&&++scans&&q.userId&&typeof q.userId.toHexString==='function'&&q.userId.toHexString()===(stored.toHexString?stored.toHexString():stored.$oid)?[{userId:stored}]:[]}),insertOne:()=>a.fail('negative revision wrote'),updateOne:()=>a.fail('negative revision wrote')})}}});return r.code}
 a.equal(await run(h,new ObjectId(h)),'CONFLICT');a.equal(await run(new ObjectId(h),{$oid:h}),'CONFLICT')
 a.equal(await run(h,new ObjectId('cd'.repeat(12))),'FORBIDDEN');a.equal(await run(h,new ObjectId(h),true),'FORBIDDEN')
 a.equal(await run({$ne:null,toHexString:()=>h},new ObjectId(h)),'FORBIDDEN')
})
test('公开读合并在途请求；选图预览零上传，图由永久地址及稳定键覆盖；原图保持可回退',async()=>{
 const settings={posterEnabled:false},res={success:true,result:{ok:true,revision:0,records:[],icons:[],settings}},app={mpServerless:{function:{invoke:()=>{calls++;return Promise.resolve(res)}}}};let calls=0
 global.getApp=()=>app;global.wx={chooseMedia:o=>o.success({tempFiles:[{tempFilePath:'wxfile://tmp/1.jpg',size:4096}]})}
 try{const v=await Promise.all([client.read(),client.read()]);a.equal(calls,1);a.equal(v[0].revision,0);a.equal(await client.chooseImage(),'wxfile://tmp/1.jpg')
  const original=[{key:'三花',label:'新名字',icon:'package.png'},{key:'其他',icon:'other.png'}],updated=client.applyIcons(original,[{key:'三花',image:url}]);a.equal(updated[0].icon,url);a.equal(updated[0].originalIcon,'package.png');a.equal(updated[1].icon,'other.png');a.equal(original[0].icon,'package.png')
 }finally{delete global.getApp;delete global.wx}
})
test('毛色换图从原名单核对，取消不上传；预览后独立确认，共享图与猫咪信息无关',async()=>{
 const app={globalData:{isAdministrator:true}},restore={},calls=[],states={revision:4,icons:[]},fnpath=require.resolve('../图鉴/pages/categories/categories.js')
 let def;global.getApp=()=>app;global.Page=v=>def=v
 for(const k of ['chooseImage','read','canManage','uploadImage','setIcon'])restore[k]=client[k]
 try{
  delete require.cache[fnpath];require(fnpath);const p=Object.assign({},def,{_seq:1,data:{...def.data,allowed:true,available:true,kind:'fur',items:[{key:'三花',icon:'local'}]},setData(d){Object.assign(this.data,d)}}),e={currentTarget:{dataset:{key:'三花'}}}
  client.chooseImage=async()=>'';client.read=async()=>states;client.uploadImage=async path=>{calls.push(['upload',path]);return url};client.setIcon=async(rev,key,image)=>{calls.push(['save',rev,key,image]);return {revision:5,icons:[{key,image}]}};client.canManage=async()=>true
  await p.pickIcon(e);a.equal(p.data.imageDraftPath,'');a.deepEqual(calls,[])
  client.chooseImage=async()=>{p.onHide();p.onShow();return 'wxfile://tmp/icon.jpg'};await p.pickIcon(e);a.equal(p.data.imageDraftKey,'三花');a.deepEqual(calls,[]);await p.saveIcon()
  a.deepEqual(calls,[['upload','wxfile://tmp/icon.jpg'],['save',4,'三花',url]]);a.equal(p.data.items[0].icon,url);a.equal(p.data.imageDraftPath,'')
  p.data.kind='status';await p.pickIcon(e);a.equal(calls.length,2)
 }finally{Object.assign(client,restore);delete global.Page;delete global.getApp;delete require.cache[fnpath]}
})
