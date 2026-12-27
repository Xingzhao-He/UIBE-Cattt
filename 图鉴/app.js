//app.js
import MPServerless from '@alicloud/mpserverless-sdk';
const atlasClient=require('./utils/atlasClient');
const atlasMatches=atlasClient.matches(wx);
const nativeUpload=wx.uploadFile;
const mpServerless = atlasMatches ? new MPServerless({
  uploadFile: nativeUpload,
  request: wx.request,
  getAuthCode: wx.login,
  getFileInfo: wx.getFileInfo,
  getImageInfo: wx.getImageInfo,
}, {
  appId: atlasClient.expectedId, // 小程序应用标识
  spaceId: 'example-space', // 服务空间标识
  clientSecret: 'REPLACE_WITH_CLIENT_SECRET', // 服务空间 secret key
  endpoint: 'https://api.next.bspapp.com', // 服务空间地址，从小程序 serverless 控制台处获得
}) : atlasClient.unavailable();
if(typeof mpServerless.wrap==='function')require('./utils/uploadHttp').install(mpServerless,wx,nativeUpload);

App({
  onLaunch: async function () {

    require('./utils/appUpdate')(wx);

    if (atlasMatches) { try { await this.ensureSession(); } catch (_) { console.warn('登录服务暂未就绪'); } }
  },

  ensureSession: function () {
    if (!this._session) {
      this._session = mpServerless.user.authorize({authProvider:'wechat_openapi'}).then(r => {
        // SDK 3.1.5 may resolve undefined for an existing token. Identity still needs a verified getInfo response.
        if(r!==undefined && (!r || r.success!==true)) throw new Error('微信登录未完成');
        return r;
      }).catch(err => {
        this._session = null;
        throw err;
      });
    }
    return this._session;
  },

  globalData: {
    isAdministrator: false,
    Administrator: undefined,
    url: "https://example-bucket.cos.ap-guangzhou.myqcloud.com/贸大猫/",
  },
  mpServerless:require('./utils/liveAtlasAccess')(mpServerless,wx)
})

wx.showShareMenu({
  withShareTicket: true
})

wx.setInnerAudioOption({
  obeyMuteSwitch: false
});
