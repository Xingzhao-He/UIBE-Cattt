'use strict'
// The local session guards the UI. Authorization always comes from the selected cloud environment.
const routes=require('./communityRoute'),settings=require('../config/community-environments')
const LIMIT=384*1024, MAX=5*1024*1024, prefix='atlasnote2227_'
// Conservative outgoing budgets; keep the larger legacy readback allowance above.
const UPLOAD_LIMIT=64*1024, REQUEST_LIMIT=96*1024
const validId=s=>typeof s==='string' && /^[0-9a-f]{32}$/.test(s)
const publicName=s=>typeof s==='string' && /^[\u3400-\u9fffA-Za-z0-9_-]{2,16}$/.test(s)?s:''
const validJpeg=s=>typeof s==='string' && s.length<=4*Math.ceil(LIMIT/3) && s.length%4===0 && s.startsWith('/9j/') && /^[A-Za-z0-9+/]+={0,2}$/.test(s)
const jpegBytes=s=>s.length*3/4-(s.endsWith('==')?2:s.endsWith('=')?1:0)
const validUploadJpeg=s=>validJpeg(s)&&jpegBytes(s)<=UPLOAD_LIMIT
function utf8Bytes(s){let n=0;for(const c of s){const p=c.codePointAt(0);n+=p<=127?1:p<=2047?2:p<=65535?3:4}return n}
function payloadTooLarge(e){if(!e)return false;const code=e.code||e.errCode;if(['PARAMETER_TOO_LARGE','REQUEST_TOO_LARGE','PAYLOAD_TOO_LARGE','IMAGE_PAYLOAD_TOO_LARGE'].includes(code))return true
 const text=[e.errMsg,e.message].filter(x=>typeof x==='string').join(' ')
 return /(?:data|payload|parameters?|params?|request(?:\s+(?:body|data|payload))?)\s+(?:exceeds?\s+(?:the\s+)?max(?:imum)?\s+size|(?:is\s+)?too\s+large)/i.test(text)}
