// Shared form logic; no write is issued unless the current form, user and record are valid.
const readback = require('./uploadReadback');
const media = require('./photos');
const nativeDiag=require('./uploadReason');
const cats = require('./categories');
const avatarForms = require('./avatarForm');
const avatarOwner = require('./avatarOwner');
const catNames = require('./catNames');
const FIELDS = ('classification status gender nickName furColor isAdoption audioNumber isSterilization character ' +
  'firstSightingLocation firstSightingTime sterilizationTime birthTime location notes deathTime deathReason ' +
  'deliveryTime relationship relatedCats moreInformation missingTime appearance photos relationshipGraphs').split(' ');
const PICKERS = {
  classification: [], status: [], gender:['','公','母'], isAdoption:['','待领养'],
  audioNumber:['0','1','2','3'], isSterilization:['','已绝育','未绝育'],
  character:['','亲人可抱','亲人不可抱 可摸','薛定谔亲人','吃东西时可以一直摸','吃东西时可以摸一下','怕人 安全距离 1m 以内','怕人 安全距离 1m 以外']
};
const MAX_PHOTOS=9;
function clone(v) { return v===undefined ? undefined : JSON.parse(JSON.stringify(v)); }
function has(o,k) { return Object.prototype.hasOwnProperty.call(o,k); }
function notice(title) { wx.showToast({title,icon:'none',duration:2600}); }
function validID(x) { return typeof x==='string' && x.trim()!=='' && x.trim()===x; }
function indexOfSlot(v, list) { const n=Number(v); return v!=null && v!=='' && Number.isInteger(n) && n>=0 && n<list.length ? n : -1; }
const groupFields=['classification','status'];
const groupName={classification:'毛色',status:'状态'}, preferred={classification:'狸花',status:'健康'};
function onlineChoices(v){return !!v&&v.available===true&&Array.isArray(v.keys)&&Array.isArray(v.labels)&&
  v.keys.length===v.labels.length&&v.keys.every(k=>typeof k==='string'&&k.length>0);}
