// SDK 3.1.5 resolves even wx.uploadFile's error/complete response. Override its
// per-instance bridge only for this exact upload function; other SDK calls stay native.
const diag=require('./uploadReason');
const {normalizeOssUpload}=require('./uploadEnvelope');
function fault(code,status) {
  const e=new Error(code);e.code=code;
  if(Number.isInteger(status)&&status>=100&&status<=599)e.statusCode=status;
  return e;
}
function verify(r) {
  const s=r && r.statusCode;
  if(!Number.isInteger(s)||s<100||s>599)throw fault('UPLOAD_NO_STATUS');
  if(s<200||s>=300){
    const e=fault('UPLOAD_HTTP',s),body=typeof r.data==='string'?r.data.slice(0,4096):'';
    const code=(/^\s*(?:<\?xml[^>]*>\s*)?<Error>\s*<Code>([A-Za-z]{1,50})<\/Code>/i.exec(body)||[])[1];
    if(['ExpiredToken','SecurityTokenExpired','RequestExpired'].includes(code))e.ossReason='EXPIRED';
    if(['SignatureDoesNotMatch','InvalidAccessKeyId','InvalidSecurityToken','SecurityTokenInvalid'].includes(code))e.ossReason='SIGN';
    if(['EntityTooLarge','MaxMessageLengthExceeded'].includes(code))e.ossReason='SIZE';
    throw e;
  }
  return r;
}
function uploadBridge(native,api){
  return function(opts){
    let task;const input=opts||{};
    const promise=new Promise((resolve,reject)=>{
      let ended=false,completed=false,last;
      const result=(r,failed)=>{
        if(ended)return;ended=true;
        let err;
        if(failed){err=fault('UPLOAD_NETWORK');err.reason=diag.nativeReason(r);}
        else {try{verify(r);}catch(e){err=e;}}
        last=err||r;
        // Settle before external callbacks; no URL, headers or server body in rejected errors.
        if(err){reject(err);if(typeof input.fail==='function')input.fail(err);}
        else {resolve(r);if(typeof input.success==='function')input.success(r);}
      };
      const complete=r=>{
        if(completed)return;completed=true;
        if(!ended)result(r,typeof (r&&r.errMsg)==='string' && /:fail\b/i.test(r.errMsg));
        if(typeof input.complete==='function')input.complete(last);
      };
      try {
        task=native.call(api,Object.assign({},normalizeOssUpload(input),{success:r=>result(r,false),fail:r=>result(r,true),complete}));
      } catch(e) {
        result(e,true);complete(null);
      }
    });
    promise.task=task;
    // Forward the original task rather than starting another request.
    ['abort','onProgressUpdate','offProgressUpdate','onHeadersReceived','offHeadersReceived','onChunkReceived','offChunkReceived'].forEach(k=>{
      if(task && typeof task[k]==='function')promise[k]=function(){return task[k].apply(task,arguments);};
    });
    return promise;
  };
}
function install(client,api,native){
  const prior=client.wrap;
  const checked=uploadBridge(native,api);
  client.wrap=function(fn){return fn===native ? checked : prior.call(this,fn);};
}
module.exports={install};
