'use strict'
const atlas=require('./utils/atlasClient')
const config=require('./config/community-environments')
const active=atlas.matches(wx)
const client=active?require('./utils/wechatAtlas')(wx,config.release):atlas.unavailable()
App({
 onLaunch(){
  if(active)this.ensureSession().catch(()=>{})
  require('./utils/appUpdate')(wx)
 },
 ensureSession(){
  if(this._session)return this._session
  if(!client.ready)return Promise.reject(Error('APP_MISMATCH'))
  const pending=client.ready().catch(e=>{if(this._session===pending)this._session=null;throw e})
  this._session=pending
  return pending
 },
 globalData:{isAdministrator:false,Administrator:undefined,url:''},
 mpServerless:require('./utils/liveAtlasAccess')(client,wx)
})
wx.showShareMenu({withShareTicket:true})
wx.setInnerAudioOption({obeyMuteSwitch:false})
