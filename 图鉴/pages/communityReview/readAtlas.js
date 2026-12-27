'use strict'
// Same collection and stable ID as catDetail; never query by the submitted display name.
async function load(app,id){
  if(!app || !app.mpServerless || typeof app.ensureSession!=='function' || typeof id!=='string' || !id.trim() || id.length>128)return null
  await app.ensureSession()
  const res=await app.mpServerless.db.collection('UIBECAT').find({_id:id},{limit:1})
  if(!res || res.success===false || res.errCode || !Array.isArray(res.result) || res.result.length!==1)return null
  const cat=res.result[0]
  const name=require('../../utils/catNames').display(cat)
  return cat&&cat._id===id&&name?{_id:cat._id,name}:null
}
module.exports={load}
