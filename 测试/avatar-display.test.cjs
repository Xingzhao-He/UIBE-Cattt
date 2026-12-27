'use strict'
const test=require('node:test'),assert=require('node:assert/strict'),m=require('../图鉴/utils/photos')
const BASE='https://gallery.example/cats/',img=BASE+'face-v2.jpg',cat={_id:'abc',name:'大白',photos:['a.jpg','b.jpg']}
const before=[BASE+'a.jpg',BASE+'b.jpg',BASE+encodeURIComponent(cat.name)+'.png',BASE+encodeURIComponent(cat.name)+'.jpg']
test('列表：设置头像优先，其余候选和旧版本逐项相同；临时地址不作为头像',()=>{
 assert.deepEqual(m.avatarCandidates({...cat,avatarUrl:img},BASE),[img,...before])
 for(const bad of [undefined,null,{},'','a.jpg','javascript:x','wxfile://tmp/a.jpg','https://tmp/a.jpg','http://evil/a','https://','https://user:pass@host.example/x','https://host.example/a b','/pages/images/大白.png'])assert.deepEqual(m.avatarCandidates({...cat,avatarUrl:bad},BASE),before)
 assert.deepEqual(m.avatarCandidates({...cat,avatarUrl:before[0]},BASE),before)
 assert.deepEqual(m.normalizeCat({...cat,avatarUrl:img},BASE).photos,before.slice(0,2))
 assert.deepEqual(m.coverFallbacks({...cat,avatarUrl:img},BASE),m.coverFallbacks(cat,BASE))
})
test('保存事件可刷新返回页但不覆盖后读到的云数据；清除头像恢复原顺序',()=>{
 const r=require('../图鉴/utils/avatarListRefresh');const mark=r.stamp(); const original={...cat,avatarCandidates:before}
 r.record(cat._id,img);let data=r.apply([original],BASE,mark);assert.equal(data[0].avatarCandidates[0],img);assert.equal(original.avatarUrl,undefined)
 const again=r.stamp();const newCloud={...original,avatarUrl:'https://cloud.example/other.jpg'}
 assert.equal(r.apply([newCloud],BASE,again)[0],newCloud)
 r.record(cat._id,'');assert.deepEqual(r.apply(data,BASE,again)[0].avatarCandidates,before)
})
