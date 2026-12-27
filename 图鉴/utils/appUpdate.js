'use strict'
// A downloaded update is optional for this session; never interrupt startup on failure.
module.exports=function offerUpdate(wxApi){
  try{
    if(!wxApi || typeof wxApi.getUpdateManager!=='function')return
    const manager=wxApi.getUpdateManager()
    if(!manager || typeof manager.onUpdateReady!=='function')return
    let prompted=false
    manager.onUpdateReady(()=>{
      if(prompted || typeof wxApi.showModal!=='function')return
      prompted=true
      wxApi.showModal({title:'新版已准备好',content:'现在重启贸猫猫，还是稍后再用？',confirmText:'立即重启',cancelText:'稍后',
        success:r=>{if(r&&r.confirm)manager.applyUpdate()}})
    })
  }catch(_){/* Continue opening the atlas with the current version. */}
}
