'use strict'
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const helper=path.join(__dirname,'../图鉴/utils/noteImageCanvas.js'),{build}=require('../图鉴/components/cat-community/definition')
const tick=()=>new Promise(resolve=>setImmediate(resolve))
function rig(){
 const images=[],exports=[],draws=[],unlinks=[],queries=[]
 const ctx={fillStyle:'',clearRect(){},fillRect(...v){draws.push(['fill',this.fillStyle,...v])},drawImage(...v){draws.push(['image',...v])}}
 const canvas={width:0,height:0,getContext(type){a.equal(type,'2d');return ctx},createImage(){const img={onload:null,onerror:null};images.push(img);return img}}
 const host={createSelectorQuery(){return {select(id){queries.push(id);return this},fields(v){a.equal(v.node,true);return this},exec(fn){fn([{node:canvas}])}}}}
 const platform={canvasToTempFilePath(o,c){a.equal(c,host);exports.push(o)},getFileSystemManager(){return {unlink(o){unlinks.push(o.filePath);if(o.success)o.success({})}}}}
 return {host,platform,canvas,images,exports,draws,unlinks,queries}
}
function make(r){a.ok(fs.existsSync(helper),'ordinary Canvas 2D exporter must exist');return require(helper).createNoteImageCanvas(r.host,r.platform)}
function view(api,host={}){const def=build(api),p=Object.assign({},def.methods,host,{data:structuredClone(def.data),setData(x){Object.assign(this.data,x)}});p.data.catId='cat';def.lifetimes.attached.call(p);return {def,p}}
const session={token:'test-session'},baseApi=()=>({active:()=>true,session:()=>session,list:async()=>({items:[]})})

