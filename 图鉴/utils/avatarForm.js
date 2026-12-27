'use strict'
const media=require('./photos'),readback=require('./uploadReadback')
const owner=require('./avatarOwner')
const uploadDiag=require('./uploadDiagnostics')
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k)
const noName=()=>({avatarAdmin:false,avatarBusy:false,avatarHint:'',avatarError:'',avatarPreviewUrl:'',avatarChoices:[],avatarChanged:false})
const remote=s=>!!media.customAvatar(s)
const local=s=>typeof s==='string'&&s.length<=4096&&!/[\x00-\x1f]/.test(s)&&(/^(?:wxfile|ttfile):\/\//.test(s)||/^https?:\/\/(?:tmp|usr)(?:\/|:)/.test(s)||/^\/(?!\/)/.test(s))
function userId(v){
 if(typeof v==='string'&&v.length&&v.length<=192)return v
 if(v&&!Array.isArray(v)&&typeof v==='object'&&Object.keys(v).length===1&&typeof v.$oid==='string'&&/^[0-9a-f]{24}$/i.test(v.$oid))return v.$oid.toLowerCase()
 return ''
}
// The reviewer of student comments is NOT an atlas administrator.
async function atlasActor(){
 const app=getApp()
 if(app.globalData.isAdministrator!==true)return ''
 if(app.ensureSession)await app.ensureSession()
 const u=await app.mpServerless.user.getInfo({authProvider:'wechat_openapi'})
 const id=userId(u&&u.result&&u.result.user&&u.result.user.userId)
 if(!id||u.success===false||u.errCode)return ''
 const r=await app.mpServerless.db.collection('UIBECATAdministrator').find({userId:id},{limit:1})
 return app.globalData.isAdministrator===true&&r&&r.success!==false&&!r.errCode&&Array.isArray(r.result)&&r.result.some(v=>userId(v&&v.userId)===id)?id:''
}
function original(p){return (p._raw&&remote(p._raw.avatarUrl))?p._raw.avatarUrl:''}
function allowed(p){return !p._gone&&p.data.loaded&&getApp().globalData.isAdministrator===true}
function view(p){
 if(!p._avatar||p._gone)return
 const a=p._avatar,changed=a.draft!==undefined,url=changed?a.draft:original(p)
 const cat=Object.assign({},p.data.cat,{avatarUrl:url})
 p.setData({avatarPreviewUrl:url,avatarChoices:media.avatarCandidates(cat,p.data.url),avatarChanged:changed})
}
function make(deps={}){
 const auth=deps.auth||atlasActor,upload=deps.upload||(path=>getApp().mpServerless.file.uploadFile({filePath:path})),read=deps.read||readback.read
 const toast=text=>wx.showToast({title:text,icon:'none'})
 const getActor=async()=>{try{return await auth()||''}catch(_){return ''}}
 function clear(p){p._avatar={job:null,draft:undefined,actor:''};p.setData(noName());view(p)}
 async function refresh(p){
   if(!p._avatar||!allowed(p))return
   const a=p._avatar,actor=await getActor();if(p._gone||p._avatar!==a)return
   if(!allowed(p)||!actor||a.actor&&a.actor!==actor){clear(p);return}
   a.actor=actor;p.setData({avatarAdmin:true});view(p)
 }
 function active(p,job){return p._avatar&&p._avatar.job===job&&allowed(p)}
 function done(p,job,error=''){if(!p._gone&&p._avatar&&p._avatar.job===job){p._avatar.job=null;p.setData({avatarBusy:false,avatarHint:'',avatarError:error})}}
 function stage(p,url){const a=p._avatar,source=p._raw
   // If an absent legacy field was temporarily replaced then reset, restore absence, not an empty field.
   a.draftOwner=a.job&&a.job.owner; a.draft=(url===original(p)&&(!source||!own(source,'avatarUrl')||!source.avatarUrl||remote(source.avatarUrl)))?undefined:url;view(p)
 }
 function start(p,select){
   if(p._gone)return
   function explain(msg){p.setData({avatarError:msg});toast(msg)}
   if(!owner.top(p))return explain('当前不是这只猫的编辑页，请返回档案后重开。')
   if(!allowed(p)||!p.data.avatarAdmin||!p._avatar||!p._avatar.actor)return explain('尚未确认图鉴管理员身份，请返回档案后重开。')
   if(p._choosing||p._batch)return explain('请先完成或取消其他照片的选择或上传。')
   if(p.data.saving||p._inserted||p._uncertain)return explain('请先核对当前档案的保存结果。')
   if(p._avatar.job)return explain('上一项头像操作尚未结束。')
   const a=p._avatar,claim=owner.issue(p);if(!claim){toast('当前档案已变化，请返回后重开');return}
   const job={phase:select?'select':'auth',owner:claim,actor:a.actor};a.job=job;p.setData({avatarBusy:true,avatarError:'',avatarHint:select?'请选择照片。':'正在确认管理员身份…'})
   return job
 }
 async function begin(p){
   const job=start(p,false);if(!job)return
   const actor=await getActor()
   if(!active(p,job)||!owner.top(p)){done(p,job);return}
   if(!actor||actor!==job.actor){clear(p);toast('请返回图鉴重新核实管理员身份');return}
   return job
 }
 function choose(){
   // Opening an OS picker is local. Keep it in the original user gesture; once
   // a crop is accepted, recheck the live actor before any upload and save.
   const p=this,job=start(p,true);if(!job)return
   function fail(text){done(p,job,text)}
   let src=['album','camera'];try{if((wx.getDeviceInfo?wx.getDeviceInfo():wx.getSystemInfoSync()).platform==='devtools')src=['album']}catch(_){}
   try{wx.chooseMedia({count:1,mediaType:['image'],sourceType:src,sizeType:['original','compressed'],
    fail:e=>{const msg=String(e&&e.errMsg||'');fail(/cancel/i.test(msg)?'':/auth|permission|denied/i.test(msg)?'微信未获得照片权限，请在设置中允许访问相册后再试。':'选图窗口未能打开，请再点一次「选图并裁剪」。')},
    success:r=>{
     if(!active(p,job)||job.phase!=='select'){done(p,job);return}
     if(!owner.top(p)||!owner.owns(p,job.owner)){fail('已离开原猫咪档案，本次选图已取消。');return}
     const paths=r&&r.tempFiles;const path=Array.isArray(paths)&&paths.length===1&&paths[0]&&paths[0].tempFilePath
     if(!local(path)){fail('请选择一张本机图片。');return}
     job.phase='crop';p.setData({avatarHint:'已选好照片，正在打开裁剪页…'})
     try{wx.navigateTo({url:'/pages/avatarCrop/avatarCrop',events:{
       avatarCropCancelled:()=>{if(job.phase==='crop')done(p,job)},
       avatarCropped:async item=>{
        if(!active(p,job)||job.phase!=='crop')return
        if(!owner.inFlow(p,job.owner)||!owner.same(item&&item.owner,job.owner)){fail('这不是当前猫咪的裁剪结果，原头像未改变。');return}
        if(!item||!local(item.path)||item.width!==512||item.height!==512){fail('未取得裁剪结果，请重新选择。');return}
        job.phase='upload';p.setData({avatarHint:'正在核对档案并上传裁好的头像…'})
        try{
         if((await getActor())!==job.actor||!active(p,job)||!owner.inFlow(p,job.owner))throw Error('denied')
         const url=uploadDiag.receipt(await upload(item.path))
         if(!active(p,job)||!remote(url))throw Error('invalid')
         try{await read(p,url)}catch(_){throw Object.assign(new Error('readback'),{code:'UPLOAD_READBACK'})}
         if(!active(p,job))return
         if((await getActor())!==job.actor||!active(p,job)||!owner.inFlow(p,job.owner))throw Error('denied')
         stage(p,url);done(p,job)
        }catch(e){fail(e&&e.message==='denied'?'本次管理员身份未核实，原头像未替换。':(e&&e.code==='UPLOAD_READBACK'?'头像已上传，暂未能显示':uploadDiag.describe(e))+'。原头像未替换。')}
        finally{doneIfRevoked(p,job)}
       }
      },success:r=>{if(!active(p,job))return
        try{r.eventChannel.emit('avatarSource',{path,owner:job.owner})}catch(_){fail('裁剪页没有收到图片，请重试。')}
      },fail:()=>fail('裁剪页未能打开，请重试。')})}catch(_){fail('裁剪页未能打开，请重试。')}
    }})}catch(_){fail('选择图片失败，请重试。')}
 }
 function doneIfRevoked(p,job){if(!p._gone&&p._avatar&&p._avatar.job===job&&!allowed(p))clear(p)}
 async function reset(){
   const p=this;if(!p.data.avatarPreviewUrl)return
   const job=await begin(p);if(!job)return
   try{wx.showModal({title:'恢复默认头像？',content:'头像将按原图鉴规则显示，相册不变。提交档案后生效。',success:r=>{
     if(r.confirm&&active(p,job)&&owner.top(p)&&owner.owns(p,job.owner))stage(p,'')
     done(p,job)
   },fail:()=>done(p,job)})}catch(_){done(p,job)}
 }
 async function mayWrite(p){
   const a=p._avatar;if(!a||a.draft===undefined)return true
   const actor=await getActor()
   if(!owner.owns(p,a.draftOwner)||!owner.top(p)){if(!p._gone&&p._avatar===a)clear(p);toast('当前档案已变化，头像未保存');return false}
   if(!actor||!allowed(p)||p._avatar!==a||actor!==a.actor){if(!p._gone&&p._avatar===a)clear(p);toast('管理员身份已变化，请重新打开档案');return false}
   return true
 }
 return {flags:noName,clear,refresh,view,choose,reset,mayWrite}
}
module.exports={make,atlasActor}
