'use strict'
const upload=require('./uploadDiagnostics'),FN='atlas-care'
const root=require('./storageRoot')
const own=(o,k)=>o&&Object.prototype.hasOwnProperty.call(o,k)
const errors={FORBIDDEN:'仅图鉴管理员可以修改。',CONFLICT:'内容已被更新，请先刷新核对再保存。',IMAGE:'请使用图鉴上传的有效图片。',POSTER_REQUIRED:'请先上传开屏海报，再开启展示。',INVALID:'请检查标题、日期和文件格式。',LIMIT:'该栏目已达到条数上限。',DUPLICATE:'这份文件已公示，请刷新列表查看。',OLD_SERVICE:'收支文件服务尚未就绪，请稍后重试。',NOT_FOUND:'这条内容已变更，请重新打开。',UNVERIFIED:'保存结果未确认，请刷新核对。',UNAVAILABLE:'校园内容暂未连接，请稍后重试。'}
function failure(code){return Object.assign(new Error(errors[code]||errors.UNAVAILABLE),{code})}
errors.DELETE_UNAVAILABLE='当前版本的活动服务暂未开放删除。'
const validRecordId=k=>typeof k==='string'&&k.length===24&&/^[a-f0-9]{24}$/.test(k)
// Each channel's care function checks the canonical atlas roster. Never reuse its
// grant for other services. Old adapters still need the separate legacy membership check.
const preflightErrors={
 CARE_IDENTITY:'照护服务还没认出当前微信，请回到「查猫」再进来重试。',
 CARE_ROSTER:'当前微信尚未获得照护服务的编辑权限，请核对图鉴管理员名单后重试。',
 CARE_CHECK:'暂时没能核实当前微信，请稍后重试。'
}
function preflightError(code){return Object.assign(new Error(preflightErrors[code]),{code})}
function independent(app){return app.mpServerless.careAccessVersion===1}
async function carePermission(app){
 let r
 try{if(app.ensureSession)await app.ensureSession();r=await app.mpServerless.function.invoke(FN,{action:'permission'})}catch(_){throw preflightError('CARE_CHECK')}
 const v=r&&r.result
 if(!r||r.success===false||(r.errCode&&r.errCode!=='0'&&r.errCode!=='SUCCESS')||!v||v.ok!==true)throw preflightError('CARE_CHECK')
 if(v.canManage===true&&v.reason==='ADMIN')return v
 if(v.canManage===false&&['NO_IDENTITY','ANONYMOUS','AMBIGUOUS_IDENTITY'].includes(v.reason))throw preflightError('CARE_IDENTITY')
 if(v.canManage===false&&v.reason==='NOT_ON_ROSTER')return v
 throw preflightError('CARE_CHECK')
}
async function verifiedWriter(needsStatements=false,needsDelete=false){
 const app=getApp(),modern=independent(app)
 if(!modern&&!await legacyPermission(app))throw failure('FORBIDDEN')
 const v=await carePermission(app)
 if(!v.canManage){if(modern)throw failure('FORBIDDEN');throw preflightError('CARE_ROSTER')}
 if(needsStatements&&v.supportsStatements!==true)throw failure('OLD_SERVICE')
 if(needsDelete&&v.supportsDeleteRecord!==true)throw failure('DELETE_UNAVAILABLE')
 return app
}
function asset(v){return typeof v==='string'&&v.startsWith(root)&&v.length<=1200&&v.length>root.length&&!/[\s\\?#\x00-\x1f]/.test(v)&&!/(?:^|\/)\.{1,2}(?:\/|$)|%2e|%2f|%5c/i.test(v)?v:''}
function id(v){return typeof v==='string'&&v.length<=192?v:(v&&typeof v.$oid==='string'&&/^[a-f\d]{24}$/i.test(v.$oid)?v.$oid.toLowerCase():'')}
async function legacyPermission(app){try{if(app.ensureSession)await app.ensureSession();const m=app.mpServerless,p=await m.user.getInfo({authProvider:'wechat_openapi'}),u=id(p&&p.result&&p.result.user&&p.result.user.userId)
 if(!u||p.success===false)throw Error();const r=await m.db.collection('UIBECATAdministrator').find({userId:u},{limit:1});if(!r||r.success===false||!Array.isArray(r.result))throw Error();return r.result.some(v=>v&&id(v.userId)===u)}catch(_){throw preflightError('CARE_CHECK')}}
async function canManage(){const app=getApp();return independent(app)?(await carePermission(app)).canManage:legacyPermission(app)}
async function rpc(app,args){try{if(app.ensureSession)await app.ensureSession();const r=await app.mpServerless.function.invoke(FN,args),v=r&&r.result
 if(!r||r.success===false||!v||v.ok!==true)throw failure(v&&v.code||'UNAVAILABLE')
 if(!Number.isSafeInteger(v.revision)||v.revision<0||!Array.isArray(v.records)||!Array.isArray(v.icons)||!v.settings||typeof v.settings.posterEnabled!=='boolean'||(args.action!=='read'&&v.revision!==args.revision+1))throw failure('UNVERIFIED')
 const supportsStatements=v.supportsStatements===true
 if((supportsStatements&&!Array.isArray(v.statements))||(args.action==='statement'&&!supportsStatements))throw failure('UNVERIFIED')
 const supportsDeleteRecord=v.supportsDeleteRecord===true,deleting=args.action==='deleteRecord'
 if(deleting&&(!supportsDeleteRecord||v.removedId!==args.id||v.records.some(r=>!r||typeof r.id!=='string'||r.id===args.id)))throw failure('UNVERIFIED')
 return {revision:v.revision,settings:v.settings,records:v.records,icons:v.icons,supportsStatements,statements:supportsStatements?v.statements:[],supportsDeleteRecord,...(deleting?{removedId:v.removedId}:{})}
 }catch(e){if(e&&own(errors,e.code))throw e;throw failure('UNAVAILABLE')}}
const reads=new WeakMap()
function read(){const app=getApp(),prev=reads.get(app);if(prev&&prev.session===app._session)return prev.p
 const pending={session:app._session,p:rpc(app,{action:'read'})};pending.session=app._session;reads.set(app,pending)
 pending.p.then(()=>{if(reads.get(app)===pending)reads.delete(app)},()=>{if(reads.get(app)===pending)reads.delete(app)});return pending.p}
async function save(args){const app=await verifiedWriter(args.action==='statement',args.action==='deleteRecord');reads.delete(app)
 try{return await rpc(app,args)}finally{reads.delete(app)}}
async function deleteRecord(revision,id){
 if(!validRecordId(id)||!Number.isSafeInteger(revision)||revision<0)throw failure('INVALID')
 return save({action:'deleteRecord',revision,id})
}
function chooseImage(){return new Promise((res,rej)=>{const good=r=>{const m=r&&r.tempFiles&&r.tempFiles[0],path=m&&(m.tempFilePath||m.path)||r&&r.tempFilePaths&&r.tempFilePaths[0];if(!path)return rej(new Error('未选到图片。'));if(m&&m.size>5*1024*1024)return rej(new Error('图片请小于 5 MB。'));res(path)}
 const fail=e=>/cancel/i.test(e&&e.errMsg||'')?res(''):rej(new Error('选图未完成，请重试。'))
 if(typeof wx.chooseMedia==='function')wx.chooseMedia({count:1,mediaType:['image'],sourceType:['album','camera'],success:good,fail});else wx.chooseImage({count:1,sizeType:['original','compressed'],success:good,fail})})}
async function uploadImage(path){if(!path)throw failure('IMAGE');const app=await verifiedWriter()
 try{const filePath=await upload.prepare(wx,path),f=app.mpServerless.file,v=asset(upload.receipt(await (independent(app)?f.uploadCareImage({filePath}):f.uploadFile({filePath}))));if(!v)throw new Error('IMAGE');return v}catch(e){throw new Error(upload.describe(e))}}
// Cache only public icon references. A missing snapshot is different from an empty one.
const iconKey='fur-icons-v1:'+root
let lastIcons
function cachedIcons(){
 if(lastIcons!==undefined)return lastIcons
 try{
  const saved=wx.getStorageSync(iconKey)
  if(Array.isArray(saved)&&saved.every(i=>i&&typeof i.key==='string'&&asset(i.image)))return lastIcons=saved
 }catch(_){}
 return null
}
function rememberIcons(icons){
 const next=icons.filter(i=>i&&typeof i.key==='string'&&asset(i.image)).map(i=>({key:i.key,image:i.image}))
 if(JSON.stringify(cachedIcons())===JSON.stringify(next))return
 lastIcons=next
 try{wx.setStorageSync(iconKey,next)}catch(_){}
}
function initialIcons(items){
 const saved=cachedIcons()
 return saved===null?items.map(i=>({...i,originalIcon:i.icon,icon:''})):applyIcons(items,saved)
}
function applyIcons(items,icons){const map=Object.create(null);(icons||[]).forEach(i=>{if(i&&asset(i.image))map[i.key]=i.image})
 return items.map(i=>{const local=i.originalIcon||i.icon;return Object.assign({},i,{originalIcon:local,icon:map[i.key]||local})})}
async function uploadStatement(file){
 const docs=require('./statementFile');docs.input(file)
 const app=await verifiedWriter(true)
 try{
  const f=app.mpServerless.file
  const {response,format,bytes}=await docs.send(wx,file,o=>independent(app)?f.uploadCareStatement(o):f.uploadStatement(o))
  const fileUrl=asset(upload.receipt(response))
  if(!fileUrl||!fileUrl.toLowerCase().endsWith('.'+format))throw failure('UNVERIFIED')
  return {fileUrl,format,bytes}
 }catch(e){if(e&&typeof e.message==='string'&&/[\u3400-\u9fff]/.test(e.message))throw e;throw Error('公示文件上传未确认，请检查网络或重新选择文件。')}
}
module.exports={initialIcons,rememberIcons,read,canManage,chooseImage,uploadImage,uploadStatement,asset,applyIcons,deleteRecord,saveStatement:(revision,statement)=>save({action:'statement',revision,statement}),saveSettings:(revision,patch)=>save({action:'settings',revision,patch}),saveRecord:(revision,record)=>save({action:'record',revision,record}),setIcon:(revision,key,image)=>save({action:'icon',revision,key,image})}
