Page(require('./model').makeReceivedLikes(require('../../utils/communityClient'),{login:()=>wx.switchTab({url:'/pages/mine/mine'}),open:url=>wx.navigateTo({url})}))
