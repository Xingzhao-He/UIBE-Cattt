const test = require('node:test')
const assert = require('node:assert/strict')
const {find} = require('../cloudfunctions/atlasV2/service')
test('排序不受云端字段顺序和翻页影响',()=>{
  const rows = [{_id:'1'}, {_id:'2',isAdoption:'待领养'}, {_id:'3',isAdoption:''}]
  for(const sort of [{_id:1,isAdoption:-1},{isAdoption:-1,_id:1}]){
    const page=skip=>find(rows,{},{sort,limit:2,skip},true)
    assert.deepEqual([...page(0),...page(2)].map(x=>x._id),['2','3','1'])
  }
  for(const key of ['deliveryTime','missingTime','deathTime']){
    const samples=[{_id:'1'},{_id:'2',[key]:''},{_id:'4',[key]:'2025-03'},{_id:'3',[key]:'2025-03'}]
    assert.deepEqual(find(samples,{},{sort:{_id:1,[key]:-1}},true).map(x=>x._id),['3','4','2','1'])
  }
})
test('关于页可复制仓库地址，失败时提示手动复制',()=>{
  let page,toast,options
  global.Page=p=>{page=p}
  global.wx={setClipboardData:o=>{options=o},showToast:o=>{toast=o.title}}
  try {
    require('../图鉴/pages/about/about')
    page.copyRepository()
    assert.equal(options.data,'https://github.com/Xingzhao-He/UIBE-Cattt')
    options.fail()
    assert.match(toast,/手动复制/)
  } finally {delete global.wx;delete global.Page}
})
