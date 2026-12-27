'use strict'
const {createHash}=require('crypto'), jpeg=require('./vendor/jpeg-js')
const aliases=require('./aliases'),reviewers=require('./reviewers')
const APP='touristappid',ENV='cloud1-d3gy3jpx2a51608c2', MAX=384*1024, DAY=86400000
const hash=s=>createHash('sha256').update(s).digest('hex'), enroll=c=>hash('cat-community-trial-v1\0'+c.APPID+'\0'+c.OPENID).slice(0,32)
const ok=(x={})=>({ok:true,...x}),error=(code,message)=>({ok:false,code,message})
const bad=()=>error('INVALID','请检查星级、留言和图片。'),denied=()=>error('FORBIDDEN','当前微信没有这项权限。'),missing=()=>error('NOT_FOUND','没有这条记录或无权查看。')
const quota=()=>error('TEST_QUOTA','独立测试环境已达本次联测限额。')
const conflict=()=>error('REQUEST_CONFLICT','同一请求的内容已有变化，请刷新确认。')
const fresh=()=>({scope:'N227v2',v:0,seq:0,notes:[],pics:[]}), pass=reply=>({reply})
const text=(s,min,max)=>typeof s==='string'&&s===s.trim()&&Array.from(s).length>=min&&Array.from(s).length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(s)
const id=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s), rid=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(s)
const details=require('./likeDetails')
const fields={receivedLikes:['before'],like:['id','liked'],likeNotifications:[],readLikes:['through'],...reviewers.keys,login:[],rename:['displayName'],ratingSummaries:['catIds'],list:['catId','offset'],mine:['offset'],queue:['offset'],shelved:['offset'],shelve:['id'],restoreShelved:['id','shelfExpiresAt'],image:['id'],upload:['data','requestId'],submit:['catId','catName','comment','stars','images','requestId'],moderate:['id','decision','reason','verifiedCatName'],deleteOwn:['id']}
// A shelf is review metadata, not an author's moderation status. The timestamp remains
// on the note after expiry as an exclusion marker; no timer, destructive cleanup or copy.
const onShelf=n=>Object.prototype.hasOwnProperty.call(n,'shelfExpiresAt')
const recoverable=(n,at)=>onShelf(n)&&Number.isSafeInteger(n.shelfExpiresAt)&&n.shelfExpiresAt>at
const reviewAction=a=>['queue','shelved','shelve','restoreShelved','moderate'].includes(a)
const expired=()=>error('SHELF_EXPIRED','这条留言已超过48小时，已从审核列表移除。')
const changed=()=>error('REVIEW_CHANGED','这条留言的审核位置已变化，请刷新列表。')
const gone=()=>error('NOTE_REMOVED','这条留言已删除，请重新发起新的留言。')
const mark=(kind,id)=>kind+id
const legacyName=(s,owner)=>{const p=aliases.profile(s,owner);return p.priorDefault||p.defaultName}
const shape=(n,priv,state)=>Object.assign({likeCount:(n.likes||[]).length,id:n.id,catId:n.catId,catName:n.catName,comment:n.comment,stars:n.stars,images:n.images,status:n.status,createdAt:n.createdAt,authorName:n.authorName||legacyName(state,n.owner)}, priv?{reason:n.reason}:{})
const noteSummary=rows=>{const m=new Map();for(const n of rows)if(n.stars!==null&&(!m.has(n.owner)||n.seq>m.get(n.owner).seq))m.set(n.owner,n)
 return {count:m.size,average:m.size?Math.round(10*[...m.values()].reduce((s,n)=>s+n.stars,0)/m.size)/10:null}}
