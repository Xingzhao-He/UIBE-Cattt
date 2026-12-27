'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {readFileSync}=require('node:fs'),{resolve}=require('node:path')
const {build}=require('../图鉴/components/cat-community/definition')
const records=require('../图鉴/pages/mine/records')
const template=(p)=>readFileSync(resolve(__dirname,'../图鉴',p),'utf8')
test('公开留言只用已通过记录上的署名快照；缺署名时不泄露账号或当前昵称',async()=>{
  const base={status:'approved',stars:5,comment:'好猫',nickname:'改名后的名字',owner:'secret',images:[]}
  const rows=[{...base,id:'1',authorName:'MM-0186'},{...base,id:'2',authorName:'猫爪饼干'},{...base,id:'3'},{...base,id:'4',status:'pending'}]
  const def=build({list:async()=>({items:rows,summary:{count:1,average:5}})})
  const p={...def.methods,_alive:true,_rev:0,_read:0,_cat:'cat',data:{...def.data,enabled:true},setData(v){Object.assign(this.data,v)}}
  await p.fetchList(false)
  assert.deepEqual(p.data.items.map(i=>i.user),['MM-0186','猫爪饼干','同学'])
  assert.match(template('components/cat-community/cat-community.wxml'),/{{entry.user}}/)
})
test('审核队列和我的记录显示提交署名，而非当前名字或内部 id',async()=>{
  for(const method of ['queue','mine']){
    const s={token:'t',user:{username:'private123',role:'moderator'}},api={session:()=>s}
    api[method]=async()=>({items:[{id:'1',authorName:'MM-0186',status:'pending',stars:5,images:[],nickname:'后来的名字'},{id:'2',status:'pending',images:[],owner:'internal-id'}],hasMore:false})
    const p={_shown:true,_epoch:1,_offset:0,data:{rows:[]},setData(v){Object.assign(this.data,v)}}
    records.bind(p,s);await records.feed(api,p,method,false)
    assert.deepEqual(p.data.rows.map(r=>r.authorName),['MM-0186','同学'])
    assert.equal(p.data.rows[0].stars,'★★★★★')
  }
  assert.match(template('pages/communityReview/communityReview.wxml'),/{{row.authorName}}/)
  assert.match(template('pages/mine/mine.wxml'),/{{row.authorName}}/)
})
