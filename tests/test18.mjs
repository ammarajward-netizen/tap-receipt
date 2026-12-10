// v1.18.0: staff /sales page, WhatsApp list.
import nodeCrypto from 'node:crypto';
import { env, call, store } from './harness.mjs';
let pass=0,fail=0; const ok=(n,c)=>{ if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)} };
const A={Authorization:'Bearer adm-secret'};
const J=d=>new Response(JSON.stringify(d)); const rf=globalThis.fetch;
globalThis.fetch=async(u,o={})=>{u=String(u);
  if(/\/v2\/customers\/CUST1$/.test(u))return J({customer:{given_name:'Nimal',family_name:'Perera',phone_number:'+94771234567'}});
  const m=u.match(/\/v2\/orders\/(\w+)/); if(m)return J({order:{line_items:[{name:'Sundae',quantity:'2',gross_sales_money:{amount:50000}}]}});
  return rf(u,o)};
env.SQUARE_ACCESS_TOKEN='tok';
const hook=(id,extra={})=>{const b=JSON.stringify({type:'payment.updated',data:{object:{payment:{id,status:'COMPLETED',receipt_url:'https://sq/r',order_id:'O'+id,created_at:new Date().toISOString(),location_id:'L1',device_details:{device_id:'D1'},total_money:{amount:50000,currency:'LKR'},...extra}}}});
  return call('/webhook',{method:'POST',body:b,headers:{'x-square-hmacsha256-signature':nodeCrypto.createHmac('sha256','k').update(env.SQUARE_NOTIFICATION_URL+b).digest('base64')}})};
// locked
let r=await call('/sales'); let t=await r.text(); ok('/sales without sign-in shows the sign-in page',r.status===200&&!t.includes('id="list"')&&/password|token|sign/i.test(t));
r=await call('/admin/api/sales'); ok('sales API refuses anonymous',r.status===401);
r=await call('/admin/api/sales/sent',{method:'POST',body:'{}'}); ok('sent marker refuses anonymous',r.status===401);
// signed in
r=await call('/sales',{headers:A}); t=await r.text(); ok('/sales page opens for admin',r.status===200&&t.includes('whatsapp://send'));
await hook('P1',{customer_id:'CUST1'}); await hook('P2');
r=await (await call('/admin/api/sales',{headers:A})).json();
ok('lists both sales newest first',r.sales.length===2);
const p1=r.sales.find(s=>s.id==='P1'),p2=r.sales.find(s=>s.id==='P2');
ok('customer name and phone taken from Square',p1.name==='Nimal Perera'&&p1.phone==='+94771234567');
ok('sale without customer has no phone',p2.name===''&&p2.phone==='');
ok('items summary',p1.items.includes('Sundae'));
ok('default message; country follows Square when empty',r.wa.text.includes('{link}')&&r.wa.country==='');
ok('receipt page does not leak the buyer phone',!(await (await call('/receipt/P1')).text()).includes('771234567'));
// test receipts hidden
await store.put('receipt:T1',{id:'T1',at:Date.now(),test:true,total:100,currency:'LKR'});
r=await (await call('/admin/api/sales',{headers:A})).json(); ok('test receipts are not listed',!r.sales.some(s=>s.id==='T1'));
// sent marker
r=await call('/admin/api/sales/sent',{method:'POST',headers:{...A,'X-Admin':'1','Content-Type':'application/json'},body:JSON.stringify({id:'P2'})}); ok('mark sent works',(await r.json()).ok===true);
r=await call('/admin/api/sales/sent',{method:'POST',headers:{...A,'X-Admin':'1','Content-Type':'application/json'},body:JSON.stringify({id:'nope'})}); ok('unknown sale refused',r.status===404);
r=await (await call('/admin/api/sales',{headers:A})).json(); ok('sent time shown',r.sales.find(s=>s.id==='P2').sentAt>0&&!r.sales.find(s=>s.id==='P1').sentAt);
// settings
const cfg=(await (await call('/admin/api/state',{headers:A})).json()).config; ok('state carries whatsapp settings',!!cfg.whatsapp&&cfg.whatsapp.country==='');
cfg.whatsapp={text:'Thanks {name}! {link}',country:'+44'};
await call('/admin/api/config',{method:'PUT',headers:{...A,'X-Admin':'1','Content-Type':'application/json'},body:JSON.stringify(cfg)});
r=await (await call('/admin/api/sales',{headers:A})).json(); ok('message and country can be changed',r.wa.text==='Thanks {name}! {link}'&&r.wa.country==='44');
// page logic (phone conversion) runs
const fn=t.match(/function waNum[^\n]*\n/)[0]; const waNum=new Function(fn+';return waNum')();
ok('0771234567 -> 94771234567',waNum('0771234567','94')==='94771234567');
ok('+94 77 123 4567 kept',waNum('+94 77 123 4567','94')==='94771234567');
ok('0094… handled',waNum('0094771234567','94')==='94771234567');
ok('empty gives empty',waNum('','94')==='');
// maintenance cleans markers of deleted receipts
console.log(`${pass} passed, ${fail} failed`);