function applyOptions(page,key) {
  const field=key==='status'?'statusLabels':'categoryLabels';
  const choices=page._catalog&&page._catalog[key], online=onlineChoices(choices);
  const keys=online?choices.keys.slice():[], labels=online?choices.labels.slice():[];
  const original=page._original&&page._original[key];
  let current=page.data.cat[key]||'';
  if(online && page._isNew && !page._seenGroup[key]){
    page._seenGroup[key]=true;
    if(!current && keys.includes(preferred[key]))current=preferred[key];
  }
  // Preserve a real existing assignment even if old records predate the catalogue;
  // never offer an unknown assignment to a new cat or copy it to a different record.
  if(current && !keys.includes(current)){
    if(current===original || !online){
      const opaque=/^(?:cat|fur|status)_[0-9a-f]{24}$/i.test(current);
      keys.push(current);labels.push(opaque?'原'+groupName[key]+'（名称待加载）':current);
    }else current='';
  }
  if(!current){keys.unshift('');labels.unshift('请选择'+groupName[key]+'大类');}
  const update={['pickers.'+key]:keys,[field]:labels,['picker_selected.'+key]:keys.indexOf(current)};
  if((page._isNew || (page.data.loaded && page._original)) && (page.data.cat[key]||'')!==current)update['cat.'+key]=current;
  page.setData(update);
}
function applySelection(page) {
  const values={}; for(const key of Object.keys(page.data.pickers)){
    const val=page.data.cat[key];values[key]=Math.max(0,page.data.pickers[key].findIndex(x=>String(x)===String(val)));
  } page.setData({picker_selected:values});
  groupFields.forEach(k=>applyOptions(page,k));
}
async function freshGroups(p,fields) {
  const token=p._optionsKey={};
  const choices=await Promise.all(fields.map(key=>Promise.resolve().then(()=>cats.formOptions(getApp(),key==='status'?'status':'fur')).catch(()=>null)));
  if(!allowed(p)||p._optionsKey!==token)return null;
  fields.forEach((key,i)=>{p._catalog[key]=choices[i];applyOptions(p,key);});return choices;
}
async function checkAssignments(p,isNew,changes) {
  // Only these keys are sent in the update. Unchanged legacy values must never be rewritten
  // just to edit a cat's photos or notes.
  const fields=groupFields.filter(key=>isNew||has(changes,key));
  if(!fields.length)return true;
  const choices=await freshGroups(p,fields);
  if(!choices||!choices.every(onlineChoices)){if(allowed(p))notice('分类未能核实，请检查网络后重试');return false;}
  for(let i=0;i<fields.length;i++){const k=fields[i];
    if(!changes[k]||!choices[i].keys.includes(changes[k])){
      notice('请重新选择有效的'+groupName[k]+'大类');return false;
    }
  }return true;
}
function allowed(p) { return !p._gone && getApp().globalData.isAdministrator===true; }
function session(){const app=getApp();return typeof app.ensureSession==='function'?app.ensureSession():undefined;}
function ready(p) { return allowed(p) && p.data.loaded && (p._isNew || (validID(p._id) && p.data.cat._id===p._id && p._raw && p._raw._id===p._id)); }
function usable(p) { return ready(p) && !p.data.saving && !p._inserted && !p._uncertain; }
function albumEditable(p) { return usable(p) && !p._choosing && !p._batch && !p.data.avatarBusy; }
function okToWrite(p) {
  if(!allowed(p)) {notice('当前页面不可用');return false;}
  if(!ready(p)){ notice('请等待档案加载成功');return false; }
  if(p._inserted || p.data.saving) return false;
  if(p.data.avatarBusy){notice('请先完成或取消头像裁剪上传');return false;}
  if(p.data.pendingUploads || p._choosing){ notice('请等待图片上传完成');return false; }
  if(p._batch || p.data.failedUploads){ notice('请处理上传失败的图片');return false; }
  return true;
}
function setMediaList(p, group, list){
  if(group==null){p.setData({'cat.photos':list,'cat.addPhotoNumber':list.length});if(p._refreshAvatarView)p._refreshAvatarView();return;}
  const groups=p.data.cat.relationshipGraphs.slice();if(!groups[group])return;
  groups[group]=Object.assign({},groups[group],{images:list});p.setData({'cat.relationshipGraphs':groups});
}
function mediaList(p, group){
  return group==null ? p.data.cat.photos : (p.data.cat.relationshipGraphs[group]||{}).images;
}
function finishBatch(p,b) {
  if(p._gone || p._batch!==b)return;
  const added=b.items.filter(t=>t.url).map(t=>t.url);
  if(allowed(p) && added.length) setMediaList(p,b.group,mediaList(p,b.group).concat(added));
  p._batch=null;p.setData({pendingUploads:0,failedUploads:0,uploadErrorText:''});
}
const uploadDiag=require('./uploadDiagnostics');
function uploadFailure(t){return t.failure||uploadDiag.describe(null);}
function pump(p,b){
  const jobs=b.items.filter(t=>!t.url);
  p.setData({pendingUploads:jobs.length,failedUploads:0,uploadErrorText:''});
  return Promise.all(jobs.map(t=>Promise.resolve().then(async()=>{
    if(t.candidate)return {fileUrl:t.candidate};
    const filePath=t.prepared||await uploadDiag.prepare(wx,t.path);
    if(p._gone||p._batch!==b||!allowed(p))throw Error('inactive');
    t.prepared=filePath;
    return getApp().mpServerless.file.uploadFile({filePath});
  }).then(res=>{
    const url=uploadDiag.receipt(res);
    if(p._gone || p._batch!==b || !allowed(p))throw Error('inactive');
    t.candidate=url.trim();
    return readback.read(p,t.candidate).then(()=>{t.url=t.candidate;t.failure='';});
  }).catch(err=>{
    t.url='';t.failure=uploadDiag.describe(err);
  }).then(()=>{
    if(!p._gone && p._batch===b)p.setData({pendingUploads:Math.max(0,p.data.pendingUploads-1)});
  }))).then(()=>{
    if(p._gone || p._batch!==b)return;
    const failed=b.items.filter(t=>!t.url).length;
    if(failed){const why=uploadFailure(b.items.find(t=>!t.url));p.setData({failedUploads:failed,uploadErrorText:why});notice(why);}
    else {finishBatch(p,b);notice('图片已上传并可查看，尚未提交档案');}
  });
}
function startUploads(p, group, paths){
  if(!albumEditable(p))return;
  const list=mediaList(p,group);if(!Array.isArray(list))return;
  // Ordinary albums are limited to nine; relation groups keep their original total capacity.
  const remain=group==null?Math.max(0,MAX_PHOTOS-list.length):MAX_PHOTOS;
  const items=paths.filter(v=>typeof v==='string'&&v).slice(0,remain).map(path=>({path,url:''}));
  if(!items.length)return;
  const b={group,items};p._batch=b;p.setData({uploadGroup:group==null?-1:group});return pump(p,b);
}
function chooseMedia(p,group){
  if(!albumEditable(p))return;
  const list=mediaList(p,group);if(!Array.isArray(list))return;
  const count=group==null?MAX_PHOTOS-list.length:MAX_PHOTOS;
  if(count<=0){notice('最多可添加 9 张照片');return;}
  const job={};p._choosing=job;
  const finish=()=>{if(p._choosing!==job)return false;p._choosing=false;return !p._gone&&allowed(p);};
  function failed(e){
    if(!finish())return;
    const msg=String(e&&(e.errMsg||e.message)||'');
    if(/cancel|用户取消/i.test(msg))return;
    notice(/auth|permission|denied|deny|拒绝|权限/i.test(msg)?'请在设置中允许微信访问相册后重试':'选图未打开，请再试一次');
  }
  function picked(r){
    if(!finish())return;
    const paths=r&&Array.isArray(r.tempFiles)?r.tempFiles.map(f=>f&&(f.tempFilePath||f.path)):r&&r.tempFilePaths;
    if(!Array.isArray(paths)||!paths.some(s=>typeof s==='string'&&s)){notice('没有选到照片，请重试');return;}
    startUploads(p,group,paths);
  }
  const options={sourceType:['album','camera'],count,success:picked,fail:failed};
  try{
    if(typeof wx.chooseMedia==='function')wx.chooseMedia({...options,mediaType:['image']});
    else if(typeof wx.chooseImage==='function')wx.chooseImage(options);
    else if(finish())notice('当前微信不支持选图，请更新微信');
  }catch(e){failed(e);}
}
function changeMedia(p,group,idx,delta){
  if(!albumEditable(p))return;
  const existing=mediaList(p,group);if(!Array.isArray(existing))return;
  const arr=existing.slice();const n=indexOfSlot(idx,arr);if(n<0)return;
  if(delta===0)arr.splice(n,1);
  else {const j=n+delta;if(j<0 || j>=arr.length)return;const v=arr[n];arr[n]=arr[j];arr[j]=v;}
  setMediaList(p,group,arr);
}
function groupAt(p,e){return indexOfSlot(e.currentTarget.dataset.groupindex,p.data.cat.relationshipGraphs||[]);}
function expected(raw,key){return has(raw,key)&&raw[key]!==undefined?{$eq:clone(raw[key])}:{$exists:false};}
async function nameAvailable(collection,value,ownId){
  // Keep both aliases reserved while older clients still resolve links using the original name.
  const q={$or:[{name:value},{displayName:value}]};if(ownId)q._id={$ne:ownId};
  try{
    const matches=require('./catRead').rows(await collection.find(q,{limit:2,projection:{_id:1,name:1,displayName:1}}));
    if(matches.some(row=>!row||!validID(row._id)))throw Error('uncertain');
    if(matches.some(row=>row._id!==ownId&&(row.name===value||row.displayName===value))){
      notice('已有猫咪使用这个大名，请换一个');return false;
    }
    return true;
  }catch(_){notice('大名暂未核实，请重试');return false;}
}
function replyParts(res){
  const parts=[],queue=[res];
  // Mini Program SDK: {affectedDocs, result}. Native driver wrappers may nest result.
  while(queue.length && parts.length<10){
    let o=queue.shift();
    if(typeof o==='string'&&/^\s*\{/.test(o)){try{o=JSON.parse(o);}catch(e){continue;}}
    if(!o||typeof o!=='object'||Array.isArray(o)||parts.includes(o))continue;
    if(o.success===false||o.Success===false||o.acknowledged===false||o.ok===0)return [];
    parts.push(o);for(const k of ['result','data','Result'])if(has(o,k))queue.push(o[k]);
  }return parts;
}
function affected(res,mode) {
  const parts=replyParts(res);
  const keys=mode==='delete'?['deletedCount','n','affectedDocs','AffectedDocs']:
    mode==='insert'?['insertedCount','n','affectedDocs','AffectedDocs']:
    ['matchedCount','n','affectedDocs','AffectedDocs','modifiedCount','nModified'];
  for(const k of keys)for(const o of parts)if(has(o,k))return Number.isSafeInteger(o[k])&&o[k]>=0?o[k]:null;
  if(mode==='insert'&&parts.some(o=>validID(o.insertedId)||o.insertedId&&validID(o.insertedId.$oid)))return 1;
  return null;
}
function confirm(p,text,fn){
  if(!okToWrite(p))return;
  p.setData({saving:true});
  const unlock=()=>{if(!p._gone)p.setData({saving:false});};
  wx.showModal({title:'提示',content:text,success:res=>{
    if(!res.confirm || !ready(p) || p._batch){unlock();return;}
    Promise.resolve().then(session).then(()=>{if(!ready(p) || p._batch)return;return fn();})
      .catch(()=>notice('操作失败，请检查网络或权限')).then(unlock);
  },fail:unlock});
}
function createPage(isNew,avatarDependencies) {
  const avatar=avatarForms.make(avatarDependencies);
  const flags=Object.assign(avatar.flags(),{uploadProbes:[],uploadGroup:-1,loaded:false,loadError:'',saving:false,pendingUploads:0,failedUploads:0,uploadErrorText:'',insertUncertain:false});
  const def={
    data:Object.assign(flags,{
      cat:isNew?{name:'',status:'',classification:'',photos:[],relationshipGraphs:[],audioNumber:0,addPhotoNumber:0}:{},
      pickers:clone(PICKERS),picker_selected:{},categoryLabels:PICKERS.classification.slice(),statusLabels:PICKERS.status.slice(),
      url:getApp().globalData.url,primaryNameDraft:'',
    }),
    onLoad(options){
      avatarOwner.register(this);
      this._isNew=isNew;this._gone=false;this._batch=null;this._choosing=false;this._inserted=false;this._uncertain=null;
      this._catalog={};this._seenGroup={};this._refreshAvatarView=()=>avatar.view(this);avatar.clear(this);
      if(!allowed(this)){this.setData({loadError:'当前页面不可用，请返回图鉴。'});notice('当前页面不可用');return;}
      if(isNew){
        const enter=()=>{if(allowed(this)){this.setData({loaded:true,loadError:''});applySelection(this);return avatar.refresh(this);}};
        if(typeof getApp().ensureSession!=='function')return enter();
        return Promise.resolve().then(session).then(enter).catch(()=>{
          if(!this._gone){this.setData({loaded:false,loadError:'登录尚未就绪，请返回首页后重试。'});notice('登录尚未就绪，请返回首页后重试');}
        });
      }
      this._id=options && options._id;return this.reloadRecord();
    },
    reloadRecord(){
      if(isNew || !allowed(this)||this.data.saving || this._choosing || this._batch||this.data.avatarBusy)return;
      const token=this._loadKey={};this._raw=null;this._original=null;
      this.setData({loaded:false,cat:{},loadError:''});avatar.clear(this);
      if(!validID(this._id)){this.setData({loadError:'缺少猫咪编号，请返回列表重新打开档案。'});notice('缺少有效的猫咪编号');return;}
      return Promise.resolve().then(session).then(()=>{
        if(!allowed(this)||this._loadKey!==token)throw Error('inactive');
        return getApp().mpServerless.db.collection('UIBECAT').find({_id:this._id},{limit:1});
      }).then(res=>{
        if(this._gone||this._loadKey!==token || !allowed(this))return;
        const row=res && res.result && res.result[0];
        if(!row || row._id!==this._id)throw Error('mismatched record');
        this._raw=clone(row);const cat=media.normalizeCat(clone(row),this.data.url);
        this._original=clone(cat);this.setData({cat,loaded:true,primaryNameDraft:catNames.display(cat)});
        applySelection(this);return avatar.refresh(this);
      }).catch(()=>{if(!this._gone && this._loadKey===token){this.setData({loaded:false,loadError:'没有读到这只猫的档案，请重试或返回列表。'});notice('档案读取失败，请重新加载');}});
    },
    onShow(){
      if(!allowed(this)){if(!this._gone)avatar.clear(this);return;}
      if(!this.data.saving)return Promise.all([freshGroups(this,groupFields),avatar.refresh(this)]);
    },
    onUploadProbeLoad(e){readback.complete(this,e,true);},
    onUploadProbeError(e){readback.complete(this,e,false);},
    chooseAvatar:avatar.choose,resetAvatar:avatar.reset,
    onUnload(){this._gone=true;avatarOwner.unregister(this);this._avatar=null;readback.cancel(this);this._loadKey=null;this._batch=null;},
    chooseAndUploadImage(){chooseMedia(this,null);},
    uploadFileToCloud(path){return startUploads(this,null,[path]);},
    chooseAndUploadRelationImage(e){const g=groupAt(this,e);if(g>=0)chooseMedia(this,g);},
    uploadSingleRelationImage(path,g){if(indexOfSlot(g,this.data.cat.relationshipGraphs||[])>=0)return startUploads(this,Number(g),[path]);},
    retryFailedUploads(){if(usable(this)&&this._batch&&!this.data.pendingUploads&&this.data.failedUploads)return pump(this,this._batch);},
    discardFailedUploads(){
      if(!usable(this)||!this._batch||this.data.pendingUploads||!this.data.failedUploads)return;
      const b=this._batch;wx.showModal({title:'忽略未上传图片？',content:'只保留这批中上传成功的图片，未上传的不会加入档案。',success:r=>{
        if(r.confirm&&usable(this)&&this._batch===b&&!this.data.pendingUploads)finishBatch(this,b);
      }});
    },
    deleteImage(e){changeMedia(this,null,e.currentTarget.dataset.index,0);},
    movePhotoLeft(e){changeMedia(this,null,e.currentTarget.dataset.index,-1);},
    movePhotoRight(e){changeMedia(this,null,e.currentTarget.dataset.index,1);},
    deleteRelationImage(e){const g=groupAt(this,e);if(g>=0)changeMedia(this,g,e.currentTarget.dataset.imgindex,0);},
    moveRelationLeft(e){const g=groupAt(this,e);if(g>=0)changeMedia(this,g,e.currentTarget.dataset.imgindex,-1);},
    moveRelationRight(e){const g=groupAt(this,e);if(g>=0)changeMedia(this,g,e.currentTarget.dataset.imgindex,1);},
    addNewRelationGroup(){if(albumEditable(this))this.setData({'cat.relationshipGraphs':this.data.cat.relationshipGraphs.concat({images:[],description:''})});},
    deleteRelationGroup(e){if(!albumEditable(this))return;const g=groupAt(this,e);if(g<0)return;this.setData({'cat.relationshipGraphs':this.data.cat.relationshipGraphs.filter((_,i)=>i!==g)});},
    inputRelationDesc(e){if(!usable(this))return;const g=groupAt(this,e);if(g>=0)this.setData({['cat.relationshipGraphs['+g+'].description']:e.detail.value});},
    previewImage(e){
      const data=e.currentTarget.dataset;const cur=media.photoUrl((e.detail&&e.detail.src)||data.src||data.url,this.data.url);
      if(cur){let urls=this.data.cat.photos||[];wx.previewImage({current:cur,urls:urls.includes(cur)?urls:[cur]});}
    },
    previewRelationGraph(e){
      const data=e.currentTarget.dataset;const cur=media.photoUrl((e.detail&&e.detail.src)||data.src||data.url,this.data.url);
      if(cur){const g=groupAt(this,e);const images=g<0?[]:mediaList(this,g);wx.previewImage({current:cur,urls:images.includes(cur)?images:[cur]});}
    },
    bindPickerChange(e){
      if(!usable(this))return;const key=e.currentTarget.dataset.key,options=this.data.pickers[key];
      if(!Array.isArray(options))return;const i=indexOfSlot(e.detail.value,options);
      if(i>=0)this.setData({['cat.'+key]:options[i],['picker_selected.'+key]:i});
    },
    inputText(e){
      if(!usable(this))return;const key=e.currentTarget.dataset.key;
      if(!isNew&&key==='displayName'){this.setData({primaryNameDraft:e.detail.value});return;}
      if((isNew&&key==='name')||FIELDS.includes(key)&&key!=='photos'&&key!=='relationshipGraphs')this.setData({['cat.'+key]:e.detail.value});
    },
    bindDateChange(e){this.inputText(e);},
    cancelDate(e){const key=e.currentTarget.dataset.key;if(!usable(this)||!FIELDS.includes(key))return;
      wx.showModal({title:'提示',content:'确定删除这个日期吗？',success:r=>{if(r.confirm&&usable(this))this.setData({['cat.'+key]:''});}});},
    async verifyInsert(){
      if(!this._uncertain || !allowed(this) || this.data.saving || this._gone || this._inserted)return;
      const attempt=this._uncertain;this.setData({saving:true});
      try {
        await session();if(!allowed(this))return;
        const r=await getApp().mpServerless.db.collection('UIBECAT').find(attempt,{limit:2});
        if(this._gone)return;
        const rows=r && r.result;
        if(!r || r.success===false || !Array.isArray(rows) || rows.length!==1 || !validID(rows[0]._id) || rows[0].editRevision!==attempt.editRevision || rows[0].name!==attempt.name){
          notice('暂未核实，请稍后重查');return;
        }
        catNames.changed();this._inserted=true;this._uncertain=null;this.setData({insertUncertain:false});notice('已核实，猫咪已添加');wx.navigateBack();
      } catch(e) {if(!this._gone)notice('核对失败，请稍后重查');}
      finally {if(!this._gone)this.setData({saving:false});}
    },
    upload(){
      if(isNew && this._uncertain)return this.verifyInsert();
      if(!okToWrite(this))return;
      const oldName=isNew?'':catNames.display(this._raw),draft=isNew?this.data.cat.name:this.data.primaryNameDraft;
      const nameResult=!isNew&&draft===oldName?{value:oldName}:catNames.validate(draft);
      if(nameResult.error){notice(nameResult.error);return;}
      const renaming=!isNew&&nameResult.value!==oldName,recordId=isNew?'':this._id;
      const changed=FIELDS.filter(k=>this.data.cat[k]!==undefined && (isNew||JSON.stringify(this.data.cat[k])!==JSON.stringify(this._original[k])));
      const avatarDraft=this._avatar&&this._avatar.draft;
      if(avatarDraft!==undefined)changed.push('avatarUrl');
      if(!isNew&&!renaming&&!changed.length){notice('没有需要保存的改动');return;}
      const changes={};for(const k of changed)changes[k]=k==='avatarUrl'?avatarDraft:clone(this.data.cat[k]);
      if(renaming){changed.push('displayName');changes.displayName=nameResult.value;}
      if(isNew||changed.includes('photos'))changes.addPhotoNumber=this.data.cat.photos.length;
      if(isNew)changes.name=nameResult.value;
      const question=renaming?'将猫咪大名从「'+oldName+'」改为「'+changes.displayName+'」，并保存本页修改？':
        isNew?'确定添加猫咪「'+changes.name+'」的档案吗？':'确定保存修改吗？';
      confirm(this,question,async()=>{
        if(!await checkAssignments(this,isNew,changes)||!ready(this)||this._batch)return;
        if(has(changes,'avatarUrl')&&(!this._avatar||this._avatar.draft!==avatarDraft||!await avatar.mayWrite(this)||!ready(this)))return;
        const collection=getApp().mpServerless.db.collection('UIBECAT');
        if((isNew||renaming)&&!await nameAvailable(collection,nameResult.value,recordId))return;
        if(typeof changes.relatedCats==='string'&&changes.relatedCats.trim())changes.relatedCats=await require('./catDirectory').stableRelations(collection,changes.relatedCats);
        if(!ready(this)||this._batch||(!isNew&&this._id!==recordId))return;
        const now=new Date();changes.lastEditTime=now.toString();
        changes.editRevision=now.getTime().toString(36)+'-'+Math.random().toString(36).slice(2);
        if(getApp().globalData.Administrator)changes.lastEditAdministrator=getApp().globalData.Administrator;
        if(isNew){
          // Do not resubmit after a lost reply: it may already have inserted the record.
          const attempt={name:changes.name,editRevision:changes.editRevision};
          let count=null;try{count=affected(await collection.insertOne(changes),'insert');}catch(e){
            if(e&&e.code==='DUPLICATE_NAME'){if(!this._gone)notice('已有猫咪使用这个大名，请换一个');return;}
            /* Lost or ambiguous reply: verify the revision before any new insert. */
          }
          if(count===0){notice('未新增档案，请核对后再试');return;}
          if(count!==1){
            this._uncertain=attempt;
            if(!this._gone)this.setData({insertUncertain:true});
            notice('新增结果待核对，请勿重复添加');return;
          }
          catNames.changed();this._inserted=true;notice('已添加猫咪');wx.navigateBack();return;
        }
        // Compare the raw stored values of *only* edited fields, including historically absent fields.
        const filter={_id:this._id};for(const k of changed)filter[k]=expected(this._raw,k);
        let res;try{res=await collection.updateOne(filter,{$set:changes},{upsert:false});}catch(e){
          if(renaming&&e&&e.code==='DUPLICATE_NAME'){if(!this._gone)notice('已有猫咪使用这个大名，请换一个');return;}throw e;
        }
        if(affected(res)!==1){notice('保存未确认或数据已变更，请重新打开');return;}
        Object.assign(this._raw,clone(changes));for(const k of changed)this._original[k]=clone(changes[k]);
        if(has(changes,'relatedCats')&&!this._gone)this.setData({'cat.relatedCats':changes.relatedCats});
        // Detail and search also cache nicknames, media and other fields.
        catNames.changed();
        if(renaming){if(!this._gone)this.setData({'cat.displayName':changes.displayName,primaryNameDraft:changes.displayName});}
        if(has(changes,'avatarUrl')){
          require('./avatarListRefresh').record(this._id,changes.avatarUrl);
          if(!this._gone&&this._avatar){this.setData({'cat.avatarUrl':changes.avatarUrl});this._avatar.draft=undefined;avatar.view(this);}
        }
        this.setData({'cat.lastEditTime':changes.lastEditTime,'cat.lastEditAdministrator':changes.lastEditAdministrator||''});notice(renaming?'猫咪大名已保存':'已保存');
      });
    },
    delete(){
      if(isNew)return;confirm(this,'确定删除这只猫的档案吗？',async()=>{
        const filter={_id:this._id,lastEditTime:expected(this._raw,'lastEditTime'),editRevision:expected(this._raw,'editRevision')};
        const res=await getApp().mpServerless.db.collection('UIBECAT').deleteOne(filter);
        if(affected(res,'delete')!==1){notice('删除未确认或数据已变更，请重新打开');return;}
        catNames.changed();this._raw=null;this.setData({loaded:false});notice('已删除');wx.navigateBack();
      });
    }
  };return def;
}
module.exports={createPage};
