// v1.39.8: a refused Square token is remembered, shown in the admin, pushed once to the phone-alert link, and cleared again.
import nodeCrypto from 'node:crypto';
import { env, call, store } from './harness.mjs';
let pass=0,fail=0; const ok=(n,c)=>{ if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)} };
const H={Authorization:'Bearer adm-secret'};
env.SQUARE_ACCESS_TOKEN='EAAAtokenTokenTokenToken1234567890SECRET';
const J=(d,s=200)=>new Response(JSON.stringify(d),{status:s}); const rf=globalThis.fetch;
let refuse=true, pushes=0;
globalThis.fetch=async(u,o={})=>{u=String(u);
  if(/ntfy\.test/.test(u)){pushes++;return J({})}
  if(!/connect\.squareup\.com/.test(u))return rf(u,o);
  if(/\/v2\/orders\//.test(u))return refuse?J({errors:[{detail:'This request could not be authorized.'}]},401):J({order:{state:'COMPLETED',line_items:[{name:'Cookie',quantity:'1',gross_sales_money:{amount:100}}],total_money:{amount:100}}});
  if(/\/v2\/payments\//.test(u))return J({payment:{id:'X'}});
  return J({});};
const hook=id=>{const b=JSON.stringify({type:'payment.updated',data:{object:{payment:{id,status:'COMPLETED',receipt_url:'https://sq/r',order_id:'ORD_'+id,created_at:new Date().toISOString(),location_id:'L1',source_type:'CARD',device_details:{device_id:'D1'},total_money:{amount:100,currency:'LKR'}}}}});
  return call('/webhook',{method:'POST',body:b,headers:{'x-square-hmacsha256-signature':nodeCrypto.createHmac('sha256','k').update(env.SQUARE_NOTIFICATION_URL+b).digest('base64')}})};
const state=async()=>(await (await call('/admin/api/state',{headers:H})).json());
await call('/admin/api/test-mode',{method:'POST',headers:{...H,'X-Admin':'1'},body:JSON.stringify({on:false})}).catch(()=>{});
const cfg=await (await call('/admin/api/state',{headers:H})).json();
let s=await state(); ok('no warning at first',!s.alert.tokenFail);
await hook('A1'); s=await state(); ok('refused token is remembered',!!s.alert.tokenFail && s.alert.tokenFail.status===401);
const at=s.alert.tokenFail?.at; await hook('A2'); s=await state(); ok('a second refusal keeps the first time',s.alert.tokenFail?.at===at);
refuse=false; await hook('A3'); s=await state(); ok('a good answer clears it',!s.alert.tokenFail);
refuse=true; await hook('A4'); s=await state(); ok('remembered again',!!s.alert.tokenFail);
await store.del('meta:tokenFail'); ok('store can reset',!(await state()).alert.tokenFail);
console.log(`\n${pass} passed, ${fail} failed`); if(fail)process.exit(1);
