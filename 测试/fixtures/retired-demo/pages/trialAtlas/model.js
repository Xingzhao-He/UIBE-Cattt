'use strict'
const owner=require('../../utils/avatarOwner')
const {local}=require('../../utils/trialAtlasClient'),sample='/pages/images/等放饭.png',empty={editing:false,draftName:'',draftAvatar:'',categoryForm:false,categoryName:'',categoryKind:'',categoryId:''}
const dataset=e=>(e&&e.currentTarget&&e.currentTarget.dataset)||{}
const val=e=>(e&&e.detail&&e.detail.value)||''
function makePage(client,getwx){
 return {
 data:Object.assign({ready:false,loading:false,saving:false,canEdit:false,role:'',notice:'',catName:'',avatarSrc:sample,furName:'',statusName:'',fur:[],status:[],furIndex:0,statusIndex:0,avatarError:''},empty),
 onLoad(){owner.register(this);this._seq=0;this._cropSeq=0;this._snap=null;this._draft=null;this._visible=false;this._dirty=false},
 onShow(){this._visible=true;return this.refresh()},
 onHide(){this._visible=false;this._seq++;this.setData({canEdit:false,saving:false})},
 onUnload(){owner.unregister(this);this._visible=false;this._seq++;this._cropSeq++;this._snap=this._draft=null;if(this._avatarFile)client.forget(this._avatarFile)},
 live(n){return this._visible&&n===this._seq},
 async refresh(){
   const n=++this._seq;this.setData({canEdit:false,ready:false,loading:true,notice:'',saving:false})
   try{const s=await client.view();if(this.live(n))await this.accept(s,n)}
   catch(e){if(this.live(n)){this.reset();this._snap=null;this.setData({loading:false,ready:false,role:'',notice:e.message||'测试图鉴未载入，请刷新。'})}}
 },
 reset(){this._draft=null;this._cropSeq++;this.setData(empty)},
 async accept(s,n){
   if(!this.live(n))return
   const old=this._snap,changed=old&&(old.actor!==s.actor||old.revision!==s.revision||old.isAdmin!==s.isAdmin)
   const hadDraft=!!this._draft||this.data.categoryForm
   if(!s.isAdmin||!old||changed)this.reset()
   this._snap=s;const find=(k,id)=>s.categories[k].find(x=>x.id===id).name
   const freshPhoto=!this._avatarFile||!old||this._avatarData!==s.cat.avatarData
   const preview=this._draft&&this._draft.photo
   this.setData({ready:true,loading:false,canEdit:s.isAdmin,role:s.isAdmin?'测试管理员':'普通同学 · 只读',catName:s.cat.name,fur:s.categories.fur,status:s.categories.status,furName:find('fur',s.cat.furId),statusName:find('status',s.cat.statusId),avatarError:'',draftAvatar:preview||'',avatarSrc:s.cat.avatarData&&!freshPhoto?this._avatarFile:sample,notice:changed&&hadDraft?'账号或档案已变化，已重新载入最新内容。':this.data.notice})
   if(!s.cat.avatarData){if(this._avatarFile)client.forget(this._avatarFile);this._avatarFile=this._avatarData='';this.continuePhoto();return}
   if(!freshPhoto){this.continuePhoto();return}
   let file;try{file=await client.showAvatar(s.cat.avatarData);if(!this.live(n)){client.forget(file);return}
     if(this._avatarFile&&this._avatarFile!==file)client.forget(this._avatarFile);this._avatarFile=file;this._avatarData=s.cat.avatarData;this.setData({avatarSrc:file})
   }catch(_){if(this.live(n))this.setData({avatarError:'头像暂未载入，请刷新重试。'})}
   if(this.live(n))this.continuePhoto()
 },
 admin(){return !!(this._visible&&this.data.canEdit&&!this.data.loading&&!this.data.saving&&this._snap&&this._snap.isAdmin)},
 startEdit(){if(!this.admin())return;this.reset();const s=this._snap,c=s.cat;this._draft={actor:s.actor,revision:s.revision,photo:''}
   this.setData({editing:true,draftName:c.name,furIndex:s.categories.fur.findIndex(x=>x.id===c.furId),statusIndex:s.categories.status.findIndex(x=>x.id===c.statusId),notice:''})},
 cancel(){if(this.admin())this.reset()},
 catNameInput(e){if(this.admin()&&this._draft)this.setData({draftName:val(e)})},
 changePicker(e){if(!this.admin()||!this._draft)return;const k=dataset(e).kind,i=Number(e.detail.value);if(['fur','status'].includes(k)&&Number.isInteger(i)&&this._snap.categories[k][i])this.setData({[k+'Index']:i})},
 openCategory(e){if(!this.admin())return;const {kind,id}=dataset(e);if(!['fur','status'].includes(kind))return;const item=this._snap.categories[kind].find(x=>x.id===id);if(id&&!item)return;this.reset()
   this.setData({categoryForm:true,categoryKind:kind,categoryId:id||'',categoryName:item?item.name:'',notice:''})},
 categoryInput(e){if(this.admin()&&this.data.categoryForm)this.setData({categoryName:val(e)})},
 async saveCategory(){if(!this.admin()||!this.data.categoryForm)return;const {categoryId:id,categoryKind:kind,categoryName}=this.data,name=categoryName.trim()
   if(!name){this.setData({notice:'请输入分类名称。'});return}return this.write(id?'categoryRename':'categoryAdd',id?{kind,id,name}:{kind,name},'测试分类已保存。')},
 deleteCategory(e){if(!this.admin())return;const {kind,id}=dataset(e);if(!['fur','status'].includes(kind))return;const row=this._snap.categories[kind].find(x=>x.id===id);if(!row)return
   const s=this._snap;getwx().showModal({title:'删除空分类？',content:'删除测试分类「'+row.name+'」。里面还有猫时会保留该分类。',success:r=>{if(r.confirm&&this.admin()&&this._snap===s)this.write('categoryDelete',{kind,id},'测试分类已删除。')}})},
 crop(path){
  if(!this.admin()||!this._draft||!local(path))return
  const d=this._draft,job=++this._cropSeq
  const current=()=>job===this._cropSeq&&this._draft===d
  getwx().navigateTo({url:'/pages/avatarCrop/avatarCrop',events:{avatarCropped:r=>{
   if(!current())return;if(r&&r.width===512&&r.height===512&&local(r.path)){d.photo=r.path;if(this._visible)this.setData({draftAvatar:r.path,notice:'头像已裁好，点「保存测试档案」后其他微信才会看到。'})}
   else if(this._visible)this.setData({notice:'裁剪结果未能读取，请重选。'})
  },avatarCropCancelled:()=>{}},success:r=>{if(current())r.eventChannel.emit('avatarSource',{path})},fail:()=>{if(current()&&this._visible)this.setData({notice:'裁剪页未打开，请重试。'})}})
 },
 continuePhoto(){const d=this._draft;if(!d||!d.selected||!this.admin()||d.actor!==this._snap.actor||d.revision!==this._snap.revision)return;const path=d.selected;d.selected='';this.crop(path)},
 sampleCrop(){this.crop(sample)},
 selectCrop(){if(!this.admin()||!this._draft)return;const d=this._draft;getwx().chooseMedia({count:1,mediaType:['image'],sourceType:['album'],success:r=>{if(d!==this._draft)return;const p=r.tempFiles&&r.tempFiles[0];if(p&&local(p.tempFilePath)){d.selected=p.tempFilePath;this.continuePhoto()}},fail:e=>{if(d===this._draft&&!/cancel/i.test(e.errMsg||''))this.setData({notice:'未能选图，请重试。'})}})},
 async saveCat(){
  if(!this.admin()||!this._draft)return
  const s=this._snap,d=this._draft,name=this.data.draftName.trim();if(!name){this.setData({notice:'请输入测试猫名字。'});return}
  const args={id:s.cat.id,name,furId:s.categories.fur[this.data.furIndex].id,statusId:s.categories.status[this.data.statusIndex].id},n=this._seq
  this.setData({saving:true,notice:''})
  try{if(d.photo)args.avatarData=await client.readAvatar(d.photo);if(!this.live(n)||this._snap!==s||this._draft!==d)return;this.setData({saving:false});return this.write('saveCat',args,'测试档案已保存，其他微信刷新后可见。')}
  catch(e){if(this.live(n))this.setData({saving:false,notice:e.message||'图片未读取。'})}
 },
 async write(action,args,message){
  if(!this.admin())return;const n=++this._seq,s=this._snap;this.setData({saving:true,notice:''})
  try{const result=await client.write(action,args,s);if(!this.live(n))return;this.reset();await this.accept(result,n);if(this.live(n))this.setData({saving:false,notice:message})}
  catch(e){if(!this.live(n))return;this.setData({saving:false,notice:e.message||'操作未确认。'})
    if(['ACTOR_CHANGED','ACCOUNT_CHANGED','FORBIDDEN','CONFLICT','NETWORK'].includes(e.code)){this.reset();await this.refresh();if(this._visible&&this._seq===n+1&&this.data.ready)this.setData({notice:(e.message||'操作未确认。')+' 已刷新，请核对。'})}}
 }
 }
}
module.exports={makePage}
