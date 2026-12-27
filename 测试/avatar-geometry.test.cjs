'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const g=require('../图鉴/utils/avatarCropGeometry')
test('横竖照片中心裁剪，拖动和变焦在边缘也不露白',()=>{
 for(const [w,h] of [[1200,800],[800,1200],[512,512],[21,3]]){
  let c=g.crop(w,h,1);assert.equal(c.size,Math.min(w,h));assert.equal(c.cx,w/2);assert.equal(c.cy,h/2)
  c=g.crop(w,h,3,c.cx,c.cy);c=g.move(c,99444,-23230,320)
  assert.ok(c.x>=0&&c.y>=0&&c.x+c.size<=w+1e-9&&c.y+c.size<=h+1e-9)
  assert.equal(c.x,0);assert.ok(Math.abs(c.y+c.size-h)<1e-9)
  assert.equal(g.crop(w,h,1000).size,Math.min(w,h)/4)
 }
})
test('八种 EXIF 映射覆盖正交矩形，左右翻转和顺时针方向正确',()=>{
 const upperLeft=[[0,0],[3,0],[3,2],[0,2],[0,0],[2,0],[2,3],[0,3]]
 for(let i=1;i<=8;i++){
  const a=g.orient(3,2,i),[m,n,o,p,x,y]=a.matrix
  assert.deepEqual([a.width,a.height],i>4?[2,3]:[3,2])
  assert.deepEqual([x,y],upperLeft[i-1])
  const corners=[[0,0],[3,0],[0,2],[3,2]].map(([u,v])=>[m*u+o*v+x,n*u+p*v+y])
  assert.deepEqual([...new Set(corners.map(p=>p[0]))].sort(),[0,a.width])
  assert.deepEqual([...new Set(corners.map(p=>p[1]))].sort(),[0,a.height])
 }
})
test('JPEG EXIF 只在临时副本里清除方向，避免平台解码器自动转向后重复旋转',()=>{
 for(const little of [true,false]){
  const b=Buffer.from('ffd8ffe1002245786966000049492a0008000000010012010300010000000600000000000000ffd9','hex')
  if(!little)Buffer.from('4d4d002a00000008000101120003000000010006000000000000','hex').copy(b,12)
  const input=new Uint8Array(b);const result=g.normalizedJPEG(input)
  assert.equal(result.orientation,6);assert.equal(g.normalizedJPEG(input).orientation,6)
  assert.equal(g.normalizedJPEG(result.bytes).orientation,1);assert.notDeepEqual([...result.bytes],[...input])
 }
 assert.equal(g.normalizedJPEG(new Uint8Array([255,216,255,225,255])).orientation,1)
})
function fixture(real=true){
 let def;global.Page=x=>{def=x};const moduleName=require.resolve('../图鉴/pages/avatarCrop/avatarCrop')
 delete require.cache[moduleName];require(moduleName);delete global.Page
 const ops=[],events=[],inputs={},ctx={};let output={width:512,height:512,type:'jpeg'},exportOptions
 for(const key of ['setTransform','fillRect','save','transform','drawImage','restore','beginPath','rect','moveTo','arc','fill','stroke'])ctx[key]=(...args)=>ops.push([key,...args])
 const cv={width:0,height:0,getContext:()=>ctx,createImage:()=>({width:800,height:400,set src(v){queueMicrotask(()=>this.onload())}})}
 const wxmock={getWindowInfo:()=>({pixelRatio:3}),getImageInfo:e=>e.success(e.src==='wxfile://tmp-out'?output:{type:'png',width:800,height:400}),
  canvasToTempFilePath:e=>{exportOptions=e;e.success({tempFilePath:'wxfile://tmp-out'})},navigateBack(){},getFileSystemManager:()=>({})}
 global.wx=wxmock
 const ch={on:(k,f)=>{inputs[k]=f},off:(k)=>{delete inputs[k]},emit:(k,v)=>events.push([k,v])}
 const p={...def,data:{...def.data},setData(v){Object.assign(this.data,v)},getOpenerEventChannel:()=>ch,
 createSelectorQuery:()=>({select(){return this},fields(){return this},exec(f){f([{node:cv,width:300,height:300}])}})}
 const cat={_id:'A',name:'猫甲'},editor=real?{route:'pages/editCat/editCat',_id:'A',_raw:cat,data:{cat},_avatar:{job:{}}}:{route:'pages/avatarDemo/avatarDemo'}
 const claim=real?require('../图鉴/utils/avatarOwner').issue(editor):null
 if(real)editor._avatar.job.owner=claim
 let stack=[editor,p];global.getCurrentPages=()=>stack
 p.onLoad();p.onReady();inputs.avatarSource(claim?{path:'wxfile://tmp-input',owner:claim}:{path:'wxfile://tmp-input'})
 return {p,cv,ops,events,wxmock,editor,claim,stack:s=>stack=s,output:v=>{output=v},options:()=>exportOptions}
}
test('同一画布预览/生成：预览采用 DPR 和圆形辅助线，512×512 导出无辅助线、仅回传一次',async()=>{
 const {p,cv,ops,events,options,claim}=fixture();await new Promise(r=>setImmediate(r));assert.equal(p.data.ready,true)
 assert.equal(cv.width,900);assert.ok(ops.find(x=>x[0]==='arc'))
 p.changeZoom({detail:{value:220}});assert.equal(p.data.zoom,220);p.touchStart({touches:[{clientX:20,clientY:30}]});p.touchMove({touches:[{clientX:40,clientY:40}]})
 const sourceCrop={...p._crop};ops.length=0;await p.confirmCrop();await p.confirmCrop();p.onUnload()
 const e=options();assert.equal(e.fileType,'jpg');assert.equal(cv.width,512);assert.equal(e.destWidth,512);assert.equal(e.destHeight,512)
 assert.equal(ops.find(x=>x[0]==='arc'),undefined);assert.deepEqual(p._crop,sourceCrop)
 assert.deepEqual(events,[['avatarCropped',{path:'wxfile://tmp-out',width:512,height:512,owner:claim}]])
 delete global.wx
})
test('生成物格式错误不回传，可重试；主动和系统返回不重复发送取消',async()=>{
 const f=fixture();await new Promise(r=>setImmediate(r));f.output({width:512,height:512,type:'png'})
 await f.p.confirmCrop();assert.deepEqual(f.events,[]);assert.equal(f.p.data.busy,false);assert.ok(f.p.data.error)
 f.p.cancelCrop();f.p.onUnload();assert.deepEqual(f.events,[['avatarCropCancelled',{}]])
 const s=fixture();let finish;s.wxmock.canvasToTempFilePath=o=>{finish=o.success};await new Promise(r=>setImmediate(r))
 const job=s.p.confirmCrop();s.p.onUnload();finish({tempFilePath:'wxfile://tmp-out'});await job
 assert.deepEqual(s.events,[['avatarCropCancelled',{}]]);delete global.wx
})

