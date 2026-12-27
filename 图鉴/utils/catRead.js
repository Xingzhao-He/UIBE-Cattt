// Keep a failed read distinct from a verified empty collection.
function rows(response){
  const code=response&&response.errCode;
  if(!response || (response.success!==undefined && response.success!==true) ||
     (code!=null && code!=='' && code!==0 && code!=='0' && code!=='SUCCESS') ||
     !Array.isArray(response.result))throw Error('CAT_READ_FAILED');
  return response.result;
}
function source(app){
  const appMismatch=!!(app && app.mpServerless && app.mpServerless.atlasAppMismatch===true);
  return {appMismatch,sourceHint:appMismatch?'未连接贸猫猫图鉴。请用图鉴自己的 AppID 打开原图鉴工程并重新编译。':''};
}
module.exports={rows,source};
