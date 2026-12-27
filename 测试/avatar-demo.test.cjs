'use strict'
const t=require('node:test'),a=require('node:assert/strict')
function page(platform,envVersion){
 let d,call,sent;global.Page=def=>d=def
 global.wx={getDeviceInfo:()=>({platform}),getAccountInfoSync:()=>({miniProgram:{envVersion}}),navigateTo:o=>{call=o;o.success({eventChannel:{emit:(...args)=>sent=args}})}}
 const file=require.resolve('./fixtures/retired-demo/pages/avatarDemo/avatarDemo');delete require.cache[file];require(file);const p={...d,data:{...d.data},setData(v){Object.assign(this.data,v)}};p.onLoad()
 return {p,call:()=>call,sent:()=>sent}
}
t('本机样例只认开发者工具开发版，不能代替猫档案权限',()=>{
 for(const args of [['ios','develop'],['devtools','trial'],['devtools','release']]){
   const h=page(...args);h.p.sample();a.equal(h.p.data.enabled,false);a.equal(h.call(),undefined)
 }
 const h=page('devtools','develop');h.p.sample();a.equal(h.sent()[0],'avatarSource');a.equal(h.sent()[1].path,'/pages/images/等放饭.png')
 h.call().events.avatarCropped({path:'https://tmp/test-a.jpg',width:512,height:512});a.equal(h.p.data.preview,'https://tmp/test-a.jpg')
 h.p.sample();h.call().events.avatarCropCancelled();a.equal(h.p.data.preview,'https://tmp/test-a.jpg');h.p.reset();a.equal(h.p.data.preview,'')
})
