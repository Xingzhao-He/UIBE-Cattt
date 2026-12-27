'use strict'
const api=require('../../utils/communityClient')
const {makeReview}=require('./model')
const ui=require('../mine/records').nav()
ui.lookupCat=id=>require('./readAtlas').load(getApp(),id)
ui.confirmShelf=(title,content,confirmText)=>new Promise(resolve=>wx.showModal({title,content,confirmText,cancelText:'取消',confirmColor:'#94070a',success:r=>resolve(r.confirm===true),fail:()=>resolve(false)}))
Page(makeReview(api,ui))
