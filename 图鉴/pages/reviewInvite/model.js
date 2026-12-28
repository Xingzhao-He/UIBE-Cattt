'use strict'
const h=require('../reviewTeam/common')
const empty=()=>({valid:false,direct:false,accepted:false,claimed:false,busy:false,notice:''})
function makeInvite(api,ui){return {
 data:empty(),
 onLoad(opts={}){this._epoch=0;this._accepted=false;this._direct=h.id(opts.direct);this._token=this._direct?opts.direct:h.id(opts.invite)?opts.invite:'';this._claim=null;this._shown=false;ui.hideShare()},
 onShow(){this._shown=true;this._epoch++;this._claim=null;this.setData({...empty(),direct:this._direct,accepted:this._accepted,valid:h.active(api)&&!!this._token});ui.hideShare()},
 onHide(){this._shown=false;this._epoch++;this._claim=null;this.setData(empty())},onUnload(){this.onHide();this._token=''},
 async accept(){
  if(!this._shown||!this._direct||!this.data.valid||this.data.busy||this.data.accepted||!h.active(api))return
  const n=this._epoch;this.setData({busy:true,notice:''})
  try{
   const r=await api.reviewerAccept({token:this._token})
   if(!r||r.accepted!==true)throw Error()
   this._accepted=true
   if(this._shown&&n===this._epoch)this.setData({accepted:true,notice:'已加入。回到“我的”重新登录即可查看审核入口。'})
  }catch(_){if(this._shown&&n===this._epoch)this.setData({notice:'未确认加入。请核对微信账号、邀请有效期和当前成员状态。'})}
  finally{if(this._shown&&n===this._epoch)this.setData({busy:false})}
 },
 async claim(){
  if(this._direct)return
  if(!this._shown||!this.data.valid||this.data.claimed||this.data.busy||!h.active(api))return
  const n=this._epoch;this.setData({busy:true,notice:''})
  try{const r=await api.reviewerClaim({token:this._token});if(!this._shown||this._epoch!==n)return
   if(!r||!h.id(r.id)||!h.proof(r.codeForOwner)||!h.fresh(r))throw Error()
   this._claim={id:r.id,codeForOwner:r.codeForOwner,expiresAt:r.expiresAt};this.setData({claimed:true})
  }catch(_){if(this._shown&&this._epoch===n)this.setData({notice:'暂未领到确认卡。请重试，或请邀请人重新发送。'})}
  finally{if(this._shown&&this._epoch===n)this.setData({busy:false})}
 },
 receiptPath(){const c=this._claim;if(!this._shown||!this.data.claimed||!h.active(api)||!h.fresh(c))return '';return '/pages/reviewTeam/reviewTeam?inviteId='+c.id+'&proof='+c.codeForOwner},
 onShareAppMessage(e){const path=e&&e.from==='button'&&e.target&&e.target.dataset&&e.target.dataset.kind==='receipt'&&this.receiptPath();return path?h.card('贸猫猫 · 我的确认卡',path):h.SAFE}
}}
module.exports={makeInvite}
