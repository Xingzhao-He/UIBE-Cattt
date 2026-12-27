'use strict'
const {test}=require('node:test'),a=require('node:assert/strict'),crypto=require('node:crypto')
const {run,APP,ENV,fresh}=require('../cloudfunctions/catAtlasAdminTrial/service')
const {makeStore,COLLECTION,ROOT}=require('../cloudfunctions/catAtlasAdminTrial/store')
const {unpack}=require('../cloudfunctions/catAtlasAdminTrial/transport')
const jpeg=require('../cloudfunctions/catAtlasNotesTrial/vendor/jpeg-js')
const first={APPID:APP,OPENID:'mock-admin',ENV},second={APPID:APP,OPENID:'mock-student',ENV}
const moderator=crypto.createHash('sha256').update('cat-community-trial-v1\0'+APP+'\0mock-admin').digest('hex').slice(0,32)
const config={runtime:ENV,admins:[crypto.createHash('sha256').update('atlas-admintrial-227:admin\0'+moderator).digest('hex')]}
function fakeDb(){
 const records=new Map(),touch=[],clone=o=>JSON.parse(JSON.stringify(o))
 const coll=name=>{touch.push(name);return {
  where:q=>({limit:()=>({get:async()=>({data:records.has(q._id)?[clone(records.get(q._id))]:[]})})}),
  add:async({data})=>{if(records.has(data._id))throw Error('exists');records.set(data._id,clone(data))},
  doc:id=>({get:async()=>({data:records.has(id)?clone(records.get(id)):null}),set:async({data})=>records.set(id,{...clone(data),_id:id})})
 }}
 const db={collection:coll,runTransaction:async cb=>cb({collection:coll})}
 return {records,touch,store:makeStore(db)}
}
function setup(){const db=fakeDb(),call=(event,ctx=first,cfg=config)=>run(event,ctx,cfg,db.store);return {...db,call}}
function fixtureJpeg(w=512,h=512){return Buffer.from(jpeg.encode({data:Buffer.alloc(w*h*4,127),width:w,height:h},80).data).toString('base64')}
test('two authentic WeChat identities see a seed without writing; student and payload cannot grant privileges',async()=>{
 const h=setup(),ad=await h.call({action:'view'}),st=await h.call({action:'view'},second)
 a.equal(h.records.size,0);a.equal(ad.isAdmin,true);a.equal(st.isAdmin,false);a.notEqual(ad.actor,st.actor);a.notEqual(ad.actor,moderator)
 a.equal(ad.cat.id,'trial-cat-1');a.deepEqual(ad.categories,st.categories);a.equal(ad.cat.avatarData,'')
 for(const action of ['categoryAdd','categoryRename','categoryDelete','saveCat'])a.equal((await h.call({action,revision:0,expectedActor:ad.actor},second)).code,'FORBIDDEN')
 a.equal((await h.call({action:'view',isAdmin:true})).ok,false)
 a.equal((await h.call({action:'view'},{...first,APPID:'other'})).ok,false)
 a.equal((await h.call({action:'view'},{...first,OPENID:''})).ok,false)
 a.equal((await h.call({action:'view'},{...first,FROM_APPID:'other'})).ok,false)
 a.equal((await h.call({action:'view'},first,{...config,runtime:'wrong'})).ok,false)
 a.equal((await h.call({action:'categoryAdd',revision:0,expectedActor:st.actor,kind:'fur',name:'黑猫'})).code,'ACTOR_CHANGED')
 a.equal(h.records.size,0)
})
test('renames actual test category, rejects stale edit, only deletes empty categories of both kinds',async()=>{
 const h=setup(),orig=await h.call({action:'view'});let rev=orig.revision
 const write=async(action,body)=>{const r=await h.call({action,expectedActor:orig.actor,revision:rev,...body});if(r.ok)rev=r.revision;return r}
 for(const kind of ['fur','status']){
  const id=orig.cat[kind+'Id']
  const renamed=await write('categoryRename',{kind,id,name:'测试改名'});a.equal(renamed.ok,true);a.equal(renamed.cat[kind+'Id'],id)
  a.equal((await write('categoryDelete',{kind,id})).ok,false);a.equal((await write('categoryAdd',{kind,name:'测试改名'})).ok,false)
  const added=await write('categoryAdd',{kind,name:'空分类'});a.equal(added.ok,true)
  const empty=added.categories[kind].find(x=>x.name==='空分类').id
  a.equal((await write('categoryDelete',{kind,id:empty})).ok,true)
 }
 a.equal((await write('categoryAdd',{revision:0,kind:'fur',name:'过期'})).code,'CONFLICT')
 const both=await h.call({action:'view'},second);a.equal(both.revision,rev);a.equal(both.isAdmin,false)
 a.deepEqual(h.touch.filter(n=>n!==COLLECTION),[]);a.deepEqual([...h.records.keys()],[ROOT])
})
test('edits only seeded cat; re-encodes 512px JPEG atomically, reads on other login, rejects arbitrary URL or image size',async()=>{
 const h=setup(),view=await h.call({action:'view'}),base={action:'saveCat',id:view.cat.id,expectedActor:view.actor,revision:0}
 for(const wrong of [{id:'real-cat'},{avatarData:'https://not-upload/'},{avatarData:fixtureJpeg(12,12)},{avatarData:'AAAA'},{avatarData:'A'.repeat(384*1024*4/3+4)},{furId:'no'},{statusId:'no'},{name:'\u0000恶意'},{extra:'no'}])a.equal((await h.call({...base,name:'测试猫甲',...wrong})).ok,false)
 const saved=await h.call({...base,name:'测试猫甲',furId:'fur-orange',statusId:'status-graduated',avatarData:fixtureJpeg()});a.equal(saved.ok,true)
 const read=await h.call({action:'view'},second);a.deepEqual(read.cat,saved.cat);a.equal(read.cat.furId,'fur-orange');a.ok(read.cat.avatarData.length>10)
 const cleared=await h.call({...base,revision:read.revision,avatarData:''});a.equal(cleared.cat.avatarData,'');a.equal(cleared.cat.name,'测试猫甲');a.deepEqual([...h.records.keys()],[ROOT])
})
test('transport ignores platform metadata but rejects ambiguous business payload, and corrupt state never resets',async()=>{
 a.deepEqual(unpack({atlasAdmin:{action:'view'},userInfo:{openId:'fake'}}),{action:'view'})
 a.deepEqual(unpack({atlasAdmin:{action:'view'},__platformEnvelopeProbe:{future:'tcb metadata'}}),{action:'view'})
 for(const event of [{action:'view'}, {atlasAdmin:{action:'view'},role:'admin'}, {atlasAdmin:{action:'view'},openid:'fake'}])a.equal(unpack(event),null)
 const h=setup();h.records.set(ROOT,{_id:ROOT,scope:'foreign',...{cat:fresh().cat}})
 await a.rejects(h.call({action:'view'}));a.equal(h.records.get(ROOT).scope,'foreign')
})