const messages={DISABLED:'本版本的留言服务尚未开放。',NOT_CONFIGURED:'留言服务尚未就绪，请稍后再来。',RATE_LIMIT:'今天操作较多，请稍后再试。',UNAUTHENTICATED:'请先用微信登录。',NOT_MEMBER:'微信登录暂未完成，请重试。',ACCOUNT_CHANGED:'当前微信账号已变化，请重新登录。',FORBIDDEN:'当前微信没有这项权限。',UNAVAILABLE:'留言服务暂未响应，请检查网络后重试。',IMAGE:'照片暂未载入，点此重试。',TEST_QUOTA:'留言容量暂满，请稍后再试。',INVALID:'请检查留言、分数及图片。',IMAGE_TOO_LARGE:'请选一张较小的图片（原图不超过 5 MB）。',IMAGE_FORMAT:'图片转为 JPEG 失败，请重选一张 JPG 或 PNG 照片。',STALE:'本次登录已变化，请重新打开。'}
Object.assign(messages,{IMAGE_CONVERT:'照片在本机处理失败，请重试或重新选择。',IMAGE_DIMENSIONS:'照片像素尺寸过大，请缩小后重新选择。',IMAGE_UPLOAD_NETWORK:'照片上传尚未确认，请检查网络后点重试。',IMAGE_UPLOAD:'照片上传未完成，请稍后重试。',IMAGE_CONTEXT_CLOSED:'本次选图已结束，请重新打开留言。'})
messages.IMAGE_PAYLOAD_TOO_LARGE='照片处理后仍超过发送预算，请换一张较小的照片。'
const uploadMessages={IMAGE_EXPIRED:'照片已过期，请移除后重新选择。',NOTE_REMOVED:'原留言已删除，请重新选择照片。',REQUEST_CONFLICT:'这次照片与此前不同，请移除后重新选择。'}
function err(code,msg){return Object.assign(new Error(msg||messages[code]||'操作暂未确认，请稍后重试。'),{code})}
function native(o,method,arg){return new Promise((resolve,reject)=>o[method](Object.assign({},arg,{success:resolve,fail:reject})))}
function pick(o,keys){const r={};for(const k of keys)if(o && Object.prototype.hasOwnProperty.call(o,k))r[k]=o[k];return r}
function makeClient(getwx,config=settings){
 let s=null, seq=0, serial=0, nameRevision=0, noteRev=0, dest='', initialized=null,cleaned=false
 const paths=new Map(), inflight=new Map(),uploads=new Map(),wait=[];let running=0,restoring=null
 let routeKey='',route=null
 const preferenceKey=()=>route&&route.enabled?'mm_notes_login_v1_'+routes.APP+'_'+(route.channel==='develop'?'':route.channel+'_')+route.env:''
 // This opaque actor hint records consent, not a session or grant. Only cloud login issues a UI session.
 function rememberedActor(){try{const k=preferenceKey(),v=k&&getwx().getStorageSync(k);return validId(v)?v:''}catch(_){return ''}}
 function remember(id){try{const k=preferenceKey();if(k)getwx().setStorageSync(k,id)}catch(_){}}
 function forget(){const k=preferenceKey();if(!k)return;try{getwx().removeStorageSync(k)}catch(_){try{getwx().setStorageSync(k,'')}catch(_){}}}
 function hasRememberedLogin(){return active()&&!!rememberedActor()}
 function previewGate(){
   const next=routes.resolve(getwx(),config),key=next.enabled?next.channel+':'+next.env:'disabled'
   if(routeKey&&key!==routeKey){clear();dest='';initialized=null;restoring=null;noteRev++}
   route=next;routeKey=key;return next
 }
 function active(){return previewGate().enabled}
 function guard(){const g=previewGate();if(!g.enabled)throw err('DISABLED',g.hint);return g}
 function session(){return active()?s:null}
 function unlink(path){try{getwx().getFileSystemManager().unlink({filePath:path,fail:()=>{}})}catch(_){}}
 function cleanOld(){if(cleaned)return;cleaned=true;try{const w=getwx(),dir=w.env.USER_DATA_PATH;for(const f of w.getFileSystemManager().readdirSync(dir))if(/^atlasnote2227_[a-z0-9_]+\.jpg$/.test(f))unlink(dir+'/'+f)}catch(_){}}
 function clear(){seq++;s=null;uploads.clear();paths.forEach(unlink);paths.clear()}
 function requestId(){return 'r_'+Date.now().toString(36)+'_'+(++serial).toString(36)+'_'+Math.random().toString(36).slice(2,12)}
 function same(q){previewGate();if(q!==seq)throw err('STALE')}
 async function call(data,beforeCall){
   const g=guard(),key=routeKey;cleanOld();const w=getwx();if(!w.cloud||!w.cloud.callFunction)throw err('UNAVAILABLE','当前微信版本不支持留言，请更新微信后重试。')
   let b;try{
     if(!initialized)initialized=require('./wxInit')(w,g.env).catch(e=>{if(routeKey===key)initialized=null;throw e})
     await initialized
     guard();if(key!==routeKey)throw err('STALE')
     if(beforeCall)beforeCall()
     const envelope=g.channel==='develop'?{atlasNote:data}:{atlasNote:data,atlasChannel:g.serviceChannel||g.channel}
     const request={name:g.name,config:{env:g.env},data:envelope}
     if(data.action==='upload'&&utf8Bytes(JSON.stringify(request))>REQUEST_LIMIT)throw err('IMAGE_PAYLOAD_TOO_LARGE')
     b=(await w.cloud.callFunction(request)).result
     guard();if(key!==routeKey)throw err('STALE')
   }catch(e){if(e&&['DISABLED','STALE','IMAGE_CONTEXT_CLOSED'].includes(e.code))throw e;if(data.action==='upload'&&payloadTooLarge(e))throw err('IMAGE_PAYLOAD_TOO_LARGE');throw err('UNAVAILABLE')}
   if(data.action==='upload'&&b&&b.ok!==true&&payloadTooLarge(b))throw err('IMAGE_PAYLOAD_TOO_LARGE')
   if(b&&b.ok!==true&&b.code==='NOT_MEMBER')throw err('NOT_MEMBER') // Never surface legacy enrollment prompts.
   if(!b || b.ok!==true)throw err(b&&b.code||'UNAVAILABLE',b&&b.message&&!messages[b.code]&&typeof b.message==='string'?b.message.slice(0,120):undefined)
   return b
 }
 async function confirm(explicit,rememberChoice){
   guard();const expected=explicit?'':(s?s.user.username:rememberedActor());if(!explicit&&!expected)return null
   const q=seq,nrev=nameRevision;let r
   try{r=await call({action:'login'})}
   catch(e){if(seq===q){if(['NOT_MEMBER','WECHAT_ONLY','ACCOUNT_CHANGED','UNAUTHENTICATED'].includes(e.code))forget();if(s)clear()}throw e}
   same(q)
   if(!validId(r.enrollmentCode)||typeof r.member!=='boolean'||typeof r.canModerate!=='boolean'||(!r.member&&r.canModerate)){clear();throw err('UNAVAILABLE')}
   if(!r.member){forget();clear();throw err('UNAVAILABLE','微信登录暂未完成，请重试。')}
   if(expected&&expected!==r.enrollmentCode){forget();clear();throw err('ACCOUNT_CHANGED')}
   const role=r.canModerate?'moderator':'member'
   const canManageReviewers=r.canManageReviewers===true&&r.canModerate===true
   if(!s||s.user.username!==r.enrollmentCode||s.user.role!==role||s.user.canManageReviewers!==canManageReviewers){
     clear();s=Object.freeze({token:requestId(),user:Object.freeze({username:r.enrollmentCode,nickname:'当前微信',displayName:publicName(r.displayName),role,canManageReviewers})})
   }else if(nrev===nameRevision && publicName(r.displayName)!==s.user.displayName) replaceName(publicName(r.displayName))
   if(explicit&&rememberChoice)remember(r.enrollmentCode)
   return s
 }
 function restore(){
   const enabled=active(),existing=restoring
   if(enabled&&existing&&existing.q===seq)return existing.promise
   const flight={q:seq,promise:confirm(false,false)};restoring=flight
   const done=()=>{if(restoring===flight)restoring=null};flight.promise.then(done,done)
   return flight.promise
 }
 function replaceName(displayName){s=Object.freeze({token:s.token,user:Object.freeze(Object.assign({},s.user,{displayName}))})}
 async function rename(displayName){
   const current=s,r=await action('rename',{displayName})
   if(!s||!current||s.token!==current.token)throw err('STALE')
   if(!publicName(r.displayName))throw err('UNAVAILABLE','没有收到新署名，请重新打开“我的”核对。')
   nameRevision++;replaceName(r.displayName);return r
 }
 async function action(name,body,need=true,beforeCall){
   guard();const q=seq,x=s;if(need&&!x)throw err('UNAUTHENTICATED')
   const data=Object.assign({},body,{action:name});if(x)data.expectedActor=x.user.username
   try{const r=await call(data,beforeCall);same(q);return r}
   catch(e){if(seq===q&&['ACCOUNT_CHANGED','NOT_MEMBER','WECHAT_ONLY','UNAUTHENTICATED'].indexOf(e.code)>=0&&s){forget();clear()}throw e}
 }
 async function ratingSummaries(ids){
   if(!Array.isArray(ids)||!ids.length||ids.length>50||new Set(ids).size!==ids.length||!Array.from(ids).every(k=>typeof k==='string'&&k===k.trim()&&Array.from(k).length>=1&&Array.from(k).length<=192&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(k)))throw err('INVALID')
   const catIds=ids.slice(),r=await action('ratingSummaries',{catIds},false)
   // Missing or invalid entries mean unavailable, not a genuine zero-review cat.
   if(!Array.isArray(r.items)||r.items.length!==catIds.length)throw err('UNAVAILABLE')
   const items=catIds.map((catId,i)=>{
     const x=r.items[i]
     if(!x||x.catId!==catId||!Number.isSafeInteger(x.count)||x.count<0||
        (x.count===0?x.average!==null:!Number.isFinite(x.average)||x.average<1||x.average>5))throw err('UNAVAILABLE')
     return {catId,count:x.count,average:x.average}
   })
   return {items}
 }
 async function compressed(path,options){
   const w=getwx(),fs=w.getFileSystemManager()
   const st=await native(fs,'stat',{path});if(!st.stats||!st.stats.size||st.stats.size>MAX)throw err('IMAGE_TOO_LARGE')
   const info=await native(w,'getImageInfo',{src:path})
   const dimensions=x=>Number.isSafeInteger(x.width)&&Number.isSafeInteger(x.height)&&x.width>0&&x.height>0
   if(!dimensions(info)||info.width*info.height>48e6)throw err('IMAGE_DIMENSIONS')
   let rejectedDimensions=false,rejectedPayload=false
   async function data(p,knownInfo){const stat=await native(fs,'stat',{path:p});if(!stat.stats||!stat.stats.size)return '';if(stat.stats.size>UPLOAD_LIMIT){rejectedPayload=true;return ''}
     const actual=knownInfo||await native(w,'getImageInfo',{src:p})
     if(!dimensions(actual)||Math.max(actual.width,actual.height)>1440){rejectedDimensions=true;return ''}
     if(!/^(jpg|jpeg)$/i.test(actual.type||''))return ''
     const r=await native(fs,'readFile',{filePath:p,encoding:'base64'});if(validUploadJpeg(r.data))return r.data;if(validJpeg(r.data)&&jpegBytes(r.data)>UPLOAD_LIMIT)rejectedPayload=true;return ''}
   const long=Math.max(info.width,info.height),isJpeg=/^(jpg|jpeg)$/i.test(info.type||''),exportJpeg=options&&options.exportJpeg
   if(long<=1440 && isJpeg){const fast=await data(path,info);if(fast)return fast}
   const plans=[[1200,78],[900,64],[640,50],[480,38],[360,30]].map(([edge,quality])=>{const k=Math.min(1,edge/long);return {width:Math.max(1,Math.round(info.width*k)),height:Math.max(1,Math.round(info.height*k)),quality}})
   async function exported(plan){if(typeof exportJpeg!=='function')return '';let tmp=''
     try{tmp=await exportJpeg(path,{width:plan.width,height:plan.height,quality:plan.quality/100});return typeof tmp==='string'&&tmp?await data(tmp):''}
     catch(e){if(e&&e.code==='IMAGE_CONTEXT_CLOSED')throw err('IMAGE_CONTEXT_CLOSED');return ''}finally{if(typeof tmp==='string'&&tmp&&tmp!==path)unlink(tmp)}}
   for(const plan of plans){
     const {width,height,quality}=plan
     // Ordinary Canvas 2D is the primary non-JPEG conversion path on phones.
     if(!isJpeg){const jpeg=await exported(plan);if(jpeg)return jpeg}
     if(typeof w.compressImage==='function'){let tmp=''
       try{const ret=await native(w,'compressImage',{src:path,quality,compressedWidth:width,compressedHeight:height});tmp=ret.tempFilePath
         const jpeg=tmp&&await data(tmp);if(jpeg)return jpeg}catch(_){}finally{if(tmp&&tmp!==path)unlink(tmp)}
     }
     if(isJpeg){const jpeg=await exported(plan);if(jpeg)return jpeg}
   }
   // Keep the legacy fallback for existing callers; never depend on its export support.
   for(const {width,height,quality} of plans){
     if(typeof w.createOffscreenCanvas==='function'){
       let c,tmp='';try{c=w.createOffscreenCanvas({type:'2d',width,height});const ctx=c.getContext('2d'),im=c.createImage()
         await new Promise((res,rej)=>{const timer=setTimeout(()=>rej(err('IMAGE_FORMAT')),4500);im.onload=()=>{clearTimeout(timer);res()};im.onerror=()=>{clearTimeout(timer);rej(err('IMAGE_FORMAT'))};im.src=path})
         ctx.fillStyle='#ffffff';ctx.fillRect(0,0,width,height);ctx.drawImage(im,0,0,width,height)
         if(typeof c.toDataURL==='function'){const out=c.toDataURL('image/jpeg',quality/100).replace(/^data:image\/jpeg;base64,/,'');if(validUploadJpeg(out))return out;if(validJpeg(out)&&jpegBytes(out)>UPLOAD_LIMIT)rejectedPayload=true}
         if(w.canvasToTempFilePath){const x=await native(w,'canvasToTempFilePath',{canvas:c,width,height,destWidth:width,destHeight:height,fileType:'jpg',quality:quality/100});tmp=x.tempFilePath;const jpeg=tmp&&await data(tmp);if(jpeg)return jpeg}
       }catch(_){}finally{if(tmp&&tmp!==path)unlink(tmp);if(c){c.width=1;c.height=1}}
     }
   }
   throw err(rejectedDimensions?'IMAGE_DIMENSIONS':rejectedPayload?'IMAGE_PAYLOAD_TOO_LARGE':'IMAGE_CONVERT')
 }
 async function upload(path,options){
   guard();if(!s)throw err('UNAUTHENTICATED')
   function current(){if(options&&typeof options.isCurrent==='function'){let active=false;try{active=options.isCurrent()===true}catch(_){}if(!active)throw err('IMAGE_CONTEXT_CLOSED')}}
   const q=seq;let r=uploads.get(path);if(!r){if(uploads.size>=12)uploads.delete(uploads.keys().next().value);r={key:requestId()};uploads.set(path,r)}
   // Retry the identical bytes/ID if the cloud's acknowledgement was lost.
   // A subsequent selection of the same photo after success creates a fresh attachment.
   let data
   try{data=r.bytes||await compressed(path,options)}
   catch(e){throw err(e&&['IMAGE_TOO_LARGE','IMAGE_DIMENSIONS','IMAGE_CONVERT','IMAGE_CONTEXT_CLOSED','IMAGE_PAYLOAD_TOO_LARGE'].includes(e.code)?e.code:'IMAGE_CONVERT')}
   if(!validUploadJpeg(data))throw err('IMAGE_PAYLOAD_TOO_LARGE')
   same(q);current();r.bytes=data
   try{const ret=await action('upload',{data,requestId:r.key},true,current);if(!validId(ret.id))throw err('IMAGE_UPLOAD');uploads.delete(path);return ret.id}
   catch(e){const code=e&&e.code;if(Object.prototype.hasOwnProperty.call(uploadMessages,code))throw err(code,uploadMessages[code]);throw err(code==='UNAVAILABLE'?'IMAGE_UPLOAD_NETWORK':Object.prototype.hasOwnProperty.call(messages,code)?code:'IMAGE_UPLOAD')}
 }
 function drain(){while(running<3&&wait.length){const t=wait.shift();running++;Promise.resolve().then(t.job).then(t.res,t.rej).then(()=>{running--;drain()})}}
 function limited(job){return new Promise((res,rej)=>{wait.push({job,res,rej});drain()})}
 async function image(id){
   guard();if(!validId(id))throw err('INVALID')
   const q=seq,rev=noteRev,key=q+':'+id,flightKey=rev+':'+key;const fresh=()=>{same(q);if(rev!==noteRev)throw err('STALE')};if(inflight.has(flightKey))return inflight.get(flightKey)
   const run=limited(async()=>{fresh();const r=await action('image',{id},false);if(!validJpeg(r.data))throw err('IMAGE');fresh()
     const w=getwx(),fs=w.getFileSystemManager();let fp=paths.get(key)
     if(fp)return fp
     fp=w.env.USER_DATA_PATH+'/'+prefix+requestId()+'.jpg'
     try{await native(fs,'writeFile',{filePath:fp,data:r.data,encoding:'base64'});fresh()}catch(e){unlink(fp);throw e&&e.code?e:err('IMAGE')}
     if(paths.size>=48){const oldest=paths.keys().next().value;unlink(paths.get(oldest));paths.delete(oldest)}
     paths.set(key,fp);return fp
   });inflight.set(flightKey,run);try{return await run}finally{inflight.delete(flightKey)}
 }
 function goLogin(catId){if(!active()||typeof catId!=='string'||!catId||catId.length>192)return false;dest=catId;getwx().switchTab({url:'/pages/mine/mine',fail:()=>{dest=''}});return true}
 function returnToCat(){if(!dest)return false;const cat=dest;dest='';getwx().navigateTo({url:'/pages/catDetail/catDetail?_id='+encodeURIComponent(cat)+'&tab=comments',fail:()=>{dest=cat}});return true}
 const submit=x=>action('submit',pick(x,['catId','catName','comment','stars','images','requestId']))
 async function deleteOwn(id,photoIds=[]){
   if(!validId(id))throw err('INVALID','没有识别到这条留言。')
   const r=await action('deleteOwn',{id})
   if(r.deleted!==true||r.id!==id)throw err('UNAVAILABLE','删除结果尚未确认，请刷新「我的留言」核对。')
   noteRev++
   // These are session-local display copies, never the phone's originals.
   for(const imageId of (Array.isArray(photoIds)?photoIds:[]).filter(validId)){const key=seq+':'+imageId;if(paths.has(key)){unlink(paths.get(key));paths.delete(key)}}
   return r
 }
 const moderate=x=>action('moderate',pick(x,['id','decision','reason','verifiedCatName']))
 async function shelfCall(name,body){
   guard();if(!s||s.user.role!=='moderator')throw err('FORBIDDEN')
   return action(name,body)
 }
 async function ownerAction(name,data,keys){guard();if(!s||s.user.canManageReviewers!==true)throw err('FORBIDDEN');return action(name,pick(data,keys))}
 async function reviewerAccept(data){
   guard()
   if(!data||!validId(data.token))throw err('INVALID')
   const q=seq,identity=await call({action:'login'});same(q)
   if(!validId(identity.enrollmentCode)||s&&s.user.username!==identity.enrollmentCode)throw err('ACCOUNT_CHANGED')
   const r=await call({action:'reviewerAccept',expectedActor:identity.enrollmentCode,token:data.token});same(q)
   if(!r||r.accepted!==true)throw err('UNAVAILABLE')
   return r
 }
 async function reviewerClaim(data){
   guard();if(!data||!validId(data.token))throw err('INVALID','这份邀请已失效。')
   const q=seq,identity=await call({action:'login'});same(q)
   if(!validId(identity.enrollmentCode))throw err('UNAVAILABLE')
   if(s&&s.user.username!==identity.enrollmentCode){forget();clear();throw err('ACCOUNT_CHANGED')}
   const r=await call({action:'reviewerClaim',expectedActor:identity.enrollmentCode,token:data.token});same(q)
   if(!validId(r.id)||typeof r.codeForOwner!=='string'||!/^\d{6}$/.test(r.codeForOwner)||!Number.isSafeInteger(r.expiresAt))throw err('UNAVAILABLE')
   return r
 }
 async function like(id,liked){
   if(!validId(id)||typeof liked!=='boolean')throw err('INVALID')
   const r=await action('like',{id,liked})
   if(r.id!==id||r.liked!==liked||!Number.isSafeInteger(r.likeCount)||r.likeCount<0)throw err('UNAVAILABLE')
   return r
 }
 function notificationReceipt(r){
   if(!r||!Number.isSafeInteger(r.total)||!Number.isSafeInteger(r.read)||!Number.isSafeInteger(r.unread)||r.read<0||r.total<r.read||r.unread!==r.total-r.read)throw err('UNAVAILABLE')
   return r
 }
 async function likeNotifications(){return notificationReceipt(await action('likeNotifications',{}))}
 async function readLikes(through){if(!Number.isSafeInteger(through)||through<0)throw err('INVALID');return notificationReceipt(await action('readLikes',{through}))}
 async function receivedLikes(options={}){
   const before=options.before;if(before!==undefined&&(!Number.isSafeInteger(before)||before<1))throw err('INVALID')
   const r=await action('receivedLikes',before===undefined?{}:{before})
   try{return require('./receivedLikesReceipt')(r,before)}catch(_){throw err('UNAVAILABLE')}
 }
 return {receivedLikes,like,likeNotifications,readLikes,active,previewGate,session,ratingSummaries,hasRememberedLogin,login:opt=>confirm(true,!opt||opt.remember!==false),restore,logout:async()=>{previewGate();forget();clear();dest=''},goLogin,returnToCat,hasLoginTarget:()=>!!dest,requestId,upload,image,submit,moderate,rename,deleteOwn,noteRevision:()=>noteRev,
   shelve:id=>shelfCall('shelve',{id}),shelved:(offset=0)=>shelfCall('shelved',{offset}),
   restoreShelved:(id,shelfExpiresAt)=>shelfCall('restoreShelved',shelfExpiresAt===undefined?{id}:{id,shelfExpiresAt}),
   ownerHandoffStatus:()=>shelfCall('ownerHandoffStatus',{}),
   ownerHandoffStart:x=>ownerAction('ownerHandoffStart',x,['reviewerId']),ownerHandoffCancel:x=>ownerAction('ownerHandoffCancel',x,['id']),
   ownerHandoffAccept:x=>shelfCall('ownerHandoffAccept',pick(x,['id'])),
   reviewerList:()=>ownerAction('reviewerList',{},[]),reviewerCandidates:()=>ownerAction('reviewerCandidates',{},[]),reviewerPromote:x=>ownerAction('reviewerPromote',x,['noteId']),
   reviewerDirect:x=>ownerAction('reviewerDirect',x,['label']),reviewerAccept,reviewerInvite:x=>ownerAction('reviewerInvite',x,['label']),reviewerClaim,reviewerApprove:x=>ownerAction('reviewerApprove',x,['id','codeForOwner']),
   reviewerCancel:x=>ownerAction('reviewerCancel',x,['id']),reviewerRemove:x=>ownerAction('reviewerRemove',x,['id']),
   list:(catId,offset=0)=>action('list',{catId,offset},false),mine:(offset=0)=>action('mine',{offset}),queue:(offset=0)=>action('queue',{offset})}
}
module.exports=Object.assign({makeClient},makeClient(()=>wx))

