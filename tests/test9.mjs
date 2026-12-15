import { call, env, store, worker } from './harness.mjs';
import nodeCrypto from 'node:crypto';
const ok=(n,c)=>console.log((c?'PASS ':'FAIL ')+n);
const send=async(id,amt,cur)=>{const b=JSON.stringify({type:'payment.updated',data:{object:{payment:{id,status:'COMPLETED',receipt_url:'https://sq/r',location_id:'L1',device_details:{device_id:'D1'},total_money:{amount:amt,currency:cur}}}}});
 await call('/webhook',{method:'POST',body:b,headers:{'x-square-hmacsha256-signature':nodeCrypto.createHmac('sha256','k').update(env.SQUARE_NOTIFICATION_URL+b).digest('base64')}})};
await store.put('meta:testSince',undefined);
for (const [id,amt,cur,want,bad] of [['m1',640000,'LKR','Rs',/LKR/],['m2',1500,'JPY','¥1,500',/¥15\b(?!0)/],['m3',1258,'USD','$12.58',null],['m4',6500,'GBP','£65.00',null]]) {
  await send(id,amt,cur);
  const t=await (await call('/receipt/'+id)).text();
  ok(cur+' shows '+want, t.includes(want) && (!bad || !bad.test(t.replace(/<[^>]*>/g,''))));
}
const v=await call('/version'); const vt=await v.text();
ok('/version public', v.status===200 && /^tap-receipt \d+\.\d+\.\d+ \(\d{4}-\d\d-\d\d\)$/.test(vt)); console.log(vt);
const r=await (await call('/receipt/m3')).text();
ok('generator meta', /<meta name="generator" content="tap-receipt 1\.39\.12">/.test(r));
const li=await call('/admin/login',{method:'POST',headers:{'Content-Type':'application/json','X-Admin':'1'},body:JSON.stringify({token:'adm-secret'})});
const ck=li.headers.get('Set-Cookie').split(';')[0];
const st=await (await call('/admin/api/state',{headers:{Cookie:ck}})).json();
ok('state has version', st.version==='1.39.12' && !!st.buildDate);
const ad=await (await call('/admin',{headers:{Cookie:ck}})).text();
ok('admin header has version slot', ad.includes('id="ver"'));
