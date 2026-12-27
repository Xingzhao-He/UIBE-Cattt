'use strict'
const SAFE={title:'贸猫猫',imageUrl:'/pages/images/等放饭.png',path:'/pages/index/index'}
const id=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v)
const proof=v=>typeof v==='string'&&/^[0-9]{6}$/.test(v)
const fresh=v=>v&&Number.isFinite(v.expiresAt)&&v.expiresAt>Date.now()
const card=(title,path)=>({title,path,imageUrl:SAFE.imageUrl})
const active=api=>typeof api.reviewerActive==='function'?api.reviewerActive():api.active()
function wxUi(){return {
 hideShare(){try{wx.hideShareMenu({menus:['shareAppMessage','shareTimeline']})}catch(_){}},
 confirm(title,content){return new Promise(resolve=>wx.showModal({title,content,confirmText:'确认',confirmColor:'#94070a',success:r=>resolve(r.confirm===true),fail:()=>resolve(false)}))}
}}
module.exports={SAFE,id,proof,fresh,card,active,wxUi}
