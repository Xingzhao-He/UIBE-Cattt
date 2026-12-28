// An upload receipt is not proof that WeChat can display the issued URL.
// Probe only new files; never read all the existing cats or write any records.
function problem() {
  const e=new Error('new upload could not be displayed');e.code='UPLOAD_READBACK';return e;
}
function sync(page) {
  if(!page._gone)page.setData({uploadProbes:Object.keys(page._probeMap||{}).map(k=>({id:k,src:page._probeMap[k].src}))});
}
function settle(page,id,ok) {
  const jobs=page._probeMap;
  if(!jobs || !Object.prototype.hasOwnProperty.call(jobs,id))return;
  const job=jobs[id];delete jobs[id]; clearTimeout(job.timer);sync(page);
  if(ok && !page._gone)job.resolve();else job.reject(problem());
}
function read(page,src) {
  if(page._gone || typeof src!=='string' || !src.startsWith(require('./storageRoot')))return Promise.reject(problem());
  if(!page._probeMap)page._probeMap=Object.create(null);
  const id='p'+(page._probeNext=(page._probeNext||0)+1);
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>settle(page,id,false),15000);
    page._probeMap[id]={src,resolve,reject,timer};sync(page);
  });
}
function complete(page,e,loaded) {
  const id=e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.probe;
  if(typeof id!=='string')return;
  const d=(e&&e.detail)||{}, w=Number(d.width),h=Number(d.height);
  settle(page,id,!!loaded && Number.isFinite(w) && w>0 && Number.isFinite(h) && h>0);
}
function cancel(page) {Object.keys(page._probeMap||{}).forEach(k=>settle(page,k,false));}
module.exports={read,complete,cancel};
