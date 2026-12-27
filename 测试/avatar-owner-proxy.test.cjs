'use strict'
const {test}=require('node:test'),a=require('node:assert/strict'),owner=require('../图鉴/utils/avatarOwner')
const make=(route,id)=>({route,data:{cat:{_id:id,name:'猫甲'}},_id:id,_raw:{_id:id},setData(v){Object.assign(this.data,v)}})
const wrap=p=>({route:p.route,data:structuredClone(p.data)})
test('getCurrentPages 每次返回全新包装对象，仍能识别同一次打开的编辑器及其裁剪页',()=>{
 const p=make('pages/editCat/editCat','catA'),c=make('pages/avatarCrop/avatarCrop','')
 let stack=[p];global.getCurrentPages=()=>stack.map(wrap)
 owner.register(p);owner.register(c);a.ok(owner.top(p));const claim=owner.issue(p);p._avatar={job:{owner:claim}};c._ownerClaim=claim
 stack=[p,c];a.equal(owner.parent(c),p);a.ok(owner.inFlow(p,claim));a.ok(owner.top(c))
 owner.unregister(c);owner.unregister(p);delete global.getCurrentPages
})
test('另一次进入同一猫同一路由、回收后的页面包装，不当作旧的编辑器',()=>{
 const p=make('pages/editCat/editCat','catA'),other=make(p.route,'catA'),c=make('pages/avatarCrop/avatarCrop','')
 owner.register(p);owner.register(other);owner.register(c)
 let stack=[other];global.getCurrentPages=()=>stack.map(wrap)
 const claim=owner.issue(p);p._avatar={job:{owner:claim}};c._ownerClaim=claim
 a.ok(!owner.top(p));stack=[other,c];a.notEqual(owner.parent(c),p);a.ok(!owner.inFlow(p,claim))
 stack=[p];owner.unregister(p);a.ok(!owner.top(p));owner.unregister(c);owner.unregister(other);delete global.getCurrentPages
})
