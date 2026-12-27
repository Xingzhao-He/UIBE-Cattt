'use strict'
const crypto=require('crypto'),jpeg=require('./vendor/jpeg-js'),{plain}=require('./transport')
const APP='touristappid',ENV='cloud1-d3gy3jpx2a51608c2',SCOPE='atlas-admin-227:fixture:v1',CAT='trial-cat-1',MAX=384*1024
const hash=s=>crypto.createHash('sha256').update(s).digest('hex')
const tag=c=>hash('atlas-admintrial-227:admin\0'+hash('cat-community-trial-v1\0'+c.APPID+'\0'+c.OPENID).slice(0,32))
const actor=c=>hash('atlas-admintrial-227:actor\0'+c.APPID+'\0'+c.OPENID).slice(0,32)
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k)
const fields={view:[],categoryAdd:['kind','name'],categoryRename:['kind','id','name'],categoryDelete:['kind','id'],saveCat:['id','name','furId','statusId','avatarData']}
const err=(code,message)=>({ok:false,code,message}),bad=()=>err('INVALID','提交内容有误，请刷新后再试。')
const validName=(v,max)=>typeof v==='string'&&v.trim()===v&&Array.from(v).length>=1&&Array.from(v).length<=max&&!/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/u.test(v)
const fresh=()=>({scope:SCOPE,revision:0,categories:{fur:[{id:'fur-calico',name:'三花和玳瑁'},{id:'fur-orange',name:'橘猫和橘白'}],status:[{id:'status-school',name:'在校'},{id:'status-graduated',name:'毕业'}]},cat:{id:CAT,name:'测试猫·等放饭',furId:'fur-calico',statusId:'status-school',avatarData:''}})
function readState(s){
 if(!plain(s)||s.scope!==SCOPE||!Number.isSafeInteger(s.revision)||s.revision<0||!plain(s.categories)||!plain(s.cat)||s.cat.id!==CAT||!validName(s.cat.name,40)||typeof s.cat.avatarData!=='string'||s.cat.avatarData.length>4*MAX/3)throw Error('Invalid private fixture')
 const categories={}
 for(const k of ['fur','status']){
  const arr=s.categories[k]
  if(!Array.isArray(arr)||arr.length<1||arr.length>48||arr.some(x=>!plain(x)||typeof x.id!=='string'||!x.id.startsWith(k+'-')||!validName(x.name,24))||new Set(arr.map(x=>x.id)).size!==arr.length||!arr.some(x=>x.id===s.cat[k+'Id']))throw Error('Invalid private categories')
  categories[k]=arr.map(x=>({id:x.id,name:x.name}))
 }
 const c=s.cat
 return {scope:SCOPE,revision:s.revision,categories,cat:{id:CAT,name:c.name,furId:c.furId,statusId:c.statusId,avatarData:c.avatarData}}
}
function clean(data){
 if(typeof data!=='string'||data.length<8||data.length>MAX*4/3||data.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))return null
 const b=Buffer.from(data,'base64');if(b.length>MAX||b.toString('base64')!==data||b[0]!==255||b[1]!==216||b[b.length-2]!==255||b[b.length-1]!==217)return null
 try{
  const im=jpeg.decode(b,{useTArray:true,formatAsRGBA:true,tolerantDecoding:false,maxResolutionInMP:0.27,maxMemoryUsageInMB:48})
  if(im.width!==512||im.height!==512)return null
  // Do not propagate metadata, comments, EXIF, extra bytes or trailing input objects.
  const bytes=jpeg.encode({data:im.data,width:512,height:512},82).data
  if(bytes.length>MAX)return null
  return Buffer.from(bytes).toString('base64')
 }catch(_){return null}
}
async function run(e,c,config,store){
 if(!c||c.APPID!==APP||typeof c.OPENID!=='string'||!c.OPENID||c.FROM_APPID&&c.FROM_APPID!==APP||c.FROM_OPENID&&c.FROM_OPENID!==c.OPENID)return err('WECHAT_ONLY','请从贸猫猫的小程序测试工程打开。')
 if(!config||config.runtime!==ENV||c.ENV&&c.ENV!==ENV||!Array.isArray(config.admins)||config.admins.length!==1||!config.admins.every(x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)))return err('TEST_ENV_REQUIRED','不是已指定的独立测试环境。')
 if(!plain(e)||!own(e,'action')||typeof e.action!=='string'||!own(fields,e.action))return bad()
 const me=actor(c),isAdmin=config.admins.includes(tag(c)),action=e.action,view=s=>({ok:true,isAdmin,actor:me,revision:s.revision,categories:s.categories,cat:s.cat})
 if(action!=='view'&&!isAdmin)return err('FORBIDDEN','普通同学只能查看测试图鉴。')
 if(Object.keys(e).some(k=>!(k==='action'||action!=='view'&&(k==='revision'||k==='expectedActor')||fields[action].includes(k))))return bad()
 if(action==='view')return view(readState(await store.read()))
 if(e.expectedActor!==me)return err('ACTOR_CHANGED','登录微信已改变，请返回重新进入。')
 if(!Number.isSafeInteger(e.revision)||e.revision<0)return bad()
 let avatar=null
 if(action==='saveCat'){
  if(e.id!==CAT||!fields.saveCat.slice(1).some(k=>own(e,k))||own(e,'name')&&!validName(e.name,40))return bad()
  if(own(e,'avatarData')){avatar=e.avatarData===''?'':clean(e.avatarData);if(avatar===null)return err('INVALID_AVATAR','请选择裁剪好的 512 × 512 JPEG 头像（不超过 384 KB）。')}
 }else{
  if(!['fur','status'].includes(e.kind)||action!=='categoryAdd'&&typeof e.id!=='string'||action!=='categoryDelete'&&!validName(e.name,24))return bad()
 }
 return store.change(s=>{
  if(e.revision!==s.revision)return err('CONFLICT','资料已更新，请重新打开后再编辑。')
  if(s.revision>=Number.MAX_SAFE_INTEGER-1)return err('TEST_QUOTA','测试资料已达上限。')
  if(action==='saveCat'){
   for(const k of ['fur','status']){const key=k+'Id';if(own(e,key)&&!s.categories[k].some(x=>x.id===e[key]))return bad()}
   for(const k of ['name','furId','statusId'])if(own(e,k))s.cat[k]=e[k]
   if(avatar!==null)s.cat.avatarData=avatar
  }else{
   const arr=s.categories[e.kind],index=arr.findIndex(x=>x.id===e.id)
   if(action!=='categoryAdd'&&index<0)return err('NOT_FOUND','分类不存在，请刷新。')
   if(action!=='categoryDelete'&&arr.some(x=>x.id!==e.id&&x.name.normalize('NFKC').toLowerCase()===e.name.normalize('NFKC').toLowerCase()))return err('DUPLICATE','已有同名分类。')
   if(action==='categoryDelete'){if(s.cat[e.kind+'Id']===e.id)return err('NOT_EMPTY','分类里还有猫，请先给猫改归类。');arr.splice(index,1)}
   if(action==='categoryAdd'){if(arr.length>=48)return err('TEST_QUOTA','测试分类已达上限。');arr.push({id:e.kind+'-'+(s.revision+1),name:e.name})}
   if(action==='categoryRename')arr[index].name=e.name
  }
  s.revision++;return view(s)
 })
}
module.exports={run,APP,ENV,SCOPE,fresh,readState,tag,actor}
