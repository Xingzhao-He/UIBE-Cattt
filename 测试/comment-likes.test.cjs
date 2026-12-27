'use strict'
const test=require('node:test'),a=require('node:assert/strict');
const {makeService,actor,APP}=require('../cloudfunctions/catAtlasNotes/production');
const {memory}=require('../上线工具/留言/memory');
const ctx=u=>({APPID:APP,OPENID:'likes-test-'+u,ENV:'likes-fixture'});
function rig(){const db=memory(),seed=actor(ctx('mod')),c={env:'likes-fixture',channel:'release',seed};for(const d of require('../cloudfunctions/catAtlasNotes/bootstrap').initial(seed,c.env,c.channel,{owner:seed,grants:[],invites:[]}))db.seed(d);const api=makeService(db);return {db,call:(u,action,p={})=>api({action,expectedActor:actor(ctx(u)),...p},ctx(u),c)}}
test('approved comment likes are idempotent, private and notify only once per actor',async()=>{
 const {call}=rig(),n=await call('author','submit',{requestId:'one',catId:'cat',catName:'Cat',comment:'Hello',stars:null,images:[]});
 a.equal((await call('peer','like',{id:n.id,liked:true})).ok,false);
 await call('mod','moderate',{id:n.id,decision:'approve',verifiedCatName:'Cat'});
 a.equal((await call('peer','like',{id:n.id,liked:true,expectedActor:undefined})).code,'ACCOUNT_CHANGED');
 for(const r of await Promise.all([call('peer','like',{id:n.id,liked:true}),call('peer','like',{id:n.id,liked:true})]))a.equal(r.ok,true);
 const rows=await call('peer','list',{catId:'cat'});a.equal(rows.items[0].likeCount,1);a.equal(rows.items[0].liked,true);a.equal(rows.items[0].owner,undefined);
 const inbox=await call('author','likeNotifications');a.equal(inbox.unread,1);
 await call('peer','like',{id:n.id,liked:false});await call('peer','like',{id:n.id,liked:true});a.equal((await call('author','likeNotifications')).unread,1);
 await call('other','like',{id:n.id,liked:true});await call('author','readLikes',{through:inbox.total});a.equal((await call('author','likeNotifications')).unread,1);
 await call('author','like',{id:n.id,liked:true});a.equal((await call('author','likeNotifications')).unread,1);
 await call('author','deleteOwn',{id:n.id});a.equal((await call('peer','like',{id:n.id,liked:true})).ok,false);
});
const trial=require('../cloudfunctions/catAtlasNotesTrial/service'),{makeStore}=require('../cloudfunctions/catAtlasNotesTrial/store');
function trialRig(){let docs=new Map(),tail=Promise.resolve();const coll=(m,atomic)=>({where:({_id})=>({limit:()=>({get:async()=>({data:m.has(_id)?[structuredClone(m.get(_id))]:[]})})}),add:async({data})=>{if(m.has(data._id))throw Error('duplicate');m.set(data._id,structuredClone(data))},doc:k=>({get:async()=>({data:structuredClone(m.get(k))}),set:async({data})=>{a.ok(atomic);m.set(k,{...structuredClone(data),_id:k})},remove:async()=>{a.ok(atomic);m.delete(k)}})});const db={collection:()=>coll(docs,false),runTransaction:fn=>{const job=tail.then(async()=>{const copy=structuredClone(docs);await fn({collection:()=>coll(copy,true)});docs.clear();for(const [k,v] of copy)docs.set(k,v)});tail=job.catch(()=>{});return job}};const store=makeStore(db),context=u=>({...ctx(u),ENV:trial.ENV}),cfg={runtime:trial.ENV,moderators:[trial.enroll(context('mod'))]};return {store,call:(u,action,p={})=>trial.run({action,expectedActor:trial.enroll(context(u)),...p},context(u),cfg,store)}}
test('trial store persists likes and unread snapshots; retries, self likes and privacy',async()=>{
 const {call}=trialRig(),n=await call('author','submit',{requestId:'trial-one',catId:'cat',catName:'Cat',comment:'Hi',stars:null,images:[]});await call('mod','moderate',{id:n.id,decision:'approve',verifiedCatName:'Cat'});
 for(const r of await Promise.all([call('peer','like',{id:n.id,liked:true}),call('peer','like',{id:n.id,liked:true})]))a.equal(r.ok,true);
 a.equal((await call('peer','list',{catId:'cat'})).items[0].likeCount,1);a.equal((await call('peer','list',{catId:'cat'})).items[0].liked,true);
 const snap=await call('author','likeNotifications');a.equal(snap.unread,1);
 await call('peer','like',{id:n.id,liked:false});await call('peer','like',{id:n.id,liked:true});a.equal((await call('author','likeNotifications')).unread,1);
 await call('other','like',{id:n.id,liked:true});await call('author','readLikes',{through:snap.total});a.equal((await call('author','likeNotifications')).unread,1);
 await call('author','like',{id:n.id,liked:true});a.equal((await call('author','likeNotifications')).unread,1);
 a.equal((await call('peer','like',{id:n.id,liked:true,expectedActor:undefined})).code,'ACCOUNT_CHANGED');
 a.equal((await call('peer','readLikes',{through:-1})).ok,false);a.equal((await call('peer','likeNotifications',{owner:trial.enroll({...ctx('author'),ENV:trial.ENV})})).ok,false);
 await call('author','deleteOwn',{id:n.id});a.equal((await call('peer','like',{id:n.id,liked:true})).ok,false);
});

