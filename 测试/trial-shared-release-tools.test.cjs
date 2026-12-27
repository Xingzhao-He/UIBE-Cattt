'use strict'
const t=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const tools=require('../上线工具/留言/配置环境.cjs'),cfg=require('../图鉴/config/community-environments')
const checks=require('../上线工具/核对发布条件.cjs'),template=require('../上线工具/真机验收模板.json')
t('上传前检查真实工程：体验和正式目的地一致，不能把扫码预览结果算作手机体验通过',()=>{
 const trial=tools.run(['--check','trial']),release=tools.run(['--check','release'])
 a.ok(cfg.shareReleaseWithTrial===true);a.equal(trial.env,release.env);a.equal(trial.env,cfg.release)
 a.equal(trial.channel,'trial');a.equal(release.channel,'release')
 a.ok(checks.standardChecks.includes('careChannelVerified'));a.ok(template.checks.careChannelVerified)
 a.equal(template.checks.careChannelVerified.pass,false)
 a.ok(checks.verify('trial',template).length)
})
