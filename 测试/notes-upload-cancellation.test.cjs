'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {makeClient}=require('../图鉴/utils/communityClient'),{build}=require('../图鉴/components/cat-community/definition')
const A='a'.repeat(32),ID='c'.repeat(32),tick=()=>new Promise(resolve=>setImmediate(resolve))
async function rig(){
 const calls=[],deleted=[];let pendingInfo=null
 const image={onload:null,onerror:null,set src(x){queueMicrotask(()=>this.onload&&this.onload())}}
 const canvas={getContext:()=>({clearRect(){},fillRect(){},drawImage(){}}),createImage:()=>image}
 const w={env:{USER_DATA_PATH:'/mock'},getAccountInfoSync:()=>({miniProgram:{appId:'touristappid',envVersion:'develop'}}),
  getImageInfo(o){if(o.src==='/tmp/export.jpg')pendingInfo=o;else o.success({width:1000,height:800,type:'png'})},
  canvasToTempFilePath(o){o.success({tempFilePath:'/tmp/export.jpg'})},
  getFileSystemManager:()=>({readdirSync:()=>[],stat:o=>o.success({stats:{size:10000}}),readFile:o=>o.success({data:'/9j/2Q=='}),unlink(o){deleted.push(o.filePath)}}),
  cloud:{init(){},async callFunction({data}){const d=data.atlasNote;if(d.action==='login')return {result:{ok:true,member:true,canModerate:false,enrollmentCode:A}};if(d.action==='upload'){calls.push(d);return {result:{ok:true,id:ID}}}return {result:{ok:true,items:[]}}}}}
 global.wx=w
 const api=makeClient(()=>w);await api.login();const def=build(api)
 const p=Object.assign({},def.methods,{data:structuredClone(def.data),setData(d){Object.assign(this.data,d)},createSelectorQuery(){return {select(){return this},fields(){return this},exec(fn){fn([{node:canvas}])}}}})
 p.data.catId='cat';def.lifetimes.attached.call(p);await p.openWriter()
 return {api,def,p,calls,deleted,async waitForValidation(){for(let i=0;i<20&&!pendingInfo;i++)await tick();assert.ok(pendingInfo,'export must reach output validation')},finishValidation(){pendingInfo.success({width:1000,height:800,type:'jpeg'})}}
}
for(const change of ['detach','remove','change-cat','close-writer'])test('no remote upload when '+change+' happens after canvas export but before validation finishes',async()=>{
 const r=await rig(),task=r.p.addPaths(['/tmp/source.png']);await r.waitForValidation()
 if(change==='detach')r.def.lifetimes.detached.call(r.p)
 if(change==='remove')r.p.removePhoto({currentTarget:{dataset:{value:r.p.data.images[0].key}}})
 if(change==='change-cat')r.p.resetCat('another-cat')
 if(change==='close-writer')r.p.clearWriter()
 r.finishValidation();await task
 assert.equal(r.calls.length,0,'abandoned composer must not create a remote attachment')
 assert.ok(r.deleted.includes('/tmp/export.jpg'));assert.ok(!r.deleted.includes('/tmp/source.png'))
})
test('the active draft is rechecked at cloud dispatch, after asynchronous initialization boundary',async()=>{
 const r=await rig();let checks=0
 const upload=r.api.upload('/tmp/source.png',{exportJpeg:async()=>'/tmp/export.jpg',isCurrent:()=>++checks===1})
 await r.waitForValidation();r.finishValidation()
 await assert.rejects(upload,{code:'IMAGE_CONTEXT_CLOSED'});assert.ok(checks>=2);assert.equal(r.calls.length,0)
})
