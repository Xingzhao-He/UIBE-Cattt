Page({
  data: {clubMarkWidth:124, clubMarkExpanded:false},
  onLoad(){
    let ratio=4;
    try {
      const info=typeof wx.getWindowInfo==='function'?wx.getWindowInfo():wx.getSystemInfoSync();
      if(Number.isFinite(info.pixelRatio)&&info.pixelRatio>=1)ratio=info.pixelRatio;
    } catch (_) {}
    // One bitmap pixel per device pixel at most, unless the reader requests enlargement.
    this.setData({clubMarkWidth:Math.max(1,Math.min(248,Math.floor(497/ratio)))});
  },
  toggleClubMark(){this.setData({clubMarkExpanded:!this.data.clubMarkExpanded});},
  onShareAppMessage(){return {title:'关于 · 贸猫猫',path:'/pages/about/about'};},
  onShareTimeline(){return {title:'关于 · 贸猫猫'};},
  onPullDownRefresh: function () {
    wx.stopPullDownRefresh()
  },

  // 跳转高校动保
  naviToMini: function (e) {
    wx.navigateToMiniProgram({
      appId: 'touristappid',
      // path: 'pages/index/index',
      envVersion: 'release',
      success(res) {
        // 打开成功
      }
    })
  },

})
