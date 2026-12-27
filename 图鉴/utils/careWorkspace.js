'use strict'
const fields=['title','intro','donationText']
function cleanSettings(s,base){return Object.assign({},base||{},...fields.filter(k=>s&&typeof s[k]==='string'&&s[k].trim()).map(k=>({[k]:s[k]})),{donationImage:s&&s.donationImage||'',posterImage:s&&s.posterImage||'',posterEnabled:!!(s&&s.posterEnabled===true)})}
function scopedRows(entries,extra,scope,id){
 const known=new Map();for(const r of entries.concat(extra||[])){if(!r||typeof r.id!=='string'||!r.id||typeof r.date!=='string'||!r.title||!r.body||scope&&(!id||r.catId!==id))continue
   known.set(r.id,{id:r.id,catId:r.catId,catName:r.catName,date:r.date,title:r.title,body:r.body,editable:false})}
 const cloud=new Set((extra||[]).map(r=>r.id));return [...known.values()].sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id)).map(r=>({...r,editable:cloud.has(r.id)}))
}
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
const newRecord=()=>({catId:'',catName:'',date:today(),title:'',body:''})
function validRecord(d){if(!d||!['date','title','body'].every(k=>typeof d[k]==='string'&&d[k].trim()))return false
 const stamp=new Date(d.date+'T00:00:00Z');return /^\d{4}-\d{2}-\d{2}$/.test(d.date)&&Number.isFinite(stamp.getTime())&&stamp.toISOString().slice(0,10)===d.date&&d.title.trim().length<=80&&d.body.trim().length<=1600&&typeof d.catId==='string'&&d.catId.length<=192&&typeof d.catName==='string'&&d.catName.length<=60&&!!d.catId===!!d.catName}
const formats=['pdf','xlsx','xls','docx','doc']
const MAX_FILE=5*1024*1024
const goodDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s
const goodSize=v=>Number.isSafeInteger(v)&&v>0&&v<=MAX_FILE
const units=b=>b>=1024*1024?(b/1048576).toFixed(1)+' MB':Math.max(1,Math.ceil(b/1024))+' KB'
function fileMeta(f){
 if(!f||typeof f.path!=='string'||!f.path||typeof f.name!=='string'||!f.name.trim())throw Error('未读到文件，请重新选择。')
 const format=(f.name.match(/\.([a-z\d]+)$/i)||[])[1];if(!format||!formats.includes(format.toLowerCase()))throw Error('请选择 PDF、Excel 或 Word 文件。')
 if(!goodSize(f.size))throw Error('文件须非空且不超过 5 MB。')
 return {path:f.path,name:f.name,size:f.size,format:format.toLowerCase(),sizeText:units(f.size)}
}
function published(list,asset){return (Array.isArray(list)?list:[]).filter(r=>r&&typeof r.id==='string'&&r.id&&goodDate(r.date)&&typeof r.title==='string'&&r.title.trim()&&formats.includes(r.format)&&goodSize(r.bytes)&&asset(r.fileUrl)).map(r=>({id:r.id,date:r.date,title:r.title,fileUrl:r.fileUrl,format:r.format,bytes:r.bytes,typeText:r.format.toUpperCase(),sizeText:units(r.bytes)})).sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id))}
module.exports={fields,cleanSettings,scopedRows,newRecord,validRecord,formats,goodDate,fileMeta,published,today}
