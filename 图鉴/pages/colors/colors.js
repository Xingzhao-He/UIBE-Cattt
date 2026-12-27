const listRatings=require('../../utils/catListRatings');
const catRowRoute=require('../../utils/catRowRoute');
const app=getApp();const photos=require('../../utils/photos');
const catRead=require('../../utils/catRead');
// Navigator can deliver the percent-encoded query verbatim. Database keys are plain text.
function routeKey(value){
  if(typeof value!=='string')return '';
  if(!/%[0-9a-f]{2}/i.test(value))return value;
  try{return decodeURIComponent(value);}catch(_){return value;}
}
Page({
  ...catRowRoute.forApp(app,o=>wx.navigateTo(o)),
  onHide(){this.pauseCatRows();listRatings.stop(this);},
  onUnload(){this.pauseCatRows();listRatings.stop(this);},
  data:Object.assign({cat:[],url:app.globalData.url,loading:false,listRead:false,queryError:false},catRead.source(app)),
  onLoad(options){this._filter=options&&options.scope==='all'?{}:{status:'健康'};this._filter.classification=routeKey((options||{}).classification);this._seq=0;this._done=false;},
  onShow(){this.resumeCatRows();listRatings.begin(this);return this.loadMoreCat(true);},
  onReachBottom(){return this.loadMoreCat(false);},
  retry(){return this.loadMoreCat(!this.data.cat.length);},
  async loadMoreCat(reset){
    if(this.data.appMismatch||(!reset&&(this.data.loading||this._done)))return;
    const prev=reset?[]:this.data.cat,seq=++this._seq;this.setData({loading:true,queryError:false});
    try{if(app.ensureSession)await app.ensureSession();
      const res=await app.mpServerless.db.collection('UIBECAT').find(this._filter,{sort:{isAdoption:-1,_id:1},skip:prev.length,limit:20});
      if(seq!==this._seq)return;
      const rows=catRead.rows(res).map(x=>Object.assign({},x,{avatarCandidates:photos.avatarCandidates(x,this.data.url)}));this._done=rows.length<20;this.setData({cat:prev.concat(rows),listRead:true});listRatings.fill(this);
    }catch(_){if(seq===this._seq)this.setData({queryError:true});}finally{if(seq===this._seq)this.setData({loading:false});}
  }
});
