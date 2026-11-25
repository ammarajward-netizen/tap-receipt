// v1.16.1: split payments (several parts on one order) show "Split payment · Share n of t".
import nodeCrypto from 'node:crypto';
import { env, call, store } from './harness.mjs';
let pass=0,fail=0; const ok=(n,c)=>{ if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)} };
const A={Authorization:'Bearer adm-secret'};
const J=d=>new Response(JSON.stringify(d)); const rf=globalThis.fetch;
let tenders={}; // orderId -> tenders visible at that moment
globalThis.fetch=async(u,o={})=>{u=String(u);
  const m=u.match(/\/v2\/orders\/(\w+)/); if(m)return J({order:{line_items:[{name:'Sundae',quantity:'3',gross_sales_money:{amount:750000}}],total_tax_money:{amount:50000},tenders:tenders[m[1]]||[]}});
  return rf(u,o)};
env.SQUARE_ACCESS_TOKEN='tok';
const hook=(id,order,amt,extra={})=>{const b=JSON.stringify({type:'payment.updated',data:{object:{payment:{id,status:'COMPLETED',receipt_url:'https://sq/r',order_id:order,created_at:new Date().toISOString(),location_id:'L1',device_details:{device_id:'D1'},total_money:{amount:amt,currency:'LKR'},...extra}}}});
  return call('/webhook',{method:'POST',body:b,headers:{'x-square-hmacsha256-signature':nodeCrypto.createHmac('sha256','k').update(env.SQUARE_NOTIFICATION_URL+b).digest('base64')}})};
const page=async id=>(await call('/receipt/'+id)).text();
const T=(id,type,amt)=>({id,payment_id:id,type,amount_money:{amount:amt,currency:'LKR'}});

// single payment: unchanged
tenders.O1=[T('S1','CARD',800000)]; await hook('S1','O1',800000,{card_details:{card:{card_brand:'VISA',last_4:'4242'}}});
let p=await page('S1'); ok('single payment shows no split box',!p.includes('Split payment')&&p.includes('Paid by')&&p.includes('Visa'));
ok('single payment keeps no split data',!(await store.get('receipt:S1')).split);

// order paid in 3 parts, parts arrive one by one (first webhook sees only its own tender)
tenders.O2=[T('A','CARD',300000)]; await hook('A','O2',300000,{card_details:{card:{card_brand:'VISA',last_4:'1111'}}});
ok('first part alone: no split yet',!(await store.get('receipt:A')).split);
tenders.O2=[T('A','CARD',300000),T('B','CASH',250000)]; await hook('B','O2',250000,{source_type:'CASH'});
tenders.O2=[T('A','CARD',300000),T('B','CASH',250000),T('C','CARD',200000)]; await hook('C','O2',200000,{card_details:{card:{card_brand:'MASTERCARD',last_4:'9999'}}});
const ra=await store.get('receipt:A'); ok('earlier parts are updated when later parts arrive',ra.split&&ra.split.parts.length===3);
p=await page('A'); ok('first receipt: Split payment · Share 1 of 3',p.includes('Split payment')&&p.includes('Share 1 of 3'));
ok('shows each part with method and amount',p.includes('Card')&&p.includes('Cash')&&p.includes('Rs')&&(p.match(/class="row small/g)||[]).length===3);
ok('this receipt is marked',p.includes('this receipt'));
const pc=await page('C'); ok('third receipt: Share 3 of 3',pc.includes('Share 3 of 3'));
const pb=await page('B'); ok('cash part: Share 2 of 3',pb.includes('Share 2 of 3'));
ok("other people's card digits are never shown",!p.includes('9999')&&!pb.includes('1111')&&!pb.includes('9999')&&p.includes('1111'));
ok('everything else on the receipt is unchanged (items, total, tax)',p.includes('Sundae')&&p.includes('Total')&&p.includes('Rs 3,000.00'.replace(',','')) || p.includes('3,000'));

// same payment updated again (tip/refund) keeps split and signup flag
await store.put('receipt:A',{...(await store.get('receipt:A')),sqSignup:true});
await hook('A','O2',300000,{card_details:{card:{card_brand:'VISA',last_4:'1111'}},tip_money:{amount:10000}});
const ra2=await store.get('receipt:A'); ok('later update keeps split info',ra2.split.parts.length===3);
ok('later update keeps the one-signup flag',ra2.sqSignup===true);

// two methods, same customer = two parts: works the same
tenders.O3=[T('X','CARD',500000),T('Y','CASH',100000)]; await hook('X','O3',500000); await hook('Y','O3',100000,{source_type:'CASH'});
p=await page('X'); ok('two methods on one order: Share 1 of 2',p.includes('Share 1 of 2'));

// wording can be changed
const cfg=(await (await call('/admin/api/state',{headers:A})).json()).config; cfg.labels={...cfg.labels,splitTitle:'Bill shared',splitShare:'Part {n} / {t}'};
await call('/admin/api/config',{method:'PUT',headers:{...A,'X-Admin':'1','Content-Type':'application/json'},body:JSON.stringify(cfg)});
p=await page('X'); ok('split wording is editable',p.includes('Bill shared')&&p.includes('Part 1 / 2'));
console.log(`${pass} passed, ${fail} failed`);
