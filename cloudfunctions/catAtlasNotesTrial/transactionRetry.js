'use strict';
// Retry only positively identified transaction conflicts, never arbitrary failures.
function isConflict(e){
 if(!e||typeof e!=='object')return false;
 if(e.code!==undefined)return e.code==='DATABASE_TRANSACTION_CONFLICT'||e.code==='ResourceUnavailable.TransactionConflict';
 return [e.message,e.errMsg].some(s=>typeof s==='string'&&/(^|[^A-Za-z0-9_.])ResourceUnavailable\.TransactionConflict($|[^A-Za-z0-9_.])/.test(s));
}
async function retryConflict(operation,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
 for(let attempt=0;;attempt++){
  try{return await operation()}catch(error){if(attempt>=2||!isConflict(error))throw error;await sleep(100*(attempt+1))}
 }
}
module.exports={retryConflict,isConflict};