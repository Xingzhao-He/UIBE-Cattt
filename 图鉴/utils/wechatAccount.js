// A user-initiated identity check for the Mine tab. The existing atlas session is separate.
const atlas = require('./atlasClient');
const fault = code => Object.assign(new Error(code), {code});
function validId(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 192 && !/[\s\u0000-\u001f\u007f]/.test(value);
}
function serverId(id) {
  return validId(id) || (!!id && typeof id === 'object' && !Array.isArray(id) &&
    Object.keys(id).length===1 && typeof id.$oid === 'string' && /^[0-9a-f]{24}$/i.test(id.$oid));
}
async function connect(app) {
  if (typeof wx === 'undefined' || !atlas.matches(wx)) throw fault('WRONG_APP');
  const client = app && app.mpServerless;
  if (!client || !client.user || typeof client.user.getInfo !== 'function' || typeof app.ensureSession !== 'function') throw fault('UNAVAILABLE');
  let session, pending;
  try {pending=app.ensureSession();session=await pending;} catch (_) {throw fault('UNAVAILABLE');}
  if (session !== undefined && (!session || session.success !== true || session.errCode)) throw fault('UNVERIFIED');
  let reply;
  try {reply=await client.user.getInfo({authProvider:'wechat_openapi'});}
  catch (_) {
    if (pending && app._session === pending) app._session = null;
    throw fault('UNAVAILABLE');
  }
  const u = reply && reply.result && reply.result.user;
  const space = client.options && client.options.spaceId;
  if (!reply || reply.success !== true || reply.errCode || !u ||
      !serverId(u.userId) || !validId(u.oAuthUserId) || (space && u.spaceId !== space)) {
    if (pending && app._session === pending) app._session=null;
    throw fault('UNVERIFIED');
  }
  // No openid, platform user ID, cached profile, token or locally chosen role is exported.
  return {provider:'wechat'};
}
module.exports = {connect};
