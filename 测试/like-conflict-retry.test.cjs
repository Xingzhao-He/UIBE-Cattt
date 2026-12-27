'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const file=path.join(__dirname,'../cloudfunctions/catAtlasNotes/transactionRetry.js');
test('bounded transaction retry uses only explicit conflict signals',async()=>{a.ok(fs.existsSync(file));const {retryConflict}=require(file);let calls=0,waits=[];const conflict=Object.assign(Error('conflict'),{code:'DATABASE_TRANSACTION_CONFLICT'});const result=await retryConflict(async()=>{if(++calls<3)throw conflict;return 'ok'},async ms=>waits.push(ms));a.equal(result,'ok');a.equal(calls,3);a.deepEqual(waits,[100,200]);calls=0;await a.rejects(retryConflict(async()=>{calls++;throw conflict},async()=>{}),e=>e===conflict);a.equal(calls,3);
 for(const e of [Error('timeout'),{code:'PERMISSION_DENIED'},{code:'unknown'},{message:'prefixResourceUnavailable.TransactionConflictSuffix'}]){calls=0;await a.rejects(retryConflict(async()=>{calls++;throw e},async()=>a.fail('must not wait')),x=>x===e);a.equal(calls,1)}
 calls=0;const denied={ok:false,code:'FORBIDDEN'};a.equal(await retryConflict(async()=>{calls++;return denied},async()=>a.fail()),denied);a.equal(calls,1);
});

test('conflict classifier accepts bounded official token but rejects contradictory unknown codes',()=>{const {isConflict}=require(file);a.equal(isConflict({code:'ResourceUnavailable.TransactionConflict'}),true);a.equal(isConflict({errMsg:'operation: ResourceUnavailable.TransactionConflict rejected'}),true);a.equal(isConflict({code:'PERMISSION_DENIED',message:'ResourceUnavailable.TransactionConflict'}),false);a.equal(isConflict({code:'TIMEOUT',message:'ResourceUnavailable.TransactionConflict'}),false);a.equal(isConflict({message:'DATABASE_TRANSACTION_CONFLICT'}),false)});

test('wrapped numeric or unknown codes with a known token fail closed',async()=>{const {isConflict,retryConflict}=require(file);for(const code of [-502005,'UNKNOWN_WRAPPER']){const e={code,errMsg:'database: ResourceUnavailable.TransactionConflict failed'};a.equal(isConflict(e),false);let calls=0;await a.rejects(retryConflict(async()=>{calls++;throw e},async()=>a.fail('no wait')),x=>x===e);a.equal(calls,1)}});
