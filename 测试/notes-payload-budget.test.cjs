'use strict'
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm')
const {makeClient}=require('../图鉴/utils/communityClient'),jpeg=require('../cloudfunctions/catAtlasNotes/vendor/jpeg-js')
const A='a'.repeat(32),ID='b'.repeat(32),UPLOAD=64*1024,REQUEST=96*1024,READ=384*1024
const tiny=jpeg.encode({width:2,height:2,data:Buffer.alloc(16,100)},70).data
function payload(size){const parts=[tiny.subarray(0,2)];let left=size-tiny.length;while(left){let n=Math.min(left,65537);if(left-n>0&&left-n<4)n-=4;a.ok(n>=4);const app=Buffer.alloc(n,7);app[0]=255;app[1]=239;app.writeUInt16BE(n-2,2);parts.push(app);left-=n}parts.push(tiny.subarray(2));return Buffer.concat(parts).toString('base64')}
const big=payload(289476),small=payload(48000)
function rig({source=big,width=1279,height=1706,type='jpeg',clientFactory=makeClient}={}){
 const files=new Map(),calls=[],native=[],removed=[],written=[];let f
 const put=(p,data,w=900,h=1200,t='jpeg',reported)=>{files.set(p,{data,width:w,height:h,type:t,size:reported===undefined?Buffer.from(data,'base64').length:reported});return p}
 put('/original',source,width,height,type)
 const w={env:{USER_DATA_PATH:'/usr'},getAccountInfoSync:()=>({miniProgram:{appId:'touristappid',envVersion:'release'}}),getImageInfo:o=>{const x=files.get(o.src);o.success({width:x.width,height:x.height,type:x.type})},
  getFileSystemManager:()=>({readdirSync:()=>[],stat:o=>o.success({stats:{size:files.get(o.path).size}}),readFile:o=>o.success({data:files.get(o.filePath).data}),writeFile:o=>{written.push(o);o.success({})},unlink:o=>{removed.push(o.filePath);files.delete(o.filePath)}}),
  compressImage:o=>{native.push(o);if(f.compress)return f.compress(o);const edge=Math.max(o.compressedWidth,o.compressedHeight),data=edge>480?big:small;o.success({tempFilePath:put('/native-'+native.length,data,o.compressedWidth,o.compressedHeight)})},
  cloud:{init(){},async callFunction(o){const d=o.data.atlasNote;if(d.action==='login')return {result:{ok:true,member:true,canModerate:false,enrollmentCode:A}};if(d.action==='image')return {result:{ok:true,data:f.readData||payload(READ)}};calls.push(o);if(f.remote)return f.remote(o);if(Buffer.byteLength(JSON.stringify(o.data),'utf8')>100*1024)throw {errCode:-1,errMsg:'cloud.callFunction:fail data exceed max size'};return {result:{ok:true,id:ID}}}}}
 f={api:clientFactory(()=>w),w,put,files,calls,native,removed,written};return f
}
test('289476-byte JPEG is reduced through low-edge tiers before one 100KiB-limited platform invocation',async()=>{
 const f=rig();await f.api.login();a.equal(await f.api.upload('/original'),ID);a.equal(f.calls.length,1)
 a.deepEqual(f.native.map(x=>Math.max(x.compressedWidth,x.compressedHeight)),[1200,900,640,480]);const sent=f.calls[0]
 a.ok(Buffer.from(sent.data.atlasNote.data,'base64').length<=UPLOAD);a.ok(Buffer.byteLength(JSON.stringify(sent),'utf8')<=REQUEST);a.ok(f.files.has('/original'));a.ok(!f.removed.includes('/original'))
})
test('360-edge tier remains available when 480-edge output cannot meet the conservative budget',async()=>{
 const f=rig();f.compress=o=>o.success({tempFilePath:f.put('/tier',Math.max(o.compressedWidth,o.compressedHeight)>360?big:small,o.compressedWidth,o.compressedHeight)});await f.api.login()
 a.equal(await f.api.upload('/original'),ID);a.equal(Math.max(f.native.at(-1).compressedWidth,f.native.at(-1).compressedHeight),360);a.equal(f.calls.length,1)
})
test('ordinary canvas output obeys the same 64KiB bound before cloud invocation',async()=>{
 const f=rig({type:'png'});f.compress=o=>o.fail({errMsg:'png unsupported'});const edges=[];await f.api.login()
 a.equal(await f.api.upload('/original',{exportJpeg:async(p,o)=>{edges.push(Math.max(o.width,o.height));return f.put('/canvas',Math.max(o.width,o.height)>480?big:small,o.width,o.height)}}),ID)
 a.deepEqual(edges,[1200,900,640,480]);a.equal(f.calls.length,1);a.ok(Buffer.from(f.calls[0].data.atlasNote.data,'base64').length<=UPLOAD)
})
test('legacy offscreen data URL cannot bypass the upload budget',async()=>{
 const f=rig({type:'png'});f.compress=o=>o.fail({errMsg:'unsupported'});const edges=[]
 f.w.createOffscreenCanvas=o=>{edges.push(Math.max(o.width,o.height));return {width:o.width,height:o.height,getContext:()=>({fillRect(){},drawImage(){}}),createImage:()=>({set src(v){queueMicrotask(()=>this.onload())}}),toDataURL:()=> 'data:image/jpeg;base64,'+(Math.max(o.width,o.height)>480?big:small)}}
 await f.api.login();a.equal(await f.api.upload('/original'),ID);a.deepEqual(edges,[1200,900,640,480]);a.equal(f.calls.length,1)
})
test('decoded bytes are measured precisely: 64KiB accepted, 64KiB+1 rejected even with dishonest stat',async()=>{
 const exact=rig({source:payload(UPLOAD),width:900,height:1200});await exact.api.login();a.equal(await exact.api.upload('/original'),ID);a.equal(exact.native.length,0)
 const over=rig({source:payload(UPLOAD+1),width:900,height:1200});over.files.get('/original').size=10;over.compress=o=>o.fail({errMsg:'no conversion'});await over.api.login();await a.rejects(()=>over.api.upload('/original'),{code:'IMAGE_PAYLOAD_TOO_LARGE'});a.equal(over.calls.length,0)
})
test('complete request budget counts UTF8 envelope plus name and config before sending',async()=>{
 const file=path.join(__dirname,'../图鉴/utils/communityClient.js'),source=fs.readFileSync(file,'utf8'),box={module:{exports:{}},exports:{},require:n=>n==='./communityRoute'?{APP:'test',resolve:()=>({enabled:true,channel:'release',env:'环境'.repeat(5000),name:'函数'})}:{},setTimeout,clearTimeout,Promise,Map}
 vm.runInNewContext(source,box,{filename:file});const f=rig({source:payload(UPLOAD),width:900,height:1200,clientFactory:box.module.exports.makeClient});await f.api.login()
 await a.rejects(()=>f.api.upload('/original'),{code:'IMAGE_PAYLOAD_TOO_LARGE'});a.equal(f.calls.length,0)
})
test('explicit payload-size platform refusal is not misreported as network and is never auto-retried',async()=>{
 for(const failure of [{errCode:-1,errMsg:'cloud.callFunction:fail data exceed max size'}, {code:'PARAMETER_TOO_LARGE',message:'parameter too large'}]){
  const f=rig({source:small,width:900,height:1200});f.remote=()=>Promise.reject(failure);await f.api.login();await a.rejects(()=>f.api.upload('/original'),{code:'IMAGE_PAYLOAD_TOO_LARGE'});a.equal(f.calls.length,1)
 }
 const f=rig({source:small,width:900,height:1200});f.remote=()=>Promise.reject({errCode:-1,errMsg:'generic transport failure'});await f.api.login();await a.rejects(()=>f.api.upload('/original'),{code:'IMAGE_UPLOAD_NETWORK'});a.equal(f.calls.length,1)
})
test('network retry reuses reduced bytes and ID without recompression or deleting original',async()=>{
 const f=rig();let n=0;f.remote=()=>++n===1?Promise.reject({errMsg:'network lost'}):{result:{ok:true,id:ID}};await f.api.login();await a.rejects(()=>f.api.upload('/original'),{code:'IMAGE_UPLOAD_NETWORK'});const attempts=f.native.length
 a.equal(await f.api.upload('/original'),ID);a.equal(f.native.length,attempts);a.equal(f.calls.length,2);a.equal(f.calls[0].data.atlasNote.requestId,f.calls[1].data.atlasNote.requestId);a.equal(f.calls[0].data.atlasNote.data,f.calls[1].data.atlasNote.data);a.ok(!f.removed.includes('/original'))
})
test('384KiB legacy readback stays valid while larger readback is still rejected',async()=>{
 const f=rig();await f.api.login();a.ok(await f.api.image(ID));a.equal(Buffer.from(f.written[0].data,'base64').length,READ);f.readData=payload(READ+1);await a.rejects(()=>f.api.image('d'.repeat(32)),{code:'IMAGE'})
})
test('cancelled composer does not upload after lowering payload size',async()=>{
 const f=rig();await f.api.login();await a.rejects(()=>f.api.upload('/original',{isCurrent:()=>false}),{code:'IMAGE_CONTEXT_CLOSED'});a.equal(f.calls.length,0);a.ok(!f.removed.includes('/original'))
})
