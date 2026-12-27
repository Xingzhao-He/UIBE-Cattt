// Only the service can attribute a vote and confirm its aggregate. Never persist votes locally.
const FN='uibe-rating-trial';
function problem(code){const e=new Error('rating');e.code=code;return e;}
function isScore(n){return Number.isInteger(n)&&n>=1&&n<=5;}
function message(code,write){
  switch(code){
    case 'AUTH_REQUIRED':case 'UNAUTHORIZED':case 'AUTH_FAILED':case 'FORBIDDEN':
      return '微信身份暂未确认，请稍后重试。';
    case 'NOT_FOUND':return '这份档案暂时无法评分，请返回列表重新打开。';
    case 'INVALID':return '请重新打开猫咪档案，并选择 1 至 5 星。';
    case 'FULL':return '这只猫的体验评分人数已达上限，暂不接受新评分。';
    case 'CONFLICT':return '评分刚有变动，请先刷新再重试。';
    case 'UNVERIFIED':return write?'还没确认是否保存，请先刷新核对。':'还没确认最新评分，请刷新重试。';
    default:return write?'还没确认是否保存。可以刷新核对，或再提交一次。':'评分暂时无法加载，可以稍后重试。';
  }
}
async function request(app,action,catId,stars){
  if(typeof catId!=='string'||!catId||!['get','rate'].includes(action)||(action==='rate'&&!isScore(stars)))throw problem('INVALID');
  if(!app||typeof app.ensureSession!=='function')throw problem('UNAUTHORIZED');
  try{await app.ensureSession();}catch(_){throw problem('UNAUTHORIZED');}
  const input={action,catId};if(action==='rate')input.stars=stars;
  let raw;
  try{raw=await app.mpServerless.function.invoke(FN,input);}catch(_){throw problem('UNAVAILABLE');}
  if(!raw||raw.success!==true||!raw.result)throw problem('UNAVAILABLE');
  const r=raw.result;if(r.ok!==true)throw problem(typeof r.code==='string'?r.code:'UNAVAILABLE');
  const count=r.count,mine=r.myStars,avg=r.average;
  if(!Number.isSafeInteger(count)||count<0||!(mine===0||isScore(mine))||!Number.isFinite(avg)||
     (count===0?(avg!==0||mine!==0):(avg<1||avg>5))||(action==='rate'&&mine!==stars))throw problem('UNVERIFIED');
  return {count,mine,averageText:count?avg.toFixed(1):'—'};
}
module.exports={request,isScore,message};
