'use strict'
const labels={pending:'待审核',approved:'已通过',rejected:'已退回'}
function parameter(e,key){return e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset[key]}
function human(e,fallback){const msg=e && e.message;return typeof msg==='string' && /[\u3400-\u9fff]/.test(msg) ? msg.slice(0,150) : fallback}
function cleanSession(s){return s && typeof s.token==='string' && s.token && s.user && typeof s.user.username==='string' ? s : null}
function live(p,q){return p._shown && p._epoch===q}
function matches(api,p,q){
  if(!live(p,q)||!p._token)return false
  const now=cleanSession(api.session())
  if(now&&now.token===p._token&&now.user.username===p._username&&(!p._reviewOnly||now.user.role==='moderator'))return true
  p._epoch++;p._fetching=false;wipe(p)
  p.setData({likeUnread:0,likeTotal:0,likeNoticeError:'',likeReading:false,rows:[],user:null,canReview:false,canManageReviewers:false,allowed:false,ready:false,hasMore:false,checking:false,busy:false,loading:false,editingName:false,nameDraft:'',nameError:'',deletingId:'',error:'登录或权限已变化，请重新检查。',notice:''})
  return false
}
const timeText=require('../../utils/noteTime')
function bind(p,s){p._token=s.token;p._username=s.user.username}
function wipe(p){p._token='';p._username=''}
function shape(v){return {likeCount:Number.isSafeInteger(v.likeCount)&&v.likeCount>=0?v.likeCount:0,id:v.id,catId:v.catId,catName:v.catName || '猫咪档案',authorName:typeof v.authorName==='string'&&v.authorName||'同学',comment:v.comment || '',status:v.status,statusText:labels[v.status] || '状态待确认',reason:v.status==='rejected' ? v.reason||'' : '',stars:Number.isInteger(v.stars)&&v.stars>=1&&v.stars<=5?'★'.repeat(v.stars):'',created:timeText(v.createdAt),photos:(Array.isArray(v.images)?v.images:[]).slice(0,3).map(id=>({id,src:'',failed:false})),draft:''}}
function photoPatch(p,rowId,photoId,src,failed){
  const r=p.data.rows.findIndex(x=>x.id===rowId);if(r<0)return
  const i=p.data.rows[r].photos.findIndex(x=>x.id===photoId);if(i<0)return
  const rows=p.data.rows.slice(),photos=rows[r].photos.slice()
  photos[i]={id:photoId,src,failed};rows[r]=Object.assign({},rows[r],{photos});p.setData({rows})
}
async function collectPhotos(api,p,q,rows){
  const jobs=[]
  for(const row of rows)for(const photo of row.photos)jobs.push([row.id,photo.id])
  const run=async()=>{while(jobs.length && matches(api,p,q)){const [r,id]=jobs.shift();try{const src=await api.image(id);if(matches(api,p,q))photoPatch(p,r,id,src,!src)}catch(_){if(matches(api,p,q))photoPatch(p,r,id,'',true)}}}
  await Promise.all([run(),run()])
}
async function feed(api,p,method,append){
  const q=p._epoch
  if(!matches(api,p,q) || p._fetching || (append && !p.data.hasMore))return
  p._fetching=true;p.setData({loading:true,error:''})
  const offset=append?p._offset:0
  try{
    const res=await api[method](offset)
    if(!matches(api,p,q))return
    if(!res || !Array.isArray(res.items))throw Error('记录暂未读回，请重试。')
    const known=new Set((append?p.data.rows:[]).map(x=>x.id))
    const rows=res.items.filter(x=>x&&typeof x.id==='string'&&x.id&&!(method==='mine'&&p._mineDeleted&&p._mineDeleted.has(x.id))&&!known.has(x.id)&&known.add(x.id)).map(shape)
    p._offset=offset+res.items.length
    p.setData({rows:(append?p.data.rows:[]).concat(rows),hasMore:!!res.hasMore&&res.items.length>0,ready:true})
    collectPhotos(api,p,q,rows)
  }catch(e){if(matches(api,p,q))p.setData({error:human(e,'暂时未能读取记录，请重试。')})}
  finally{if(live(p,q)){p._fetching=false;p.setData({loading:false})}}
}
function openPhoto(api,p,ui,e){
  if(!matches(api,p,p._epoch))return
  const r=p.data.rows.find(x=>x.id===parameter(e,'id'))
  const img=r&&r.photos.find(x=>x.id===parameter(e,'photo'))
  if(!img)return
  if(img.src){const urls=r.photos.filter(i=>i.src).map(i=>i.src);ui.preview(urls,img.src)}
  else if(img.failed)collectPhotos(api,p,p._epoch,[{id:r.id,photos:[img]}])
}
function nav(){return {open:url=>wx.navigateTo({url,fail:()=>wx.showToast({title:'页面暂时未能打开',icon:'none'})}),preview:(urls,current)=>wx.previewImage({urls,current}),
 confirmDelete:content=>new Promise(resolve=>wx.showModal({title:'删除自己的留言？',content,confirmText:'删除',cancelText:'保留',confirmColor:'#94070a',success:r=>resolve(r.confirm===true),fail:()=>resolve(false)}))}}
module.exports={parameter,human,cleanSession,live,matches,bind,wipe,feed,openPhoto,nav,collectPhotos,shape,timeText}
