Page({
  data: {clubMarkWidth:124, clubMarkExpanded:false,repository:'https://github.com/Xingzhao-He/UIBE-Cattt'},
  copyRepository(){
    wx.setClipboardData({
      data:this.data.repository,
      fail:()=>wx.showToast({title:'请长按链接手动复制',icon:'none'})
    });
  },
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
  openAnimalIndex(){
    const feedback=()=>wx.showToast({title:'暂时无法打开高校动保索引，请稍后重试',icon:'none'});
    if(typeof wx.navigateToMiniProgram!=='function')return feedback();
    try{
      wx.navigateToMiniProgram({
        appId:'wx0fb7b06a5065be09',
        envVersion:'release',
        fail(err){if(!/cancel|取消/i.test((err&&err.errMsg)||''))feedback();}
      });
    }catch(_){feedback();}
  },
  onShareAppMessage(){return {title:'关于 · 贸猫猫',path:'/pages/about/about'};},
  onShareTimeline(){return {title:'关于 · 贸猫猫'};},
  onPullDownRefresh: function () {
    wx.stopPullDownRefresh()
  },
})
