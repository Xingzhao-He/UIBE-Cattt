'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {createPage}=require('../图鉴/utils/catForm'), http=require('../图鉴/utils/uploadHttp')
const tick=()=>new Promise(r=>setImmediate(r))
function rig(reply){
 const paths=[],app={globalData:{isAdministrator:true},mpServerless:{file:{uploadFile:async({filePath})=>{paths.push(filePath);return reply(filePath)}}}}
 global.getApp=()=>app;global.wx={showToast(){}}
 const d=createPage(true),p={...d,data:{...structuredClone(d.data),loaded:true},_isNew:true,setData(obj){for(const [key,val] of Object.entries(obj)){const a=key.split('.');let s=this.data;for(const k of a.slice(0,-1))s=s[k];s[a.at(-1)]=val}}}
 return {p,paths}
}
function bridge(r){
 const native=o=>{o.success(r);o.complete(r)},client={wrap:()=>null};http.install(client,{},native);return client.wrap(native)({})
}
test('档案权限复核、HTTP 403/413/503、未核实回执、读回失败分别提示，不复制原始报错',async()=>{
 const pairs=[
 [Object.assign(Error('DO_NOT_LEAK'),{code:'ATLAS_ADMIN_REQUIRED'}),/图鉴.*权限/],
 [Object.assign(Error('DO_NOT_LEAK'),{code:'UPLOAD_HTTP',statusCode:403}),/403.*拒绝/],
 [Object.assign(Error('DO_NOT_LEAK'),{code:'UPLOAD_HTTP',statusCode:413}),/413.*过大/],
 [Object.assign(Error('DO_NOT_LEAK'),{code:'UPLOAD_HTTP',statusCode:503}),/503/],
 [Object.assign(Error('DO_NOT_LEAK'),{code:'InterfaceError'}),/凭证|云服务/],
 [{},/地址|回执/], [{fileUrl:'http://DO_NOT_LEAK.test/x.jpg'},/地址|回执/]
 ]
 for(const [err,pattern] of pairs){
  const {p}=rig(async()=>{if(err instanceof Error)throw err;return err})
  await p.uploadFileToCloud('wxfile://tmp/a.jpg');assert.match(p.data.uploadErrorText,pattern);assert.doesNotMatch(p.data.uploadErrorText,/DO_NOT_LEAK/);assert.deepEqual(p.data.cat.photos,[])
 }
})
test('OSS 到期和文件过大只采信标准错误代码，不泄露 XML 和链接',async()=>{
 for(const [xml,rx] of [['ExpiredToken',/过期/],['EntityTooLarge',/过大/],['UnknownSecretText',/403.*拒绝/]]){
  const {p}=rig(async()=>bridge({statusCode:403,data:'<Error><Code>'+xml+'</Code><Message>DO_NOT_LEAK</Message></Error>'}))
  await p.uploadFileToCloud('wxfile://tmp/a.jpg');assert.match(p.data.uploadErrorText,rx);assert.doesNotMatch(p.data.uploadErrorText,/DO_NOT_LEAK|UnknownSecretText/)
 }
})
test('HEIC 在本机尝试转成可上传图片，普通 JPG 不额外压缩；读回失败仅重试读回',async()=>{
 for(const ext of ['heic','jpg']){
  let compress=0,fail=true;const {p,paths}=rig(()=>({fileUrl:'https://cat.test/ok.jpg'})),src='wxfile://tmp/a.'+ext,converted='wxfile://tmp/compatible.jpg'
  global.wx.compressImage=o=>{compress++;o.success({tempFilePath:converted})};global.wx.getImageInfo=o=>o.success({type:'jpeg'})
  const read=()=>{const id=p.data.uploadProbes[0].id;const e={currentTarget:{dataset:{probe:id}},detail:{width:64,height:64}};fail?p.onUploadProbeError(e):p.onUploadProbeLoad(e)}
  const job=p.uploadFileToCloud(src);await tick();read();await job;assert.match(p.data.uploadErrorText,/已上传.*(查看|显示|读取)/)
  fail=false;const again=p.retryFailedUploads();await tick();read();await again
  assert.deepEqual(paths,[ext==='jpg'?src:converted]);assert.equal(compress,ext==='jpg'?0:1);assert.equal(p.data.cat.photos.length,1)
 }
})
test('HEIC 转换失败或改后缀但仍是 HEIC 不上传，不改旧相册',async()=>{
 for(const type of ['fail','heic']){
  const {p,paths}=rig(()=>({}));wx.compressImage=o=>type==='fail'?o.fail({}):o.success({tempFilePath:'wxfile://tmp/a.jpg'});wx.getImageInfo=o=>o.success({type})
  await p.uploadFileToCloud('wxfile://tmp/a.heic');assert.deepEqual(paths,[]);assert.match(p.data.uploadErrorText,/JPG|JPEG/);assert.deepEqual(p.data.cat.photos,[])
 }
})
