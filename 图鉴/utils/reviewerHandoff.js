'use strict'
// Conservative local countdown from a trusted cloud time anchor. Backend always rechecks.
function now(){try{const p=wx.getPerformance();if(typeof p.now==='function')return p.now()}catch(_){}return Date.now()}
function clear(p){if(p._handoffTimer!=null)clearTimeout(p._handoffTimer);p._handoffTimer=null;p._handoffDeadline=0}
function current(p){return p._handoffDeadline>now()}
function read(p,result,direction,started,isLive){
 const key=direction==='incoming'?'incoming':'outgoing'
 clear(p)
 const offer=result&&result.available===true&&result.pending
 if(!offer||offer.direction!==direction||typeof offer.id!=='string'||!/^[0-9a-f]{32}$/.test(offer.id)||typeof offer.label!=='string'||!Number.isSafeInteger(offer.expiresAt)||!Number.isSafeInteger(result.serverNow))return null
 const remaining=offer.expiresAt-result.serverNow
 if(remaining<=0||remaining>86400000)return null
 p._handoffDeadline=started+remaining;const delay=p._handoffDeadline-now()
 if(delay<=0)return null
 const id=offer.id
 p._handoffTimer=setTimeout(()=>{if(isLive()&&p.data[key]&&p.data[key].id===id){clear(p);p.setData({[key]:null})}},Math.ceil(delay))
 if(p._handoffTimer&&p._handoffTimer.unref)p._handoffTimer.unref()
 return {id,label:offer.label,expiresAt:offer.expiresAt}
}
module.exports={now,clear,read,current}
