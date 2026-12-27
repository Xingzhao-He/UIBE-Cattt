'use strict'
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const root=path.join(__dirname,'../图鉴'),txt=p=>fs.readFileSync(path.join(root,p),'utf8'),touch=p=>(p.setData=function(data){Object.assign(this.data,data)},p)
test('实装审核页面移除复制路径，不移除私发邀请卡、确认卡或安全确认',()=>{
 const t=txt('pages/reviewTeam/reviewTeam.wxml'),i=txt('pages/reviewInvite/reviewInvite.wxml')
 for(const s of [t,i,txt('pages/reviewInvite/model.js'),txt('pages/reviewTeam/model.js'),txt('pages/reviewTeam/common.js')])a.doesNotMatch(s,/复制开发工具测试路径|copyReceipt|copyInvite|setClipboardData|simulator/)
 a.match(t,/open-type="share" data-kind="invite"/);a.match(i,/open-type="share" data-kind="receipt"/);a.match(t,/bindtap="approve"/);a.match(t,/bindtap="cancel"/)
})
test('同名成员且ID末尾碰撞时，转让或移除确认里仍有不同的名单标记，不能把两个人显示成同一人',async()=>{
 const id1='a'.repeat(24)+'34567890',id2='b'.repeat(24)+'34567890',s={token:'x',user:{username:'x',role:'moderator',canManageReviewers:true}},labels=[],api={active:()=>true,restore:async()=>s,session:()=>s,
 reviewerList:async()=>({invites:[],reviewers:[id1,id2].map(id=>({id,label:'同学',reference:id}))})},ui={hideShare(){},simulator:()=>false,async confirm(t,body){labels.push(body);return false}}
 const p=touch(require(root+'/pages/reviewTeam/model').makeTeam(api,ui));p.onLoad({});await p.onShow();a.notEqual(p.data.reviewers[0].reference,p.data.reviewers[1].reference);for(const id of [id1,id2])await p.remove({currentTarget:{dataset:{id}}});a.equal(labels.length,2);a.notEqual(labels[0],labels[1]);a.ok(labels.every((v,i)=>v.includes(p.data.reviewers[i].reference)))
})
test('留言配图：手动重试成功后，较早的失败请求迟到，不能把已显示图片重新变白',async()=>{
 const pending=[],api={image:()=>new Promise((resolve,reject)=>pending.push({resolve,reject}))},def=require(root+'/components/cat-community/definition').build(api)
 const p=touch(Object.assign({_rev:1,_alive:true,data:{items:[{id:'row',pictures:[{id:'pic',src:'',failed:false}]}]}},def.methods))
 const old=p.resolvePicture('row','pic',1),retry=p.resolvePicture('row','pic',1);pending[1].resolve('local/new.jpg');await retry;a.equal(p.data.items[0].pictures[0].src,'local/new.jpg')
 pending[0].reject(Error('old request failed'));await old;a.equal(p.data.items[0].pictures[0].src,'local/new.jpg');a.equal(p.data.items[0].pictures[0].failed,false)
})