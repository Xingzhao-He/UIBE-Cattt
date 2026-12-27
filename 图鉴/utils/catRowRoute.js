'use strict'
// Keep gesture state on the page instance, never on rendered rows. Only the
// finger-down row may start navigation; a release cannot open a second page.
function idOf(e){
 const d=e&&e.currentTarget&&e.currentTarget.dataset,id=d&&d.catId
 return typeof id==='string'&&id&&id.length<=256?id:''
}
function present(p,id){return id&&Array.isArray(p.data.cat)&&p.data.cat.some(c=>c&&c._id===id)}
function state(p){return p._catRowGesture}
function make(isAdmin,go,check){
 function open(p,e,edit){
  const s=state(p),id=idOf(e)
  if(!s||s.flight||!s.pressed||id!==s.pressed){if(s)s.pressed='';return}
  s.pressed='' // consume the gesture, even if a long press is denied or navigation fails
  if(!present(p,id)||(edit&&!check&&!isAdmin()))return
  const flight={};s.flight=flight
  const fail=()=>{if(state(p)===s&&s.flight===flight)s.flight=null}
  const live=()=>state(p)===s&&s.flight===flight&&present(p,id)
  function navigate(){if(!live())return fail();try{go({url:'/pages/'+(edit?'editCat/editCat':'catDetail/catDetail')+'?_id='+encodeURIComponent(id),fail})}catch(_){fail()}}
  if(edit&&check)return check(live).then(r=>{
   if(!live())return fail()
   if(r.state==='admin'&&isAdmin())return navigate()
   fail();if(r.state==='unavailable'&&typeof wx.showToast==='function')wx.showToast({title:'暂未确认微信身份，请稍后重试',icon:'none'})
  },fail)
  navigate()
 }
 return {
  resumeCatRows(){this._catRowGesture={pressed:'',flight:null}},
  pauseCatRows(){this._catRowGesture=null},
  startCatRow(e){const s=state(this),id=idOf(e);if(s&&!s.flight)s.pressed=present(this,id)?id:''},
  cancelCatRow(){const s=state(this);if(s)s.pressed=''},
  openCatRow(e){return open(this,e,false)},holdCatRow(e){return open(this,e,true)}
 }
}
function forApp(app,go){return make(()=>app.globalData.isAdministrator===true,go,live=>require('./atlasRole').checkSelf(app,live))}
module.exports={make,forApp}
