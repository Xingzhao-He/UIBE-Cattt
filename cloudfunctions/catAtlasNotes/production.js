'use strict'
const crypto=require('crypto'),cleanJpeg=async data=>require('./jpeg').cleanJpeg(data),MAX=384*1024,names=require('./aliases'),reviewers=require('./reviewers'),{verified}=require('./bootstrap')
const APP='touristappid',OLD='example-dev-env',DAY=86400000
const hash=s=>crypto.createHash('sha256').update(s).digest('hex'),key=(...s)=>hash(JSON.stringify(s)).slice(0,32),actor=c=>hash('cat-community-trial-v1\0'+c.APPID+'\0'+c.OPENID).slice(0,32)
const hex=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s),req=s=>typeof s==='string'&&/^[\w-]{1,128}$/.test(s),txt=(s,n)=>typeof s==='string'&&s===s.trim()&&s.length>0&&Array.from(s).length<=n&&!/[\x00-\x1f\x7f]/.test(s)
const ok=(v={})=>({ok:true,...v}),err=(code,message)=>({ok:false,code,message}),missing=()=>err('NOT_FOUND','这条内容不存在或当前微信无权查看。'),deny=()=>err('FORBIDDEN','当前微信没有这项权限。'),bad=()=>err('INVALID','请核对这次提交的信息。'),setup=()=>err('NOT_CONFIGURED','留言服务尚未就绪。'),limit=()=>err('RATE_LIMIT','操作较多，请稍后再试。')
function settings(c,e){const env=e.MM_NOTES_ENV,runtime=e.TCB_ENV||c&&c.ENV,channel=e.MM_NOTES_CHANNEL,seed=e.MM_NOTES_OWNER_SEED
 if(!c||!env||env==='example-cloud-env'||env==='retired-env'||runtime!==env||c.ENV&&c.ENV!==env||!['trial','release'].includes(channel)||channel==='release'&&env===OLD||!hex(seed))return null
 return {env,channel,seed}}
const details=require('./likeDetails')
const actions={receivedLikes:['before'],like:['id','liked'],likeNotifications:[],readLikes:['through'],...reviewers.keys,login:[],rename:['displayName'],submit:['requestId','catId','catName','comment','stars','images'],upload:['requestId','data'],image:['id'],queue:['offset'],mine:['offset'],shelved:['offset'],list:['catId','offset'],ratingSummaries:['catIds'],deleteOwn:['id'],moderate:['id','decision','reason','verifiedCatName'],shelve:['id'],restoreShelved:['id','shelfExpiresAt']}
const publicRow=(n,priv)=>({likeCount:n.likeCount||0,id:n._id,authorName:n.authorName,catName:n.catName,catId:n.catId,stars:n.stars,comment:n.comment,images:n.images,createdAt:n.createdAt,status:n.status,...(priv?{reason:n.reason}:{})})
const newest=[['order','desc']],sumView=d=>({count:d?d.count:0,average:d&&d.count?Math.round(10*d.sum/d.count)/10:null}),statKey=cat=>key('stat',cat)
const rank=(a,b)=>a>b?1:a===b?0:-1
async function profile(t,me,seed){const k=key('profile',me),old=await t.get(k);if(old)return old
 // Stable default in a reserved namespace, one name doc per owner. Hash collision retries are local & bounded.
 for(let i=0;i<5;i++){const name=me===seed?'MM-0227':'MM-'+hash(me+':'+i).slice(0,12).toUpperCase(),nk=key('name',name.toLowerCase()),n=await t.get(nk)
  if(n&&n.owner!==me){if(me===seed)throw Error('reserved name occupied');continue}
  const p={type:'profile',owner:me,displayName:name,defaultName:name};await t.put(nk,{type:'name',owner:me});await t.put(k,p);return p}throw Error('name collision')}
