'use strict'
const empty=()=>({items:[],ready:false,loading:false,error:'',readError:'',hasMore:false,nextBefore:null,historicalCount:0,unread:null,needsLogin:false})
const message=e=>e&&e.code==='INVALID'?'点赞服务尚未更新，请联系管理员更新云函数。':'点赞记录暂未加载，请检查网络后重试。'
function makeReceivedLikes(api,ui){return {
 data:empty(),onLoad(){this._shown=false;this._epoch=0},
 live(q){if(!this._shown||this._epoch!==q)return false;const s=api.session();if(s&&s.token===this._token&&s.user.username===this._actor)return true;this._epoch++;this.setData({...empty(),needsLogin:true,error:'登录已变化，请重新登录。'});return false},
 onHide(){this._shown=false;this._epoch++;this._token='';this._actor='';this.setData(empty())},onUnload(){this.onHide()},
 async onShow(){this._shown=true;const q=++this._epoch;this.setData({...empty(),loading:true});try{const s=await api.restore();if(!this._shown||q!==this._epoch)return;if(!s){this.setData({loading:false,needsLogin:true});return}this._token=s.token;this._actor=s.user.username;if(!this.live(q))return;this.setData({loading:false});await this.fetch(false)}catch(e){if(this._shown&&q===this._epoch)this.setData({loading:false,error:message(e)})}},
 async fetch(append){const q=this._epoch;if(this.data.loading||!this.live(q)||append&&!this.data.hasMore)return;this.setData({loading:true,error:''});try{
 const r=await api.receivedLikes(append?{before:this.data.nextBefore}:{});if(!this.live(q))return;
 const rows=r.items.map(x=>({...x,...(x.deleted?{catId:'',catName:'',commentExcerpt:''}:{})})),old=append?this.data.items:[],ids=new Set(old.map(x=>x.id));
 this.setData({items:old.concat(rows.filter(x=>!ids.has(x.id)&&ids.add(x.id))),ready:true,hasMore:r.hasMore,nextBefore:r.nextBefore,historicalCount:r.historicalCount});
 if(!append){this.setData({unread:r.unread,readError:''});try{if(!this.live(q))return;const ack=await api.readLikes(r.total);if(this.live(q))this.setData({unread:ack.unread})}catch(_){if(this.live(q))this.setData({readError:'记录已加载，但已读状态未确认；重新打开可重试。'})}}
 }catch(e){if(this.live(q))this.setData({error:message(e)})}finally{if(this._shown&&q===this._epoch)this.setData({loading:false})}},
 more(){return this.fetch(true)},retry(){return this.onShow()},login(){if(ui.login)ui.login()},
 openCat(e){if(!this.live(this._epoch))return;const r=this.data.items.find(x=>x.id===e.currentTarget.dataset.id);if(r&&!r.deleted&&r.catId&&ui.open)ui.open('/pages/catDetail/catDetail?_id='+encodeURIComponent(r.catId)+'&tab=comments')}
}}
module.exports={makeReceivedLikes}
