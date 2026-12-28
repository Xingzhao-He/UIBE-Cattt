const listRatings=require('../../utils/catListRatings');
const catRowRoute=require('../../utils/catRowRoute');
const app=getApp();
const {checkSelf}=require('../../utils/atlasRole');
const categories=require('../../utils/categories');
const campus=require('../../utils/campusContent');
const photos=require('../../utils/photos');
const catRead=require('../../utils/catRead');
const sortFields={'送养':'deliveryTime','失踪':'missingTime','离世':'deathTime'};
function isTools(){try{return (wx.getDeviceInfo?wx.getDeviceInfo():wx.getSystemInfoSync()).platform==='devtools';}catch(_){return false}}
Page({
  ...catRowRoute.forApp(app,o=>wx.navigateTo(o)),
  onHide(){this.pauseCatRows();this._roleVisit=(this._roleVisit||0)+1;listRatings.stop(this);},
  onUnload(){this._seq++;this.pauseCatRows();this._roleVisit=(this._roleVisit||0)+1;listRatings.stop(this);},
  data:{appMismatch:false,sourceHint:'',statusItems:[],furItems:[],currentStatus:'',hasHealthy:false,catalogReady:false,catalogError:false,cat:[],isAdmin:false,loading:false,listRead:false,queryError:false,url:app.globalData.url},
  onLoad(options){this._incoming=options||{};this._first=true;this._seq=0;this._listSeq=0;},
  async onShow(){this.resumeCatRows();listRatings.begin(this);
    const seq=++this._seq;
    const source=catRead.source(app);
    this.setData(Object.assign({isAdmin:false,roleUnavailable:false},source));app.globalData.isAdministrator=false;app.globalData.Administrator=undefined;
    if(source.appMismatch)return;
    const access=this.resolveRole(seq);
    const icons=campus.read().catch(()=>null);
    try{
      const [fur,status]=await Promise.all([categories.list(app,'fur'),categories.list(app,'status')]);
      if(seq!==this._seq)return;
      if(!fur.available||!status.available){
        this._listSeq++;this.setData({catalogError:true,catalogReady:false,cat:[],furItems:[],statusItems:[],loading:false});return;
      }
      const hasHealthy=status.items.some(x=>x.key==='健康');
      let current=this.data.currentStatus;
      let furOnly=!this._first && this._furOnly && !hasHealthy;
      if(this._first){
        const {status:key,currentTab,browse}=this._incoming||{};
        const old=['健康','送养','失踪','离世'];
        current=key||(/^[0-3]$/.test(String(currentTab))?old[Number(currentTab)]:'健康');
        furOnly=browse==='fur'&&!hasHealthy;
        this._first=false;
      }
      if(!status.items.some(x=>x.key===current))current=hasHealthy?'健康':(status.items[0]&&status.items[0].key)||'';
      if(furOnly)current='';
      this._furOnly=!current;this._listSeq++;this._done=false;
      const furItems=fur.items.map(item=>Object.assign({},item,{browseUrl:'/pages/colors/colors?classification='+encodeURIComponent(item.key)+(hasHealthy?'':'&scope=all')}));
      this.setData({statusItems:status.items,furItems:campus.initialIcons(furItems),currentStatus:current,hasHealthy,catalogReady:true,catalogError:false,cat:[],loading:false,listRead:false,queryError:false});
      icons.then(v=>{
        if(this._seq!==seq)return;
        if(v)campus.rememberIcons(v.icons);
        const next=v?campus.applyIcons(furItems,v.icons):furItems;
        if(!v&&this.data.furItems.every(i=>i.icon))return;
        if(next.some((item,n)=>item.icon!==this.data.furItems[n].icon))this.setData({furItems:next});
      });
      if(current && current!=='健康')await this.fetchStatus(true);
    }finally{await access;}
  },
  async resolveRole(seq){
    if(seq!==this._seq||this.data.appMismatch)return;
    const visit=this._roleVisit=(this._roleVisit||0)+1,visible=()=>visit===this._roleVisit&&seq===this._seq;
    this.setData({isAdmin:false,roleUnavailable:false});
    const r=await checkSelf(app,visible);if(!visible()||r.state==='superseded')return;
    this.setData({isAdmin:r.state==='admin',roleUnavailable:r.state==='unavailable'});
  },
  retryRole(){if(this.data.roleUnavailable)return this.resolveRole(this._seq);},
  async navbarTap(e){
    const key=e.currentTarget.dataset.key;
    if(!this.data.catalogReady||this.data.currentStatus===key||!(key===''&&!this.data.hasHealthy)&&!this.data.statusItems.some(x=>x.key===key))return;
    this._furOnly=key==='';listRatings.begin(this);
    this._listSeq++;this._done=false;this.setData({currentStatus:key,cat:[],loading:false,listRead:false,queryError:false});
    if(key && key!=='健康')await this.fetchStatus(true);
  },
  async fetchStatus(reset){
    const key=this.data.currentStatus;if(!this.data.catalogReady||!key||key==='健康'||(!reset&&(this._done||this.data.loading)))return;
    const seq=++this._listSeq,prev=reset?[]:this.data.cat;this.setData({loading:true,queryError:false});
    try{
      const sort={};sort[sortFields[key]||'lastEditTime']=-1;sort._id=1;
      const res=await app.mpServerless.db.collection('UIBECAT').find({status:key},{sort,skip:prev.length,limit:20});
      if(this._listSeq!==seq||this.data.currentStatus!==key)return;
      const now=catRead.rows(res).map(x=>Object.assign({},x,{avatarCandidates:photos.avatarCandidates(x,this.data.url)}));
      this._done=now.length<20;this.setData({cat:prev.concat(now),listRead:true});listRatings.fill(this);
    }catch(_){if(this._listSeq===seq)this.setData({queryError:true});}
    finally{if(this._listSeq===seq)this.setData({loading:false});}
  },
  onReachBottom(){return this.fetchStatus(false);},
  retryList(){return this.fetchStatus(!this.data.cat.length);},
  imageTap(){if(this.data.isAdmin&&app.globalData.isAdministrator)wx.navigateTo({url:'/pages/addCat/addCat'});},
  manageCategories(){if(this.data.isAdmin&&app.globalData.isAdministrator)wx.navigateTo({url:'/pages/categories/categories'});},
  shareQuery(){return this._furOnly?'browse=fur':'status='+encodeURIComponent(this.data.currentStatus);},
  onShareAppMessage(){return {title:'贸猫猫',path:'/pages/index/index?'+this.shareQuery()};},
  onShareTimeline(){return {title:'贸猫猫',query:this.shareQuery()};}
});
