const words={
  WX_DOMAIN:'上传服务暂时不可用，请稍后再试',
  WX_TLS:'未能建立安全连接，请稍后再试',
  WX_DNS:'未能连接上传服务，请稍后再试',
  WX_TIMEOUT:'微信提示上传超时',
  WX_LOCAL_FILE:'微信提示无法读取所选文件',
  WX_CANCEL:'微信提示上传已取消',
  WX_NETWORK:'网络连接异常，请检查网络后重试',
  WX_UNKNOWN:'上传未完成，请重试'
};
function known(name){return typeof name==='string' && Object.prototype.hasOwnProperty.call(words,name);}
function reasonText(name){return words[known(name)?name:'WX_UNKNOWN'];}
function nativeReason(r){
  const input=typeof r==='string'?r:(r && (typeof r.errMsg==='string' ? r.errMsg : typeof r.message==='string' ? r.message : ''));
  // Do not allow a domain, signed query, or filesystem path itself to choose a diagnosis.
  const clean=(input||'').slice(0,4096).replace(/\b[a-z][\w+.-]*:\/\/[^\s"'<>]+/gi,' ')
    .replace(/(?:^|\s)(?:[a-z]:[\\/]|\/)[^\s"'<>]+/gi,' ').replace(/[?#][^\s"'<>]+/g,' ');
  const ios=/\bNSURLErrorDomain\s+(?:Code\s*[=:]\s*)?(-\d{3,4})\b/i.exec(clean);
  const m=clean.replace(/\b[\w-]+=[^\s]+/g,' ').toLowerCase();
  if(/not\s+(?:in|on)\s+(?:(?:the|a)\s+)?(?:legal\s+)?domain\s*list|domain\s+(?:is\s+)?not\s+(?:allowed|whitelisted)|域名.{0,6}(?:不在|未加入|未配置).{0,8}(?:合法|白名单)|不在.{0,6}合法域名/.test(m))return 'WX_DOMAIN';
  if(/\b(?:abort(?:ed)?|cancel(?:led|ed)?)\b|取消上传|用户取消/.test(m))return 'WX_CANCEL';
  if(/\b(?:enoent|eacces)\b|(?:file|path) (?:not found|does not exist)|no such file|(?:cannot|failed to) (?:open|read) (?:the )?(?:file|local)|文件.{0,6}(?:不存在|读取失败)/.test(m))return 'WX_LOCAL_FILE';
  if(/\b(?:tls|ssl|certificate|cert_verify_failed)\b|err_(?:cert_|ssl_)|sslhandshake|证书.{0,5}(?:无效|错误|校验失败)|tls握手/.test(m))return 'WX_TLS';
  if(/err_name_not_resolved|\b(?:enotfound|eai_again|nxdomain)\b|\bdns (?:lookup|resolution|error|failed)|(?:cannot|could not|failed to|unable to) resolve (?:host|domain)|域名解析失败/.test(m))return 'WX_DNS';
  if(/\b(?:timeout|timed out|etimedout)\b|err_(?:connection_)?timed_out|超时/.test(m))return 'WX_TIMEOUT';
  if(/\bnetwork (?:is )?(?:unreachable|unavailable|disconnected|error|down)|err_(?:internet_disconnected|network_changed|connection_(?:reset|refused))|\b(?:enetunreach|econnreset|econnrefused|offline)\b|网络(?:已断开|连接失败|不可用)/.test(m))return 'WX_NETWORK';
  if(ios){
    const n=Number(ios[1]);
    if(n===-1001)return 'WX_TIMEOUT';
    if(n===-1003||n===-1006)return 'WX_DNS';
    if(n<=-1200&&n>=-1206)return 'WX_TLS';
    if(n===-999)return 'WX_CANCEL';
    if(n===-1100||n===-1102)return 'WX_LOCAL_FILE';
    if(n===-1005||n===-1009)return 'WX_NETWORK';
  }
  return 'WX_UNKNOWN';
}
module.exports={nativeReason,reasonText,known};
