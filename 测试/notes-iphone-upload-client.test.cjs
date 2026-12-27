'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {makeClient}=require('../图鉴/utils/communityClient')
const jpeg=require('../cloudfunctions/catAtlasNotes/vendor/jpeg-js')
const A='a'.repeat(32),B='b'.repeat(32),ID='c'.repeat(32),LIMIT=384*1024,MAX=5*1024*1024
const JPEG=jpeg.encode({width:2,height:2,data:Buffer.alloc(16,180)},80).data.toString('base64')
const OTHER=jpeg.encode({width:2,height:2,data:Buffer.alloc(16,80)},70).data.toString('base64')
function fixture(source={type:'png',width:1600,height:1200,size:500000}){
 const calls={uploads:[],compress:[],info:[],exports:[],deleted:[],offscreen:0},files=new Map()
 const original='wxfile://private/selected-photo',team={id:A},f={calls,files,original,team}
 files.set(original,{...source,data:source.type==='png'?'iVBORw0KGgo=':JPEG})
 const fs={readdirSync:()=>[],stat:o=>{const x=files.get(o.path);x?o.success({stats:{size:x.size}}):o.fail({errMsg:'private-path-not-found'})},
  readFile:o=>o.success({data:files.get(o.filePath).data}),unlink:o=>{calls.deleted.push(o.filePath);files.delete(o.filePath);if(o.success)o.success({})}}
 const w={env:{USER_DATA_PATH:'wxfile://private'},getAccountInfoSync:()=>({miniProgram:{appId:'touristappid',envVersion:'develop'}}),getDeviceInfo:()=>({platform:'ios'}),
  getFileSystemManager:()=>fs,getImageInfo:o=>{calls.info.push(o.src);const x=files.get(o.src);x?o.success({width:x.width,height:x.height,type:x.type}):o.fail({errMsg:'private image path missing'})},
  compressImage:o=>{calls.compress.push(o);if(f.native)return f.native(o);o.fail({errMsg:'compressImage:fail png not supported, private-path'})},
  createOffscreenCanvas(){calls.offscreen++;throw Error('Offscreen export is unavailable')},
  cloud:{init(){},async callFunction({data}){const d=data.atlasNote;if(d.action==='login')return {result:{ok:true,member:true,canModerate:false,enrollmentCode:team.id}};if(d.action==='upload'){calls.uploads.push(d);return f.remote?f.remote(d):{result:{ok:true,id:ID}}}throw Error('unexpected action')}}}
 f.w=w;f.api=makeClient(()=>w)
 f.output=(name,options={})=>{const output={type:'jpeg',width:1200,height:900,data:OTHER,...options};if(options.size===undefined)output.size=Buffer.from(output.data,'base64').length;files.set(name,output);return name}
 f.exportJpeg=async(path,options)=>{calls.exports.push({path,...options});return f.output('wxfile://temporary/canvas-'+calls.exports.length,{width:options.width,height:options.height})}
 return f
}
test('iOS PNG succeeds through supplied ordinary canvas without any Offscreen export',async()=>{
 const f=fixture();await f.api.login();assert.equal(await f.api.upload(f.original,{exportJpeg:f.exportJpeg}),ID)
 assert.equal(f.calls.exports.length,1);assert.equal(f.calls.offscreen,0);assert.equal(f.calls.uploads[0].data,OTHER)
 assert.deepEqual(f.calls.exports[0],{path:f.original,width:1200,height:900,quality:0.78})
 assert.ok(f.calls.info.includes('wxfile://temporary/canvas-1'));assert.ok(f.calls.deleted.includes('wxfile://temporary/canvas-1'));assert.ok(!f.calls.deleted.includes(f.original))
})
test('native low-byte JPEG retaining oversized dimensions falls back instead of reaching upload',async()=>{
 const f=fixture({type:'jpeg',width:4000,height:3000,size:200000});f.native=o=>o.success({tempFilePath:f.output('native-large',{width:4000,height:3000,data:JPEG})})
 await f.api.login();assert.equal(await f.api.upload(f.original,{exportJpeg:f.exportJpeg}),ID)
 assert.ok(f.calls.info.includes('native-large'));assert.equal(f.calls.exports.length,1);assert.equal(f.calls.uploads[0].data,OTHER)
})
test('native output labelled PNG is not accepted merely because its bytes start with JPEG magic',async()=>{
 const f=fixture({type:'jpeg',width:2000,height:1500,size:200000});f.native=o=>o.success({tempFilePath:f.output('native-png',{type:'png',data:JPEG})})
 await f.api.login();assert.equal(await f.api.upload(f.original,{exportJpeg:f.exportJpeg}),ID);assert.equal(f.calls.uploads[0].data,OTHER)
})
test('input byte cap remains 5 MiB and is checked before conversion or upload',async()=>{
 const f=fixture({type:'jpeg',width:2000,height:1500,size:MAX+1});await f.api.login()
 await assert.rejects(()=>f.api.upload(f.original,{exportJpeg:f.exportJpeg}),{code:'IMAGE_TOO_LARGE'})
 assert.equal(f.calls.exports.length+f.calls.compress.length+f.calls.uploads.length,0)
})
test('source over 48M pixels has a dimension error rather than a misleading byte-cap error',async()=>{
 const f=fixture({type:'jpeg',width:8064,height:6048,size:100000});await f.api.login()
 await assert.rejects(()=>f.api.upload(f.original,{exportJpeg:f.exportJpeg}),{code:'IMAGE_DIMENSIONS'});assert.equal(f.calls.uploads.length,0)
})
test('canvas results reported above the 64KiB outgoing budget never reach remote upload',async()=>{
 const f=fixture();await f.api.login();const exportJpeg=async()=>f.output('too-many-bytes',{size:64*1024+1})
 await assert.rejects(()=>f.api.upload(f.original,{exportJpeg}),{code:'IMAGE_PAYLOAD_TOO_LARGE'});assert.equal(f.calls.uploads.length,0)
})
test('oversized output dimensions remain rejected when every conversion path is exhausted',async()=>{
 const f=fixture();await f.api.login();const exportJpeg=async()=>f.output('too-many-pixels',{width:1600,height:1200})
 await assert.rejects(()=>f.api.upload(f.original,{exportJpeg}),{code:'IMAGE_DIMENSIONS'});assert.equal(f.calls.uploads.length,0)
})
test('lost upload acknowledgement reports a safe network error and retries identical bytes and ID',async()=>{
 const f=fixture();let attempt=0;f.remote=async()=>{if(++attempt===1)throw Error('openid=secret token=secret wxfile://private');return {result:{ok:true,id:ID}}}
 await f.api.login();await assert.rejects(()=>f.api.upload(f.original,{exportJpeg:f.exportJpeg}),e=>e.code==='IMAGE_UPLOAD_NETWORK'&&!/secret|openid|wxfile|token/.test(e.message))
 assert.equal(await f.api.upload(f.original,{exportJpeg:f.exportJpeg}),ID);assert.equal(f.calls.exports.length,1)
 assert.equal(f.calls.uploads[0].requestId,f.calls.uploads[1].requestId);assert.equal(f.calls.uploads[0].data,f.calls.uploads[1].data)
})
test('local conversion failure is sanitized and the same selected file can be retried',async()=>{
 const f=fixture();await f.api.login();await assert.rejects(()=>f.api.upload(f.original,{exportJpeg:async()=>{throw Object.assign(Error('openid=secret wxfile://private'),{code:'PRIVATE_FAILURE'})}}),e=>e.code==='IMAGE_CONVERT'&&!/secret|openid|wxfile/.test(e.message))
 assert.equal(f.calls.uploads.length,0);assert.equal(await f.api.upload(f.original,{exportJpeg:f.exportJpeg}),ID)
})
test('account change during canvas export prevents stale upload and does not reuse previous bytes',async()=>{
 const f=fixture();await f.api.login();let finish,started
 const ready=new Promise(resolve=>started=resolve),pending=f.api.upload(f.original,{exportJpeg:()=>new Promise(resolve=>{finish=resolve;started()})})
 const observed=pending.then(()=>false,()=>false);assert.equal(await Promise.race([ready.then(()=>true),observed]),true,'ordinary canvas export must start')
 await f.api.logout();f.team.id=B;await f.api.login();finish(f.output('stale-canvas'))
 await assert.rejects(()=>pending,{code:'STALE'});assert.equal(f.calls.uploads.length,0)
 assert.equal(await f.api.upload(f.original,{exportJpeg:f.exportJpeg}),ID);assert.equal(f.calls.exports.length,1);assert.equal(f.calls.uploads[0].expectedActor,B)
})
test('server quota denial retains its known safe message and retry ID',async()=>{
 const f=fixture();let attempt=0;f.remote=async()=>++attempt===1?{result:{ok:false,code:'RATE_LIMIT',message:'openid=secret'}}:{result:{ok:true,id:ID}}
 await f.api.login();await assert.rejects(()=>f.api.upload(f.original,{exportJpeg:f.exportJpeg}),e=>e.code==='RATE_LIMIT'&&!e.message.includes('secret'))
 assert.equal(await f.api.upload(f.original,{exportJpeg:f.exportJpeg}),ID);assert.equal(f.calls.exports.length,1);assert.equal(f.calls.uploads[0].requestId,f.calls.uploads[1].requestId)
})
test('unknown upload server diagnostics do not expose raw account or filesystem details',async()=>{
 const f=fixture({type:'jpeg',width:1200,height:900,size:Buffer.from(JPEG,'base64').length});f.remote=async()=>({result:{ok:false,code:'PRIVATE_FAILURE',message:'openid=secret wxfile://private token=secret'}});await f.api.login()
 await assert.rejects(()=>f.api.upload(f.original),e=>e.code==='IMAGE_UPLOAD'&&!/secret|openid|wxfile|token/.test(e.message))
})
test('already bounded small JPEG still uploads without conversion',async()=>{
 const f=fixture({type:'jpeg',width:1440,height:1080,size:Buffer.from(JPEG,'base64').length});await f.api.login();assert.equal(await f.api.upload(f.original,{exportJpeg:f.exportJpeg}),ID)
 assert.equal(f.calls.exports.length+f.calls.compress.length+f.calls.offscreen,0);assert.equal(f.calls.uploads[0].data,JPEG)
})
test('disposed canvas context stops conversion before native fallback or remote upload',async()=>{
 const f=fixture();f.native=o=>o.success({tempFilePath:f.output('native-after-detach')});await f.api.login()
 await assert.rejects(()=>f.api.upload(f.original,{exportJpeg:async()=>{throw Object.assign(Error('private component is gone'),{code:'IMAGE_CONTEXT_CLOSED'})}}),{code:'IMAGE_CONTEXT_CLOSED'})
 assert.equal(f.calls.compress.length+f.calls.offscreen+f.calls.uploads.length,0)
})
test('known expired attachment error remains actionable without trusting server error text',async()=>{
 const f=fixture({type:'jpeg',width:1200,height:900,size:Buffer.from(JPEG,'base64').length});f.remote=async()=>({result:{ok:false,code:'IMAGE_EXPIRED',message:'openid=secret private path'}});await f.api.login()
 await assert.rejects(()=>f.api.upload(f.original),e=>e.code==='IMAGE_EXPIRED'&&/重新选择/.test(e.message)&&!/secret|openid|private/.test(e.message))
})
