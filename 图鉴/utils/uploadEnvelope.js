// The SDK supplies a file MIME as the HTTP Content-Type of an OSS form POST
// (or null for type "image"). The multipart boundary belongs to wx.uploadFile.
const docTypes={pdf:'application/pdf',xls:'application/vnd.ms-excel',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',doc:'application/msword',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'};
function normalizeOssUpload(o) {
  if (!o || o.name !== 'file' || typeof o.filePath !== 'string' || !o.filePath ||
      typeof o.url !== 'string' || !/^https:\/\/[a-z\d.-]+(?::\d+)?(?:[/?#]|$)/i.test(o.url)) return o;
  const f = o.formData, h = o.header;
  if (!f || !h || typeof f !== 'object' || typeof h !== 'object' ||
      Array.isArray(f) || Array.isArray(h) ||
      !['key','policy','Signature','OSSAccessKeyId'].every(k =>
        Object.prototype.hasOwnProperty.call(f,k) && typeof f[k] === 'string' && f[k].length > 0)) return o;
  const ext=(/\.(pdf|xlsx?|docx?)$/i.exec(o.filePath)||[])[1], documentMime=ext&&docTypes[ext.toLowerCase()];
  const drop = Object.keys(h).filter(k => k.toLowerCase() === 'content-type' &&
    (h[k] === null || (typeof h[k] === 'string' && /^image\/[a-z\d.+-]+(?:\s*;.*)?$/i.test(h[k].trim()))
     || (documentMime && h[k]===documentMime && f['Content-Type']===documentMime)));
  if (!drop.length) return o;
  const header = Object.assign({},h);
  drop.forEach(k=>{ delete header[k]; });
  return Object.assign({},o,{header});
}
module.exports = {normalizeOssUpload};
