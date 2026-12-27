'use strict'
const test=require('node:test'),a=require('node:assert/strict'),{makeMine}=require('../图鉴/pages/mine/model'),{makeTeam}=require('../图鉴/pages/reviewTeam/model'),{makeClient}=require('../图鉴/utils/communityClient')
const grant='1'.repeat(32),tx='2'.repeat(32),tap=id=>({currentTarget:{dataset:{id}}}),future=()=>Date.now()+86400000
function rig(role){
 const x={role,calls:[],confirm:[],yes:false,detached:false,pending:null}
 const sess=()=>({token:x.role,user:{username:'current',role:x.role==='member'?'member':'moderator',canManageReviewers:x.role==='owner'}})
 const pending=direction=>({id:tx,label:'同名同学',direction,expiresAt:future()})
 x.offer=pending
 x.api={active:()=>true,session:sess,restore:async()=>sess(),hasLoginTarget:()=>false,returnToCat:()=>false,mine:async()=>({items:[]}),reviewerList:async()=>({reviewers:[{id:grant,label:'同名同学',reference:'12345678'}],invites:[]}),
 ownerHandoffStatus:async()=>{x.calls.push(['status']);return {available:true,serverNow:Date.now(),pending:x.pending}},ownerHandoffStart:async o=>{x.calls.push(['start',o]);x.pending=pending('outgoing');return {ok:true}},ownerHandoffCancel:async o=>{x.calls.push(['cancel',o]);x.pending=null;return {ok:true}},ownerHandoffAccept:async o=>{x.calls.push(['accept',o]);x.role='owner';x.pending=null;return {ok:true}}}
 const confirm=async(...c)=>{x.confirm.push(c.join(' '));return x.yes}
 x.ui={simulator:()=>false,hideShare(){},confirm,confirmTransfer:confirm}
 x.page=role==='owner'?makeTeam(x.api,x.ui):makeMine(x.api,x.ui);x.page.setData=o=>Object.assign(x.page.data,o);x.page.onLoad();return x
}
test('负责人对已添加的审核员提出交接、撤销都要明确确认，未确认接任不改权限',async()=>{
 const e=rig('owner'),p=e.page;await p.onShow();a.equal(p.data.handoffAvailable,true)
 await p.startHandoff(tap('unknown'));a.equal(e.confirm.length,0);await p.startHandoff(tap(grant));a.ok(!e.calls.some(x=>x[0]==='start'));a.match(e.confirm[0],/12345678/);a.match(e.confirm[0],/24/);a.match(e.confirm[0],/审核员/);a.match(e.confirm[0],/邀请/)
 e.yes=true;await p.startHandoff(tap(grant));a.deepEqual(e.calls.find(x=>x[0]==='start'),['start',{reviewerId:grant}]);a.equal(p.data.outgoing.id,tx);a.equal(e.role,'owner')
 await p.cancelHandoff();a.deepEqual(e.calls.find(x=>x[0]==='cancel'),['cancel',{id:tx}]);a.equal(p.data.outgoing,null);p.onHide()
})
test('仅被指定者看到接任卡，需确认接受并重新从云端核实组长身份',async()=>{
 for(const role of ['member','reviewer']){const e=rig(role),p=e.page;await p.onShow();a.equal(p.data.incoming,null);a.equal(e.calls.some(x=>x[0]==='status'),role==='reviewer');await p.acceptHandoff();a.ok(!e.calls.some(x=>x[0]==='accept'));p.onHide()}
 const e=rig('reviewer'),p=e.page;e.pending=e.offer('incoming');await p.onShow();a.equal(p.data.incoming.id,tx);a.equal(p.data.canManageReviewers,false);await p.acceptHandoff();a.ok(!e.calls.some(x=>x[0]==='accept'))
 e.yes=true;await p.acceptHandoff();a.deepEqual(e.calls.find(x=>x[0]==='accept'),['accept',{id:tx}]);a.equal(p.data.canManageReviewers,true);a.equal(p.data.incoming,null);p.onHide()
})
test('确认途中换号、已失效与旧云不提交交接，原留言和审核成员页面仍能打开',async()=>{
 const e=rig('reviewer'),p=e.page;e.pending=e.offer('incoming');await p.onShow();e.ui.confirmTransfer=async()=>{e.role='member';return true};await p.acceptHandoff();a.ok(!e.calls.some(x=>x[0]==='accept'));p.onHide()
 const f=rig('reviewer');f.pending={...f.offer('incoming'),expiresAt:Date.now()-100};await f.page.onShow();a.equal(f.page.data.incoming,null);f.page.onHide()
 const g=rig('owner');g.api.ownerHandoffStatus=async()=>{throw Object.assign(Error('old'),{code:'INVALID'})};await g.page.onShow();a.equal(g.page.data.allowed,true);a.equal(g.page.data.reviewers.length,1);a.equal(g.page.data.handoffAvailable,false);g.page.onHide()
})
test('客户端向云只发送选中的授权或交接编号，普通成员不发管理请求',async()=>{
 const calls=[],me='b'.repeat(32);let mode='member'
 const c=makeClient(()=>({getAccountInfoSync:()=>({miniProgram:{appId:'touristappid',envVersion:'develop'}}),cloud:{init(){},async callFunction(v){const q=v.data.atlasNote;calls.push(q);return {result:q.action==='login'?{ok:true,enrollmentCode:me,member:true,canModerate:mode!=='member',canManageReviewers:mode==='owner'}:{ok:true}}}}}))
 await c.login();const n=calls.length;await a.rejects(()=>c.ownerHandoffStatus());a.equal(calls.length,n)
 mode='owner';await c.restore();await c.ownerHandoffStart({reviewerId:grant,actor:'fake'});a.deepEqual(calls.at(-1),{action:'ownerHandoffStart',expectedActor:me,reviewerId:grant})
 mode='reviewer';await c.restore();await c.ownerHandoffAccept({id:tx,actor:'fake'});a.deepEqual(calls.at(-1),{action:'ownerHandoffAccept',expectedActor:me,id:tx});await a.rejects(()=>c.ownerHandoffCancel({id:tx}))
})
test('接受已被云处理但回执丢失时，重新读角色而不保留旧卡或误报失败',async()=>{
 const e=rig('reviewer'),p=e.page;e.pending=e.offer('incoming');e.yes=true;await p.onShow()
 e.api.ownerHandoffAccept=async()=>{e.role='owner';e.pending=null;throw Error('timeout')}
 await p.acceptHandoff();a.equal(p.data.canManageReviewers,true);a.equal(p.data.incoming,null);a.equal(p.data.error,'');a.match(p.data.notice,/负责人/);p.onHide()
})
