// v1.39.0: sales are found through a time index instead of reading every stored receipt.
import nodeCrypto from 'node:crypto';
import { env, call, store } from './harness.mjs';
let pass=0,fail=0; const ok=(n,c)=>{ if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)} };
const A={Authorization:'Bearer adm-secret'};
const hook=(id,loc='L1',dev='D1',extra={})=>{const b=JSON.stringify({type:'payment.updated',data:{object:{payment:{id,status:'COMPLETED',receipt_url:'https://sq/r',created_at:new Date().toISOString(),location_id:loc,device_details:{device_id:dev},total_money:{amount:500,currency:'LKR'},...extra}}}});
  return call('/webhook',{method:'POST',body:b,headers:{'x-square-hmacsha256-signature':nodeCrypto.createHmac('sha256','k').update(env.SQUARE_NOTIFICATION_URL+b).digest('base64')}})};
// record which key ranges are read
const seen=[]; const realList=store.ctx.storage.list; store.ctx.storage.list=async o=>{seen.push(o.prefix+(o.start?'@':'')); return realList(o)};

// ---- taps use the index
await hook('A1'); await hook('A2'); await hook('B1','L2','D2');
ok('each new sale got an index entry',[...(await realList({prefix:'rt:'})).keys()].length===3);
seen.length=0;
let r=await call('/r/D1'); let t=await r.text();
ok('two sales waiting on D1: the customer is asked to confirm the total',r.status===200&&/value="A1"/.test(t));
ok('a tap never reads the whole list of receipts',!seen.includes('receipt:'));
ok('a tap reads the time index from a start time',seen.includes('rt:@'));
r=await call('/r/D2'); ok('tap on register D2 claims its own sale straight away',r.status===302&&r.headers.get('Location')==='/receipt/B1');
r=await call('/claim',{method:'POST',body:new URLSearchParams({id:'A1',k:'D1'})}); ok('confirming claims A1',r.status===303&&r.headers.get('Location')==='/receipt/A1');
r=await call('/r/D1'); ok('the next tap on D1 gets A2 (A1 is already claimed)',r.status===302&&r.headers.get('Location')==='/receipt/A2');

// ---- a sale older than the window is not offered
await store.put('receipt:OLD',{id:'OLD',at:Date.now()-10*60e3,locationId:'L9',deviceId:'D9',total:100,currency:'LKR'});
await store.index({id:'OLD',at:Date.now()-10*60e3});
r=await call('/r/D9?w=9'); t=await r.text(); ok('a 10-minute-old sale is outside the tap window',r.status===200&&!(r.headers.get('Location')||'').includes('OLD')&&!/value="OLD"/.test(t));

// ---- upgrade: receipts stored before the index existed are found by the Sales page (index built once)
for(const k of [...(await realList({prefix:'rt:'})).keys()]) await store.del(k);
await store.del('meta:rtBuilt');
await store.put('receipt:LEG1',{id:'LEG1',at:Date.now()-20*864e5,paidAt:Date.now()-20*864e5,total:100,currency:'LKR',locationId:'L1',deviceId:'D1'});
await store.put('receipt:T9',{id:'T9',at:Date.now(),test:true,total:100,currency:'LKR'});
seen.length=0;
let s=await (await call('/admin/api/sales',{headers:A})).json();
ok('after an upgrade the Sales page still lists older sales',s.sales.some(x=>x.id==='LEG1')&&s.sales.some(x=>x.id==='A1'));
ok('test receipts stay hidden',!s.sales.some(x=>x.id==='T9'));
ok('index was rebuilt once',!!(await store.get('meta:rtBuilt'))&&(await store.get('meta:rtBuilt'))>0);
seen.length=0; await call('/admin/api/sales',{headers:A});
ok('the second visit does not read every receipt',!seen.includes('receipt:'));
// newest first
await new Promise(x=>setTimeout(x,5)); await hook('NEW1');
s=await (await call('/admin/api/sales',{headers:A})).json();
ok('a new sale shows first',s.sales[0].id==='NEW1');

// ---- housekeeping removes index entries with the receipt
await store.put('config',{...(await store.get('config')||{}),retentionDays:7});
await store.maint(true);
ok('retention removes the old receipt and its index entry',!(await store.get('receipt:LEG1'))&&![...(await realList({prefix:'rt:'})).keys()].some(k=>k.endsWith(':LEG1')));
ok('recent sales keep theirs',[...(await realList({prefix:'rt:'})).keys()].some(k=>k.endsWith(':NEW1')));
// a sale deleted behind the index's back is dropped on read
await store.del('receipt:NEW1');
s=await (await call('/admin/api/sales',{headers:A})).json();
ok('a missing sale is skipped and its entry removed',!s.sales.some(x=>x.id==='NEW1')&&![...(await realList({prefix:'rt:'})).keys()].some(k=>k.endsWith(':NEW1')));
// an update to an existing sale (tip/refund) does not create a second entry
await hook('U1'); const n1=[...(await realList({prefix:'rt:'})).keys()].length; await hook('U1',undefined,undefined,{tip_money:{amount:50}});
ok('a later update of the same sale adds no second entry',[...(await realList({prefix:'rt:'})).keys()].length===n1);
console.log(`${pass} passed, ${fail} failed`); if(fail) process.exit(1);
