import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
import {spawn} from 'node:child_process';
import {once} from 'node:events';

test('public readiness identifies this app without exposing an account',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'khayran-health-'));
 const reservation=createServer();reservation.listen(0,'127.0.0.1');await once(reservation,'listening');const port=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
 const child=spawn(process.execPath,['app/server.mjs'],{env:{...process.env,APP_PORT:String(port),APP_DATABASE:join(directory,'fixture.sqlite')},stdio:'ignore'});
 const origin='http://127.0.0.1:'+port;
 try{
  let response;
  for(let attempt=0;attempt<50;attempt++){try{response=await fetch(origin+'/api/health');break}catch{await new Promise(resolve=>setTimeout(resolve,100))}}
  assert(response,'fixture server must start');assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');
  assert.deepEqual(await response.json(),{app:'khayran-raayt',bundleId:'app.tastekin.beta',status:'ok'});
  assert.deepEqual(await(await fetch(origin+'/api/account')).json(),{account:null});
  assert.equal((await fetch(origin+'/api/health',{method:'POST'})).status,405);
 }finally{
  if(child.exitCode===null){child.kill('SIGTERM');await once(child,'exit')}
  await rm(directory,{recursive:true,force:true});
 }
});