test('导出期间用户切到了另一页，即便旧页未卸载也不得返回或分发裁剪图片',async()=>{
 const f=fixture();await new Promise(r=>setImmediate(r));let finish,backs=0;f.wxmock.canvasToTempFilePath=o=>{finish=o.success};f.wxmock.navigateBack=()=>backs++
 const pending=f.p.confirmCrop();f.stack([{route:'pages/avatarDemo/avatarDemo'},f.p,{route:'pages/catDetail/catDetail'}]);finish({tempFilePath:'wxfile://tmp-out'});await pending
 assert.equal(backs,0);assert.deepEqual(f.events,[])
})

test('真实编辑入口：裁剪页标明猫名、回传同一档案及本次令牌，只返回发起者；换了上级页面则不动栈',async()=>{
 const f=fixture(true);let backs=0;f.wxmock.navigateBack=o=>{assert.equal(o.delta,1);backs++}
 await new Promise(r=>setImmediate(r));assert.equal(f.p.data.ready,true);assert.equal(f.p.data.catName,'猫甲')
 await f.p.confirmCrop();assert.equal(backs,1);assert.deepEqual(f.events[0][1].owner,f.claim);assert.equal(f.events[0][1].owner.id,'A')
 const g=fixture(true);await new Promise(r=>setImmediate(r));g.wxmock.navigateBack=()=>backs++;g.stack([{...g.editor},g.p])
 await g.p.confirmCrop();g.p.cancelCrop();assert.equal(g.events.length,0);assert.equal(backs,1)
})

test('归属未绑定的退役入口不能开启裁剪、导出或回传图片',async()=>{
 const f=fixture(false);await new Promise(r=>setImmediate(r));assert.equal(f.p.data.ready,false);assert.ok(f.p.data.error);await f.p.confirmCrop();assert.equal(f.options(),undefined);assert.deepEqual(f.events,[])
})
