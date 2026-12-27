'use strict'
const h=require('./records')
const hand=require('../../utils/reviewerHandoff')
const cleanName=()=>({editingName:false,nameDraft:'',nameError:''})
const empty=()=>Object.assign({likeReady:false,likeLoading:false,likeUnread:0,likeTotal:0,likeNoticeError:'',likeReading:false,user:null,incoming:null,canReview:false,canManageReviewers:false,rows:[],hasMore:false,ready:false,loading:false,deletingId:''},cleanName())
const snippet=(s,n)=>{const chars=Array.from(String(s||'').replace(/[\s\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]+/g,' ').trim());return chars.slice(0,n).join('')+(chars.length>n?'…':'')}
function makeMine(api,ui){return {
  data:Object.assign(empty(),{enabled:false,checking:false,busy:false,error:'',notice:''}),
  onLoad(){this._shown=false;this._epoch=0;this._fetching=false;this._offset=0;h.wipe(this)},
  async onShow(){
    hand.clear(this);this._shown=true;const q=++this._epoch;h.wipe(this);this._offset=0;this._fetching=false;this._mineDeleted=new Set()
    const gate=api.previewGate?api.previewGate():{enabled:api.active(),hint:''},enabled=gate.enabled
    this.setData(Object.assign(empty(),{enabled,loginHint:gate.hint,checking:enabled,busy:false,error:'',notice:api.hasLoginTarget()?'微信登录后回到刚才的猫咪。':''}))
    if(!enabled)return
    try{const s=await api.restore();if(h.live(this,q)&&s)await this.use(s,q)}
    catch(e){this.failure(e,q)}
    finally{if(h.live(this,q))this.setData({checking:false})}
  },
  onHide(){hand.clear(this);this._shown=false;this._epoch++;this._fetching=false;h.wipe(this);this.setData(Object.assign(empty(),{busy:false,checking:false,error:'',notice:''}))},
  onUnload(){this.onHide()},
  failure(e,q){if(h.live(this,q))this.setData({error:h.human(e,'暂时未能确认微信身份，请重试。')})},
  async use(s,q){
    const real=h.cleanSession(api.session());if(!h.live(this,q)||!real||s.token!==real.token||s.user.username!==real.user.username)return
    h.bind(this,real);this.setData({user:{nickname:'当前微信',displayName:real.user.displayName||''},canReview:real.user.role==='moderator',canManageReviewers:real.user.role==='moderator'&&real.user.canManageReviewers===true,checking:false,notice:''})
    if(api.returnToCat())return;await Promise.all([h.feed(api,this,'mine',false),this.incomingStatus(q),this.refreshLikes(q)])
  },
  async refreshLikes(q){
    if(!api.likeNotifications||!h.matches(api,this,q))return
    this.setData({likeReady:false,likeLoading:true});
    try{const r=await api.likeNotifications();if(h.matches(api,this,q))this.setData({likeReady:true,likeLoading:false,likeUnread:r.unread,likeTotal:r.total,likeNoticeError:''})}
    catch(e){if(h.matches(api,this,q))this.setData({likeReady:false,likeLoading:false,likeNoticeError:e&&e.code==='INVALID'?'点赞服务尚未更新，请联系管理员更新云函数。':'点赞提醒暂未加载，请检查网络后重试。'})}
  },
  openReceivedLikes(){if(h.matches(api,this,this._epoch))ui.open('/pages/receivedLikes/receivedLikes')},
  async readLikes(){
    const q=this._epoch,through=this.data.likeTotal
    if(!api.readLikes||this.data.likeReading||!this.data.likeUnread||!h.matches(api,this,q))return
    this.setData({likeReading:true,likeNoticeError:''})
    try{const r=await api.readLikes(through);if(h.matches(api,this,q))this.setData({likeUnread:r.unread,likeTotal:r.total})}
    catch(_){if(h.matches(api,this,q))this.setData({likeNoticeError:'已读状态未确认，请重试。'})}
    finally{if(h.live(this,q))this.setData({likeReading:false})}
  },
  async incomingStatus(q){
    if(!h.matches(api,this,q)||!this.data.canReview||this.data.canManageReviewers||!api.ownerHandoffStatus)return
    const started=hand.now()
    try{const r=await api.ownerHandoffStatus();if(h.matches(api,this,q))this.setData({incoming:hand.read(this,r,'incoming',started,()=>h.matches(api,this,q))})}
    catch(e){if(h.matches(api,this,q)){hand.clear(this);this.setData({incoming:null});if(e&&e.code==='FORBIDDEN')this.setData({canReview:false,canManageReviewers:false})}}
  },
  async acceptHandoff(){
    const q=this._epoch,v=this.data.incoming,actor=this._username
    if(!v||this.data.busy||this.data.checking||!h.matches(api,this,q)||!this.data.canReview||this.data.canManageReviewers||!hand.current(this))return
    this.setData({busy:true,error:'',notice:''})
    try{
      if(!await ui.confirmTransfer('接任留言审核负责人？','确认后你将成为唯一能增减留言审核员、发起下一次交接的负责人。原负责人仍可审核留言。原先未用的审核员邀请将作废；图鉴管理员权限不变。')||!h.matches(api,this,q)||!this.data.incoming||this.data.incoming.id!==v.id||!hand.current(this))return
      await api.ownerHandoffAccept({id:v.id});if(!h.live(this,q))return;const after=api.session();if(!after||after.user.username!==actor){await this.onShow();return}
      hand.clear(this);this.setData({incoming:null});await this.onShow()
      const current=api.session()
      if(this._shown&&this._epoch===q+1&&current&&current.user.username===actor&&this._username===actor&&this.data.canManageReviewers)this.setData({notice:'已接任留言审核负责人，可在「审核成员」管理名单。'})
    }catch(e){
      if(!h.live(this,q))return
      hand.clear(this);this.setData({incoming:null});await this.onShow()
      if(!this._shown||this._epoch!==q+1||this._username!==actor)return
      if(this.data.canManageReviewers)this.setData({notice:'已重新核实，你现在是留言审核负责人。',error:''})
      else this.setData({error:h.human(e,'尚未确认接任，请核对当前请求再决定。')})
    }
    finally{if(h.live(this,q))this.setData({busy:false})}
  },
  async wechatLogin(){
    if(!this._shown||!api.active()||this.data.busy||this.data.user||this.data.checking)return
    const q=this._epoch;this.setData({busy:true,error:'',notice:''})
    try{const s=await api.login();await this.use(s,q)}catch(e){this.failure(e,q)}finally{if(h.live(this,q))this.setData({busy:false})}
  },
  editName(){
    if(!h.matches(api,this,this._epoch)||this.data.busy||!this.data.user.displayName)return
    this.setData({editingName:true,nameDraft:this.data.user.displayName,nameError:'',notice:''})
  },
  inputName(e){
    if(!this.data.editingName||this.data.busy||!h.matches(api,this,this._epoch))return
    this.setData({nameDraft:e.detail.value,nameError:''})
  },
  cancelName(){if(!this.data.busy)this.setData(cleanName())},
  async saveName(){
    const q=this._epoch
    if(!this.data.editingName||this.data.busy||!h.matches(api,this,q))return
    const name=this.data.nameDraft.trim()
    if(!name){this.setData({nameError:'请输入署名。'});return}
    if(name===this.data.user.displayName){this.cancelName();return}
    this.setData({busy:true,nameError:'',notice:''})
    try{
      const r=await api.rename(name)
      if(h.matches(api,this,q))this.setData(Object.assign(cleanName(),{user:{nickname:'当前微信',displayName:r.displayName},notice:'署名已保存。'}))
    }catch(e){if(h.matches(api,this,q))this.setData({nameError:h.human(e,'署名未确认，请重试。')})}
    finally{if(h.live(this,q))this.setData({busy:false})}
  },
  async leaveWechat(){
    if(!h.matches(api,this,this._epoch)||this.data.busy)return
    hand.clear(this);const q=++this._epoch;this._fetching=false;h.wipe(this)
    this.setData(Object.assign(empty(),{busy:true,notice:'',error:''}))
    try{await api.logout();if(h.live(this,q))this.setData({notice:'已退出本次留言登录。'})}
    catch(e){this.failure(e,q)}finally{if(h.live(this,q))this.setData({busy:false})}
  },
  reload(){if(!this._shown||this.data.busy||this.data.checking||this.data.loading)return;return !this.data.user&&this.data.enabled?this.wechatLogin():this.onShow()},
  more(){if(this.data.busy||this.data.checking)return;return h.feed(api,this,'mine',true)},
  async deleteOwn(e){
    const q=this._epoch
    if(this.data.busy||this.data.checking||this.data.loading||!h.matches(api,this,q))return
    const id=h.parameter(e,'id'),row=this.data.rows.find(r=>r.id===id)
    if(!row||typeof id!=='string'||!id)return
    this.setData({busy:true,deletingId:id,error:'',notice:''})
    try{
      const yes=await ui.confirmDelete('给「'+snippet(row.catName,20)+'」的留言：\n“'+snippet(row.comment,35)+'”\n删除后，该条留言及其配图、评分都会移除，无法恢复。')
      if(!h.matches(api,this,q)||yes!==true)return
      const receipt=await api.deleteOwn(id,(row.photos||[]).map(photo=>photo.id))
      if(!h.matches(api,this,q))return
      if(!receipt||receipt.ok!==true||receipt.deleted!==true||receipt.id!==id)throw Error('删除结果尚未确认，请刷新「我的留言」核对。')
      this._mineDeleted.add(id);this._offset=0
      this.setData({rows:this.data.rows.filter(r=>r.id!==id),hasMore:false,notice:'这条留言已删除。'})
      await h.feed(api,this,'mine',false)
    }catch(_){if(h.matches(api,this,q))this.setData({error:'删除结果尚未确认，请刷新「我的留言」核对。必须重新确认才会再次提交。'})}
    finally{if(h.live(this,q))this.setData({busy:false,deletingId:''})}
  },
  openCat(e){if(!h.matches(api,this,this._epoch))return;const row=this.data.rows.find(x=>x.id===h.parameter(e,'id'));if(row&&row.catId)ui.open('/pages/catDetail/catDetail?_id='+encodeURIComponent(row.catId)+'&tab=comments')},
  openReview(){const s=h.cleanSession(api.session());if(s&&s.user.role==='moderator'&&h.matches(api,this,this._epoch)&&this.data.canReview)ui.open('/pages/communityReview/communityReview')},
  openReviewTeam(){const s=h.cleanSession(api.session());if(h.matches(api,this,this._epoch)&&s&&s.user.role==='moderator'&&s.user.canManageReviewers===true&&this.data.canManageReviewers)ui.open('/pages/reviewTeam/reviewTeam')},
  openPhoto(e){h.openPhoto(api,this,ui,e)}
}}
module.exports={makeMine}
