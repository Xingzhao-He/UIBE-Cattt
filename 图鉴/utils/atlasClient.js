// The atlas account is isolated from unrelated mini-programs, even in DevTools.
const expectedId = 'touristappid';
function matches(wxApi) {
  try {
    const info = wxApi.getAccountInfoSync();
    return !!(info && info.miniProgram && info.miniProgram.appId === expectedId);
  } catch (_) { return false; }
}
function unavailable() {
  const denied = () => {
    const err = new Error('此 AppID 未连接贸猫猫图鉴服务');
    err.code = 'ATLAS_APPID_MISMATCH';
    return Promise.reject(err);
  };
  const collection = {find:denied, insertOne:denied, updateOne:denied, deleteOne:denied};
  return {
    atlasAppMismatch:true,
    user:{authorize:denied, getInfo:denied}, db:{collection:()=>collection},
    file:{uploadFile:denied}, function:{invoke:denied}
  };
}
module.exports = {expectedId, matches, unavailable};
