'use strict'
const {test}=require('node:test'),a=require('node:assert/strict')
const {run,APP,ENV,fresh}=require('../cloudfunctions/catAtlasNotesTrial/service'),{unpack}=require('../cloudfunctions/catAtlasNotesTrial/transport')
const {makeClient}=require('../图鉴/utils/communityClient')
const ctx={APPID:APP,ENV,OPENID:'synthetic-public-reader'},cfg={runtime:ENV,moderators:['0'.repeat(32)]}
function rig(){
 const notes=[];let reads=0
 const add=(catId,owner,stars,status='approved')=>notes.push({catId,owner,stars,status,seq:notes.length+1,authorName:'不可暴露署名',comment:'不可暴露留言'})
 const store={read:async(...args)=>{reads++;return {...fresh(),notes}}}
 const batch=(ids,more={})=>run({action:'ratingSummaries',catIds:ids,...more},ctx,cfg,store)
 return {add,store,batch,reads:()=>reads}
}
test('评分批量读取一趟、只发汇总；与详情同口径，同人多次评分、无星、未审和退回分别处理',async()=>{
 const {add,store,batch,reads}=rig()
 add('a','u',1);add('a','v',4);add('a','u',5);add('a','u',null);add('a','u',1,'pending');add('a','w',1,'rejected')
 add('b','u',3);add('b','v',3);add('b','w',4);add('other','u',5);add('blank','u',null)
 const ids=['blank','a','b','missing','__proto__']
 const res=await batch(ids);a.equal(reads(),1);a.deepEqual(res,{ok:true,items:ids.map((catId,i)=>({catId,count:[0,2,3,0,0][i],average:[null,4.5,3.3,null,null][i]}))})
 for(const {catId,count,average} of res.items)a.deepEqual((await run({action:'list',catId},ctx,cfg,store)).summary,{count,average})
})
test('批量评分参数/身份/环境守卫先于数据库，恰好50个ID可一次获取；封包外不接收伪造批量字段',async()=>{
 const {batch,reads,store}=rig(),ids=Array.from({length:50},(_,i)=>'cat-'+i)
 for(const invalid of [null,[],['a','a'],[{}],[42],[' '],[' a'],['a'.repeat(193)],ids.concat('more')])a.equal((await batch(invalid)).code,'INVALID')
 a.equal((await batch(['a'],{expectedActor:'other'})).code,'ACCOUNT_CHANGED')
 a.equal((await run({action:'ratingSummaries',catIds:['a']},{...ctx,APPID:'other'},cfg,store)).code,'WECHAT_ONLY')
 a.equal((await run({action:'ratingSummaries',catIds:['a']},ctx,{...cfg,runtime:'production'},store)).code,'TEST_ENV_REQUIRED')
 a.equal(reads(),0);a.equal((await batch(ids)).items.length,50);a.equal(reads(),1)
 a.equal(unpack({atlasNote:{action:'ratingSummaries',catIds:['a']},catIds:['b']}),null)
})
test('客户端读取摘要不用留言登录，走原预览专用环境；不完整或损坏的数据不冒充暂无评分',async()=>{
 const calls=[];let version='develop',items=[{catId:'a',count:0,average:null},{catId:'b',count:1,average:5}]
 const w={getAccountInfoSync:()=>({miniProgram:{appId:APP,envVersion:version}}),cloud:{init(){},async callFunction(o){calls.push(o);return {result:{ok:true,items}}}}}
 const client=makeClient(()=>w,{});a.deepEqual(await client.ratingSummaries(['a','b']),{items})
 a.deepEqual(calls[0].data,{atlasNote:{action:'ratingSummaries',catIds:['a','b']}});a.deepEqual(calls[0].config,{env:ENV})
 for(const rows of [[{catId:'b',count:0,average:null}],[{catId:'a',count:1,average:null}],[],[{catId:'a',count:0,average:0}]]){
  items=rows;await a.rejects(()=>client.ratingSummaries(['a']),e=>e.code==='UNAVAILABLE')
 }
 version='trial';const before=calls.length;await a.rejects(()=>client.ratingSummaries(['cat']),e=>e.code==='DISABLED');a.equal(before,calls.length)
})
