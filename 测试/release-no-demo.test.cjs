'use strict'
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),base=path.resolve(__dirname,'../图鉴'),app=require(path.join(base,'app.json')),sitemap=require(path.join(base,'sitemap.json'))
const demos=['avatarDemo','trialAtlas']
test('正式版不再注册或随包包含演示页面、样例客户端以及可进入它们的导航；真实编辑器保留',()=>{
 for(const n of demos){const route='pages/'+n+'/'+n;a.ok(!app.pages.includes(route),route);a.ok(!fs.existsSync(path.join(base,'pages',n)),n);a.ok(!sitemap.rules.some(r=>r.page===route))}
 a.ok(app.pages.includes('pages/avatarCrop/avatarCrop'));a.ok(app.pages.includes('pages/editCat/editCat'));a.ok(!fs.existsSync(path.join(base,'utils/trialAtlasClient.js')))
 const scan=d=>{for(const ent of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,ent.name);if(ent.isDirectory()){if(!['node_modules','miniprogram_npm'].includes(ent.name))scan(p)}else if(/\.(js|json|wxml)$/.test(ent.name))a.doesNotMatch(fs.readFileSync(p,'utf8'),/pages\/(avatarDemo|trialAtlas)\/|utils\/trialAtlasClient|猫咪头像试裁（本机）|测试图鉴（独立样例/,'contains demo: '+p)}};scan(base)
})
test('关于的朋友转发可进入有效公开页面；朋友圈无私有路径；无需读取账号名单',()=>{let page;global.Page=x=>page=x;const f=require.resolve(path.join(base,'pages/about/about'));delete require.cache[f];require(f);delete global.Page;const one=page.onShareAppMessage(),two=page.onShareTimeline();a.equal(one.path,'/pages/about/about');a.ok(app.pages.includes(one.path.slice(1)));a.equal(two.title,one.title);a.ok(!two.path&&!two.query);a.doesNotMatch(fs.readFileSync(f,'utf8'),/trialAtlas|avatarDemo|atlasActor|ensureSession|getInfo/)})
test('关于保留社团、上游项目和贡献者署名，不把读者导向代码教程或不可见的二维码',()=>{const w=fs.readFileSync(path.join(base,'pages/about/about.wxml'),'utf8'),j=fs.readFileSync(path.join(base,'pages/about/about.js'),'utf8');for(const term of ['对外经济贸易大学爱心社','北大猫协','小程序开发：','猫咪资料统计：','供图：','高校动保索引'])a.ok(w.includes(term),term);a.doesNotMatch(w,/教程|教学视频|bindtap="copy2"|试裁|独立样例/);a.doesNotMatch(j,/setClipboardData|pku-lostangel|previewImg/)})
