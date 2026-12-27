// Persist original public addresses; fallback images are display choices, not archive data.
function photoUrl(value, base) {
  if (typeof value !== 'string') return '';
  const s = value.trim();
  if (!s || /[\x00-\x1f\\]/.test(s) || /^(?:https?:)?\/\/(?:tmp|usr)(?:[/:]|$)/i.test(s)) return '';
  if (/^(?:https?|cloud):\/\/[^/\s?#]+(?:[/?#]|$)/i.test(s)) return s;
  if (/^\/\/[^/\s?#]+(?:[/?#]|$)/.test(s)) return 'https:' + s;
  if (/^[a-z][\w+.-]*:/i.test(s) || /(?:^|\/)\.\.(?:\/|$)/.test(s)) return '';
  if (/^\/pages\/images\//.test(s)) return s;
  return typeof base === 'string' && base ? base.replace(/\/+$/, '') + '/' + s.replace(/^(?:\.\/|\/)+/, '') : '';
}
function unique(items) { return items.filter((s,i,a) => Boolean(s) && a.indexOf(s) === i); }
function normalizePhotos(value, base) {
  return unique((Array.isArray(value) ? value : [value]).map(item => photoUrl(item, base)));
}
function normalizeCat(cat, base) {
  if (!cat || typeof cat !== 'object' || Array.isArray(cat)) return null;
  const record = Object.assign({}, cat);
  record.photos = normalizePhotos(cat.photos, base);
  record.addPhotoNumber = record.photos.length;
  if (typeof record.nickName !== 'string' && typeof record.nickname === 'string') record.nickName = record.nickname;
  record.relationshipGraphs = (Array.isArray(cat.relationshipGraphs) ? cat.relationshipGraphs : [])
    .filter(group => group && typeof group === 'object' && !Array.isArray(group))
    .map(group => {
      const out = Object.assign({}, group);
      out.images = normalizePhotos(group.images, base);
      const old = photoUrl(group.image, base);
      if (old && out.images.indexOf(old) < 0) out.images.unshift(old);
      // One canonical field: otherwise explicitly deleting a migrated image can resurrect it.
      delete out.image;
      return out;
    });
  return record;
}
function named(cat, ext, base) {
  if (!cat || typeof cat.name !== 'string' || !cat.name.trim()) return '';
  return photoUrl(encodeURIComponent(cat.name.trim()) + ext, base);
}
function defaultCover(cat, base) { return named(cat, '.jpg', base); }
// Only explicitly identified cats have a real, bundled portrait. A fallback
// is never put in the archived album and cannot recover a missing original.
const localPortraits = { '等放饭':'/pages/images/等放饭.png', '大白':'/pages/images/大白.png', '绿茶':'/pages/images/绿茶.png' };
function coverFallbacks(cat,base) {
  const name=cat && typeof cat.name==='string' ? cat.name.trim() : '';
  const local=Object.prototype.hasOwnProperty.call(localPortraits,name) ? localPortraits[name] : '';
  return unique([defaultCover(cat,base),named(cat,'.png',base),local]);
}
function avatarCandidates(cat, base) {
  return unique([customAvatar(cat&&cat.avatarUrl)].concat(normalizePhotos(cat && cat.photos, base),named(cat,'.png',base),defaultCover(cat,base)));
}
// Only permanent upload addresses belong to this optional field. Do not apply this
// stricter rule to historical albums, which also contain relative and cloud paths.
function customAvatar(url){
  if(typeof url!=='string'||url.length>4096||/[\s\\\x00-\x1f\x7f]/.test(url))return '';
  const parts=/^https:\/\/([A-Za-z0-9.-]+)(?::\d+)?\/([^?#]+)(?:\?[^#]*)?$/i.exec(url);
  return parts&&parts[1].includes('.')&&!/^(?:tmp|usr|localhost)(?:\.|$)/i.test(parts[1])?url:'';
}
function avatarSrc(cat, base) { return avatarCandidates(cat, base)[0] || ''; }
module.exports = {photoUrl, normalizePhotos, normalizeCat, defaultCover, coverFallbacks, avatarCandidates, avatarSrc, customAvatar};
