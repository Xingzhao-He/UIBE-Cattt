'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path')
const web=path.join(__dirname,'../图鉴'),names=['all','colors','index','search']
const event=id=>({currentTarget:{dataset:{catId:id}},target:{dataset:{catId:'decoy'}}})
function sample(){
 const h=require(path.join(web,'utils/catRowRoute'))
 const p={data:{cat:[{_id:'A'},{_id:'B'},{_id:'C'}]}}, urls=[]
 let admin=true;const calls=h.make(()=>admin,opts=>urls.push(opts))
 for(const [k,v] of Object.entries(calls))p[k]=v
 p.resumeCatRows();return {p,urls,setAdmin:x=>admin=x}
}
test('四个猫列表不嵌套整行 navigator；没有灰色按压层，普通点按与长按绑定同一个稳定编号',()=>{
 for(const n of names){const root=path.join(web,'pages',n,n);const w=fs.readFileSync(root+'.wxml','utf8'),js=fs.readFileSync(root+'.js','utf8')
 assert.doesNotMatch(w,/<navigator\b[^>]*catDetail\/catDetail/);assert.match(w,/<view\b[^>]*data-cat-id="{{item\._id}}"[^>]*>/)
 const row=w.match(/<view\b[^>]*data-cat-id="{{item\._id}}"[^>]*>/)[0]
 for(const [binding,fn] of [['bindtouchstart','startCatRow'],['catchtap','openCatRow'],['catchlongpress','holdCatRow'],['bindtouchcancel','cancelCatRow']])assert.ok(row.includes(binding+'="'+fn+'"'),n+' '+binding)
 assert.ok(row.includes('hover-class="none"'));assert.match(js,/this\.resumeCatRows\(\)/);assert.match(js,/onHide\(\)\{this\.pauseCatRows\(/)
 }
})
test('连续长按三只猫、松手、逐次返回：仅编辑指定那只；返回后同一只再点即可查看，普通微信长按不编辑',()=>{
 const {p,urls,setAdmin}=sample()
 for(const id of ['A','B','C']){
  p.startCatRow(event(id));p.holdCatRow(event(id));p.openCatRow(event(id));p.pauseCatRows();p.resumeCatRows();p.openCatRow(event(id))
 }
 assert.deepEqual(urls.map(e=>e.url),['A','B','C'].map(x=>'/pages/editCat/editCat?_id='+x))
 p.startCatRow(event('C'));p.openCatRow(event('C'));p.openCatRow(event('C'));assert.equal(urls.length,4);assert.equal(urls.at(-1).url,'/pages/catDetail/catDetail?_id=C')
 p.pauseCatRows();p.resumeCatRows();setAdmin(false);p.startCatRow(event('A'));p.holdCatRow(event('A'));p.openCatRow(event('A'));assert.equal(urls.length,4)
 p.startCatRow(event('B'));p.openCatRow(event('B'));assert.equal(urls.at(-1).url,'/pages/catDetail/catDetail?_id=B')
})
test('排序刷新、邻行错位、触摸取消与失败回调不导航到错的猫；新触摸可以重试',()=>{
 const {p,urls}=sample()
 p.startCatRow(event('A'));p.openCatRow(event('B'));assert.equal(urls.length,0)
 p.startCatRow(event('A'));p.cancelCatRow();p.openCatRow(event('A'));assert.equal(urls.length,0)
 p.startCatRow(event('A'));p.data.cat=[{_id:'B'}];p.openCatRow(event('A'));assert.equal(urls.length,0)
 p.startCatRow(event('B'));p.holdCatRow(event('B'));const first=urls[0];first.fail();p.openCatRow(event('B'));assert.equal(urls.length,1)
 p.startCatRow(event('B'));p.openCatRow(event('B'));first.fail();p.openCatRow(event('B'));assert.equal(urls.length,2)
})
