'use strict'
const records=require('../../utils/careRecords'),ws=require('../../utils/careWorkspace'),api=require('../../utils/campusContent'),{validLocal}=require('../../utils/carePoster')
const defaults={title:'校园猫照护',intro:'这里可以查看爱心社近期的校园猫活动，以及社团公布的收支文件。',donationText:'',donationImage:'',posterImage:'',posterEnabled:false}
const reset=()=>({editor:'',draftSettings:null,draftRecord:null,draftStatement:null,chosenFile:null,newQr:'',newPoster:'',busy:false,removing:false,catQuery:'',catChoices:[],editorMsg:'',previewSrc:''})
const txt=e=>String(e.detail.value||''),key=e=>e.currentTarget.dataset.key
function keyOf(raw){if(typeof raw!=='string'||raw.length>768)return '';try{const v=raw.includes('%')?decodeURIComponent(raw):raw;return !!v&&v.length<=192&&v===v.trim()&&!/[\x00-\x1f\x7f]/.test(v)?v:''}catch(_){return ''}}
const money=f=>Math.floor(f/100)+'.'+('0'+f%100).slice(-2)
function status(err,def){if(err&&/conflict|revision/i.test(String(err.code||err.message)))return '其他管理员刚更新了内容，请退出编辑、刷新后再保存。';return err&&typeof err.message==='string'&&/[\u3400-\u9fff]/.test(err.message)?err.message.slice(0,135):def}
Page({
 data:{scoped:false,entries:[],accounts:[],settings:defaults,statements:[],supportsStatements:false,supportsDeleteRecord:false,canManage:false,openingFile:'',fileNotice:'',readNote:'',readReady:false,accessNote:'',manageNote:'',revision:0,...reset()},
 onLoad(options){
 this._gone=false;this._fileUpload=null;this._epoch=0;this._find=0;this._scoped=!!options&&Object.prototype.hasOwnProperty.call(options,'catId');this._catId=this._scoped?keyOf(options.catId):''
 const local=this._scoped?(this._catId?records.list(this._catId):{entries:[],accounts:[]}):records.list()
 this._local=local.entries;this.setData({scoped:this._scoped,entries:ws.scopedRows(this._local,[],this._scoped,this._catId),accounts:this._scoped?[]:local.accounts.filter(r=>Number.isSafeInteger(r.amountFen)&&r.amountFen>0&&['in','out'].includes(r.direction)).map(r=>({id:r.id,date:r.date,purpose:r.purpose,money:money(r.amountFen),flow:r.direction==='in'?'收入':'支出'}))})
 },
 onShow(){if(this._native)return;return this.refresh()},
 onHide(){if(this._native)return;this._openFile=null;++this._epoch;++this._find;this.setData({canManage:false,openingFile:'',...reset()})},
 onUnload(){this._gone=true;++this._epoch;++this._find},
 live(n){return !this._gone&&this._epoch===n},
 async refresh(){if(this.data.busy||this.data.editor)return;const n=++this._epoch;this.setData({canManage:false,supportsDeleteRecord:false,readReady:false,readNote:'',accessNote:'',manageNote:''})
 const [allowed]=await Promise.all([Promise.resolve().then(()=>api.canManage()).catch(()=>null),Promise.resolve().then(()=>api.read()).then(v=>{if(this.live(n))this.apply(v)}).catch(()=>{if(this.live(n))this.setData({settings:{...defaults},statements:[],supportsStatements:false,entries:ws.scopedRows(this._local,[],this._scoped,this._catId),readReady:false,readNote:'暂未读到最新公示，点此重试。'})})])
 if(this.live(n))this.setData({canManage:allowed===true,accessNote:allowed===null?'暂未核实当前微信，点此重试。':''})
 },
 apply(v){if(!v||!Number.isSafeInteger(v.revision)||!v.settings||!Array.isArray(v.records))throw Error('未收到已保存的内容。')
 const s=ws.cleanSettings(v.settings,defaults);this.setData({settings:s,supportsStatements:v.supportsStatements===true,supportsDeleteRecord:v.supportsDeleteRecord===true,statements:!this._scoped&&v.supportsStatements===true?ws.published(v.statements,api.asset):[],revision:v.revision,readReady:true,readNote:'',entries:ws.scopedRows(this._local,v.records,this._scoped,this._catId)})},
 openEditor(e){if(!this.data.canManage||this.data.busy)return
 const mode=key(e),id=e.currentTarget.dataset.id
 if(mode==='statement'){
  if(this._scoped||!this.data.readReady||!this.data.supportsStatements)return
  const r=id&&this.data.statements.find(x=>x.id===id);if(id&&!r)return
  this._fileUpload=null
  this.setData({...reset(),editor:mode,draftStatement:r?{id:r.id,title:r.title,date:r.date,fileUrl:r.fileUrl,format:r.format,bytes:r.bytes}:{title:'',date:ws.today(),fileUrl:'',format:'',bytes:0},fileNotice:'',manageNote:''});return
 }
 const row=this.data.entries.find(r=>r.id===id&&r.editable)
 if(!['settings','record'].includes(mode)||mode==='settings'&&this._scoped||e.currentTarget.dataset.id&&!row)return
 const s={...this.data.settings},r=row?{id:row.id,catId:row.catId,catName:row.catName,date:row.date,title:row.title,body:row.body}:ws.newRecord()
 this._recordAtOpen=mode==='record'&&row&&this.data.readReady?{id:row.id,title:row.title,revision:this.data.revision}:null
 if(this._scoped&&!row){r.catId=this._catId;r.catName=this.data.entries[0]&&this.data.entries[0].catName||''}
 this.setData({...reset(),editor:mode,draftSettings:s,draftRecord:r,manageNote:'',editorMsg:this.data.readReady?'':'暂未读到最新公示。请退出编辑并刷新，再保存修改。'})
 },
 closeEditor(){if(!this.data.busy){const recheck=!!this._recordAtOpen&&!this.data.readReady;++this._find;this._fileUpload=null;this._recordAtOpen=null;this.setData({...reset(),manageNote:''});if(recheck)return this.refresh()}},
 form(e){if(!this.data.canManage||this.data.busy)return;const k=key(e),v=txt(e)
 if(this.data.editor==='statement'&&['title','date'].includes(k))this.setData({draftStatement:{...this.data.draftStatement,[k]:v},editorMsg:''})
 if(this.data.editor==='settings'&&ws.fields.includes(k))this.setData({draftSettings:{...this.data.draftSettings,[k]:v},editorMsg:''})
 if(this.data.editor==='record'&&['title','body','date'].includes(k))this.setData({draftRecord:{...this.data.draftRecord,[k]:v},editorMsg:''})},
 async selectStatement(){if(this._scoped||this.data.busy||!this.data.canManage||!this.data.supportsStatements||this.data.editor!=='statement')return
 const n=this._epoch;this._native=true;this.setData({busy:true,editorMsg:''})
 try{if(typeof wx.chooseMessageFile!=='function')throw Error('当前微信版本暂不支持选择文件，请更新后重试。')
 const f=await new Promise((ok,no)=>wx.chooseMessageFile({count:1,type:'file',extension:ws.formats,success:r=>ok(r.tempFiles&&r.tempFiles[0]),fail:e=>/cancel/i.test(e&&e.errMsg||'')?ok(null):no(Error('未能选择文件，请重试。'))}))
 if(!f||!this.live(n))return
 const selected=ws.fileMeta(f);this._fileUpload=null;this.setData({chosenFile:selected,draftStatement:{...this.data.draftStatement,title:this.data.draftStatement.title||this.data.draftStatement.date+' 收支公示'}})
 }catch(e){if(this.live(n))this.setData({editorMsg:status(e,'未能选择文件，请重试。')})}finally{this._native=false;if(this.live(n))this.setData({busy:false})}},
 async openStatement(e){if(this._scoped||this._openFile||this.data.busy)return
 const r=this.data.statements.find(x=>x.id===e.currentTarget.dataset.id);if(!r||!api.asset(r.fileUrl)||!ws.formats.includes(r.format))return
 const job={};this._openFile=job;this.setData({openingFile:r.id,fileNotice:''})
 try{const res=await new Promise((ok,no)=>wx.cloud.downloadFile({fileID:r.fileUrl,success:ok,fail:no}))
 if(!res||(res.statusCode&&res.statusCode!==200)||!res.tempFilePath)throw Error()
 if(this._gone||this._openFile!==job)return
 await new Promise((ok,no)=>wx.openDocument({filePath:res.tempFilePath,fileType:r.format,showMenu:false,success:ok,fail:no}))
 }catch(_){if(!this._gone&&this._openFile===job)this.setData({fileNotice:'文件暂未打开，请检查网络后点「查看文件」重试。'})}
 finally{if(this._openFile===job){this._openFile=null;if(!this._gone)this.setData({openingFile:''})}}}, 
 async selectPhoto(e){if(this.data.busy||!this.data.canManage||this.data.editor!=='settings')return;const k=key(e);if(!['newQr','newPoster'].includes(k))return
 const n=this._epoch;this._native=true;this.setData({busy:true,editorMsg:''})
 try{const path=await api.chooseImage();if(!this.live(n)||!path)return;if(!validLocal(path))throw Error('请选择本机图片。');if(!await api.canManage()){if(this.live(n))this.setData({...reset(),canManage:false,manageNote:'图鉴管理权限已变化。'});return}if(this.live(n))this.setData({[k]:path})}
 catch(e){if(this.live(n))this.setData({editorMsg:status(e,'未能选择图片。')})}finally{this._native=false;if(this.live(n))this.setData({busy:false})}},
 togglePoster(e){if(this.data.busy||!this.data.canManage||this.data.editor!=='settings')return;const enabled=e.detail.value===true
 if(enabled&&!this.data.newPoster&&!this.data.draftSettings.posterImage){this.setData({draftSettings:{...this.data.draftSettings,posterEnabled:false},editorMsg:'先选择一张首页海报。'});return}
 this.setData({draftSettings:{...this.data.draftSettings,posterEnabled:enabled},editorMsg:''})},
 localPreview(){if(this.data.editor!=='settings'||!this.data.canManage||this.data.busy)return;const src=this.data.newPoster||this.data.draftSettings.posterImage
 if(src)this.setData({previewSrc:src});else this.setData({editorMsg:'先选择一张首页海报。'})},
 closePreview(){this.setData({previewSrc:''})},noop(){},
 qrPreview(){const src=this.data.settings.donationImage;if(src)wx.previewImage({current:src,urls:[src]})},
 clearImage(e){if(!this.data.canManage||this.data.busy||this.data.editor!=='settings')return;const k=key(e);if(!['donationImage','posterImage'].includes(k))return
 const d={...this.data.draftSettings,[k]:''};if(k==='posterImage')d.posterEnabled=false
 this.setData({draftSettings:d,[k==='donationImage'?'newQr':'newPoster']:'',editorMsg:''})},
 queryCat(e){if(!this.data.busy&&this.data.editor==='record'){++this._find;this.setData({catQuery:txt(e),catChoices:[],editorMsg:''})}},
 async findCat(){if(!this.data.canManage||this.data.busy||this._scoped||this.data.editor!=='record')return;const term=this.data.catQuery.trim().slice(0,24);if(!term)return
 const n=this._epoch,seq=++this._find;try{const app=getApp();await app.ensureSession()
 const res=await app.mpServerless.db.collection('UIBECAT').find({$or:[{name:term},{displayName:term}]},{limit:12})
 if(!res||res.success===false||res.errCode&&res.errCode!=='0'&&res.errCode!=='SUCCESS'||!Array.isArray(res.result))throw Error()
 const catChoices=res.result.filter(x=>typeof x._id==='string'&&x._id&&x.name).map(x=>({id:x._id,label:x.displayName||x.name,hint:[x.classification,x.status].filter(Boolean).join(' · ')}))
 if(this.live(n)&&seq===this._find)this.setData({catChoices,editorMsg:catChoices.length?'':'没找到这只猫，请输入档案里的完整名字。'})
 }catch(_){if(this.live(n)&&seq===this._find)this.setData({editorMsg:'档案暂未查到，请重试。'})}},
 chooseCat(e){if(!this.data.canManage||this.data.busy||this._scoped||this.data.editor!=='record')return;const k=e.currentTarget.dataset.id,r=this.data.catChoices.find(x=>x.id===k);if(k&&!r)return
 ++this._find;this.setData({draftRecord:{...this.data.draftRecord,catId:r?r.id:'',catName:r?r.label:''},catChoices:[],catQuery:'',editorMsg:''})},
 async deleteRecord(){
  const target=this._recordAtOpen,n=this._epoch,d=this.data
  if(d.busy||!d.canManage||!d.readReady||!d.supportsDeleteRecord||d.editor!=='record'||!target||!d.draftRecord||d.draftRecord.id!==target.id||!/^([a-f0-9]{24})$/.test(target.id))return
  const here=()=>this.live(n)&&this._recordAtOpen===target&&this.data.editor==='record'
  const denied=()=>this.setData({...reset(),canManage:false,manageNote:'图鉴管理权限已变化。'})
  this.setData({busy:true,removing:true,editorMsg:''});let submitted=false
  try{
   const yes=await new Promise((ok,no)=>wx.showModal({title:'删除活动公示？',content:'「'+target.title+'」将从活动公示中移除。删除后不可恢复。',showCancel:true,cancelText:'取消',confirmText:'删除活动',confirmColor:'#982e30',success:r=>ok(r.confirm===true),fail:()=>no(Error('未能打开确认框，请重试。'))}))
   if(!yes||!here())return
   const allowed=await api.canManage();if(!here())return;if(allowed!==true){denied();return}
   submitted=true
   const result=await api.deleteRecord(target.revision,target.id)
   if(!here())return
   if(!result||result.removedId!==target.id||result.revision!==target.revision+1||result.supportsDeleteRecord!==true||!Array.isArray(result.records)||result.records.some(r=>!r||r.id===target.id))throw Error('未核实删除结果，请退出编辑、刷新后核对。')
   this.apply(result);++this._find;this._recordAtOpen=null;this.setData({...reset(),manageNote:'活动公示已删除。'})
  }catch(e){if(!here())return
   if(e&&['FORBIDDEN','CARE_ROSTER','CARE_IDENTITY'].includes(e.code)){denied();return}
   const changed=e&&['CONFLICT','NOT_FOUND'].includes(e.code)
   this.setData(submitted?{readReady:false,editorMsg:changed?'这条活动或公示列表已更新，请退出编辑，刷新后再核对。':'未核实删除结果，请退出编辑，刷新后再核对。'}:{editorMsg:status(e,'暂未核实管理权限，请稍后重试。')})
  }finally{if(here())this.setData({busy:false,removing:false})}
 },
 async save(){const mode=this.data.editor;if(!this.data.canManage||!mode||this.data.busy)return
 if(!this.data.readReady){this.setData({editorMsg:'请先退出编辑并重试读取共享内容，确认版本后再保存。'});return}
 const d=mode==='statement'?this.data.draftStatement:mode==='record'?this.data.draftRecord:this.data.draftSettings,n=this._epoch,rev=this.data.revision,live=()=>this.live(n)&&this.data.editor===mode
 if(mode==='statement'){
  if(!this.data.supportsStatements||this._scoped)return
  if(!d||!ws.goodDate(d.date)||!d.title.trim()||Array.from(d.title.trim()).length>80||(!this.data.chosenFile&&!d.fileUrl)){this.setData({editorMsg:'请填写公示标题和日期，并选择一份文件。'});return}
 }
 if(mode==='record'&&!ws.validRecord(d)){this.setData({editorMsg:'请填写活动日期、标题和内容；关联猫咪时，请从档案中选择。'});return}
 this.setData({busy:true,editorMsg:''})
 try{if(!await api.canManage()){if(live())this.setData({...reset(),canManage:false,manageNote:'图鉴管理权限已变化，未保存。'});return}if(!live())return;let result
 if(mode==='statement'){
  const f=this.data.chosenFile
  const yes=await new Promise(ok=>wx.showModal({title:d.id?'保存公示修改？':'公开这份收支文件？',content:'文件将向同学公开。请确认已去除姓名、微信号、手机号、订单号等个人信息。',confirmText:d.id?'保存修改':'确认公开',success:r=>ok(r.confirm===true),fail:()=>ok(false)}))
  if(!yes||!live())return
  let asset={fileUrl:d.fileUrl,format:d.format,bytes:d.bytes}
  if(f){asset=this._fileUpload||await api.uploadStatement({path:f.path,name:f.name,size:f.size});if(!live())return;this._fileUpload=asset}
  result=await api.saveStatement(rev,{...(d.id?{id:d.id}:{}),date:d.date,title:d.title.trim(),...asset})
  if(!result||result.supportsStatements!==true||!Array.isArray(result.statements)||!result.statements.some(x=>(!d.id||x.id===d.id)&&x.title===d.title.trim()&&x.date===d.date&&x.fileUrl===asset.fileUrl))throw Error('公示文件尚未确认保存，请刷新后核对。')
  this._fileUpload=null
 }else if(mode==='record')result=await api.saveRecord(rev,{...d,title:d.title.trim(),body:d.body.trim()})
 else{const patch={};for(const k of [...ws.fields,'posterEnabled','posterImage','donationImage'])if(d[k]!==this.data.settings[k])patch[k]=d[k]
 const picks=[['donationImage',this.data.newQr],['posterImage',this.data.newPoster]].filter(pair=>pair[1])
 if(!Object.keys(patch).length&&!picks.length){this.setData({...reset(),manageNote:'没有需要保存的改动。'});return}
 if((patch.posterEnabled===true||picks.length)&&!await new Promise(r=>wx.showModal({title:'确认保存照护资料？',content:'收款二维码保存后可在照护页查看。首页海报只有在开关开启后才会弹出。请核对所选图片。',confirmText:'确认保存',success:x=>r(x.confirm===true),fail:()=>r(false)})))return
 if(!live())return;for(const [k,v] of picks){patch[k]=await api.uploadImage(v);if(!live())return}
 if(!live())return;result=await api.saveSettings(rev,patch)}
 if(live()){this.apply(result);this.setData({...reset(),manageNote:mode==='statement'?'收支文件已公示。':mode==='record'?'活动公示已保存。':'照护资料已保存。'})}
 }catch(e){if(live())this.setData({editorMsg:status(e,'未确认保存成功。请稍后重试。')})}finally{if(live())this.setData({busy:false})}}
})
