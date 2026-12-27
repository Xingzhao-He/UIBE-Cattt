'use strict'
const h=require('../mine/records')
const cleared=()=>({box:'queue',allowed:false,ready:false,loading:false,rows:[],hasMore:false,busy:false,checking:false,error:'',notice:''})
const authErrors=new Set(['FORBIDDEN','ACCOUNT_CHANGED','UNAUTHENTICATED','WECHAT_ONLY'])
function monotonic(){try{const p=wx.getPerformance();if(typeof p.now==='function')return p.now()}catch(_){}return Date.now()}
function makeReview(api,ui){const now=ui.now||monotonic,later=ui.later||setTimeout,cancel=ui.cancelTimer||clearTimeout
 function stop(p){if(p._shelfTimer!=null){cancel(p._shelfTimer);p._shelfTimer=null}}
 function fresh(p,q){return h.matches(api,p,q)}
 function fail(p,q,e,defaultMessage){
   if(!h.live(p,q))return
   if(authErrors.has(e&&e.code)){stop(p);p._epoch++;p._fetching=false;h.wipe(p);p.setData({...cleared(),error:'权限或账号已变化，请重新检查。'});return}
   if(fresh(p,q))p.setData({error:h.human(e,defaultMessage)})
 }
 function prune(p){
   if(!p.data.allowed||p.data.box!=='shelved')return
   const at=now(),rows=p.data.rows.filter(r=>r._deadline>at),lost=p.data.rows.length-rows.length
   if(lost){p._offset=Math.max(0,p._offset-lost);p._shelfVersion++;p.setData({rows})}
 }
 function arm(p,q){
   stop(p);if(!h.live(p,q)||p.data.box!=='shelved'||!p.data.rows.length)return
   const next=Math.min(...p.data.rows.map(r=>r._deadline));p._shelfTimer=later(()=>{
     p._shelfTimer=null;if(!fresh(p,q))return
     prune(p);arm(p,q)
   },Math.max(1,Math.ceil(next-now())))
 }
 function resetBox(p,box,notice=''){
   stop(p);++p._epoch;p._offset=0;p._fetching=false;p._shelfVersion=0
   p.setData({box,rows:[],hasMore:false,ready:false,loading:false,busy:false,error:'',notice})
 }
 async function load(p,append){
   const q=p._epoch,box=p.data.box;if(!fresh(p,q)||p._fetching||append&&!p.data.hasMore)return
   if(box==='shelved')prune(p)
   const off=append?p._offset:0,v=p._shelfVersion,start=now();p._fetching=true;p.setData({loading:true,error:''})
   try{
     const res=await api[box](off)
     if(!fresh(p,q))return
     if(!res||!Array.isArray(res.items)||box==='shelved'&&!Number.isSafeInteger(res.serverNow))throw Error('列表暂未读回，请重试。')
     if(append&&v!==p._shelfVersion)return // A local expiry shifted the server offset during this read.
     const base=append?p.data.rows:[],seen=new Set(base.map(x=>x.id)),rows=[];let expiredOnWire=0
     for(const v of res.items){if(!v||typeof v.id!=='string'||!v.id||seen.has(v.id)||v.status!=='pending')continue;seen.add(v.id)
       const r=h.shape(v)
       if(box==='shelved'){
          if(!Number.isSafeInteger(v.shelfExpiresAt))continue
          r.shelfExpiresAt=v.shelfExpiresAt;r.untilText=h.timeText(v.shelfExpiresAt)
          // Use cloud time. Subtract the round trip conservatively rather than exposing a row past expiry.
          r._deadline=start+(v.shelfExpiresAt-res.serverNow);if(r._deadline<=now()){expiredOnWire++;continue}
       }
       rows.push(r)
     }
     p._offset=off+res.items.length-expiredOnWire
     p.setData({rows:base.concat(rows),hasMore:!!res.hasMore&&res.items.length>0,ready:true});prune(p);arm(p,q);h.collectPhotos(api,p,q,rows)
   }catch(e){fail(p,q,e,'列表暂未读回，请刷新。')}
   finally{if(h.live(p,q)){p._fetching=false;p.setData({loading:false})}}
 }
 return {
  data:cleared(),
  onLoad(){this._reviewOnly=true;this._shown=false;this._epoch=0;this._fetching=false;this._offset=0;h.wipe(this)},
  async onShow(){this._shown=true;stop(this);const q=++this._epoch;this._fetching=false;this._offset=0;this._shelfVersion=0;h.wipe(this);this.setData(Object.assign(cleared(),{checking:true}))
    try{if(!api.active())return;const s=h.cleanSession(await api.restore());const ss=h.cleanSession(api.session())
      if(!h.live(this,q)||!s||!ss||s.token!==ss.token||s.user.role!=='moderator'||ss.user.role!=='moderator')return
      h.bind(this,s);this.setData({allowed:true});await load(this,false)
    }catch(e){if(h.live(this,q))this.setData({error:h.human(e,'暂时未能确认审核权限，请重试。')})}
    finally{if(h.live(this,q))this.setData({checking:false})}
  },
  onHide(){stop(this);this._epoch++;this._shown=false;this._fetching=false;h.wipe(this);this.setData(cleared())},onUnload(){this.onHide()},
  more(){if(!this.data.busy)return load(this,true)},
  switchBox(e){const box=h.parameter(e,'box');if(!['queue','shelved'].includes(box)||box===this.data.box||this.data.busy||!this.data.allowed||!fresh(this,this._epoch))return
    resetBox(this,box);return load(this,false)},
  reload(){if(this.data.busy||this.data.loading||this.data.checking)return;if(!this.data.allowed)return this.onShow();resetBox(this,this.data.box);return load(this,false)},
  openPhoto(e){prune(this);h.openPhoto(api,this,ui,e)},
  async shelfAction(e){
    const q=this._epoch,id=h.parameter(e,'id'),box=this.data.box
    if(!this.data.allowed||this.data.busy||this.data.loading||this.data.checking||!fresh(this,q))return
    prune(this);const row=this.data.rows.find(r=>r.id===id);if(!row||row.status!=='pending')return
    this.setData({busy:true,error:'',notice:''})
    const put=box==='queue',title=put?'收起这条留言？':'恢复到待审核？',tip=put?'整个审核组会从待审列表收起这条留言。48小时内可恢复；到期后仅从审核列表移除。作者在「我的」中的记录不变。':'这条留言将回到整个审核组的待审列表，不会直接公开。'
    try{
      if(!await ui.confirmShelf(title,tip,put?'收起':'恢复')||!fresh(this,q))return
      prune(this);if(!this.data.rows.some(r=>r.id===id)){this.setData({notice:'恢复期限已过，作者的记录不受影响。'});return}
      if(put)await api.shelve(id);else await api.restoreShelved(id,row.shelfExpiresAt)
      if(!fresh(this,q))return
      resetBox(this,box,put?'已为整个审核组收起。':'已恢复到待审核。');await load(this,false)
    }catch(err){
      if(fresh(this,q)&&['SHELF_EXPIRED','REVIEW_CHANGED','NOT_FOUND'].includes(err.code)){resetBox(this,box,'这条留言的状态已变化，已刷新。');await load(this,false)}
      else fail(this,q,err,'操作未确认，请刷新重试。')
    }finally{if(h.live(this,q))this.setData({busy:false})}
  },
  changeReason(e){
    if(!this.data.allowed||this.data.box!=='queue'||!h.matches(api,this,this._epoch)||this.data.busy)return
    const id=h.parameter(e,'id'),value=String(e.detail.value||'').slice(0,120)
    this.setData({rows:this.data.rows.map(r=>r.id===id?Object.assign({},r,{draft:value}):r),error:''})
  },
  async decide(e){
    const s=h.cleanSession(api.session()),q=this._epoch
    if(!this.data.allowed||this.data.box!=='queue'||this.data.busy||this.data.loading||!s||s.user.role!=='moderator'||!h.matches(api,this,q))return
    const id=h.parameter(e,'id'),decision=h.parameter(e,'decision'),row=this.data.rows.find(r=>r.id===id)
    if(!row||row.status!=='pending'||(decision!=='approve'&&decision!=='reject'))return
    const reason=decision==='reject'?row.draft.trim():''
    if(decision==='reject'&&!reason){this.setData({error:'请写一句退回原因，方便同学查看。'});return}
    if(decision==='approve'&&row.photos.some(x=>!x.src)){this.setData({error:'请等所有配图载入并检查后再通过。'});return}
    this.setData({busy:true,error:'',notice:''})
    try{
      const payload={id,decision,reason}
      if(decision==='approve'){
        let cat
        try{cat=await ui.lookupCat(row.catId)}catch(_){cat=null}
        if(!h.matches(api,this,q))return
        const name=cat && cat._id===row.catId && typeof cat.name==='string'?cat.name.trim():''
        if(!name || Array.from(name).length>100 || /[\x00-\x1f\x7f-\x9f\u200b-\u200f\u202a-\u202e\u2060-\u206f]/.test(name)){
          this.setData({rows:this.data.rows.map(x=>x.id===id?Object.assign({},x,{lookupFailed:true,confirmName:''}):x),error:'未从原图鉴核实这只猫的编号和名字。可重查或退回这条留言。'})
          return
        }
        if(name!==row.catName && row.confirmName!==name){
          this.setData({rows:this.data.rows.map(x=>x.id===id?Object.assign({},x,{lookupFailed:false,confirmName:name}):x),notice:'投稿猫名与档案不一致，请核对后再决定。'})
          return
        }
        payload.verifiedCatName=name
      }
      await api.moderate(payload);if(!h.matches(api,this,q))return
      resetBox(this,'queue',decision==='approve'?'留言已通过。':'留言已退回。');await load(this,false)
    }catch(err){if(fresh(this,q)&&['REVIEW_CHANGED','SHELF_EXPIRED','NOT_FOUND'].includes(err.code)){resetBox(this,'queue','留言已由其他审核员处理，已刷新。');await load(this,false)}else fail(this,q,err,'未能确认审核结果，请刷新待审列表。')}
    finally{if(h.live(this,q))this.setData({busy:false})}
  }
}}
module.exports={makeReview}
