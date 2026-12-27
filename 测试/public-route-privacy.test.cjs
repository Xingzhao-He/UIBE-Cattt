'use strict'
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const root=path.join(__dirname,'../图鉴'),read=s=>fs.readFileSync(path.join(root,s),'utf8')
test('隐藏入口也不会通过静态页面标题或未授权提示透露角色',()=>{
 for(const p of ['categories','communityReview']){
  const f='pages/'+p+'/'+p;a.equal(JSON.parse(read(f+'.json')).navigationBarTitleText,'贸猫猫')
  a.doesNotMatch(read(f+'.wxml'),/此页面仅供图鉴管理员|仅向本次测试的微信审核员|正在核对权限/)
 }
 a.match(read('pages/communityReview/communityReview.wxml'),/<view wx:if="{{allowed}}" class="section-title">待审核留言/)
 a.doesNotMatch(read('utils/catForm.js'),/仅图鉴管理员可以维护档案|仅档案管理员可以操作/)
 a.doesNotMatch(read('pages/addCat/addCat.wxml'),/正在核对档案权限/)
})
