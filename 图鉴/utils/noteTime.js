'use strict'
// WeChat cloud timestamps are Unix milliseconds. Use the campus time zone on every device.
module.exports=function noteTime(t){
  if(!Number.isFinite(t)||t<=0)return ''
  const d=new Date(t+8*3600000);if(!Number.isFinite(d.getTime()))return ''
  const pad=n=>('0'+n).slice(-2)
  return d.getUTCFullYear()+'-'+pad(d.getUTCMonth()+1)+'-'+pad(d.getUTCDate())+' '+pad(d.getUTCHours())+':'+pad(d.getUTCMinutes())
}
