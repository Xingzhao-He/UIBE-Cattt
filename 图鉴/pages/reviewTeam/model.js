'use strict'
const h=require('./common'),records=require('../mine/records')
const hand=require('../../utils/reviewerHandoff')
const blank=()=>({allowed:false,handoffAvailable:false,outgoing:null,checking:false,busy:false,error:'',notice:'',label:'',reviewers:[],invites:[],claimLabel:'',freshInvite:false,showCandidates:false,candidates:[]})
const owner=s=>s&&s.user&&s.user.role==='moderator'&&s.user.canManageReviewers===true
const source=e=>e&&e.from==='button'&&e.target&&e.target.dataset&&e.target.dataset.kind
const itemId=e=>records.parameter(e,'id')
function makeTeam(api,ui){return {
 data:blank(),
 onLoad(opts={}){this._epoch=0;this._shown=false;this._bound=null;this._draft=null;this._card=h.id(opts.inviteId)&&h.proof(opts.proof)?{id:opts.inviteId,codeForOwner:opts.proof}:null;ui.hideShare()},
 async onShow(){
  hand.clear(this);const n=++this._epoch;this._shown=true;this._bound=null;this._draft=null;this.setData({...blank(),checking:true});ui.hideShare()
  try{
   if(!h.active(api))return
   const s=await api.restore()||await api.login({remember:false}),current=api.session()
   if(!this.live(n)||!owner(s)||!owner(current)||s.token!==current.token||s.user.username!==current.user.username)return
   this._bound={token:s.token,username:s.user.username};this.setData({allowed:true})
   await this.list(n)
  }catch(e){if(this.live(n)&&this.data.allowed)this.handleError(e,n)}
  finally{if(this.live(n))this.setData({checking:false})}
 },
 live(n){return this._shown&&this._epoch===n},
 matches(n){if(!this.live(n)||!this._bound)return false
  const s=api.session();if(owner(s)&&s.token===this._bound.token&&s.user.username===this._bound.username)return true
  this.forget();return false
 },
 forget(){hand.clear(this);this._epoch++;this._bound=null;this._card=null;this._draft=null;this.setData(blank())},
 onHide(){hand.clear(this);this._epoch++;this._shown=false;this._bound=null;this._draft=null;this.setData(blank())},
 onUnload(){this.onHide();this._card=null},
 handleError(e,n){
  if(!this.live(n))return
  if(e&&['FORBIDDEN','ACCOUNT_CHANGED','UNAUTHENTICATED','NOT_MEMBER','STALE','WECHAT_ONLY'].includes(e.code)){this.forget();return}
  if(this.matches(n))this.setData({error:records.human(e,'操作未确认，请刷新核对后再试。')})
 },
 async handoffStatus(n){
  hand.clear(this);this.setData({handoffAvailable:false,outgoing:null})
  if(!api.ownerHandoffStatus)return
  const started=hand.now()
  try{const r=await api.ownerHandoffStatus();if(!this.matches(n))return
   const outgoing=hand.read(this,r,'outgoing',started,()=>this.matches(n))
   this.setData({handoffAvailable:!!r&&r.available===true,outgoing})
  }catch(e){if(e&&e.code==='INVALID')return;this.handleError(e,n)}
 },
 async list(n){
  const r=await api.reviewerList();if(!this.matches(n))return
  if(!r||!Array.isArray(r.invites)||!Array.isArray(r.reviewers))throw Error('成员列表未读回，请刷新。')
  const reviewers=r.reviewers.filter(i=>i&&h.id(i.id)&&typeof i.label==='string').map(i=>({id:i.id,label:i.label,
   sourceCatName:typeof i.sourceCatName==='string'?i.sourceCatName:'',sourceExcerpt:typeof i.sourceExcerpt==='string'?i.sourceExcerpt:'',
   reference:(i.reference===i.id||typeof i.reference==='string'&&/^[a-z0-9-]{3,12}$/i.test(i.reference))?i.reference:i.id.slice(-8)}))
  const invites=r.invites.filter(i=>i&&h.id(i.id)&&typeof i.label==='string'&&h.fresh(i)&&['claimed','open'].includes(i.status)).map(({id,label,status,expiresAt})=>({id,label,status,expiresAt}))
  const claim=this._card&&invites.find(i=>i.id===this._card.id&&i.status==='claimed')
  const shareable=this._draft&&invites.some(i=>i.id===this._draft.id&&i.status==='open')&&h.fresh(this._draft)
  if(!shareable)this._draft=null
  this.setData({reviewers,invites,claimLabel:claim?claim.label:'',freshInvite:!!shareable,...(this._card&&!claim?{notice:'这张确认卡已失效或已处理。'}:{})});await this.handoffStatus(n)
 },
 async op(fn){
  const n=this._epoch;if(!this.matches(n)||this.data.busy||this.data.checking)return
  this.setData({busy:true,error:'',notice:''})
  try{await fn(n)}catch(e){this.handleError(e,n)}finally{if(this.live(n))this.setData({busy:false})}
 },
 reload(){return this.op(n=>this.list(n))},
 labelInput(e){if(this.matches(this._epoch)&&!this.data.busy)this.setData({label:e.detail.value||''})},
 create(){return this.op(async n=>{
  const label=this.data.label.trim();if(!label||Array.from(label).length>16){this.setData({error:'请填写 1–16 个字的邀请备注，方便自己辨认。'});return}
  const r=await api.reviewerInvite({label});if(!this.matches(n))return
  if(!r||!h.id(r.id)||!h.id(r.token)||!h.fresh(r))throw Error('邀请结果未核实，请刷新后查看。')
  this._draft={id:r.id,token:r.token,expiresAt:r.expiresAt};this.setData({label:'',notice:'邀请已生成，点下方按钮私发给这位同学。'});await this.list(n)
 })},
 direct(){return this.op(async n=>{
  const label=this.data.label.trim()
  if(!label||Array.from(label).length>16){this.setData({error:'请填写对方在“我的”中显示的完整署名。'});return}
  const r=await api.reviewerDirect({label});if(!this.matches(n))return
  if(!r||!h.id(r.id)||!h.id(r.token)||!h.fresh(r))throw Error('邀请尚未确认，请刷新。')
  this._draft={id:r.id,token:r.token,expiresAt:r.expiresAt,direct:true}
  this.setData({label:'',notice:'请私发给「'+label+'」。只有该账号能接受，无需回传确认卡。'});await this.list(n)
 })},
 async toggleCandidates(){
  if(!this.matches(this._epoch))return
  if(this.data.showCandidates&&!this.data.busy){this.setData({showCandidates:false,candidates:[]});return}
  return this.op(async n=>{const r=await api.reviewerCandidates();if(!this.matches(n))return
   if(!r||!Array.isArray(r.items))throw Error('候选留言未读回，请重试。')
   const items=r.items.filter(x=>x&&h.id(x.noteId)&&['authorName','catName','comment'].every(k=>typeof x[k]==='string')).slice(0,20).map(x=>({id:x.noteId,authorName:x.authorName,catName:x.catName,comment:x.comment}))
   this.setData({candidates:items,showCandidates:true})
  })
 },
 promote(e){return this.op(async n=>{
  const v=this.data.showCandidates&&this.data.candidates.find(x=>x.id===itemId(e));if(!v)return
  if(!await ui.confirm('添加这条留言的作者？','猫咪：'+v.catName+'\n署名：'+v.authorName+'\n留言：'+v.comment+'\n请核对留言和本人。添加后可审核全部留言并管理图鉴，不能添加其他人。')||!this.matches(n))return
  await api.reviewerPromote({noteId:v.id});if(!this.matches(n))return
  this.setData({showCandidates:false,candidates:[],notice:'已添加这条留言的作者为审核员。'});await this.list(n)
 })},
 approve(){return this.op(async n=>{
  const c=this._card,label=this.data.claimLabel,v=c&&this.data.invites.find(i=>i.id===c.id&&i.status==='claimed'&&h.fresh(i))
  if(!label||!v)return
  if(!await ui.confirm('添加审核员？','将同时授予留言审核及图鉴管理权限。你的邀请备注是「'+label+'」。请确认这张卡是你认识的同学本人私发给你的，而非群聊或他人转发。')||!this.matches(n)||this._card!==c)return
  await api.reviewerApprove({id:c.id,codeForOwner:c.codeForOwner});if(!this.matches(n))return
  this._card=null;this.setData({claimLabel:'',notice:'审核员已添加。'});await this.list(n)
 })},
 startHandoff(e){return this.op(async n=>{
  const v=this.data.reviewers.find(x=>x.id===itemId(e));if(!v||!this.data.handoffAvailable||this.data.outgoing)return
  if(!await ui.confirm('转让留言审核负责人？','接任人：「'+v.label+'」 · 名单标记 '+v.reference+(v.sourceExcerpt?'\n来自「'+v.sourceCatName+'」的留言：'+v.sourceExcerpt:'')+'\n请核对本人。对方须在24小时内用自己的微信确认；在此之前你仍是负责人，可以撤销。接任后你保留普通审核权和图鉴管理权，只有新负责人可增减审核员，原来未用的审核员邀请将作废。')||!this.matches(n))return
  try{await api.ownerHandoffStart({reviewerId:v.id})}catch(e){if(this.matches(n))await this.handoffStatus(n);throw e}
  if(!this.matches(n))return;this.setData({notice:'交接已发起。请对方用自己的微信打开「我的」，确认接任。'});await this.list(n)
 })},
 cancelHandoff(){return this.op(async n=>{
  const v=this.data.outgoing;if(!v||!hand.current(this))return
  if(!await ui.confirm('撤销这次转让？','撤销后「'+v.label+'」将无法接受这次交接，你仍是负责人。')||!this.matches(n)||!this.data.outgoing||this.data.outgoing.id!==v.id||!hand.current(this))return
  try{await api.ownerHandoffCancel({id:v.id})}catch(e){if(this.matches(n))await this.handoffStatus(n);throw e}
  if(!this.matches(n))return;this.setData({notice:'已撤销本次转让。'});await this.list(n)
 })},
 remove(e){return this.op(async n=>{
  const v=this.data.reviewers.find(x=>x.id===itemId(e));if(!v)return
  if(!await ui.confirm('移除审核及图鉴管理权限？','「'+v.label+'」 · 名单标记 '+v.reference+(v.sourceExcerpt?'\n来自「'+v.sourceCatName+'」的留言：'+v.sourceExcerpt:'')+'\n移除后将不能再审核留言或管理图鉴，以前的审核结果保留。')||!this.matches(n))return
  await api.reviewerRemove({id:v.id});if(!this.matches(n))return
  this.setData({notice:'已移除审核及图鉴管理权限。'});await this.list(n)
 })},
 cancel(e){return this.op(async n=>{
  const v=this.data.invites.find(x=>x.id===itemId(e));if(!v)return
  if(!await ui.confirm('撤销邀请？','「'+v.label+'」的邀请与确认卡将失效。')||!this.matches(n))return
  await api.reviewerCancel({id:v.id});if(!this.matches(n))return
  if(this._card&&this._card.id===v.id)this._card=null
  this.setData({notice:'已撤销邀请。'});await this.list(n)
 })},
 invitePath(){if(!this.matches(this._epoch)||!this.data.freshInvite||!h.fresh(this._draft))return '';return '/pages/reviewInvite/reviewInvite?'+(this._draft.direct?'direct=':'invite=')+this._draft.token},
 onShareAppMessage(e){const path=source(e)==='invite'&&this.invitePath();return path?h.card('贸猫猫 · 邀请卡',path):h.SAFE}
}}
module.exports={makeTeam}
