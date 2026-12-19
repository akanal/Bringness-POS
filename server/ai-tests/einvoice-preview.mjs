import assert from 'node:assert/strict';
// Same disposable Basic access as preview-healthcheck; never print credentials.
const authorization='Basic '+Buffer.from(process.env.PREVIEW_ACCESS_USER+':'+process.env.PREVIEW_ACCESS_PASSWORD).toString('base64');
let ready=false;
for(let attempt=0;attempt<40;attempt++){
 const r=await fetch('http://127.0.0.1:3000/api/v1/trade/e-invoices/status',{headers:{authorization}});
 assert.equal(r.status,200,'Protected preview health route must accept its existing access credentials');
 const status=await r.json();if(status.ready===true){ready=true;break;}await new Promise(resolve=>setTimeout(resolve,500));
}
assert.equal(ready,true,'Official E-invoice validator must be ready after feature migrations');
console.log('Official E-invoice self-check is ready as the protected non-root preview application.');
