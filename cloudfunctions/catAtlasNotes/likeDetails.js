'use strict'
function render(event,n,recipient,id){
 const visible=!!(n&&n.owner===recipient&&n.status==='approved');
 const text=visible?Array.from(String(n.comment||'').replace(/\s+/g,' ').trim()):[];
 return {id,seq:event.seq,actorName:event.actorName,createdAt:event.createdAt,canceled:!event.active,deleted:!visible,catId:visible?n.catId:'',catName:visible?n.catName:'',commentExcerpt:text.slice(0,80).join('')+(text.length>80?'…':'')};
}
module.exports={render};
async function read(t,me,e,key){
 const d=await t.get(key('likeInbox',me))||{total:0,read:0},before=e.before===undefined?d.total+1:e.before,start=d.detailStart||d.total+1;
 if(!Number.isSafeInteger(before)||before<1||before>d.total+1)return {ok:false,code:'INVALID'};
 const low=Math.max(start,before-20),items=[],notes=new Map();
 for(let seq=before-1;seq>=low;seq--){
  const id=key('likeNotice',me,seq),v=await t.get(id);
  if(!v||v.type!=='likeNotice'||v.recipient!==me||v.seq!==seq)throw Error('Missing private notification');
  if(!notes.has(v.note))notes.set(v.note,await t.get(v.note));
  items.push(render(v,notes.get(v.note),me,id));
 }
 return {ok:true,items,hasMore:low>start,nextBefore:items.length?low:Math.min(before,start),total:d.total,read:d.read,unread:d.total-d.read,historicalCount:Math.min(d.total,start-1)};
}
module.exports.read=read;
async function record(t,n,me,active,prev,key,now,actorName){
 if(n.owner===me)return null;
 if(prev&&prev.noticeSeq){
  const id=key('likeNotice',n.owner,prev.noticeSeq),event=await t.get(id);
  if(!event||event.recipient!==n.owner||event.actor!==me||event.note!==n._id)throw Error('Invalid notification binding');
  await t.put(id,{...event,active});return prev.noticeSeq;
 }
 if(!active||prev&&prev.notified)return null;
 const k=key('likeInbox',n.owner),d=await t.get(k)||{type:'likeInbox',total:0,read:0};
 if(!d.detailStart)d.detailStart=d.total+1;
 d.total++;await t.put(k,d);
 await t.put(key('likeNotice',n.owner,d.total),{type:'likeNotice',recipient:n.owner,actor:me,actorName,note:n._id,seq:d.total,createdAt:now,active:true});
 return d.total;
}
module.exports.record=record;