test('component injects its own exporter and image error never exposes native details',async()=>{
 const r=rig();global.wx=r.platform;let option
 const api={...baseApi(),upload:async(p,o)=>{option=o;throw Object.assign(Error('SECRET /private/photo.png'),{code:'IMAGE_EXPORT_FAILED'})}}
 const {p}=view(api,r.host);p.openWriter();await p.addPaths(['/tmp/original.png'])
 a.equal(typeof option?.exportJpeg,'function');a.equal(p.data.images[0].state,'failed');a.match(p.data.images[0].error,/处理|转换/);a.doesNotMatch(p.data.images[0].error,/SECRET|private/)
})
test('older host without selector query keeps existing client fallback',async()=>{
 let option;const {p}=view({...baseApi(),upload:async(x,o)=>{option=o;return 'ready-image'}});p.openWriter();await p.addPaths(['/tmp/original.png'])
 a.equal(option?.exportJpeg,undefined);a.equal(p.data.images[0].state,'ready')
})
test('unknown error code and inherited object keys are never rendered as raw errors',async()=>{
 for(const code of ['UNRECOGNIZED','constructor','__proto__']){
  const {p}=view({...baseApi(),upload:async()=>{throw {code,message:'SECRET openid TOKEN /private/x',errMsg:'RAW'}}});p.openWriter();await p.addPaths(['/tmp/x'])
  a.equal(typeof p.data.images[0].error,'string');a.match(p.data.images[0].error,/上传失败/);a.doesNotMatch(p.data.images[0].error,/SECRET|openid|TOKEN|RAW|private/)
 }
})
test('2D node exports explicit jpg only after image load and keeps source unchanged',async()=>{
 const r=rig(),x=make(r),p=x.exportJpeg('/tmp/source.png',{width:640,height:480,quality:.78});await tick()
 a.deepEqual(r.queries,['#note-image-canvas']);a.equal(r.images[0].src,'/tmp/source.png');a.equal(r.exports.length,0)
 r.images[0].onload();a.deepEqual([r.canvas.width,r.canvas.height],[640,480]);a.deepEqual(r.draws[0],['fill','#ffffff',0,0,640,480]);a.equal(r.draws[1][0],'image')
 const o=r.exports[0];a.equal(o.canvas,r.canvas);a.equal(o.fileType,'jpg');a.equal(o.quality,.78);a.equal(o.destWidth,640);a.equal(o.destHeight,480)
 o.success({tempFilePath:'/tmp/output.jpg'});a.equal(await p,'/tmp/output.jpg');a.equal(r.images[0].onload,null);a.equal(r.images[0].onerror,null);a.deepEqual(r.unlinks,[]);x.dispose()
})
test('exports serialize per host until prior native export finishes',async()=>{
 const r=rig(),x=make(r),one=x.exportJpeg('/tmp/one',{width:60,height:40,quality:.64}),two=x.exportJpeg('/tmp/two',{width:30,height:20,quality:.5})
 await tick();a.equal(r.images.length,1);r.images[0].onload();await tick();a.equal(r.images.length,1)
 r.exports[0].success({tempFilePath:'/tmp/one.jpg'});a.equal(await one,'/tmp/one.jpg');await tick();a.equal(r.images.length,2)
 r.images[1].onload();r.exports[1].success({tempFilePath:'/tmp/two.jpg'});a.equal(await two,'/tmp/two.jpg');x.dispose()
})
test('image decode failure clears handlers and does not block next queued image',async()=>{
 const r=rig(),x=make(r),one=x.exportJpeg('/tmp/one',{width:60,height:40}),failed=a.rejects(one,{code:'IMAGE_DECODE_FAILED'}),two=x.exportJpeg('/tmp/two',{width:30,height:20})
 await tick();r.images[0].onerror({errMsg:'SECRET'});await failed;await tick();a.equal(r.images[0].onload,null);a.equal(r.images[0].onerror,null)
 r.images[1].onload();r.exports[0].success({tempFilePath:'/tmp/two.jpg'});a.equal(await two,'/tmp/two.jpg');x.dispose()
})
test('detach cancels active and queued image work; late image load cannot export',async()=>{
 const r=rig(),x=make(r),one=x.exportJpeg('/tmp/one',{width:60,height:40}),two=x.exportJpeg('/tmp/two',{width:30,height:20})
 const denied=[a.rejects(one,{code:'IMAGE_CONTEXT_CLOSED'}),a.rejects(two,{code:'IMAGE_CONTEXT_CLOSED'})];await tick();const late=r.images[0].onload;x.dispose();late();await Promise.all(denied)
 a.equal(r.images.length,1);a.equal(r.exports.length,0);a.equal(r.images[0].onload,null);await a.rejects(x.exportJpeg('/tmp/new',{width:1,height:1}),{code:'IMAGE_CONTEXT_CLOSED'})
})
test('late successful native export after detach removes its orphan temp file only',async()=>{
 const r=rig(),x=make(r),one=x.exportJpeg('/tmp/source',{width:60,height:40}),failed=a.rejects(one,{code:'IMAGE_CONTEXT_CLOSED'})
 await tick();r.images[0].onload();const cb=r.exports[0];x.dispose();await failed;cb.success({tempFilePath:'/tmp/orphan.jpg'});cb.success({tempFilePath:'/tmp/orphan.jpg'})
 a.deepEqual(r.unlinks,['/tmp/orphan.jpg'])
})
test('native export failure becomes safe code and releases queue',async()=>{
 const r=rig(),x=make(r),p=x.exportJpeg('/tmp/x',{width:60,height:40}),failed=a.rejects(p,e=>e.code==='IMAGE_EXPORT_FAILED'&&!e.message.includes('SECRET'))
 await tick();r.images[0].onload();r.exports[0].fail({errMsg:'SECRET'});await failed;a.equal(r.images[0].onload,null);x.dispose()
})
test('missing component node and invalid dimensions fail before native image export',async()=>{
 const r=rig();r.host.createSelectorQuery=()=>({select(){return this},fields(){return this},exec(fn){fn([])}});const x=make(r)
 await a.rejects(x.exportJpeg('/tmp/x',{width:1,height:1}),{code:'IMAGE_CANVAS_UNAVAILABLE'});await a.rejects(x.exportJpeg('/tmp/x',{width:0,height:1}),{code:'IMAGE_DIMENSIONS_INVALID'});a.equal(r.exports.length,0);x.dispose()
})
test('native no-callback timeout settles and clears image handlers',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});const r=rig(),x=make(r),p=x.exportJpeg('/tmp/x',{width:60,height:40}),failed=a.rejects(p,{code:'IMAGE_PROCESS_TIMEOUT'})
 await tick();t.mock.timers.tick(15001);await failed;a.equal(r.images[0].onload,null);a.equal(r.images[0].onerror,null);x.dispose()
})
test('component detached invalidates its pending exporter without changing ready state later',async()=>{
 const r=rig();global.wx=r.platform
 const api={...baseApi(),upload:async(path,option)=>{const result=await option.exportJpeg(path,{width:60,height:40});return result}}
 const {def,p}=view(api,r.host);p.openWriter();const task=p.addPaths(['/tmp/source']);await tick();a.equal(r.images.length,1);const late=r.images[0].onload;def.lifetimes.detached.call(p);late();await task
 a.equal(r.exports.length,0);a.equal(p.data.images[0].state,'uploading')
})
