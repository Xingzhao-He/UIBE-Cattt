'use strict'
const {test}=require('node:test'),a=require('node:assert/strict'),{install}=require('../图鉴/utils/uploadHttp'),docs=require('../图鉴/utils/statementFile')
test('实际打包的阿里 SDK 接收公示文件程序传入的参数，并为微信保留 multipart boundary',async()=>{
 const prior=global.wx;global.wx={}
 try{
 const SDK=require('../图鉴/miniprogram_npm/@alicloud/mpserverless-sdk'),posted=[],sizes=[],reported=[]
 const fake={getAuthCode(){},request(){},uploadFile(o){posted.push(o);o.success({statusCode:200});o.complete({statusCode:200});return{}},getFileInfo(o){o.complete({size:5})},getImageInfo(o){o.complete({errMsg:'getImageInfo:fail not image'})}}
 const sdk=new SDK(fake,{appId:'wx'+'1'.repeat(16),spaceId:'test',clientSecret:'unit-fixture',endpoint:'https://example.invalid'});install(sdk,fake,fake.uploadFile)
 sdk.file.getOSSUploadOptionsFromPath=async function(path,target,size){sizes.push(size);return {result:{id:'fake-1234',ossPath:'synthetic.pdf',host:'unit.example.invalid',policy:'p',signature:'s',accessKeyId:'a',cdnDomain:'cdn.example.invalid'}}};sdk.file.reportOSSUpload=async(id,type)=>{reported.push([id,type])}
 const bytes=Uint8Array.from([37,80,68,70,45]).buffer, files={stat(o){o.success({stats:{size:5}})},copyFile(o){o.success({})},readFile(o){o.success({data:bytes})},unlink(o){o.success({})}}
 const sent=await docs.send({env:{USER_DATA_PATH:'wxfile://usr'},getFileSystemManager:()=>files},{path:'http://tmp/unknown',name:'测试.pdf',size:5},o=>sdk.file.uploadFile(o))
 a.equal(sent.response.fileId,'fake-1234');a.deepEqual(sizes,[5]);a.equal(posted[0].formData['Content-Type'],'application/pdf');a.equal('Content-Type' in posted[0].header,false);a.deepEqual(reported,[['fake-1234','application/pdf']]);
 for(const type of ['xls','xlsx','doc','docx']){await sdk.file.uploadFile({filePath:'wxfile://usr/test.'+type,fileSize:5,extension:'.'+type,headers:{contentType:docs.types[type]}});const o=posted.at(-1);a.equal(o.formData['Content-Type'],docs.types[type]);a.equal('Content-Type' in o.header,false)}
 }finally{if(prior===undefined)delete global.wx;else global.wx=prior}
})
