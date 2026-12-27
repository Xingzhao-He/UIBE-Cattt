'use strict'
// 离线检查：验收人记录什么、针对哪个目标；本命令不连接微信/数据库，不验证截图真实性。
const path=require('node:path'),fs=require('node:fs'),routes=require('../图鉴/utils/communityRoute'),cfg=require('../图鉴/config/community-environments')
const standardChecks=['notesDeployed','privateCollectionAndIndexes','ownerAndReviewersVerified','atlasGatewayDeployed','atlasNameUniquenessVerified','legacyAclCompatibility','directWritesDenied','careChannelVerified','productionPosterOffOrApproved','twoAdministratorsAndStudent','moderationAndPhotos','nativeShare']
const goodText=(v,n=6)=>typeof v==='string'&&v.trim().length>=n&&!/^(?:待填|待核实|todo|tbd|n\/a|未验证|未核实|未完成)(?:$|[：:\s])/i.test(v.trim())
const route=(ch,config)=>routes.resolve({getAccountInfoSync:()=>({miniProgram:{envVersion:ch,appId:routes.APP}})},config)
function verify(channel,r,config=cfg){
 const issues=[],add=s=>issues.push(s),allTrue=(o,keys,section)=>{for(const k of keys)if(o[k]!==true)add(section+' 尚未核实：'+k)}
 if(!['trial','release'].includes(channel))return ['渠道仅可选 trial 或 release。']
 const target=route(channel,config)
 if(!target.enabled||target.name!=='catAtlasNotes')add('这个渠道尚未绑定专属留言服务。')
 if(channel==='release'&&target.env===routes.DEV)add('禁止使用开发测试环境作为正式环境。')
 if(!r||typeof r!=='object')return [...issues,'未附云端及真机验收记录。本地测试不能替代这一步。']
 if(r.schema!==2)add('缺少新版微信、目标数据库与图片鉴权记录（schema: 2）。')
 if(!target.enabled||r.channel!==channel||r.environment!==target.env||r.appid!==routes.APP)add('联测记录与目标环境、AppID 或渠道不一致。')
 if(!goodText(r.buildRef,4))add('缺少可对应到本次候选构建的标识。')
 for(const k of standardChecks){const v=r.checks&&r.checks[k];if(!v||v.pass!==true||!goodText(v.evidence))add('缺少已核实证据：'+k)}
 const p=r.phone||{},u=p.owner||{},s=p.student||{}
 // 验收保留手机的真实渠道；即使体验与正式共用服务，也不能把开发预览或旧包当作体验版真机验证。
 const allowedPhone=channel==='release'?['trial','release']:['trial']
 const phoneRoute=route(p.channel,config)
 if(!allowedPhone.includes(p.channel)||!phoneRoute.enabled||p.environment!==phoneRoute.env||p.functionName!=='catAtlasNotes'||phoneRoute.name!==p.functionName)add('双账号验收须来自该构建的真实体验/正式包，并匹配该包所连的留言函数和环境。')
 if(p.mode!=='physical-wechat'||!goodText(p.buildRef,4)||p.buildRef!==r.buildRef||!goodText(p.evidence))add('缺少同一候选构建的真机验收凭据。')
 for(const [role,d] of [['owner',u],['student',s]]){
  if(!['ios','android','harmonyos'].includes(d.platform)||d.clientAppid!==routes.APP||d.wechatContextAppid!==routes.APP||d.role!==role||!goodText(d.actorRef,2)||!goodText(d.evidence))add('缺少 '+role+' 真机账户标签、实际角色、客户端与服务端微信 AppID 匹配的登录凭据。')
  allTrue(d,['sessionVerified','reopenSameAccount'],role+' 真机微信身份')
 }
 if(typeof u.actorRef==='string'&&typeof s.actorRef==='string'&&u.actorRef.trim().toLowerCase()===s.actorRef.trim().toLowerCase())add('组长与普通同学必须是两个不同的微信账号。')
 allTrue(p,['studentCanPostFiveStarsWithImage','studentDeniedReviewAndAtlasWrites','studentDeniedOthersPendingImage','ownerCanReview','approvedVisibleToStudent','withdrawUpdatesScore'],'双账号实测')
 const db=r.database||{},isPg=db.engine==='postgresql'&&db.documentApi==='pgdoc',isLegacy=db.engine==='document'&&db.documentApi==='legacy'
 if(!target.enabled||db.environment!==target.env||db.functionName!==target.name||db.collection!=='mm_notes_v1'||!goodText(db.evidence))add('缺少目标环境、已部署函数与 mm_notes_v1 集合的实际操作凭据。')
 if(!(isPg||isLegacy)||!/^ap-[a-z]+(?:-[a-z]+)*$/.test(db.region||''))add('请记录目标数据库真实地域和文档能力。')
 if(channel==='release'){
  const n=r.native||{}
  if(!target.enabled||n.linkedInOriginalApp!==true||n.environment!==target.env||n.appId!==routes.APP||n.wechatContextAppid!==routes.APP||n.openidPresent!==true||n.service!==target.name||!goodText(n.evidence))add('正式环境须由原图鉴完成关联，且从真实微信原生调用目标环境校验 AppID、非空 OPENID；只记录通过与否，不存身份原文。')
 }
 if(db.basicPermission!=='none'||db.imageRoute!=='function-private-document')add('留言图片须经目标云函数鉴权访问私有文档；不走公开链接或存储桶。')
 allTrue(db,['directReadDenied','directWriteDenied','transactionVerified','functionImageRoundTrip','unauthorizedImageDenied','indexesReady'],'目标数据库')
 return issues
}
if(require.main===module){
 const [channel,file]=process.argv.slice(2)
 if(!['trial','release'].includes(channel)){console.error('用法：node 核对发布条件.cjs trial|release [已核实的联测记录.json]');process.exitCode=2}
 else{
  let r=null;const err=[]
  if(file){try{r=JSON.parse(fs.readFileSync(path.resolve(file),'utf8').replace(/^\uFEFF/,''))}catch(_){err.push('未读到有效的联测记录。')}}
  const issues=[...err,...verify(channel,r)]
  console.log('目标：'+channel+'；微信版本、云资源和数据均未更改。')
  for(const i of issues)console.log('待完成：'+i)
  if(!issues.length){console.log('本地配置和填报记录齐全；本命令不联网、不验签、也不提交发布。')
   if(channel==='release'&&r.phone.channel==='trial')console.log('两微信验证的是同构建体验版，生产库按单独回执核对；正式版首访尚需发布后复核。')}
  process.exitCode=issues.length?2:0
 }
}
module.exports={verify,standardChecks}
