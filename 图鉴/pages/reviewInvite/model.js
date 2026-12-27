'use strict'
const h=require('../reviewTeam/common')
const empty=()=>({valid:false,claimed:false,busy:false,notice:''})
function makeInvite(api,ui){return {
 data:empty(),
 onLoad(opts={}){this._epoch=0;this._token=h.id(opts.invite)?opts.invite:'';this._claim=null;this._shown=false;ui.hideShare()},
 onShow(){this._shown=true;this._epoch++;this._claim=null;this.setData({...empty(),valid:h.active(api)&&!!this._token});ui.hideShare()},
 onHide(){this._shown=false;this._epoch++;this._claim=null;this.setData(empty())},onUnload(){this.onHide();this._token=''},
 async claim(){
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
