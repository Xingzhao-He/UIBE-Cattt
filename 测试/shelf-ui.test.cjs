'use strict'
const t=require('node:test'),a=require('node:assert/strict'),{makeReview}=require('../图鉴/pages/communityReview/model'),{makeClient}=require('../图鉴/utils/communityClient')
const id='a'.repeat(32),ev=(id,extra={})=>({currentTarget:{dataset:{id,...extra}}}),later=()=>{let done;const promise=new Promise(r=>done=r);return {done,promise}}
const sample={id,status:'pending',comment:'original',catName:'猫咪',images:[]}
function rig(){const z={now:40,server:3000000,ms:100,role:'moderator',held:false,approve:0,allow:true,calls:[],timers:[],confirms:[]}
 const who=()=>({token:'u',user:{username:'test',role:z.role}})
 z.api={active:()=>true,session:who,restore:async()=>who(),queue:async()=>({items:z.held?[]:[sample],hasMore:false}),shelved:async()=>({items:z.held?[{...sample,shelfExpiresAt:z.server+z.ms}]:[],hasMore:false,serverNow:z.server}),
  shelve:async k=>{z.calls.push(['shelve',k]);z.held=true},restoreShelved:async(k,exp)=>{z.calls.push(['restore',k,exp]);z.held=false},moderate:async()=>z.approve++}
 z.ui={now:()=>z.now,later:(f,ms)=>{const token={f,ms};z.timers.push(token);return token},cancelTimer:token=>token.cancelled=true,confirmShelf:async(...v)=>{z.confirms.push(v);return z.allow}}
 z.page=makeReview(z.api,z.ui);z.page.setData=v=>Object.assign(z.page.data,v);z.page.onLoad()
 return z}
t('whole group shelf + restore uses confirmation, preserves personal page; held items cannot be approved directly',async()=>{
 const z=rig(),p=z.page;await p.onShow();a.equal(p.data.box,'queue');z.allow=false;await p.shelfAction(ev(id));a.equal(z.calls.length,0)
 z.allow=true;await p.shelfAction(ev(id));a.deepEqual(z.calls,[['shelve',id]]);a.equal(p.data.rows.length,0);a.ok(z.confirms.flat().join(' ').includes('48'));a.match(z.confirms.flat().join(' '),/作者/)
 await p.switchBox(ev('',{box:'shelved'}));a.equal(p.data.rows[0].id,id);await p.decide(ev(id,{decision:'reject'}));a.equal(z.approve,0)
 await p.shelfAction(ev(id));a.deepEqual(z.calls.at(-1),['restore',id,z.server+z.ms]);await p.switchBox(ev('',{box:'queue'}));a.equal(p.data.rows[0].id,id);p.onHide()
})
t('deadline uses relative server time and prunes on screen, even if confirmation and image are still open',async()=>{
 const z=rig(),p=z.page;z.held=true;z.api.shelved=async()=>({items:[{...sample,images:['pic'],shelfExpiresAt:z.server+z.ms}],hasMore:false,serverNow:z.server})
 const img=later();z.api.image=()=>img.promise;await p.onShow();await p.switchBox(ev('',{box:'shelved'}));a.equal(p.data.rows.length,1)
 const d=later();z.ui.confirmShelf=()=>d.promise;const saving=p.shelfAction(ev(id));const timer=z.timers.filter(x=>!x.cancelled).at(-1);a.equal(timer.ms,100);z.now+=100;timer.f();a.equal(p.data.rows.length,0)
 d.done(true);img.done('/not-on-page');await saving;await new Promise(r=>setImmediate(r));a.equal(z.calls.length,0);a.equal(p.data.rows.length,0);p.onHide()
})
t('late shelf reply never repopulates queue and revoked reviewer loses all listed content',async()=>{
 const z=rig(),p=z.page;await p.onShow();const d=later();z.api.shelved=()=>d.promise;const pending=p.switchBox(ev('',{box:'shelved'}));await p.switchBox(ev('',{box:'queue'}))
 d.done({serverNow:z.server,items:[{...sample,comment:'hidden',shelfExpiresAt:z.server+40}]});await pending;a.equal(p.data.rows[0].comment,'original')
 z.api.shelved=async()=>{throw Object.assign(new Error('没有权限'),{code:'FORBIDDEN'})};await p.switchBox(ev('',{box:'shelved'}));a.equal(p.data.allowed,false);a.equal(p.data.rows.length,0);p.onHide()
})
t('new shelf client calls only accept moderator session and use server actor + exact optional deadline',async()=>{
 let mod=false;const history=[],actor='d'.repeat(32),wx={getAccountInfoSync:()=>({miniProgram:{appId:'touristappid',envVersion:'develop'}}),cloud:{init(){},callFunction:async({data:{atlasNote:x}})=>{history.push(x);return {result:x.action==='login'?{ok:true,member:true,canModerate:mod,enrollmentCode:actor}:{ok:true,items:[]}}}}}
 const api=makeClient(()=>wx);await api.login();await a.rejects(()=>api.shelved(0));a.equal(history.length,1);mod=true;await api.login();await api.shelved(20);await api.shelve(id);await api.restoreShelved(id,34567)
 a.deepEqual(history.slice(-3),[{action:'shelved',offset:20,expectedActor:actor},{action:'shelve',id,expectedActor:actor},{action:'restoreShelved',id,shelfExpiresAt:34567,expectedActor:actor}])
})
t('a row expiring in transit does not skip the next result during pagination',async()=>{
 const z=rig(),p=z.page,offsets=[]
 z.api.shelved=async off=>{offsets.push(off);if(offsets.length===1){z.now+=10;return {items:[{...sample,shelfExpiresAt:z.server+2}],hasMore:true,serverNow:z.server}}return {items:[{...sample,id:'b'.repeat(32),shelfExpiresAt:z.server+100}],hasMore:false,serverNow:z.server}}
 await p.onShow();await p.switchBox(ev('',{box:'shelved'}));a.equal(p.data.rows.length,0);await p.more()
 a.deepEqual(offsets,[0,0]);a.equal(p.data.rows.length,1);p.onHide()
})
