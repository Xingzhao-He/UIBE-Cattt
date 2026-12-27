const listRatings=require('../../utils/catListRatings');
const catRowRoute=require('../../utils/catRowRoute');
const app=getApp();const photos=require('../../utils/photos');
const catRead=require('../../utils/catRead');
const avatarRefresh=require('../../utils/avatarListRefresh');
const directory=require('../../utils/catDirectory'),names=require('../../utils/catNames');
const escapeChar=c=>'\\^$.*+?()[]{}|'.indexOf(c)>=0?'\\'+c:c;
Page({
  ...catRowRoute.forApp(app,o=>wx.navigateTo(o)),
  onHide(){this.pauseCatRows();listRatings.stop(this);},
  data:Object.assign({cat:[],inputValue:'',searchState:'idle',url:app.globalData.url},catRead.source(app)),
  onShow(){this.resumeCatRows();listRatings.begin(this);const changed=this._nameSeen!==undefined&&this._nameSeen!==names.stamp();this._nameSeen=names.stamp();
    if(changed&&this.data.inputValue){clearTimeout(this._timer);this._done=false;this._busy=false;this.setData({cat:[]});return this.query(this.data.inputValue,++this._seq);}
    const ver=avatarRefresh.stamp(), rows=avatarRefresh.apply(this.data.cat,this.data.url,this._avatarSeen||0);this._avatarSeen=ver;if(rows!==this.data.cat)this.setData({cat:rows});listRatings.fill(this);},
  onUnload(){this.pauseCatRows();listRatings.stop(this);clearTimeout(this._timer);this._seq=(this._seq||0)+1;},
  bindKeyInput(e){
    if(this.data.appMismatch)return;
    const text=(e.detail.value||'').trim();
    this._seq=(this._seq||0)+1;const seq=this._seq;listRatings.begin(this);
    clearTimeout(this._timer);this._done=false;this._busy=false;this.setData({cat:[],inputValue:text,searchState:text?'loading':'idle'});
    if(text)this._timer=setTimeout(()=>this.query(text,seq),180);
  },
  async query(text,seq){
    if(this.data.appMismatch||!text||this._done||this._busy||seq!==this._seq)return;
    this._busy=true;this.setData({searchState:'loading'});const prev=this.data.cat,startVersion=avatarRefresh.stamp();
    try{
      if(app.ensureSession)await app.ensureSession();
      const rx='(?i)'+Array.from(text).map(escapeChar).join('.*');
      const res=await app.mpServerless.db.collection('UIBECAT').find(directory.byName({$regex:rx}),{sort:{lastEditTime:-1,_id:1},skip:prev.length,limit:20});
      if(seq!==this._seq)return;
      const rows=catRead.rows(res).map(x=>Object.assign({},x,{avatarCandidates:photos.avatarCandidates(x,this.data.url)}));this._done=rows.length<20;const cat=avatarRefresh.apply(prev.concat(rows),this.data.url,startVersion);this.setData({cat,searchState:cat.length?'ready':'empty'});listRatings.fill(this);
    }catch(_){if(seq===this._seq)this.setData({searchState:'error'});}finally{if(seq===this._seq)this._busy=false;}
  },
  retrySearch(){if(this.data.searchState==='error')return this.query(this.data.inputValue,this._seq);},
  onReachBottom(){return this.query(this.data.inputValue,this._seq);},
  async bindconfirmT(e){
    if(this.data.appMismatch)return;
    const text=(e.detail.value||'').trim();if(!text)return; const seq=this._seq;
    try{if(app.ensureSession)await app.ensureSession();
      const res=await app.mpServerless.db.collection('UIBECAT').find(directory.byName(text),{limit:2});
      if(this._seq!==seq)return;
      const list=catRead.rows(res);
      if(!list.length)wx.showToast({title:'没有找到同名猫咪',icon:'none'});
      else if(list.length>1)wx.showToast({title:'有同名猫咪，请从列表选择',icon:'none'});
      else if(list[0]&&list[0]._id)wx.navigateTo({url:'/pages/catDetail/catDetail?_id='+encodeURIComponent(list[0]._id)});
      else throw Error('invalid cat record');
    }catch(_){if(seq===this._seq)wx.showToast({title:'搜索暂未完成，请重试',icon:'none'});}
  }
});
