'use strict'
const test=require('node:test'),a=require('node:assert/strict'),{normalizeOssUpload:clean}=require('../图鉴/utils/uploadEnvelope')
const base={name:'file',url:'https://example.invalid',formData:{key:'k',policy:'p',OSSAccessKeyId:'a',Signature:'s'}}
const types={pdf:'application/pdf',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',xls:'application/vnd.ms-excel',doc:'application/msword',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}
test('SDK 的五种文档使用微信 multipart boundary，文件 MIME 留在 OSS 表单，签名不变',()=>{
 for(const [ext,mime] of Object.entries(types)){
  const req={...base,filePath:'wxfile://usr/file.'+ext,header:{'Content-Type':mime,x:'ok'},formData:{...base.formData,'Content-Type':mime}}
  const out=clean(req);a.deepEqual(out.header,{x:'ok'});a.deepEqual(out.formData,req.formData);a.equal(req.header['Content-Type'],mime)
 }
})
test('不更改无签名、未知MIME、multipart 自带边界或不同 MIME 的请求',()=>{
 for(const [path,mime,withForm] of [['.pdf','application/zip',true],['.png','application/pdf',true],['.pdf','multipart/form-data; boundary=app',true],['.pdf','application/pdf',false]]){
  const input={...base,filePath:'http://tmp/a'+path,header:{'Content-Type':mime},formData:withForm?{...base.formData,'Content-Type':mime}:{}}
  a.equal(clean(input),input)
 }
})
