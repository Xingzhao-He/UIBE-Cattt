'use strict'
// name remains the legacy reference, including named media; displayName is optional.
const str=x=>typeof x==='string'?x.trim():''
function display(cat){return cat?(str(cat.displayName)||str(cat.name)):''}
function validate(raw){
  const value=str(raw)
  if(!value)return {error:'请填写猫咪大名'}
  if(/[\x00-\x1f\x7f-\x9f\u200b\u200e\u200f\u2028-\u202e\u2060\u2066-\u2069\ufeff]/.test(raw)||/\s/.test(value))return {error:'大名中请勿使用空格、换行或控制字符'}
  if(Array.from(value).length>24)return {error:'猫咪大名最多 24 个字'}
  return {value}
}
let revision=0
function stamp(){return revision}
function changed(){return ++revision}
module.exports={display,validate,stamp,changed}
