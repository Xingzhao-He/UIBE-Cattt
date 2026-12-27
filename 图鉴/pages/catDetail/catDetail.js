const app = getApp();
const media = require('../../utils/photos');
const categories = require('../../utils/categories');
const avatarRefresh=require('../../utils/avatarListRefresh');
const careRecords=require('../../utils/careRecords');
const namesState=require('../../utils/catNames'),directory=require('../../utils/catDirectory');
const {checkSelf}=require('../../utils/atlasRole');
function shareCard(page) {
  const id=page._recordId,cat=page.data.cat;
  if(typeof id!=='string'||!id.trim()||id!==id.trim()||id.length>256||/[\x00-\x1f\x7f]/.test(id))return {title:'贸猫猫'};
  try{return {title:page.data.loaded&&cat&&cat._id===id?(namesState.display(cat)||'贸猫猫'):'贸猫猫',query:'_id='+encodeURIComponent(id)};}catch(_){return {title:'贸猫猫'};}
}

function preview(e, images) {
  const value = (e.detail && e.detail.src) || (e.currentTarget.dataset || {}).src;
  if (!value) return;
  const urls = images.indexOf(value) < 0 ? [value] : images;
  wx.previewImage({current:value, urls});
}

Page({
  data: {
    cat: {}, loaded:false, canEditCat:false, loadError:'', activePhotoIndex:0, cover:'', coverCandidates:[], statusLabel:'',
    url: app.globalData.url, relatedCatsId: [], audioArr: []
  },

  onLoad: function (options) {
    this._nameSeen=namesState.stamp();
    const readVersion=this._avatarSeen=avatarRefresh.stamp();
    const id = options && options._id;
    this._recordId=id;
    this.setData({openComments:!!options && (options.tab === 'comments' || options.section === 'comments')});
    if (!id || typeof id !== 'string') {
      this.setData({loadError:'缺少档案编号，请返回列表重新打开。'});
      return;
    }
    return Promise.resolve().then(() => typeof app.ensureSession === 'function' ? app.ensureSession() : undefined)
      .then(() => app.mpServerless.db.collection('UIBECAT').find({_id:id},{limit:1})).then(res => {
      const raw = res && res.result && res.result[0];
      if (!raw || raw._id !== id) throw new Error('record unavailable');
      const base = this.data.url;
      const cat = media.normalizeCat(raw, base);
      const cover = media.defaultCover(cat,base);
      const coverCandidates = media.coverFallbacks(cat,base);
      const audioArr = [];
      const audioCount = Math.max(0, Math.min(3, Number(cat.audioNumber) || 0));
      for (let i=1; i<=audioCount; i++) {
        audioArr.push({bl:false, src:base + encodeURIComponent(cat.name) + i + '.m4a'});
      }
      const key = cat.status || '';
      const defaultStatus = /^(?:cat|status)_/.test(key) ? '其他状态' : key;
      this.setData({cat, loaded:true, careCard:careRecords.card(id), loadError:'', activePhotoIndex:0, cover, coverCandidates, statusLabel:defaultStatus, audioArr});
      this.refreshCareCard(id);
      if (key) categories.list(app,'status').then(snapshot => {
        const entry = snapshot.items.find(item => item.key === key);
        const builtin = categories.defaults('status').find(item => item.key === key);
        // The original tab labels are metaphors; the archive uses the actual status
        // unless an administrator has deliberately chosen a different display name.
        if (entry) this.setData({statusLabel:builtin && builtin.label === entry.label ? key : entry.label});
      }).catch(()=>{});
      const names = typeof cat.relatedCats==='string' ? cat.relatedCats.trim().split(/\s+/).filter(Boolean) : [];
      if (names.length) return Promise.all(names.map(name =>
        app.mpServerless.db.collection('UIBECAT').find(directory.byName(name),{}).then(r=>
          (r.result || []).map(x=>Object.assign({}, x, {avatarCandidates:media.avatarCandidates(x,base)}))
        ).catch(()=>[])
      )).then(groups=>this.setData({relatedCatsId:avatarRefresh.apply(directory.distinct(groups),base,readVersion)}));
      this.setData({relatedCatsId:[]});
    }).catch(()=>this.setData({loaded:false, loadError:'档案未找到或暂时无法读取，请返回列表重试。'}));
  },

  // The player belongs to this page and track. Old callbacks must not change a new cat.
  releaseAudio(update) {
    const old=this._player;this._player=null;
    if(old){try{old.stop();}catch(_){}try{old.destroy();}catch(_){}}
    const tracks=this.data.audioArr||[];
    if(update && tracks.some(track=>track.bl))this.setData({audioArr:tracks.map(track=>Object.assign({},track,{bl:false}))});
  },
  audioPlay(e) {
    const key=Number(e.currentTarget.dataset.key),tracks=this.data.audioArr||[];
    if(!Number.isInteger(key)||!tracks[key]||!tracks[key].src)return;
    this.releaseAudio(true);
    let player;
    try{
      player=wx.createInnerAudioContext();this._player=player;
      const finish=()=>{if(this._player===player)this.releaseAudio(true);};
      player.onEnded(finish);player.onError(finish);player.onStop(finish);
      this.setData({audioArr:tracks.map((track,i)=>Object.assign({},track,{bl:i===key}))});
      player.src=tracks[key].src;player.play();
    }catch(_){this.releaseAudio(true);}
  },
  audioStop() {this.releaseAudio(true);},
  refreshCareCard(id){
    if(!id||this._hiddenCare||typeof careRecords.cardOnline!=='function')return;
    const n=this._careVersion=(this._careVersion||0)+1;
    careRecords.cardOnline(id).then(card=>{if(this._careVersion===n&&this._recordId===id&&!this._hiddenCare&&this.data.loaded)this.setData({careCard:card});}).catch(()=>{});
  },
  async onShow(){
    this._hiddenCare=false;
    if(this.data.loaded)this.refreshCareCard(this._recordId);
    const visit=this._roleVisit=(this._roleVisit||0)+1;
    this._openingEditor=false;this.setData({canEditCat:false,roleUnavailable:false});
    if(this._recordId&&this._nameSeen!==namesState.stamp())await this.onLoad({_id:this._recordId,tab:this.data.openComments?'comments':''});
    if(visit!==this._roleVisit)return;
    const start=this._avatarSeen||0;this._avatarSeen=avatarRefresh.stamp();const rows=avatarRefresh.apply(this.data.relatedCatsId,this.data.url,start);if(rows!==this.data.relatedCatsId)this.setData({relatedCatsId:rows});
    return this.checkRoleForVisit(visit);
  },
  async checkRoleForVisit(visit){
    const live=()=>visit===this._roleVisit&&!this._hiddenCare;
    const r=await checkSelf(app,live);
    if(live()&&r.state!=='superseded')this.setData({canEditCat:r.state==='admin',roleUnavailable:r.state==='unavailable'});
  },
  retryRole(){if(!this.data.roleUnavailable||this._hiddenCare)return;this.setData({canEditCat:false,roleUnavailable:false});return this.checkRoleForVisit(this._roleVisit);},
  editThisCat(){
    const id=this._recordId,cat=this.data.cat;
    if(!this.data.loaded||!id||!cat||cat._id!==id||!this.data.canEditCat||app.globalData.isAdministrator!==true||this._openingEditor)return;
    this._openingEditor=true;
    wx.navigateTo({url:'/pages/editCat/editCat?_id='+encodeURIComponent(id),fail:()=>{this._openingEditor=false;}});
  },
  onHide() {this._hiddenCare=true;this._careVersion=(this._careVersion||0)+1;this._roleVisit=(this._roleVisit||0)+1;this.setData({canEditCat:false});this.releaseAudio(true);},
  onUnload() {this._hiddenCare=true;this._careVersion=(this._careVersion||0)+1;this._roleVisit=(this._roleVisit||0)+1;this.releaseAudio(false);},
  onPhotoSlideChange(e) {
    const current=e.detail && e.detail.current;
    if (Number.isInteger(current) && current>=0 && current<this.data.cat.photos.length && current!==this.data.activePhotoIndex) {
      this.setData({activePhotoIndex:current});
    }
  },

  previewImage(e) {
    preview(e, this.data.cat.photos || []);
  },

  previewRelationImage(e) {
    const index = e.currentTarget.dataset.groupindex;
    const group = (this.data.cat.relationshipGraphs || [])[index];
    preview(e, group ? group.images : []);
  },

  onShareAppMessage() {
    const card=shareCard(this);
    return {title:card.title,path:card.query?'/pages/catDetail/catDetail?'+card.query:'/pages/index/index'};
  },
  onShareTimeline(){return shareCard(this);},

})
