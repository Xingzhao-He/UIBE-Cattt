'use strict'
const community=require('./communityClient')
const pending={label:'…',kind:'loading'},unknown={label:'评分未载入',kind:'offline'},none={label:'暂无评分',kind:'empty'}
const validId=id=>typeof id==='string'&&!!id&&id.trim()===id&&Array.from(id).length<=192&&!/[\u0000-\u001f\u007f]/.test(id)
function begin(page,api=community){
 const enabled=api.active()
 page._rowScores=enabled?{api,results:new Map(),seen:new Set()}:null
 if(page.data.rowRatingsEnabled!==enabled)page.setData({rowRatingsEnabled:enabled})
}
function stop(page){page._rowScores=null}
function value(x){if(x.count===0&&x.average===null)return none
 return Number.isSafeInteger(x.count)&&x.count>0&&Number.isFinite(x.average)&&x.average>=1&&x.average<=5?
  {label:'★ '+x.average.toFixed(1),kind:'rated'}:unknown}
// Resolve row indices at commit time, never use a response's position or an old page's indices.
function paint(page,s){
 if(page._rowScores!==s)return
 const diff={};(page.data.cat||[]).forEach((cat,i)=>{
   if(!cat)return
   const v=validId(cat._id)?s.results.get(cat._id)||pending:unknown
   if(!cat.rowRating||cat.rowRating.kind!==v.kind||cat.rowRating.label!==v.label)diff['cat['+i+'].rowRating']=v
 });if(Object.keys(diff).length)page.setData(diff)
}
async function fill(page){
 const s=page._rowScores;if(!s)return
 const ids=[]
 for(const row of page.data.cat||[]){const id=row&&row._id;if(validId(id)&&!s.seen.has(id)){s.seen.add(id);ids.push(id)}}
 paint(page,s)
 for(let i=0;i<ids.length&&page._rowScores===s;i+=50){
   const batch=ids.slice(i,i+50),wanted=new Set(batch),result=new Map()
   try{const reply=await s.api.ratingSummaries(batch)
     if(reply&&Array.isArray(reply.items))for(const item of reply.items){if(item&&wanted.has(item.catId))result.set(item.catId,result.has(item.catId)?unknown:value(item))}
   }catch(_){/* Rating availability is independent of the cat directory. */}
   if(page._rowScores!==s)return
   for(const id of batch)s.results.set(id,result.get(id)||unknown)
   paint(page,s)
 }
}
module.exports={begin,stop,fill}
