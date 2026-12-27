function val(e){return e.currentTarget.dataset.value;}
const day=require('../../utils/noteTime');
const {createNoteImageCanvas}=require('../../utils/noteImageCanvas');
function hint(e,fallback){return String(e && (e.message || e.errMsg) || fallback).slice(0,90);}
const photoReasons={
  IMAGE_CONVERT:'照片处理失败，请重试或换一张。',IMAGE_FORMAT:'照片格式暂未处理成功，请重试或换一张。',
  IMAGE_DIMENSIONS:'照片像素尺寸过大，请缩小后重试。',IMAGE_TOO_LARGE:'照片文件过大，请缩小后重试。',
  IMAGE_PAYLOAD_TOO_LARGE:'照片处理后仍超过发送预算，请换一张较小的照片。',
  IMAGE_UPLOAD_NETWORK:'网络未确认上传结果，请重试。',IMAGE_UPLOAD:'照片上传未完成，请重试。',IMAGE:'照片上传未完成，请重试。',
  IMAGE_CANVAS_UNAVAILABLE:'照片处理暂未就绪，请重试。',IMAGE_DECODE_FAILED:'照片读取失败，请重新选择。',
  IMAGE_EXPORT_FAILED:'照片转换失败，请重试。',IMAGE_PROCESS_TIMEOUT:'照片处理超时，请重试。',
  IMAGE_CONTEXT_CLOSED:'页面已切换，请重新选择照片。',IMAGE_DIMENSIONS_INVALID:'照片尺寸异常，请重新选择。',
  RATE_LIMIT:'今日上传次数已用完，请明天再试。',UNAUTHENTICATED:'请重新登录后上传。',
  ACCOUNT_CHANGED:'登录账号已变更，请重新写留言。',STALE:'登录状态已更新，请重新写留言。',UNAVAILABLE:'服务暂未响应，请重试。'
};
function photoHint(e){const code=e&&e.code;return typeof code==='string'&&Object.prototype.hasOwnProperty.call(photoReasons,code)?photoReasons[code]:'上传失败，请重试。';}
const empty=()=>({items:[],count:0,average:'',loading:false,listError:'',hasMore:false,writing:false,comment:'',stars:0,images:[],sending:false,formError:'',notice:''});
function build(api){
  return {
    properties:{catId:{type:String,value:''},catName:{type:String,value:''},openComments:{type:Boolean,value:false}},
    data:Object.assign({enabled:false,section:'archive',levels:[1,2,3,4,5]},empty()),
    observers:{catId(id){if(this._alive&&id!==this._cat)this.resetCat(id);},openComments(v){if(v&&this._alive&&this.data.enabled)this.setData({section:'comments'});}},
    lifetimes:{
      attached(){this._alive=true;this._rev=0;this._read=0;this._draft=0;this._imageKey=0;this.resetCat(this.data.catId);},
      detached(){this._likes=new Map();this._alive=false;this._rev++;this._read++;if(this._noteImageCanvas)this._noteImageCanvas.dispose();this._noteImageCanvas=null;}
    },
    pageLifetimes:{hide(){this._likes=new Map();this._read++;this.setData({loading:false,items:this.data.items.map(x=>Object.assign({},x,{likeBusy:false}))});},show(){if(this._alive&&this.data.enabled){
      if(this.data.writing)this.writerValid();
      if(api.noteRevision&&this._noteSeen!==api.noteRevision()){
        this._noteSeen=api.noteRevision();this._read++;this._offset=0;
        this.setData({items:[],count:0,average:'',hasMore:false,loading:false,listError:''});return this.fetchList(false);
      }
      if(this.data.section==='comments'&&!this.data.sending&&!this.data.loading)this.fetchList(false);
    }}},
    methods:{
      resetCat(id){
        this._likes=new Map();this._noteSeen=api.noteRevision?api.noteRevision():0;
        this._rev++;this._read++;this._cat=id;this._photoAttempts=new Map();this._request=null;this._owner=null;this._offset=0;
        const enabled=!!(id && api.active());this.setData(Object.assign(empty(),{enabled,section:enabled&&this.data.openComments?'comments':'archive'}));
        if(!enabled)return;
        if(api.hasRememberedLogin&&api.hasRememberedLogin()&&!api.session()){
          const r=this._rev;this.setData({loading:true});
          // Resolve the account before loading photo URLs; if offline, keep public browsing available.
          return api.restore().catch(()=>null).then(()=>{
            if(this._alive&&r===this._rev){this.setData({loading:false});return this.fetchList(false);}
          });
        }
        return this.fetchList(false);
      },
      selectSection(e){const v=val(e);if(!this.data.enabled||!['archive','comments'].includes(v))return;if(this.data.writing)this.writerValid();this.setData({section:v});},
      refresh(){return this.fetchList(false);},more(){return this.fetchList(true);},
      async fetchList(append){
        if(this._likes&&this._likes.size||!this.data.enabled||this.data.loading||(append&&!this.data.hasMore))return;
        const r=this._rev,q=++this._read,offset=append?this._offset:0;
        this.setData({loading:true,listError:''});
        try{
          const result=await api.list(this._cat,offset);
          if(!this._alive||this._rev!==r||this._read!==q)return;
          const raw=result.items||[];this._offset=offset+raw.length;
          const items=raw.filter(row=>row&&row.status==='approved').map(row=>({id:row.id||row._id,comment:row.comment||'',stars:row.stars||0,
            likeCount:Number.isSafeInteger(row.likeCount)&&row.likeCount>=0?row.likeCount:0,liked:row.liked===true,likeBusy:false,user:typeof row.authorName==='string'&&row.authorName||'同学',day:day(row.createdAt),pictures:(row.images||[]).map(id=>({id,src:'',failed:false}))}));
          const all=append?this.data.items.concat(items.filter(i=>!this.data.items.some(o=>o.id===i.id))):items;
          const stats=result.summary||{};this.setData({items:all,hasMore:!!result.hasMore&&raw.length>0,
            count:Number(stats.count)||0,average:stats.count?Number(stats.average).toFixed(1):'',loading:false});
          // Resolve only new thumbnails. An unavailable image never blocks the text or the archive.
          await Promise.all(items.map(row=>Promise.all(row.pictures.map(pic=>this.resolvePicture(row.id,pic.id,r)))));
        }catch(e){if(this._alive&&this._rev===r&&this._read===q)this.setData({loading:false,listError:hint(e,'留言暂时没有加载，请重试。')});}
      },
      async like(e){
        const id=e&&e.currentTarget&&e.currentTarget.dataset.id,row=this.data.items.find(x=>x.id===id);
        if(!this._likes)this._likes=new Map();
        if(!this._alive||!this.data.enabled||!row||this._likes.has(id))return;
        const s=api.session();if(!s){api.goLogin(this._cat);return;}
        const rev=this._rev,token=s.token,desired=!row.liked,operation={};
        const pending=this._likes;pending.set(id,operation);this._read++;this.setData({loading:false});
        const live=()=>this._alive&&this._rev===rev&&this._likes===pending&&pending.get(id)===operation&&api.session()&&api.session().token===token;
        const patch=v=>this.setData({items:this.data.items.map(x=>x.id===id?Object.assign({},x,v):x)});
        patch({likeBusy:true});
        try{const result=await api.like(id,desired);if(live())patch({liked:result.liked,likeCount:result.likeCount});}
        catch(e){if(live())this.setData({notice:hint(e,'点赞未确认，请刷新后重试。')});}
        finally{if(this._likes===pending&&pending.get(id)===operation){pending.delete(id);if(this._alive&&this._rev===rev)patch({likeBusy:false});}}
      },
      async resolvePicture(rowId,id,r){
        // A second tap/refresh starts a new load. Only that load may finish this thumbnail.
        if(!this._photoAttempts)this._photoAttempts=new Map();
        const pending=this._photoAttempts,key=JSON.stringify([rowId,id]),attempt={};
        pending.set(key,attempt);
        let src='';try{src=await api.image(id);}catch(_){}
        if(pending.get(key)!==attempt)return;
        pending.delete(key);
        if(!this._alive||this._rev!==r||this._photoAttempts!==pending)return;
        const rows=this.data.items.map(row=>row.id===rowId?Object.assign({},row,{pictures:row.pictures.map(pic=>pic.id===id?{id,src,failed:!src}:pic)}):row);
        this.setData({items:rows});
      },
      toastImage(e){
        const {row,id}=e.currentTarget.dataset,entry=this.data.items.find(c=>c.id===row);if(!entry)return;
        const pic=entry.pictures.find(p=>p.id===id);if(!pic)return;
        if(!pic.src)return this.resolvePicture(row,id,this._rev);
        wx.previewImage({current:pic.src,urls:entry.pictures.map(p=>p.src).filter(Boolean)});
      },
      lostImage(e){const {row,id}=e.currentTarget.dataset;this.setData({items:this.data.items.map(c=>c.id===row?Object.assign({},c,{pictures:c.pictures.map(p=>p.id===id?{id,src:'',failed:true}:p)}):c)});},
      writerValid(){
        if(!this._alive||!this.data.writing)return false;
        const s=api.session();if(s&&s.token===this._owner)return true;
        this.clearWriter();this.setData({notice:'登录账号已变更，请重新写留言。'});return false;
      },
      sameDraft(rev,draft){return this._alive&&this._rev===rev&&this._draft===draft&&this.writerValid();},
      clearWriter(){this._draft++;this._owner=null;this._request=null;this.setData({writing:false,sending:false,comment:'',stars:0,images:[],formError:''});},
      async openWriter(){
        if(!this.data.enabled||this.data.sending)return;
        let s=api.session();
        if(!s&&api.hasRememberedLogin&&api.hasRememberedLogin()){
          const r=this._rev;
          try{s=await api.restore();}
          catch(e){if(this._alive&&r===this._rev)this.setData({notice:hint(e,'微信身份暂未确认，请重试。')});return;}
          if(!this._alive||r!==this._rev||!s||api.session()!==s)return;
        }
        if(!s){api.goLogin(this._cat);return;}
        if(this.data.writing&&s.token!==this._owner)this.clearWriter();
        this._owner=s.token;this.setData({section:'comments',writing:true,formError:'',notice:''});
      },
      typeComment(e){if(!this.writerValid()||this.data.sending)return;this.setData({comment:e.detail.value,formError:''});},
      pickStar(e){if(!this.writerValid()||this.data.sending)return;const n=Number(val(e));if(n>=0&&n<=5&&Number.isInteger(n))this.setData({stars:n,formError:''});},
      choose(){
        if(!this.writerValid()||this.data.sending)return;const count=3-this.data.images.length;if(count<=0)return;
        const r=this._rev,d=this._draft;
        wx.chooseMedia({count,mediaType:['image'],sourceType:['album','camera'],sizeType:['compressed'],success:res=>{
          if(!this.sameDraft(r,d))return;
          const files=res.tempFiles||[];const valid=files.filter(x=>!x.size||x.size<=5*1024*1024);
          this.addPaths(valid.map(x=>x.tempFilePath).filter(Boolean));if(valid.length!==files.length)this.setData({formError:'单张照片最多 5 MB，请换一张较小的。'});
        },fail:e=>{if(this.sameDraft(r,d)&&!/cancel/i.test(e.errMsg||''))this.setData({formError:'选图失败，请重新选择。'});}});
      },
      async addPaths(paths){
        if(!this.writerValid()||this.data.sending)return;
        const picks=paths.slice(0,3-this.data.images.length).map(p=>({key:'pic'+(++this._imageKey),path:p,state:'wait',id:'',error:''}));
        this.setData({images:this.data.images.concat(picks),formError:''});
        for(const p of picks)await this.uploadOne(p.key);
      },
      async uploadOne(key){
        if(!this.writerValid()||this.data.sending)return;const r=this._rev,d=this._draft;
        const pic=this.data.images.find(p=>p.key===key);if(!pic||!['wait','failed'].includes(pic.state))return;
        const update=patch=>{if(this.sameDraft(r,d))this.setData({images:this.data.images.map(i=>i.key===key?Object.assign({},i,patch):i)});};
        update({state:'uploading',error:''});try{
          const options={isCurrent:()=>this.sameDraft(r,d)&&this.data.images.some(i=>i.key===key)};
          if(typeof this.createSelectorQuery==='function'){
            if(!this._noteImageCanvas)this._noteImageCanvas=createNoteImageCanvas(this,typeof wx==='undefined'?null:wx);
            options.exportJpeg=this._noteImageCanvas.exportJpeg;
          }
          const id=await api.upload(pic.path,options);if(!id)throw Error('上传未完成');update({state:'ready',id});
        }catch(e){update({state:'failed',error:photoHint(e)});}
      },
      retryPhoto(e){return this.uploadOne(val(e));},
      removePhoto(e){if(!this.writerValid()||this.data.sending)return;this.setData({images:this.data.images.filter(p=>p.key!==val(e)),formError:''});},
      previewDraft(e){if(!this.writerValid())return;const p=this.data.images.find(i=>i.key===val(e));if(p)wx.previewImage({current:p.path,urls:this.data.images.map(i=>i.path)});},
      async send(){
        if(!this.data.enabled||this.data.sending||!this.data.writing)return;
        if(!this.writerValid())return;
        const comment=this.data.comment.trim(),pics=this.data.images;
        if(!comment||Array.from(comment).length>200){this.setData({formError:'请填写 1–200 字的留言。'});return;}
        if(pics.some(p=>p.state!=='ready')){this.setData({formError:'请等待图片上传完成；失败的图片可以单独重试或移除。'});return;}
        const content={catId:this._cat,catName:this.data.catName,comment,stars:this.data.stars||null,images:pics.map(p=>p.id)};
        const fingerprint=JSON.stringify(content);if(!this._request||this._request.fingerprint!==fingerprint)this._request={fingerprint,id:api.requestId()};
        const r=this._rev,d=this._draft;this.setData({sending:true,formError:''});
        try{await api.submit(Object.assign({},content,{requestId:this._request.id}));if(!this.sameDraft(r,d))return;
          this.clearWriter();this.setData({notice:'已提交审核，可在「我的」查看进度。'});
        }catch(e){if(this.sameDraft(r,d))this.setData({sending:false,formError:hint(e,'提交失败，草稿已保留。')});}
      }
    }
  };
}
module.exports={build};
