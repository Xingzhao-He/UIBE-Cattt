'use strict'
// This is a curated, public-only bundle. Private materials and drafts do not
// belong in the app package, even if a field would not be displayed.
const publicData=require('../data/carePublic.js')
const text=(x,max)=>typeof x==='string'&&x.trim()===x&&x.length>0&&x.length<=max&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(x)
function day(s){if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const d=new Date(s+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s}
function rows(input,toRow){const found=new Set(),result=[];for(const r of Array.isArray(input)?input:[]){
 if(!r||r.verified!==true||!text(r.id,160)||!day(r.date)||found.has(r.id))continue
 const row=toRow(r);if(row){found.add(r.id);result.push(row)}
 }return result.sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id))}
function fromPublicData(doc){
 const entries=rows(doc&&doc.entries,r=>text(r.catId,256)&&text(r.catName,60)&&text(r.title,80)&&text(r.body,1600)?{id:r.id,catId:r.catId,catName:r.catName,date:r.date,title:r.title,body:r.body}:null)
 const accounts=rows(doc&&doc.accounts,r=>text(r.purpose,160)&&['in','out'].includes(r.direction)&&Number.isSafeInteger(r.amountFen)&&r.amountFen>0?{id:r.id,date:r.date,purpose:r.purpose,amountFen:r.amountFen,direction:r.direction}:null)
 function list(catId){const all=catId===undefined;return {entries:(all?entries:entries.filter(e=>e.catId===catId)).map(x=>({...x})),accounts:all?accounts.map(x=>({...x})):[]}}
 function card(catId){const row=entries.find(e=>e.catId===catId);return row?{date:row.date,title:row.title,url:'/pages/catCare/catCare?catId='+encodeURIComponent(catId)}:null}
 return {list,card}
}
const bundled=fromPublicData(publicData)
async function cardOnline(catId,read=()=>require('./campusContent').read()){
 if(typeof catId!=='string'||!catId)return null
 const {records}=await read(),rows=require('./careWorkspace').scopedRows(bundled.list(catId).entries,records,true,catId),r=rows[0]
 return r?{date:r.date,title:r.title,url:'/pages/catCare/catCare?catId='+encodeURIComponent(catId)}:null
}
module.exports=Object.assign({fromPublicData,cardOnline},bundled)
