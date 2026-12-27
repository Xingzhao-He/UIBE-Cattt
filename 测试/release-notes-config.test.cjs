'use strict'
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),p=require('node:path')
const tool=require('../上线工具/留言/配置环境.cjs'),{DEV}=require('../图鉴/utils/communityRoute')
test('配置工具仅改空字段且不碰其他渠道：检查不写入、拒绝覆盖现有正式地址/伪值、保留原始注释',()=>{
 const tmp=fs.mkdtempSync(p.join(__dirname,'atlas-cfg-')),f=p.join(tmp,'community-environments.js')
 try{fs.writeFileSync(f,"'use strict'\n// 保留这行\nmodule.exports=Object.freeze({trial:'',release:''})\n")
 const opt=(...args)=>tool.run(args,f);let initial=fs.readFileSync(f,'utf8')
 a.throws(()=>opt('--check','trial'));a.equal(fs.readFileSync(f,'utf8'),initial)
 opt('--bind-trial-existing');a.equal(opt('--check','trial').env,DEV);a.throws(()=>opt('--check','release'))
 opt('--bind-release','campus-live-abc');a.equal(opt('--check','release').env,'campus-live-abc');const saved=fs.readFileSync(f,'utf8');a.ok(saved.includes('// 保留这行'))
 opt('--bind-trial-existing');opt('--bind-release','campus-live-abc');a.equal(fs.readFileSync(f,'utf8'),saved)
 for(const args of [['--bind-trial','replace-me'],['--bind-release','new-resource-abc'],['--bind-release',DEV],['--bind-release','bad/secret'],['--bind-unknown','campus-live-abc']]){a.throws(()=>opt(...args));a.equal(fs.readFileSync(f,'utf8'),saved)}
 }finally{if(fs.existsSync(f))fs.unlinkSync(f);fs.rmdirSync(tmp)}
})