test('trial likes cannot exceed the whole snapshot budget; rejection leaves state unchanged',async()=>{
 const {call,store}=trialRig(),n=await call('author','submit',{requestId:'capacity',catId:'cat',catName:'Cat',comment:'Hi',stars:null,images:[]});await call('mod','moderate',{id:n.id,decision:'approve',verifiedCatName:'Cat'});
 await store.change(s=>{for(let i=0;i<9;i++){const actors=Array.from({length:1000},(_,j)=>(10000+i*1000+j).toString(16).padStart(32,'0'));s.notes.push({...s.notes[0],id:(i+1).toString(16).padStart(32,'0'),likes:actors,likeHistory:actors})}return {write:true,reply:{ok:true}}});
 const before=await store.read();a.equal((await call('peer','like',{id:n.id,liked:true})).code,'TEST_QUOTA');a.deepEqual(await store.read(),before);
});
for(const [label,make] of [['release',rig],['trial',trialRig]])test(label+' received likes are a private detail endpoint',async()=>{
 const {call}=make();const r=await call('author','receivedLikes');a.equal(r.ok,true);a.deepEqual(r.items,[]);a.equal(r.unread,0);a.equal(r.historicalCount,0);
 a.equal((await call('author','receivedLikes',{expectedActor:undefined})).code,'ACCOUNT_CHANGED');a.equal((await call('author','receivedLikes',{owner:'peer'})).ok,false);
});
for(const [label,make] of [['release',rig],['trial',trialRig]])test(label+' received likes show sender and original note',async()=>{const {call}=make();const n=await call('a','submit',{requestId:'d',catId:'cat',catName:'Cat',comment:'Hello',stars:null,images:[]});await call('mod','moderate',{id:n.id,decision:'approve',verifiedCatName:'Cat'});await call('b','rename',{displayName:'Peer'});await call('b','like',{id:n.id,liked:true});const r=await call('a','receivedLikes');a.equal(r.ok,true);a.equal(r.items[0].actorName,'Peer');a.equal(r.items[0].commentExcerpt,'Hello')});
for(const [label,make] of [['release',rig],['trial',trialRig]])test(label+' old counts are retained without fabricated identities',async()=>{
 const h=make(),who=actor(ctx('a'));if(h.db){const {key}=require('../cloudfunctions/catAtlasNotes/production');h.db.seed({_id:key('likeInbox',who),type:'likeInbox',total:7,read:2})}else await h.store.change(s=>{s.likeInboxes={[who]:{total:7,read:2}};return {write:true,reply:{ok:true}}});
 const r=await h.call('a','receivedLikes');a.equal(r.historicalCount,7);a.equal(r.unread,5);a.deepEqual(r.items,[]);
 const n=await h.call('a','submit',{requestId:'old',catId:'cat',catName:'Cat',comment:'Hi',stars:null,images:[]});await h.call('mod','moderate',{id:n.id,decision:'approve',verifiedCatName:'Cat'});await h.call('b','like',{id:n.id,liked:true});const now=await h.call('a','receivedLikes');a.equal(now.items[0].seq,8);a.equal(now.historicalCount,7);
});
for(const [label,make] of [['release',rig],['trial',trialRig]])test(label+' detail cursor survives new likes and withdrawn/deleted content is explicit',async()=>{
 const {call}=make(),n=await call('a','submit',{requestId:'pages',catId:'cat',catName:'Cat',comment:'Hello',stars:null,images:[]});await call('mod','moderate',{id:n.id,decision:'approve',verifiedCatName:'Cat'});
 for(let i=0;i<23;i++)await call('p'+i,'like',{id:n.id,liked:true});const first=await call('a','receivedLikes');a.equal(first.items.length,20);a.equal(first.hasMore,true);
 await call('new','like',{id:n.id,liked:true});await call('a','readLikes',{through:first.total});a.equal((await call('a','likeNotifications')).unread,1);
 const next=await call('a','receivedLikes',{before:first.nextBefore});a.equal(next.items.length,3);a.equal(next.hasMore,false);a.equal(new Set(first.items.concat(next.items).map(x=>x.id)).size,23);
 await call('new','like',{id:n.id,liked:false});a.equal((await call('a','receivedLikes')).items[0].canceled,true);await call('new','like',{id:n.id,liked:true});const again=await call('a','receivedLikes');a.equal(again.total,24);a.equal(again.items[0].canceled,false);
 await call('a','deleteOwn',{id:n.id});const deleted=(await call('a','receivedLikes')).items[0];a.equal(deleted.deleted,true);a.equal(deleted.commentExcerpt,'');a.equal(deleted.catId,'');a.equal(deleted.catName,'');a.equal(deleted.actor,undefined);
});

