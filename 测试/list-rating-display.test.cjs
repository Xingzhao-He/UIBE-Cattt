'use strict'
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),path=require('path')
const root=path.join(__dirname,'../图鉴')
function rig(ids,fetch,allowed=true){const score=require(root+'/utils/catListRatings'),api={active:()=>allowed,ratingSummaries:fetch}
 const p={data:{cat:ids.map(_id=>({_id,name:'猫'}))},setData(v){for(const [k,x] of Object.entries(v)){const m=/^cat\[(\d+)\]\.rowRating$/.exec(k);if(m)this.data.cat[m[1]].rowRating=x;else this.data[k]=x}}}
 score.begin(p,api);return {p,score,load:()=>score.fill(p)}}
const zero=ids=>({items:ids.map(catId=>({catId,count:0,average:null}))})
test('按猫编号分批；已加载的分页不重查；失败、空和五星各自区分',async()=>{
 const ids=Array.from({length:102},(_,i)=>'cat'+i),calls=[]
 const {p,load}=rig(ids,async b=>{calls.push(b);if(b.includes('cat55'))throw Error('offline');return {items:b.slice().reverse().map(catId=>({catId,count:catId==='cat0'?1:0,average:catId==='cat0'?5:null}))}})
 await load();a.deepEqual(calls.map(x=>x.length),[50,50,2]);a.equal(p.data.cat[0].rowRating.label,'★ 5.0');a.equal(p.data.cat[1].rowRating.label,'暂无评分');a.equal(p.data.cat[55].rowRating.label,'评分未载入')
 p.data.cat.push({_id:'lastCat'});await load();a.deepEqual(calls.at(-1),['lastCat']);a.equal(calls.length,4)
})
test('分页同时查询合并、隐藏后的旧回包不写入、重新显示重新读取',async()=>{
 let release,calls=0;const {p,score,load}=rig(['a'],ids=>{calls++;return calls===1?new Promise(r=>release=r):Promise.resolve(zero(ids))})
 const stale=load();p.data.cat.push({_id:'b'});await load();a.equal(calls,2);score.stop(p);const next={active:()=>true,ratingSummaries:async ids=>({items:ids.map(catId=>({catId,count:2,average:4.5}))})}
 score.begin(p,next);await load();release(zero(['a']));await stale;a.deepEqual(p.data.cat.map(x=>x.rowRating.label),['★ 4.5','★ 4.5'])
})
test('坏数据不冒充未评分；正式或体验通道不调用测试云',async()=>{
 const t=rig(['bad','same','same'],async()=>({items:[{catId:'bad',count:1,average:null}]}));await t.load();a.ok(t.p.data.cat.every(x=>x.rowRating.label==='评分未载入'))
 let calls=0;const closed=rig(['one'],()=>{calls++},false);await closed.load();a.equal(calls,0);a.equal(closed.p.data.rowRatingsEnabled,false)
})
test('只在四种真实猫行展示评分，领养状态在评分左边，不改分类行或点击和长按路由',()=>{
 for(const n of ['all','colors','index','search']){const w=fs.readFileSync(root+'/pages/'+n+'/'+n+'.wxml','utf8'),js=fs.readFileSync(root+'/pages/'+n+'/'+n+'.js','utf8')
 const row=w.slice(w.indexOf('data-cat-id="{{item._id}}"'));a.ok(row.indexOf('bindtouchstart')>=0);a.ok(row.indexOf('item.isAdoption')>0);a.ok(row.indexOf('item.rowRating.label')>row.indexOf('item.isAdoption'));a.equal(w.match(/item\.rowRating\.label/g).length,1)
 a.match(js,/listRatings\.fill\(this\)/);a.match(js,/listRatings\.stop\(this\)/)}
})