async function rename(t,me,seed,v){const p=await profile(t,me,seed),raw=names.rename({profiles:[{...p}]},me,v)
 if(!raw.ok)return raw;const label=raw.displayName;if(label===p.displayName)return raw
 if(/^mm[-_][a-f0-9]{12}$/i.test(label)&&label!==p.defaultName)return err('NAME_RESERVED','这个署名为系统保留。')
 const k=key('name',label.toLowerCase()),current=await t.get(k)
 if(current&&current.owner!==me)return err('NAME_TAKEN','此署名已被使用。')
 const prev=key('name',p.displayName.toLowerCase());await t.put(k,{type:'name',owner:me});if(prev!==k&&p.displayName!==p.defaultName)await t.del(prev)
 await t.put(key('profile',me),{...p,displayName:label});return raw}
async function roleState(t,c){const [r,z]=await Promise.all([t.get('roles'),t.get('seal')]);return verified(r,z,c)}
// Ratings: keep a doubly-linked ordered chain of approved scored notes per (cat,author).
// More recent submissions can be approved first. Ordered neighbor lookup happens outside
// the transaction; the per-voter version fences concurrent query/insertion/removal.
const voteKey=n=>key('vote',n.catId,n.owner)
async function planVote(db,n){if(!n||n.stars===null)return null;const version=await db.get(voteKey(n)),where={type:'link',catId:n.catId,owner:n.owner}
 const [older,newer]=await Promise.all([db.find({...where,order:{lt:n.order}},newest,1),db.find({...where,order:{gt:n.order}},[['order','asc']],1)]);return {v:version?version.v:0,older:older[0]&&older[0].note||'',newer:newer[0]&&newer[0].note||''}}
async function rating(t,n,on,plan){const k=voteKey(n),v=await t.get(k)||{type:'vote',v:0,head:'',stars:null},link=id=>key('link',id);let delta=0,ds=0
 if(on){if(!plan||v.v!==plan.v)throw Object.assign(Error('rating changed'),{retryVote:true})
  const prev=plan.older&&await t.get(link(plan.older)),next=plan.newer&&await t.get(link(plan.newer))
  if(plan.older&&(!prev||prev.newer!==plan.newer)||plan.newer&&(!next||next.older!==plan.older)||!next&&v.head!==plan.older)throw Object.assign(Error('rating changed'),{retryVote:true})
  if(prev)await t.put(link(prev.note),{...prev,newer:n._id});if(next)await t.put(link(next.note),{...next,older:n._id})
  await t.put(link(n._id),{type:'link',catId:n.catId,owner:n.owner,note:n._id,order:n.order,stars:n.stars,older:plan.older,newer:plan.newer})
  if(!next){delta=v.head?0:1;ds=n.stars-(v.stars||0);v.head=n._id;v.stars=n.stars}
 }else{const l=await t.get(link(n._id));if(!l)throw Error('missing rating link')
  const older=l.older&&await t.get(link(l.older)),newer=l.newer&&await t.get(link(l.newer))
  if(l.older&&!older||l.newer&&!newer)throw Error('missing adjacent rating')
  if(older)await t.put(link(older.note),{...older,newer:l.newer});if(newer)await t.put(link(newer.note),{...newer,older:l.older})
  await t.del(link(n._id));if(v.head===n._id){delta=older?0:-1;ds=(older?older.stars:0)-n.stars;v.head=l.older;v.stars=older?older.stars:null}}
 v.v++;await t.put(k,v);if(delta||ds){const sk=statKey(n.catId),s=await t.get(sk)||{type:'stat',count:0,sum:0};s.count+=delta;s.sum+=ds;if(s.count<0||s.sum<s.count||s.sum>5*s.count)throw Error('invalid rating');await t.put(sk,s)}}
async function sweep(db,now){const rows=await db.find({type:'pic',note:'',expiresAt:{lt:now}},[['expiresAt','asc']],4)
 for(const row of rows)await db.tx(async t=>{const p=await t.get(row._id);if(!p||p.type!=='pic'||p.note||p.expiresAt>=now)return;await t.del(row._id);await t.del(key('blob',row._id))})}
async function meter(t,who,kind,now,max){const k=key('meter',who,kind),row=await t.get(k),times=(row?row.times:[]).filter(x=>x>now-DAY)
 if(times.length>=max)return false;await t.put(k,{type:'meter',times:[...times,now]});return true}
