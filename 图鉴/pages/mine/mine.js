'use strict'
const api=require('../../utils/communityClient')
const ui=require('./records').nav()
ui.confirmTransfer=(title,content)=>new Promise(resolve=>wx.showModal({title,content,confirmText:'确认接任',cancelText:'取消',confirmColor:'#94070a',success:r=>resolve(r.confirm===true),fail:()=>resolve(false)}))
const page=require('./model').makeMine(api,ui)
Page(page)
