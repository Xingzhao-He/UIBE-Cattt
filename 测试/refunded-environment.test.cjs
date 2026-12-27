'use strict'
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {APP,DEV,resolve}=require('../图鉴/utils/communityRoute'),cfg=require('../图鉴/config/community-environments')
const {run}=require('../上线工具/留言/配置环境.cjs'),bad='example-cloud-env'
const gate=(ch,config)=>resolve({getAccountInfoSync:()=>({miniProgram:{envVersion:ch,appId:APP}})},config)
test('正式候选：空配置继续关闭；体验与正式使用已绑定的正式空间，开发入口不变',()=>{
 const empty={...cfg,release:''};a.equal(gate('release',empty).enabled,false)
 const dest='example-cloud-env';a.equal(cfg.release,dest);a.equal(gate('release',cfg).env,dest);a.equal(gate('release',cfg).name,'catAtlasNotes')
 a.equal(gate('trial',cfg).env,dest);a.equal(gate('trial',cfg).serviceChannel,'release');a.equal(gate('trial',cfg).name,'catAtlasNotes');a.equal(gate('develop',cfg).env,DEV);a.equal(gate('develop',cfg).name,'catAtlasNotesTrial')
})
for (const ch of ['trial','release'])test(ch+'：手工回填和配置命令都不得连接退款资源',()=>{
 const stale={trial:'',release:'',[ch]:bad};a.equal(gate(ch,stale).enabled,false);a.equal(gate(ch,stale).env,undefined)
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mm-bind-')),f=path.join(dir,'routing.js')
 try{const empty="module.exports={trial:'',release:''}";fs.writeFileSync(f,empty)
 a.throws(()=>run(['--bind-'+ch,bad],f),/退款|停用/);a.equal(fs.readFileSync(f,'utf8'),empty)
 const text=empty.replace(ch+":''",ch+":'"+bad+"'");fs.writeFileSync(f,text)
 a.throws(()=>run(['--check',ch],f),/退款|停用/);a.equal(fs.readFileSync(f,'utf8'),text)
 }finally{fs.unlinkSync(f);fs.rmdirSync(dir)}
})
