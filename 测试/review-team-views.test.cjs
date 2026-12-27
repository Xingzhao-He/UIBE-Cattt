'use strict'
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const rt=path.join(__dirname,'../图鉴'),read=s=>fs.readFileSync(path.join(rt,s),'utf8'),id='a'.repeat(32),token='b'.repeat(32)
const deferred=()=>{let yes;return {promise:new Promise(r=>yes=r),done:x=>yes(x)}}
const launch=p=>{p.setData=function(o){Object.assign(this.data,o)};return p}
const tap=id=>({currentTarget:{dataset:{id}}}),share=kind=>({from:'button',target:{dataset:{kind}}})
function env(who='owner'){
 const session=k=>({token:k,user:{username:k,role:k==='member'?'member':'moderator',canManageReviewers:k==='owner'}})
 const e={who,approved:0,opens:[],rows:[],invites:[],confirms:[],copies:[]}
 e.api={active:()=>true,session:()=>session(e.who),restore:async()=>session(e.who),login:async()=>session(e.who),mine:async()=>({items:[]}),hasLoginTarget:()=>false,returnToCat:()=>false,
 reviewerList:async()=>({reviewers:e.rows,invites:e.invites}),reviewerInvite:async({label})=>{e.invites=[{id,label,status:'open',expiresAt:Date.now()+600000}];return {id,token,expiresAt:e.invites[0].expiresAt}},
 reviewerClaim:async()=>({id,codeForOwner:'042793',expiresAt:Date.now()+600000}),reviewerApprove:async v=>{a.deepEqual(v,{id,codeForOwner:'042793'});e.approved++;e.invites=[]},
 reviewerRemove:async({id})=>{e.rows=e.rows.filter(x=>x.id!==id)},reviewerCancel:async()=>{e.invites=[]}}
 e.ui={open:s=>e.opens.push(s),confirm:async(title,content)=>{e.confirms.push([title,content]);return e.allow===true},hideShare:()=>{},simulator:()=>true,copy:async s=>e.copies.push(s)};return e
}
test('普通学生没有入口，受邀审核员没有管理入口，只有原负责人看得到；藏页不进入搜索索引',async()=>{
 const app=JSON.parse(read('app.json')),s=JSON.parse(read('sitemap.json')),mine=read('pages/mine/mine.wxml')
 a.match(mine,/wx:if="{{canManageReviewers}}"[^>]+bindtap="openReviewTeam"/)
 for(const page of ['reviewTeam','reviewInvite']){const p='pages/'+page+'/'+page;a.ok(app.pages.includes(p));a.ok(!app.tabBar.list.some(i=>i.pagePath===p));a.ok(s.rules.findIndex(x=>x.action==='disallow'&&x.page===p)>=0);a.equal(JSON.parse(read(p+'.json')).navigationBarTitleText,'贸猫猫')}
 for(const k of ['member','moderator','owner']){const e=env(k),p=launch(require(rt+'/pages/mine/model').makeMine(e.api,e.ui));p.onLoad();await p.onShow();a.equal(p.data.canManageReviewers,k==='owner');p.openReviewTeam();a.equal(e.opens.length,k==='owner'?1:0);p.onHide();a.equal(p.data.canManageReviewers,false)}
})
test('仅确认后的创建者能生成私聊邀请；普通人直接打开无可识别的授权内容，旧请求不得再显示',async()=>{
 const make=require(rt+'/pages/reviewTeam/model').makeTeam,e=env(),p=launch(make(e.api,e.ui));p.onLoad({});await p.onShow()
 p.labelInput({detail:{value:'社长'}});await p.create();const c=p.onShareAppMessage(share('invite'));a.match(c.path,new RegExp('reviewInvite/reviewInvite\\?invite='+token));a.ok(!c.title.includes('社长'));a.ok(!JSON.stringify(p.data).includes(token));a.ok(!p.onShareAppMessage({from:'menu'}).path.includes(token))
 e.who='member';a.ok(!p.onShareAppMessage(share('invite')).path.includes(token));await p.onShow();a.equal(p.data.allowed,false)
 e.who='owner';const d=deferred();e.api.reviewerList=()=>d.promise;const op=p.onShow();await new Promise(r=>setImmediate(r));p.onHide();d.done({reviewers:[{id,label:'留不下'}],invites:[]});await op;a.equal(p.data.reviewers.length,0);a.equal(p.data.allowed,false)
})
test('确认卡必须匹配同一条待确认邀请；打开卡不会授予权限，取消无副作用；移除只针对已列的人',async()=>{
 const make=require(rt+'/pages/reviewTeam/model').makeTeam,e=env(),p=launch(make(e.api,e.ui));e.invites=[{id,label:'救助组同学',status:'claimed',expiresAt:Date.now()+1e5}];p.onLoad({inviteId:id,proof:'042793'});await p.onShow()
 a.equal(e.approved,0);a.equal(p.data.claimLabel,'救助组同学');await p.approve();a.equal(e.approved,0);e.allow=true;await p.approve();a.equal(e.approved,1);a.equal(p.data.claimLabel,'');a.ok(!JSON.stringify(p.data).includes('042793'))
 e.rows=[{id,label:'救助组同学',sourceCatName:'绿茶',sourceExcerpt:'下雨时在草坪',reference:'abcdef'}];await p.onShow();await p.remove(tap('f'.repeat(32)));a.equal(e.rows.length,1);await p.remove(tap(id));a.equal(e.rows.length,0);a.match(e.confirms.at(-1)[1],/下雨时在草坪/)
})
test('只有手动领取才能私发确认卡；确认卡用中性封面且不出现在分享菜单，离页后无效',async()=>{
 const make=require(rt+'/pages/reviewInvite/model').makeInvite,e=env('member'),p=launch(make(e.api,e.ui));p.onLoad({invite:token});p.onShow();a.ok(!p.data.claimed);await p.claim();a.equal(p.data.claimed,true)
 const card=p.onShareAppMessage(share('receipt'));a.match(card.path,/reviewTeam\/reviewTeam\?inviteId=[a-f0-9]{32}&proof=042793/);a.ok(card.imageUrl);a.ok(!JSON.stringify(p.data).includes('042793'));a.ok(!p.onShareAppMessage({from:'menu'}).path.includes('proof'))
 p.onHide();a.equal(p.data.claimed,false);a.ok(!p.onShareAppMessage(share('receipt')).path.includes('proof'))
 p.onLoad({});p.onShow();a.equal(p.data.valid,false)
})
test('从已通过的留言直接添加，只有点开才取候选；同名不同人以选中留言编号和原文为准',async()=>{
 const e=env(),other='c'.repeat(32),p=launch(require(rt+'/pages/reviewTeam/model').makeTeam(e.api,e.ui)),calls=[]
 e.api.reviewerCandidates=async()=>{calls.push('read');return {items:[{noteId:id,authorName:'同名',catName:'绿茶',comment:'甲那天在草地上。'},{noteId:other,authorName:'同名',catName:'绿茶',comment:'乙那天在校门口。'}]}}
 e.api.reviewerPromote=async v=>{calls.push(v);return {ok:true}};p.onLoad({});await p.onShow();a.deepEqual(calls,[]);await p.toggleCandidates();a.deepEqual(calls,['read']);a.equal(p.data.candidates.length,2)
 await p.promote(tap(other));a.equal(calls.length,1);a.match(e.confirms.at(-1)[1],/乙那天/);e.allow=true;await p.promote(tap(other));a.deepEqual(calls[1],{noteId:other})
 e.who='moderator';await p.toggleCandidates();a.equal(calls.filter(x=>x==='read').length,1);a.equal(p.data.allowed,false)
})