test('production like retries rolled-back conflict without duplicate count or notification',async()=>{
 const {call,db}=rig(),n=await call('a','submit',{requestId:'conflict',catId:'cat',catName:'Cat',comment:'Hello',stars:null,images:[]});await call('mod','moderate',{id:n.id,decision:'approve',verifiedCatName:'Cat'});
 const original=db.tx.bind(db);let attempts=0;db.tx=fn=>original(async t=>{const result=await fn(t);if(++attempts===1)throw Object.assign(Error('rollback'),{code:'DATABASE_TRANSACTION_CONFLICT'});return result});
 a.equal((await call('b','like',{id:n.id,liked:true})).likeCount,1);a.equal(attempts,2);db.tx=original;
 a.equal((await call('a','likeNotifications')).total,1);a.equal((await call('a','receivedLikes')).items.length,1);a.equal((await call('b','like',{id:n.id,liked:true})).likeCount,1);
});

test('trial like retries rolled-back conflict without duplicate history or notice',async()=>{const {call,store}=trialRig(),n=await call('a','submit',{requestId:'trial-conflict',catId:'cat',catName:'Cat',comment:'Hi',stars:null,images:[]});await call('mod','moderate',{id:n.id,decision:'approve',verifiedCatName:'Cat'});const base=store.change.bind(store);let attempts=0;store.change=(fn,...args)=>base(s=>{const result=fn(s);if(++attempts===1)throw Object.assign(Error('conflict'),{code:'DATABASE_TRANSACTION_CONFLICT'});return result},...args);a.equal((await call('b','like',{id:n.id,liked:true})).likeCount,1);a.equal(attempts,2);store.change=base;a.equal((await call('a','likeNotifications')).total,1);a.equal((await call('a','receivedLikes')).items.length,1)});
