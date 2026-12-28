// Display-only fallback images by record ID
const namedPhotos = {}
// The V2 atlas accepts only local placeholders and its own permanent media.
function photoUrl(value) {
  if(typeof value!=='string')return ''
  const root=require('./storageRoot')
  if(/^\/pages\/images\/[A-Za-z0-9_一-龥-]+\.(jpg|png|jpeg|gif)$/i.test(value))return value
  return value.startsWith(root)&&/^(archive|media)\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|gif)$/i.test(value.slice(root.length))?value:''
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
  const entry = cat && namedPhotos[cat._id];
  const file = entry && entry[ext.slice(1)];
  if (file) return require('./storageRoot') + 'archive/' + file;
  if (!base || !cat || typeof cat.name !== 'string' || !cat.name.trim()) return '';
  return photoUrl(encodeURIComponent(cat.name.trim()) + ext, base);
}
function defaultCover(cat, base) { return named(cat, '.jpg', base); }
// Only explicitly identified cats have a real, bundled portrait. A fallback
// is never put in the archived album and cannot recover a missing original.
const localPortraits = { '等放饭':'/pages/images/等放饭.png', '大白':'/pages/images/大白.png', '绿茶':'/pages/images/绿茶.png' };
function coverFallbacks(cat,base) {
  const name=cat && typeof cat.name==='string' ? cat.name.trim() : '';
  const local=Object.prototype.hasOwnProperty.call(localPortraits,name) ? localPortraits[name] : '';
  return unique([defaultCover(cat,base),named(cat,'.png',base),!base && customAvatar(cat && cat.avatarUrl),local]);
}
function avatarCandidates(cat, base) {
  return unique([customAvatar(cat&&cat.avatarUrl)].concat(normalizePhotos(cat && cat.photos, base),named(cat,'.png',base),defaultCover(cat,base)));
}
function customAvatar(url){return photoUrl(url)}
function avatarSrc(cat,base){return avatarCandidates(cat,base)[0] || ''}
module.exports = {photoUrl, normalizePhotos, normalizeCat, defaultCover, coverFallbacks, avatarCandidates, avatarSrc, customAvatar};

