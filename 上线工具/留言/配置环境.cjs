'use strict'
// Local build configuration only. This script neither authenticates to nor deploys anything on CloudBase.
const fs=require('node:fs'),path=require('node:path'),{APP,DEV,isRetiredEnv,validEnv,resolve}=require('../../图鉴/utils/communityRoute')
const target=path.resolve(__dirname,'../../图鉴/config/community-environments.js')
function run(args,file=target){
 const original=fs.readFileSync(file,'utf8'),matches={},cfg={}
 for(const ch of ['trial','release']){
  const rx=new RegExp('\\b'+ch+"\\s*:\\s*'([^']*)'",'g'),found=Array.from(original.matchAll(rx))
  if(found.length!==1)throw Error('本地配置文件格式已变化；未做修改。')
  matches[ch]=found[0];cfg[ch]=found[0][1]
 }
 const sharing=[...original.matchAll(/\bshareReleaseWithTrial\s*:\s*(true|false)\b/g)]
 if(sharing.length>1)throw Error('共享渠道的配置不唯一。')
 if(sharing.length===1)cfg.shareReleaseWithTrial=sharing[0][1]==='true'
 const [cmd,value]=args
 const ch=cmd==='--check'?value:cmd==='--bind-trial-existing'||cmd==='--bind-trial'?'trial':cmd==='--bind-release'?'release':''
 const next=cmd==='--bind-trial-existing'?DEV:value
 if(!['trial','release'].includes(ch)||args.length!==(cmd==='--bind-trial-existing'?1:2))throw Error('用法：--check trial|release，--bind-trial-existing，--bind-trial 环境ID，或 --bind-release 环境ID')
 const gate=(ch,conf)=>resolve({getAccountInfoSync:()=>({miniProgram:{appId:APP,envVersion:ch}})},conf)
 if(isRetiredEnv(cmd==='--check'?cfg[ch]:next))throw Error('这个环境已退款停用；不读取、不重新绑定。')
 if(cmd==='--check'){const r=gate(ch,cfg);if(!r.enabled)throw Error(ch+' 未配置或与其他渠道冲突；此渠道不应上传');return {channel:ch,env:r.env,action:'只读检查通过（未检查云端部署）'}}
 if(!validEnv(next)||!gate(ch,{...cfg,[ch]:next}).enabled)throw Error('环境 ID 无效、含示例值或不同渠道有冲突；未做修改。')
 if(cfg[ch]===next)return {channel:ch,env:next,action:'已配置，无需重复修改'}
 if(cfg[ch])throw Error('该渠道已有不同的环境 ID；为避免覆盖发布配置，未改动。')
 const m=matches[ch],replacement=m[0].replace(/''$/,"'"+next+"'"),text=original.slice(0,m.index)+replacement+original.slice(m.index+m[0].length)
 const temp=file+'.'+process.pid+'.tmp';let created=false
 try{fs.writeFileSync(temp,text,{encoding:'utf8',flag:'wx'});created=true;if(fs.readFileSync(file,'utf8')!==original)throw Error('文件已被其他人修改。');fs.renameSync(temp,file);created=false}
 finally{if(created&&fs.existsSync(temp))fs.unlinkSync(temp)}
 return {channel:ch,env:next,action:'只修改了本机候选的对应环境 ID；尚未部署'}
}
module.exports={run}
if(require.main===module)try{console.log(JSON.stringify(run(process.argv.slice(2))))}catch(e){console.error(e.message);process.exitCode=1}