async function rolesAction(db,e,me,c,clock){
 // Owner-only discovery returns at most 20 candidates, not a fixed window of notes.
 // One row per approved author is maintained on approval; revalidate note at promotion.
 const s=async()=>{const r=await roleState(db,c);if(!r)throw Error('missing roster');return r}
 const roleAdapter={readRoles:s,read:async()=>{const roles=await s(),notes=[]
   if(reviewers.current({roles},c.seed)!==me)return {roles,notes,profiles:[]}
   let off=0;while(notes.length<20){const page=await db.find({type:'candidate'},newest,35,off);if(!page.length)break;off+=page.length
    for(const row of page){if(row.owner===me||roles.grants.some(g=>g.actor===row.owner))continue;const n=await db.get(row.note);if(n&&n.status==='approved')notes.push({...n,id:n._id,seq:n.createdAt});if(notes.length===20)break}if(page.length<35)break}
   return {roles,notes,profiles:[]}},change:(fn)=>db.tx(async t=>{const roles=await roleState(t,c);if(!roles)throw Error('missing roster');const state={roles,notes:[],profiles:[]}
   if(e.action==='reviewerPromote'&&hex(e.noteId)){const n=await t.get(e.noteId);if(n)state.notes.push({...n,id:n._id})}
   // Only the current owner can resolve a name. Bind to its stable account in this transaction.
   if(e.action==='reviewerDirect'&&reviewers.current({roles},c.seed)===me&&typeof e.label==='string'&&e.label.length<=32){
    const n=await t.get(key('name',e.label.toLowerCase()))
    if(n&&n.type==='name'&&hex(n.owner)){
     const p=await t.get(key('profile',n.owner))
     if(p&&p.type==='profile'&&p.owner===n.owner&&p.displayName===e.label)state.recipient=n.owner
    }
   }
   const step=fn(state);if(step.write){await t.put('roles',{type:'role',roles:reviewers.assertRoles(state.roles)});if(step.transfer)await t.put('seal',{type:'seal',env:c.env,channel:c.channel,seed:c.seed,owner:state.roles.owner,epoch:state.roles.handoffEpoch})}return step.reply})}
 return reviewers.manage(e,me,c.seed,roleAdapter,clock)}
