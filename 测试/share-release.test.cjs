'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=process.env.MM_SHARE_ROOT||path.resolve(__dirname,'../图鉴');global.getApp=()=>({globalData:{url:''}});let spec;global.Page=x=>spec=x;require(path.join(root,'pages/catDetail/catDetail.js'));
test('微信朋友圈回调无参数，使用已核实猫咪和可往返的 query；好友用 path',()=>{
 const id='猫/&?#9',page={_recordId:id,data:{loaded:true,cat:{_id:id,name:'原名',displayName:'新大名'}}};
 const t=spec.onShareTimeline.call(page),f=spec.onShareAppMessage.call(page);
 assert.equal(t.title,'新大名');assert.equal(t.query,'_id='+encodeURIComponent(id));assert.ok(!('path' in t));assert.equal(f.path,'/pages/catDetail/catDetail?'+t.query);
});
test('尚未载入也可打开当前分享；不复用上一只猫的编号或名称；坏编号不崩溃',()=>{
 for(const id of [undefined,'',' ','\uD800']){const p={_recordId:id,data:{loaded:false,cat:{_id:'stale',name:'旧猫'}}};assert.equal(spec.onShareAppMessage.call(p).path,'/pages/index/index');assert.equal(spec.onShareTimeline.call(p).title,'贸猫猫')}
 const p={_recordId:'current',data:{loaded:false,cat:{_id:'stale',name:'旧猫'}}};assert.deepEqual(spec.onShareTimeline.call(p),{title:'贸猫猫',query:'_id=current'});
});
test('管理与真实裁剪页面仍不向微信搜索提供入口；退役样例不在任何清单',()=>{const s=JSON.parse(fs.readFileSync(path.join(root,'sitemap.json'),'utf8')),app=JSON.parse(fs.readFileSync(path.join(root,'app.json'),'utf8'));for(const p of ['avatarCrop','addCat','editCat','categories','communityReview','mine','reviewInvite','reviewTeam'])assert.ok(s.rules.some(r=>r.page==='pages/'+p+'/'+p&&r.action==='disallow'));for(const p of ['avatarDemo','trialAtlas']){const route='pages/'+p+'/'+p;assert.ok(!app.pages.includes(route));assert.ok(s.rules.every(r=>r.page!==route))}});
