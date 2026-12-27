// App-wide catalogue. Database keys are deliberately separate from display names.
const FN = 'uibe-categories';
const builtin = {
  fur: [
    ['玳瑁及三花', '三花和玳瑁', '等放饭'], ['橘猫及橘白', '橘猫和橘白', '绿茶'],
    ['纯色', '纯色', '大白'], ['奶牛', '奶牛', '警长'], ['狸花', '狸花', '大狸']
  ],
  status: [['健康','在校'], ['送养','毕业'], ['失踪','休学'], ['离世','喵星']]
};
const notices = {
  FORBIDDEN:'只有图鉴管理员可以管理大类。', CONFLICT:'大类已由其他管理员更新，请刷新再试。',
  INVALID:'请输入 1–20 个字的有效名称。', DUPLICATE:'同组已有这个名称，请换一个。',
  NOT_FOUND:'找不到这个大类，请刷新列表。', LIMIT:'此组分类已达上限。',
  IN_USE:'还有猫咪使用这个大类，请先在猫咪档案中改好归类，再回来删除。',
  LAST_ITEM:'每组至少保留一个大类。',
  USAGE_UNKNOWN:'暂时无法核实是否有猫咪使用这个大类。请刷新后再试。',
  REMOVE_UNSUPPORTED:'删除功能待服务更新，暂时可以新增和改名。',
  NOT_READY:'分类服务尚未配置好。请由项目维护者部署云函数并初始化分类表。',
  IDENTITY_SETUP:'服务端尚未配置微信身份校验，暂不能保存。',
  AUTH_FAILED:'微信身份校验失败，请重新进入小程序后重试。',
  UNVERIFIED:'服务端未确认保存结果，请刷新核对后再操作。',
  UNAVAILABLE:'无法连接共享分类服务。请检查网络及云函数部署，刷新后再试。'
};
function message(code) {return notices[code] || notices.UNAVAILABLE;}
function defaults(kind) {
  const rows = builtin[kind || 'fur'] || [];
  return rows.map(([key,label,img])=>({key,label,icon:img ? '/pages/images/'+img+'.png' : '/pages/images/club-mark.jpg'}));
}
function decorate(kind, items) {
  const d=defaults(kind), icons=Object.create(null);
  d.forEach(i=>{icons[i.key]=i.icon;});
  return items.map(i=>({key:i.key,label:i.label,icon:icons[i.key]||'/pages/images/club-mark.jpg'}));
}
// A cached catalogue can be displayed while offline, never used as permission to write.
// Scope snapshots to one app + EMAS login session. Do not persist them to the device.
const cacheByApp=new WeakMap();
function cacheFor(app){
  let c=cacheByApp.get(app);
  if(!c||c.session!==app._session){c={session:app._session,groups:Object.create(null),order:0};cacheByApp.set(app,c);}
  return c;
}
function copy(s){return Object.assign({},s,{items:s.items.map(i=>Object.assign({},i))});}
function remember(ctx,kind,s,ord){
  const prev=ctx.groups[kind];
  if(!prev||s.revision>prev.s.revision||(s.revision===prev.s.revision&&ord>prev.ord))ctx.groups[kind]={s:copy(s),ord};
  return copy(ctx.groups[kind].s);
}
function unavailable(app,kind,code){
  const old=cacheFor(app).groups[kind];
  const s=old?copy(old.s):{items:defaults(kind),revision:0};
  return Object.assign(s,{available:false,cached:!!old,supportsRemove:false,message:message(code)});
}
async function call(app,args,guard) {
  const auth=typeof app.ensureSession==='function'?app.ensureSession():null;
  const ctx=cacheFor(app),ord=++ctx.order;
  if(auth)await auth;
  if(guard)guard();
  if(ctx!==cacheFor(app))throw new Error(notices.UNAVAILABLE);
  const raw=await app.mpServerless.function.invoke(FN,args);
  if(!raw||raw.success===false||!raw.result) throw new Error(notices.UNAVAILABLE);
  const reply=raw.result;
  if(reply.ok!==true){const e=new Error(message(reply.code));e.categoryCode=reply.code||'UNAVAILABLE';throw e;}
  if(!Array.isArray(reply.items)||!reply.items.length||!Number.isSafeInteger(reply.revision)||reply.revision<1||
    !reply.items.every(i=>i&&typeof i.key==='string'&&typeof i.label==='string')){
    throw new Error(notices.UNAVAILABLE);
  }
  if(args.action==='remove' && (reply.revision!==args.revision+1 || reply.items.some(i=>i.key===args.key))){
    const e=new Error(notices.UNVERIFIED);e.categoryCode='UNVERIFIED';throw e;
  }
  if(ctx!==cacheFor(app))throw new Error(notices.UNAVAILABLE);
  return remember(ctx,args.kind,{items:decorate(args.kind,reply.items), revision:reply.revision, available:true,
    requiresLoginCode:reply.requiresLoginCode===true, supportsRemove:reply.supportsRemove===true, message:''},ord);
}
async function list(app,kind) {
  kind=kind||'fur';
  try{return await call(app,{action:'list',kind});}catch(e){return unavailable(app,kind,e.categoryCode);}
}
async function formOptions(app,kind) {
  kind=kind||'fur';
  const s=await list(app,kind), base=defaults(kind);
  return {available:s.available,keys:s.items.map(i=>i.key),labels:s.items.map(i=>
    kind==='status' && base.some(x=>x.key===i.key) && i.key!==i.label ? i.label+'（'+i.key+'）' : i.label)};
}
function loginCode(){
  return new Promise((resolve,reject)=>wx.login({success:r=>r&&r.code?resolve(r.code):reject(new Error(notices.AUTH_FAILED)),fail:()=>reject(new Error(notices.AUTH_FAILED))}));
}
async function save(app,kind,input,isCurrent) {
  const guard=()=>{
    if(!app.globalData||!app.globalData.isAdministrator) throw new Error(notices.FORBIDDEN);
    if(isCurrent&&!isCurrent()) throw new Error(notices.CONFLICT);
  };
  guard();
  const snapshot=await list(app,kind);
  guard();
  if(!snapshot.available) throw new Error(snapshot.message);
  if(snapshot.revision!==input.revision) throw new Error(notices.CONFLICT);
  const args={action:input.action,kind,revision:input.revision};
  if(input.action==='remove'&&!snapshot.supportsRemove) throw new Error(notices.REMOVE_UNSUPPORTED);
  if(input.action==='add'||input.action==='rename') args.label=input.label;
  if(input.action==='rename'||input.action==='remove') args.key=input.key;
  if(snapshot.requiresLoginCode) args.code=await loginCode();
  guard();
  let result;
  try{result=await call(app,args,guard);}catch(e){throw new Error(e.categoryCode?message(e.categoryCode):notices.UNAVAILABLE);}
  return result;
}
module.exports={defaults,list,formOptions,save};