function makeService(db,clock=Date.now){return async function run(e,w,c){
 if(!c)return setup();if(!w||w.APPID!==APP||!txt(w.OPENID,192)||w.FROM_APPID&&w.FROM_APPID!==APP||w.FROM_OPENID&&w.FROM_OPENID!==w.OPENID)return err('WECHAT_ONLY','请从本小程序打开。')
 if(!e||typeof e!=='object'||!Object.hasOwn(actions,e.action)||!Object.keys(e).every(k=>k==='action'||k==='expectedActor'||actions[e.action].includes(k)))return bad()
 const a=e.action,me=actor(w),now=clock(),r=await roleState(db,c);if(!r)return setup()
 const can=r=>reviewers.has({roles:r},me,c.seed),isMod=can(r),owner=reviewers.current({roles:r},c.seed)===me
 if(a==='login'){const p=await db.get(key('profile',me))||await db.tx(t=>profile(t,me,c.seed));return ok({enrollmentCode:me,member:true,registrationRequired:false,canModerate:isMod,canManageReviewers:owner,canDeleteOwn:true,displayName:p.displayName})}
 if(e.expectedActor!==undefined&&e.expectedActor!==me||(!['list','image','ratingSummaries'].includes(a)&&e.expectedActor!==me))return err('ACCOUNT_CHANGED','当前微信已变化，请重新登录。')
 if(Object.hasOwn(reviewers.keys,a))return rolesAction(db,e,me,c,clock)
 if(['moderate','shelve','restoreShelved','queue','shelved'].includes(a)&&!isMod)return deny()
 if(a==='receivedLikes')return db.tx(t=>details.read(t,me,e,key))
 if(a==='likeNotifications'||a==='readLikes'){
  const k=key('likeInbox',me),view=d=>{const total=d&&d.total||0,read=d&&d.read||0;return ok({total,read,unread:total-read})}
  if(a==='likeNotifications')return view(await db.get(k))
  if(!Number.isSafeInteger(e.through)||e.through<0)return bad()
  return db.tx(async t=>{const d=await t.get(k)||{type:'likeInbox',total:0,read:0};if(e.through>d.total)return bad();const read=Math.max(d.read,e.through);if(read!==d.read){d.read=read;await t.put(k,d)}return view(d)})
 }
 if(a==='like'){
  if(!hex(e.id)||typeof e.liked!=='boolean')return bad()
  return require('./transactionRetry').retryConflict(()=>db.tx(async t=>{
   const n=await t.get(e.id);if(!n||n.type!=='note'||n.status!=='approved')return missing()
   const k=key('like',e.id,me),prev=await t.get(k),liked=!!(prev&&prev.liked),count=n.likeCount||0
   if(liked===e.liked)return ok({id:e.id,liked,likeCount:count})
   if(e.liked&&!await meter(t,me,'like',now,200))return limit()
   n.likeCount=count+(e.liked?1:-1);if(n.likeCount<0||!Number.isSafeInteger(n.likeCount))throw Error('invalid like count')
   const sender=e.liked&&!(prev&&prev.notified)?await profile(t,me,c.seed):null
   const noticeSeq=await details.record(t,n,me,e.liked,prev,key,now,sender&&sender.displayName)
   await t.put(k,{type:'like',note:e.id,actor:me,liked:e.liked,notified:!!(prev&&prev.notified)||e.liked,...(noticeSeq?{noticeSeq}:{})})
   await t.put(e.id,n)
   return ok({id:e.id,liked:e.liked,likeCount:n.likeCount})
  }))
 }
 if(a==='rename')return db.tx(t=>rename(t,me,c.seed,e.displayName))
 if(a==='ratingSummaries'){if(!Array.isArray(e.catIds)||!e.catIds.length||e.catIds.length>50||!e.catIds.every(s=>txt(s,192))||new Set(e.catIds).size!==e.catIds.length)return bad()
  const keys=e.catIds.map(statKey),rows=await db.getMany(keys);return ok({items:e.catIds.map((catId,i)=>({catId,...sumView(rows[i])}))})}
 if(['list','queue','shelved','mine'].includes(a)){const off=e.offset===undefined?0:e.offset;if(!Number.isSafeInteger(off)||off<0||off>100000||a==='list'&&!txt(e.catId,192))return bad()
  const q={type:'note',...(a==='list'?{status:'approved',catId:e.catId}:a==='mine'?{owner:me}:a==='queue'?{status:'pending',shelved:false}:{status:'pending',shelved:true,shelfExpiresAt:{gt:now}})}
  const rows=await db.find(q,a==='shelved'?[['shelfExpiresAt','desc'],['order','desc']]:newest,21,off)
  if(a==='queue'||a==='shelved'){const latest=await roleState(db,c);if(!latest||!can(latest))return deny()}
  const likes=a==='list'&&e.expectedActor===me?await db.getMany(rows.slice(0,20).map(n=>key('like',n._id,me))):[]
  return ok({items:rows.slice(0,20).map((n,i)=>({...publicRow(n,a!=='list'),...(a==='list'?{liked:!!(likes[i]&&likes[i].liked)}:{}),...(a==='shelved'?{shelfExpiresAt:n.shelfExpiresAt}:{})})),hasMore:rows.length>20,...(a==='list'?{summary:sumView(await db.get(statKey(e.catId)))}:{}),...(a==='shelved'?{serverNow:now}:{})})}
 if(a==='upload'){if(!req(e.requestId)||typeof e.data!=='string'||e.data.length>MAX*4/3)return bad()
  const k=key('pic',me,e.requestId),fp=hash(e.data),check=p=>p.type==='erased'?err('NOTE_REMOVED','原留言已删除。'):p.fingerprint!==fp?err('REQUEST_CONFLICT','这次图片和之前不同。'):!p.note&&p.expiresAt<=now?err('IMAGE_EXPIRED','照片已过期，请重新选择。'):ok({id:k})
  const existing=await db.get(k);if(existing)return check(existing)
  // Avoid decoding/sweeping for an actor already over limit. Recheck atomically below.
  const used=await db.get(key('meter',me,'photo'));if(used&&used.times.filter(x=>x>now-DAY).length>=32)return limit()
  const data=await cleanJpeg(e.data);if(!data)return err('IMAGE_FORMAT','请选择小于384 KB的静态 JPEG 图片。')
  await sweep(db,now)
  return db.tx(async t=>{const p=await t.get(k);if(p)return check(p);if(!await meter(t,me,'photo',now,32))return limit()
   await t.put(k,{type:'pic',owner:me,note:'',createdAt:now,expiresAt:now+DAY,fingerprint:fp});await t.put(key('blob',k),{type:'blob',data});return ok({id:k})})}
 if(a==='submit'){if(!req(e.requestId)||!txt(e.catId,192)||!txt(e.catName,100)||!txt(e.comment,200)||!(e.stars===null||Number.isInteger(e.stars)&&e.stars>=1&&e.stars<=5)||!Array.isArray(e.images)||e.images.length>3||!e.images.every(hex)||new Set(e.images).size!==e.images.length)return bad()
  const k=key('note',me,e.requestId),fp=hash(JSON.stringify([e.catId,e.catName,e.comment,e.stars,e.images]));return db.tx(async t=>{const n=await t.get(k);if(n)return n.type==='erased'?err('NOTE_REMOVED','原留言已删除。'):n.fingerprint===fp?ok({id:k}):err('REQUEST_CONFLICT','这次留言与之前不同。')
   const imgs=await Promise.all(e.images.map(k=>t.get(k)));if(imgs.some(p=>!p||p.type!=='pic'||p.owner!==me||p.note||p.expiresAt<=now))return err('IMAGE_UNAVAILABLE','有图片已失效，请重新选择。')
   if(!await meter(t,me,'note',now,40))return limit();const p=await profile(t,me,c.seed)
   for(const img of imgs)await t.put(img._id,{...img,note:k,expiresAt:0});await t.put(k,{type:'note',owner:me,authorName:p.displayName,createdAt:now,order:String(now).padStart(15,'0')+k,catId:e.catId,catName:e.catName,stars:e.stars,comment:e.comment,images:e.images,fingerprint:fp,status:'pending',reason:'',shelved:false});return ok({id:k})})}
 if(!hex(e.id))return bad()
 if(a==='image'){return db.tx(async t=>{const p=await t.get(e.id);if(!p||p.type!=='pic'||!p.note&&p.expiresAt<=now)return missing()
   const n=p.note&&await t.get(p.note);if(p.note&&(!n||n.type!=='note'||n.owner!==p.owner||!n.images.includes(e.id)))return missing()
   let visible=!!(n&&n.status==='approved'||e.expectedActor===me&&p.owner===me)
   if(!visible&&e.expectedActor===me&&n&&n.status==='pending'&&(!n.shelved||n.shelfExpiresAt>now)){const roles=await roleState(t,c);visible=!!roles&&can(roles)}
   if(!visible)return missing()
   const b=await t.get(key('blob',e.id));return b&&b.type==='blob'?ok({data:b.data}):missing()})}
 if(a==='moderate'&&(!(e.decision==='approve'&&txt(e.verifiedCatName,100))&&!(e.decision==='reject'&&txt(e.reason,120))))return bad()
 if(a==='restoreShelved'&&e.shelfExpiresAt!==undefined&&!Number.isSafeInteger(e.shelfExpiresAt))return bad()
 for(let i=0;i<4;i++){const view=(a==='moderate'&&e.decision==='approve'||a==='deleteOwn')&&await db.get(e.id),plan=view&&view.status==='pending'&&a==='moderate'&&await planVote(db,view)
  let oldCandidate=null,nextCandidate=null
  if(a==='deleteOwn'&&view&&view.owner===me&&view.status==='approved'){oldCandidate=await db.get(key('candidate',me));if(oldCandidate&&oldCandidate.note===e.id){const ordered=await db.find({type:'note',owner:me,status:'approved'},newest,2);nextCandidate=ordered.find(x=>x._id!==e.id)||null}}
  try{return await db.tx(async t=>{const n=await t.get(e.id);if(!n||n.type!=='note')return a==='deleteOwn'&&n&&n.type==='erased'&&n.owner===me?ok({deleted:true,id:e.id}):missing()
   const current=await roleState(t,c);if(!current)return setup()
   if(a==='deleteOwn'){if(n.owner!==me)return missing()
    if(n.status==='approved'&&n.stars!==null)await rating(t,n,false)
    if(n.status==='approved'){const cr=key('candidate',me),candidate=await t.get(cr)
     if(!candidate||!oldCandidate||candidate.v!==oldCandidate.v)throw Object.assign(Error('candidate changed'),{retryVote:true})
     if(candidate.note===n._id){const other=nextCandidate&&await t.get(nextCandidate._id);if(other&&(other.type!=='note'||other.status!=='approved'||other.owner!==me))throw Object.assign(Error('candidate changed'),{retryVote:true})
      await t.put(cr,{type:other?'candidate':'inactive',owner:me,note:other?other._id:'',order:other?other.order:'',v:candidate.v+1})}
     else await t.put(cr,{...candidate,v:candidate.v+1})}
    for(const g of current.grants)if(g.actor===me&&g.sourceNoteId===n._id){delete g.sourceNoteId;delete g.sourceCatName;delete g.sourceExcerpt;await t.put('roles',{type:'role',roles:current})}
    for(const im of n.images){const p=await t.get(im);if(!p||p.owner!==me||p.note!==n._id)throw Error('picture binding');await t.put(im,{type:'erased',owner:me});await t.del(key('blob',im))}
    await t.put(n._id,{type:'erased',owner:me});return ok({deleted:true,id:e.id})}
   if(!can(current))return deny();if(a==='moderate'){const status=e.decision==='approve'?'approved':'rejected',reason=status==='approved'?'':e.reason
    if(n.status!=='pending')return n.status===status&&n.reason===reason&&(status!=='approved'||n.catName===e.verifiedCatName)?ok():err('ALREADY_REVIEWED','已经审核，请刷新。')
    if(n.shelved)return err(n.shelfExpiresAt<=now?'SHELF_EXPIRED':'REVIEW_CHANGED','留言已收起。')
    n.status=status;n.reason=reason;if(status==='approved'){n.catName=e.verifiedCatName;if(n.stars!==null)await rating(t,n,true,plan)
     const ck=key('candidate',n.owner),old=await t.get(ck),chosen=!old||rank(n.order,old.order)>0?{type:'candidate',owner:n.owner,note:n._id,order:n.order}:old;await t.put(ck,{...chosen,v:(old?old.v:0)+1})}await t.put(n._id,n);return ok()}
   if(n.status!=='pending')return err('REVIEW_CHANGED','审核状态已变化。')
   if(n.shelved&&n.shelfExpiresAt<=now)return err('SHELF_EXPIRED','已超过48小时。')
   if(a==='shelve'){if(!n.shelved){n.shelved=true;n.shelfExpiresAt=now+2*DAY;await t.put(n._id,n)}return ok({shelfExpiresAt:n.shelfExpiresAt})}
   if(a==='restoreShelved'){if(!n.shelved||e.shelfExpiresAt!==undefined&&e.shelfExpiresAt!==n.shelfExpiresAt)return err('REVIEW_CHANGED','请刷新。');n.shelved=false;delete n.shelfExpiresAt;await t.put(n._id,n);return ok()}return bad()})
  }catch(ex){if(!ex.retryVote)throw ex}}
 return err('REVIEW_CHANGED','评分更新中，请重试。')
}}
module.exports={makeService,APP,actor,settings,key,sweep}
