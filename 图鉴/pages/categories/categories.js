const categories = require('../../utils/categories');
const campus = require('../../utils/campusContent');
const app = getApp();
const groupName = kind => kind === 'fur' ? '毛色' : '状态';
const isAdmin = () => !!(app.globalData && app.globalData.isAdministrator);
const confirmRemoval = (kind,label) => new Promise(resolve => wx.showModal({
  title:'删除'+groupName(kind)+'大类？',content:'确定删除“'+label+'”吗？只有没有猫咪使用的大类才能删除，猫咪档案和照片会保留。',
  cancelText:'取消',confirmText:'删除',confirmColor:'#aa2732',
  success:r=>resolve(!!(r&&r.confirm)),fail:()=>resolve(false)
}));
Page({
  data:{kind:'fur',allowed:false,items:[],revision:0,available:false,supportsRemove:false,busy:false,loading:false,
    notice:'',draft:'',editKey:'',originalLabel:'',editor:false,imageDraftKey:'',imageDraftPath:''},
  onShow(){
    if(this._picker&&this.data.allowed&&isAdmin())return;
    const allowed=isAdmin();this._seq=(this._seq||0)+1;
    this.setData({allowed,busy:false,loading:false});
    if(allowed)return this.refresh();
    this.setData({items:[],available:false,supportsRemove:false,revision:0,editor:false,notice:'当前页面不可用，请返回图鉴。'});
  },
  onHide(){if(this._picker)return;this._seq=(this._seq||0)+1;this.setData({allowed:false,available:false,supportsRemove:false,busy:false,imageDraftKey:'',imageDraftPath:''});},
  onUnload(){this._seq=(this._seq||0)+1;this._picker=null;},
  current(seq,kind){return this._seq===seq&&this.data.kind===kind&&this.data.allowed&&isAdmin();},
  ready(){return this.data.allowed&&isAdmin()&&this.data.available&&!this.data.loading&&!this.data.busy;},
  async refresh(){
    if(!this.data.allowed||!isAdmin()||this.data.busy||this.data.imageDraftKey)return;
    const kind=this.data.kind,seq=this._seq=(this._seq||0)+1;
    this._careState=null;this._uploadReceipt=null;
    this.setData({loading:true,available:false,supportsRemove:false,editor:false,draft:'',imageDraftKey:'',imageDraftPath:'',notice:''});
    const s=await categories.list(app,kind);
    if(!this.current(seq,kind))return;
    this.setData({items:kind==='fur'&&s.available?campus.initialIcons(s.items):(s.available||s.cached?s.items:[]),revision:s.revision,available:s.available,supportsRemove:!!s.supportsRemove,loading:false,
      notice:s.message||(!s.supportsRemove?'删除功能待服务更新，暂时可以新增和改名。':'')});
    if(kind==='fur'&&s.available)campus.read().then(v=>{if(this.current(seq,kind)&&(!this._careState||v.revision>=this._careState.revision)){this._careState=v;campus.rememberIcons(v.icons);this.setData({items:campus.applyIcons(s.items,v.icons)})}}).catch(()=>{
      if(this.current(seq,kind)&&!this._careState&&this.data.items.some(i=>!i.icon))this.setData({items:s.items});
    });
  },
  async pickIcon(e){
    if(!this.ready()||this.data.kind!=='fur'||this.data.editor||this.data.imageDraftKey)return;
    const key=e.currentTarget.dataset.key,item=this.data.items.find(x=>x.key===key);if(!item)return;
    const seq=this._seq,job={key};this._picker=job;this._uploadReceipt=null;this.setData({busy:true,notice:'',imageDraftPath:'',imageDraftKey:''});
    try{
      const path=await campus.chooseImage();if(!path||!this.current(seq,'fur'))return;
      const v=await campus.read();if(!this.current(seq,'fur'))return;
      this._careState=v;this._pickRevision=v.revision;
      this.setData({imageDraftPath:path,imageDraftKey:key,notice:'选好了图片。请保存或放弃换图，再编辑其他分类。'});
    }catch(err){if(this.current(seq,'fur'))this.setData({notice:err.message||'选图未完成。'});}
    finally{if(this._picker===job)this._picker=null;if(this._seq===seq)this.setData({busy:false});}
  },
  cancelIcon(){if(!this.data.busy){this._uploadReceipt=null;this.setData({imageDraftKey:'',imageDraftPath:'',notice:''});}},
  async saveIcon(){
    const key=this.data.imageDraftKey,path=this.data.imageDraftPath,seq=this._seq;
    if(!key||!path||this.data.kind!=='fur'||!this.ready()||!this.data.items.some(x=>x.key===key))return;
    this.setData({busy:true,notice:'正在保存图片…'});
    try{
      if(!await campus.canManage())throw Error('仅图鉴管理员可修改图片。');
      if(!this.current(seq,'fur'))return;
      const image=this._uploadReceipt||await campus.uploadImage(path);if(!this.current(seq,'fur'))return;
      this._uploadReceipt=image;
      const v=await campus.setIcon(this._pickRevision,key,image);if(!this.current(seq,'fur'))return;
      this._uploadReceipt=null;this._careState=v;campus.rememberIcons(v.icons);this.setData({items:campus.applyIcons(this.data.items,v.icons),imageDraftKey:'',imageDraftPath:'',notice:'毛色图片已保存。'});
    }catch(err){if(this.current(seq,'fur'))this.setData({notice:err.message||'尚未确认保存，请刷新核对。'});}
    finally{if(this._seq===seq)this.setData({busy:false});}
  },
  switchKind(e){
    const kind=e.currentTarget.dataset.kind;
    if(!this.data.allowed||!isAdmin()||this.data.busy||this.data.imageDraftKey||kind===this.data.kind||!['fur','status'].includes(kind))return;
    this.setData({kind,items:[]});return this.refresh();
  },
  start(e){
    if(!this.ready()||this.data.imageDraftKey)return;
    const key=e.currentTarget.dataset.key||'',item=this.data.items.find(i=>i.key===key);
    if(key&&!item)return;
    this.setData({editor:true,editKey:key,originalLabel:item?item.label:'',draft:item?item.label:'',notice:''});
  },
  text(e){if(this.ready()&&this.data.editor)this.setData({draft:e.detail.value});},
  cancel(){if(!this.data.busy)this.setData({editor:false,draft:'',editKey:''});},
  async submit(){
    if(!this.ready()||!this.data.editor)return;
    const label=this.data.draft.trim(),key=this.data.editKey,kind=this.data.kind,seq=this._seq;
    if(!label||Array.from(label).length>20){this.setData({notice:'请输入 1–20 个字的名称。'});return;}
    this.setData({busy:true,notice:''});
    try{
      const s=await categories.save(app,kind,{action:key?'rename':'add',key,label,revision:this.data.revision},()=>this.current(seq,kind));
      if(this.current(seq,kind))this.setData({items:kind==='fur'&&this._careState?campus.applyIcons(s.items,this._careState.icons):s.items,revision:s.revision,supportsRemove:!!s.supportsRemove,available:true,editor:false,editKey:'',draft:'',notice:'分类已保存。'});
    }catch(err){if(this.current(seq,kind))this.setData({notice:err.message||'保存未确认，请刷新核对。'});}
    finally{if(this._seq===seq)this.setData({busy:false});}
  },
  async remove(e){
    if(!this.ready()||this.data.editor||this.data.imageDraftKey)return;
    if(!this.data.supportsRemove){this.setData({notice:'删除功能待服务更新，暂时可以新增和改名。'});return;}
    const key=e.currentTarget.dataset.key,item=this.data.items.find(i=>i.key===key);
    if(!item)return;
    if(this.data.items.length<=1){this.setData({notice:'每组至少保留一个大类。'});return;}
    const kind=this.data.kind,seq=this._seq,revision=this.data.revision;
    this.setData({busy:true,notice:''});
    try{
      if(!await confirmRemoval(kind,item.label)||!this.current(seq,kind))return;
      const s=await categories.save(app,kind,{action:'remove',key,revision},()=>this.current(seq,kind));
      if(this.current(seq,kind))this.setData({items:kind==='fur'&&this._careState?campus.applyIcons(s.items,this._careState.icons):s.items,revision:s.revision,supportsRemove:!!s.supportsRemove,notice:'已删除'+groupName(kind)+'大类“'+item.label+'”。'});
    }catch(err){if(this.current(seq,kind))this.setData({notice:err.message||'删除未确认，请刷新核对。'});}
    finally{if(this._seq===seq)this.setData({busy:false});}
  }
});
