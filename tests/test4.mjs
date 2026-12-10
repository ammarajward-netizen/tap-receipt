import { call, env } from './harness.mjs';
import nodeCrypto from 'node:crypto';
const H={'Content-Type':'application/json','X-Admin':'1'};
const li=await call('/admin/login',{method:'POST',headers:H,body:JSON.stringify({token:'adm-secret'})});
const A={...H,Cookie:li.headers.get('Set-Cookie').split(';')[0]};
env.SQUARE_ACCESS_TOKEN='tok'; const calls=[];
globalThis.fetch=async(u)=>{calls.push(String(u));return new Response(JSON.stringify({}),{status:200})};
const b=JSON.stringify({type:'payment.updated',data:{object:{payment:{id:'P1',status:'COMPLETED',customer_id:'C1',total_money:{amount:100,currency:'GBP'}}}}});
await call('/webhook',{method:'POST',body:b,headers:{'x-square-hmacsha256-signature':nodeCrypto.createHmac('sha256','k').update(env.SQUARE_NOTIFICATION_URL+b).digest('base64')}});
const cfg=(await (await call('/admin/api/state',{headers:A})).json()).config;
const run=async(secs)=>{cfg.sections=secs;await call('/admin/api/config',{method:'PUT',headers:A,body:JSON.stringify(cfg)});calls.length=0;await call('/receipt/P1');return calls.filter(u=>u.includes('loyalty')).length};
await run(['receipt','loyalty']); // (loyalty-on is asserted in test3: balance shown)
const wo=await run(['receipt','actions']); console.log(wo===0?'PASS':'FAIL','loyalty section off -> loyalty is not looked up');