function cleanJpeg(encoded){
 if(typeof encoded!=='string'||encoded.length>MAX*4/3||encoded.length<8||encoded.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))return null
 const raw=Buffer.from(encoded,'base64')
 if(raw.toString('base64')!==encoded||raw[0]!==255||raw[1]!==216||raw[raw.length-2]!==255||raw[raw.length-1]!==217)return null
 try{
  const frame=jpeg.decode(raw,{useTArray:true,formatAsRGBA:true,tolerantDecoding:false,maxResolutionInMP:4,maxMemoryUsageInMB:80})
  if(!frame.width||!frame.height||frame.width>4096||frame.height>4096)return null
  // Drop all APP/EXIF, ICC, user comments and other input metadata.
  for(const quality of [76,52,30]){const bytes=jpeg.encode({width:frame.width,height:frame.height,data:frame.data},quality).data;if(bytes.length<=MAX)return Buffer.from(bytes).toString('base64')}
 }catch(_){}
 return null
}
async function serve(e,c,config,store,clock){
 const now=clock()
 if(!c||c.APPID!==APP||typeof c.OPENID!=='string'||!c.OPENID.trim()||c.OPENID!==c.OPENID.trim()||c.FROM_APPID&&c.FROM_APPID!==APP||c.FROM_OPENID&&c.FROM_OPENID!==c.OPENID)return error('WECHAT_ONLY','请从贸猫猫小程序用微信登录。')
 if(config.runtime!==ENV||c.ENV&&c.ENV!==ENV||!Array.isArray(config.moderators)||config.moderators.length>1||!config.moderators.every(id))return error('TEST_ENV_REQUIRED','未连接已核准的测试环境。')
 if(!e||typeof e!=='object'||Array.isArray(e)||!Object.prototype.hasOwnProperty.call(fields,e.action))return bad()
 const a=e.action,me=enroll(c),seed=config.moderators[0]||''
 if(!Object.keys(e).every(k=>k==='action'||k==='expectedActor'||fields[a].includes(k)))return bad()
 if(Object.prototype.hasOwnProperty.call(reviewers.keys,a))return reviewers.manage(e,me,seed,store,clock)
 // A WeChat identity attested by this project's cloud runtime is sufficient for a student.
 // Management continues to require the configured owner or a current server-side reviewer grant.
 const permit=s=>reviewers.has(s,me,seed)
 const needsLive=!!seed&&(reviewAction(a)||a==='login'||a==='image')
 const auth=needsLive&&a!=='image'&&await reviewers.snapshot(store)
 const mod=!!auth&&permit(auth),manager=!!auth&&reviewers.current(auth,seed)===me
 const ensureProfiles=s=>aliases.ensure(s,config.moderators.concat([me],s.notes.filter(x=>!x.authorName).map(x=>x.owner)))
 // Recheck delegated review privileges within the transaction so concurrent revocation wins.
 const authStore=store,needAtWrite=reviewAction(a)
 if(needAtWrite)store={read:(aliases=false)=>authStore.read(aliases,true),blob:k=>authStore.blob(k),
    change:(fn,aliases=false,roles=false,receipt)=>authStore.change(s=>permit(s)?fn(s):pass(denied()),aliases,true,receipt)}

 if(a==='login'){
  // enrollmentCode is an opaque legacy session key, not an invitation or proof of privilege.
  const result=ok({enrollmentCode:me,registrationRequired:false,member:true,canModerate:mod,canManageReviewers:manager,canDeleteOwn:true})
  const state=await store.read(true),current=aliases.profile(state,me)
  if(current)return {...result,displayName:current.displayName}
  return store.change(s=>{const changed=ensureProfiles(s);return {write:changed,profilesOnly:true,reply:{...result,displayName:aliases.profile(s,me).displayName}}},true)
 }
 if(e.expectedActor!==undefined&&e.expectedActor!==me||(!['list','image','ratingSummaries'].includes(a)&&e.expectedActor!==me))return error('ACCOUNT_CHANGED','当前微信已变化，请重新登录。')
 if(reviewAction(a)&&!mod)return denied()
 if(a==='shelve'||a==='restoreShelved'){
  if(!id(e.id)||e.shelfExpiresAt!==undefined&&(!Number.isSafeInteger(e.shelfExpiresAt)||e.shelfExpiresAt<=0))return bad()
  return store.change(s=>{
   const n=s.notes.find(n=>n.id===e.id),at=clock()
   if(!n)return pass(missing());if(n.status!=='pending')return pass(changed())
   if(onShelf(n)&&!recoverable(n,at))return pass(expired())
   if(a==='shelve'){
    if(onShelf(n))return pass(ok({shelfExpiresAt:n.shelfExpiresAt}))
    n.shelfExpiresAt=at+2*DAY;return {write:true,reply:ok({shelfExpiresAt:n.shelfExpiresAt})}
   }
   if(!onShelf(n)||e.shelfExpiresAt!==undefined&&n.shelfExpiresAt!==e.shelfExpiresAt)return pass(changed())
   delete n.shelfExpiresAt;return {write:true,reply:ok()}
  })
 }
 if(a==='ratingSummaries'){
  const ids=e.catIds
  if(!Array.isArray(ids)||!ids.length||ids.length>50||!Array.from(ids).every(k=>text(k,1,192))||new Set(ids).size!==ids.length)return bad()
  // This endpoint reads only the notes snapshot, never identities, role registries or photo blobs.
  const groups=new Map(ids.map(k=>[k,[]])),s=await store.read()
  for(const n of s.notes)if(n.status==='approved'&&groups.has(n.catId))groups.get(n.catId).push(n)
  return ok({items:ids.map(catId=>({catId,...noteSummary(groups.get(catId))}))})
 }
 if(a==='deleteOwn'){
  if(!id(e.id))return bad()
  const ack=ok({deleted:true,id:e.id}),receipt=mark('n',e.id)
  return store.change(s=>{
   if(s.erasedBy)return pass(s.erasedBy===me?ack:missing())
   const n=s.notes.find(x=>x.id===e.id)
   if(!n||n.owner!==me||!['pending','approved','rejected'].includes(n.status))return pass(missing())
   // Select by BOTH ownership and note binding, never by caller-supplied file ids.
   const pics=s.pics.filter(p=>p.note===n.id&&p.owner===me)
   if(pics.length>3||pics.some(p=>!id(p.id)))return pass(error('DATA_CONFLICT','配图状态异常，留言未删除。'))
   const ids=new Set(pics.map(p=>p.id))
   if(s.notes.some(x=>x.id!==n.id&&Array.isArray(x.images)&&x.images.some(k=>ids.has(k))))return pass(error('DATA_CONFLICT','配图引用冲突，留言未删除。'))
   s.notes=s.notes.filter(x=>x.id!==n.id);s.pics=s.pics.filter(p=>!ids.has(p.id))
   // Earlier grants stored excerpts but not source IDs. Match the snapshot on those grants.
   const short=(v,len)=>Array.from(v||'').slice(0,len).join('')
   for(const g of s.roles?s.roles.grants:[]){
    if(g.actor===me&&(g.sourceNoteId===n.id||!g.sourceNoteId&&g.sourceCatName===short(n.catName,64)&&g.sourceExcerpt===short(n.comment,48))){
     delete g.sourceNoteId;delete g.sourceCatName;delete g.sourceExcerpt
    }
   }
   return {write:true,reply:ack,erase:{owner:me,noteId:n.id,pics:[...ids],createdAt:n.createdAt}}
  },false,true,{key:receipt,owner:me,at:now})
 }
 if(a==='receivedLikes')return details.read(await store.read(),me,e,hash)
 if(a==='likeNotifications'||a==='readLikes'){
  const view=s=>{const d=(s.likeInboxes||{})[me]||{total:0,read:0};return ok({total:d.total,read:d.read,unread:d.total-d.read})}
  if(a==='likeNotifications')return view(await store.read())
  if(!Number.isSafeInteger(e.through)||e.through<0)return bad()
  return store.change(s=>{const d=(s.likeInboxes||{})[me]||{total:0,read:0};if(e.through>d.total)return pass(bad());if(e.through<=d.read)return pass(view(s));s.likeInboxes=s.likeInboxes||{};s.likeInboxes[me]={...d,read:e.through};return {write:true,reply:view(s)}})
 }
 if(a==='like'){
  if(!id(e.id)||typeof e.liked!=='boolean')return bad()
  return require('./transactionRetry').retryConflict(()=>store.change(s=>{
   const n=s.notes.find(n=>n.id===e.id);if(!n||n.status!=='approved')return pass(missing())
   const likes=n.likes||[],history=n.likeHistory||[],liked=likes.includes(me)
   if(liked===e.liked)return pass(ok({id:e.id,liked,likeCount:likes.length}))
   // Keep the isolated test snapshot bounded; the release service uses separate documents.
   if(e.liked&&!history.includes(me)&&history.length>=1000)return pass(quota())
   n.likes=e.liked?likes.concat(me):likes.filter(x=>x!==me)
   if(e.liked&&!history.includes(me)){
    n.likeHistory=history.concat(me)

   }
   ensureProfiles(s);details.record(s,n,me,e.liked,!history.includes(me),now,aliases.profile(s,me).displayName)
   // Leave ample room for other legacy snapshot fields under the database document limit.
   if(e.liked&&Buffer.byteLength(JSON.stringify(s),'utf8')>512*1024)return pass(quota())
   return {write:true,reply:ok({id:e.id,liked:e.liked,likeCount:n.likes.length})}
  },true))
 }
 if(a==='rename'){
  return store.change(s=>{const allocated=ensureProfiles(s),p=aliases.profile(s,me),prev=p.displayName,reply=me===seed&&e.displayName==='MM-0227'?aliases.personal0227(s,me):aliases.rename(s,me,e.displayName)
   return {write:reply.ok&&(allocated||p.displayName!==prev),profilesOnly:true,reply}
  },true)
 }
 if(['mine','list','queue','shelved'].includes(a)){
  const off=e.offset===undefined?0:e.offset
  if(!Number.isSafeInteger(off)||off<0||off>100000||a==='list'&&!text(e.catId,1,192))return bad()
  const reply=s=>{const at=clock(),rows=s.notes.filter(n=>a==='list'?n.status==='approved'&&n.catId===e.catId:a==='mine'?n.owner===me:n.status==='pending'&&(a==='shelved'?recoverable(n,at):!onShelf(n))).sort((x,y)=>y.seq-x.seq)
   const v={items:rows.slice(off,off+20).map(n=>a==='shelved'?{...shape(n,true,s),shelfExpiresAt:n.shelfExpiresAt}:{...shape(n,a!=='list',s),...(a==='list'?{liked:e.expectedActor===me&&(n.likes||[]).includes(me)}:{})}),hasMore:off+20<rows.length}
   if(a==='shelved')v.serverNow=at
   if(a==='list')v.summary=noteSummary(rows);return ok(v)}
  const s=await store.read(true);if(needAtWrite&&!permit(s))return denied()
  if(s.notes.some(n=>!n.authorName&&!aliases.profile(s,n.owner)))return store.change(next=>({write:ensureProfiles(next),profilesOnly:true,reply:reply(next)}),true)
  return reply(s)
 }
 if(a==='image'){
  if(!id(e.id))return bad()
  const s=await authStore.read(false,needsLive);const p=s.pics.find(x=>x.id===e.id),n=p&&p.note?s.notes.find(n=>n.id===p.note):null
  const visible=(s,p,n)=>p&&(n&&n.status==='approved'||e.expectedActor===me&&(p.owner===me||permit(s)&&n&&n.status==='pending'&&(!onShelf(n)||recoverable(n,clock()))))
  if(!visible(s,p,n)||!p.note&&p.createdAt<now-DAY)return missing()
  const data=await store.blob(e.id)
  if(typeof data!=='string'||data.length>MAX*4/3)return missing()
  if(n&&n.status==='pending'&&p.owner!==me){
   // The network read can span a reviewer removal, note removal or shelf expiry.
   const latest=await authStore.read(false,true),pic=latest.pics.find(x=>x.id===e.id),note=pic&&latest.notes.find(x=>x.id===pic.note)
   return visible(latest,pic,note)?ok({data}):missing()
  }
  return visible(s,p,n)?ok({data}):missing()
 }
 if(a==='upload'){
  if(!rid(e.requestId)||typeof e.data!=='string'||e.data.length>MAX*4/3)return bad()
  const key=hash('photo\0'+me+'\0'+e.requestId).slice(0,32),fingerprint=hash(e.data)
  const check=p=>p.fingerprint!==fingerprint?conflict():p.note||p.createdAt>=now-DAY?ok({id:key}):error('IMAGE_EXPIRED','照片已过期，请重新选择。')
  const snap=await store.read();const before=snap.pics.find(p=>p.id===key);if(before)return check(before)
  const data=cleanJpeg(e.data);if(!data)return error('IMAGE_FORMAT','请选择压缩后的静态 JPEG 图片（不超过 384 KB、400 万像素）。')
  return store.change(s=>{
   if(s.erasedBy)return pass(gone())
   const old=s.pics.find(p=>p.id===key);if(old)return pass(check(old))
   const expired=s.pics.find(p=>p.owner===me&&!p.note&&p.createdAt<now-DAY)
   const keep=expired?s.pics.filter(p=>p!==expired):s.pics
   if(keep.length>=60||keep.filter(p=>p.owner===me).length>=32||keep.filter(p=>p.owner===me&&!p.note).length>=8)return pass(quota())
   s.pics=keep.concat({id:key,owner:me,note:null,createdAt:now,fingerprint})
   return {reply:ok({id:key}),write:true,put:{id:key,data},rm:expired&&expired.id}
  },false,false,mark('p',key))
 }
 if(a==='submit'){
  if(!rid(e.requestId)||!text(e.catId,1,192)||!text(e.catName,1,100)||!text(e.comment,1,200)||!(e.stars===null||Number.isInteger(e.stars)&&e.stars>=1&&e.stars<=5)||!Array.isArray(e.images)||e.images.length>3||!e.images.every(id)||new Set(e.images).size!==e.images.length)return bad()
  const key=hash('note\0'+me+'\0'+e.requestId).slice(0,32), fingerprint=hash(JSON.stringify([e.catId,e.catName,e.comment,e.stars,e.images]))
  return store.change(s=>{
   if(s.erasedBy)return pass(gone())
   const old=s.notes.find(n=>n.id===key);if(old)return pass(old.fingerprint===fingerprint?ok({id:key}):conflict())
   if(s.notes.length>=180||s.notes.filter(n=>n.owner===me&&n.createdAt>now-DAY).length+(s.recentErasedCount||0)>=40)return pass(quota())
   const imgs=e.images.map(id=>s.pics.find(p=>p.id===id));if(imgs.some(p=>!p||p.owner!==me||p.note||p.createdAt<now-DAY))return pass(error('IMAGE_UNAVAILABLE','有图片已失效，请重新选择。'))
   imgs.forEach(p=>{p.note=key})
   ensureProfiles(s)
   s.notes.push({id:key,owner:me,authorName:aliases.profile(s,me).displayName,catId:e.catId,catName:e.catName,comment:e.comment,stars:e.stars,images:e.images.slice(),seq:++s.seq,createdAt:now,status:'pending',reason:'',fingerprint})
   return {reply:ok({id:key}),write:true}
  },true,false,{key:mark('n',key),owner:me,at:now})
 }
 if(a==='moderate'){
  const approve=e.decision==='approve',status=approve?'approved':'rejected'
  if(!id(e.id)||!approve&&e.decision!=='reject'||approve&&!text(e.verifiedCatName,1,100)||!approve&&!text(e.reason,1,120))return bad()
  return store.change(s=>{
   const n=s.notes.find(n=>n.id===e.id);if(!n)return pass(missing())
   const reason=approve?'':e.reason
   if(n.status!=='pending')return pass(n.status===status&&n.reason===reason&&(!approve||n.catName===e.verifiedCatName)?ok():error('ALREADY_REVIEWED','该条留言已审核，请刷新。'))
   if(onShelf(n))return pass(recoverable(n,clock())?changed():expired())
   n.status=status;n.reason=reason;if(approve)n.catName=e.verifiedCatName
   return {reply:ok(),write:true}
  })
 }
 return bad()
}
// An exhausted shared test registry must not be misreported as an identity/enrollment error.
async function run(e,c,config,store,time=Date.now){
 try{return await serve(e,c,config,store,typeof time==='function'?time:()=>time)}catch(err){if(err&&err.code==='ALIAS_CAPACITY')return quota();throw err}
}
module.exports={run,enroll,APP,ENV,fresh,MAX,cleanJpeg}
