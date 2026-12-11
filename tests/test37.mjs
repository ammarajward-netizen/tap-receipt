// v1.39.1: cash refund reason found through Square's refund list; "Check a refund" page.
import nodeCrypto from 'node:crypto';
import { env, call, store } from './harness.mjs';
let pass=0,fail=0; const ok=(n,c)=>{ if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)} };
const H={Authorization:'Bearer adm-secret'};
const TOK='EAAAtokenTokenTokenToken1234567890SECRET';
env.SQUARE_ACCESS_TOKEN=TOK;
const J=(d,s=200)=>new Response(JSON.stringify(d),{status:s}); const rf=globalThis.fetch;
let listMode='match', orderRefunds=[], listCalls=0;
globalThis.fetch=async(u,o={})=>{u=String(u); if(!/connect\.squareup\.com/.test(u))return rf(u,o);
  if(/\/v2\/refunds\?/.test(u)){listCalls++; const q=new URL(u).searchParams;
    if(listMode==='fail')return J({errors:[{detail:'boom'}]},500);
    if(!q.get('location_id')||!q.get('begin_time'))return J({errors:[{detail:'missing'}]},400);
    return J({refunds:[{id:'R_OTHER',payment_id:'SOMEONE_ELSE',reason:'Wrong one',created_at:'2026-12-11T01:00:00Z',amount_money:{amount:1,currency:'LKR'}},
      ...(listMode==='match'?[{id:'R1',payment_id:'CASH1',status:'COMPLETED',reason:'Customer changed mind',created_at:'2026-12-11T01:05:00Z',amount_money:{amount:120000,currency:'LKR'},destination_type:'CASH'}]:[])]})}
  const m=u.match(/\/v2\/orders\/(\w+)/); if(m)return J({order:{state:'COMPLETED',line_items:[{name:'Cookie',quantity:'2',gross_sales_money:{amount:120000}}],total_money:{amount:120000},tenders:[{type:'CASH',amount_money:{amount:120000,currency:'LKR'}}],refunds:orderRefunds,returns:[{source_order_id:m[1],return_line_items:[{}]}]}});
  if(/\/v2\/payments\/(\w+)/.test(u))return J({payment:{id:u.split('/').pop(),status:'COMPLETED',source_type:'CASH',location_id:'L1',order_id:'ORD_CASH1',created_at:'2026-12-11T01:00:00Z',total_money:{amount:120000,currency:'LKR'},refunded_money:{amount:120000,currency:'LKR'}}});
  return J({});};
const hook=(id,extra={})=>{const b=JSON.stringify({type:'payment.updated',data:{object:{payment:{id,status:'COMPLETED',receipt_url:'https://sq/r',order_id:'ORD_'+id,created_at:'2026-12-11T01:00:00Z',location_id:'L1',source_type:'CASH',device_details:{device_id:'D1'},total_money:{amount:120000,currency:'LKR'},...extra}}}});
  return call('/webhook',{method:'POST',body:b,headers:{'x-square-hmacsha256-signature':nodeCrypto.createHmac('sha256','k').update(env.SQUARE_NOTIFICATION_URL+b).digest('base64')}})};
const page=async id=>(await (await call('/receipt/'+id)).text());

// no refund yet: Square's refund list is not asked
await hook('PLAIN'); ok('a sale without a refund never asks for the refund list',listCalls===0);
// cash refund, order has no refund details: found through the list
await hook('CASH1',{refunded_money:{amount:120000,currency:'LKR'}});
let t=await page('CASH1'); ok('cash refund: reason found through the refund list',t.includes('Customer changed mind'));
ok('cash refund: still shows the Refunded line and stamp',t.includes('Refunded')&&/REFUNDED/i.test(t));
const rec=await store.get('receipt:CASH1'); ok('the refund of another payment is ignored',rec.refunds.length===1&&rec.refunds[0].reason==='Customer changed mind'&&rec.refunds[0].amount===120000&&rec.refunds[0].at>0);
// a later update does not ask again when the details are already there
const before=listCalls; await hook('CASH1',{refunded_money:{amount:120000,currency:'LKR'},tip_money:{amount:0,currency:'LKR'}}); ok('later update of the same sale does not ask Square again',listCalls===before);
// order already has the details: list not used
orderRefunds=[{id:'OR1',reason:'From the order',created_at:'2026-12-11T01:06:00Z',amount_money:{amount:5,currency:'LKR'}}]; const b2=listCalls;
await hook('CASH2',{refunded_money:{amount:5,currency:'LKR'}}); ok('details on the order are used first (list not asked)',(await page('CASH2')).includes('From the order')&&listCalls===b2);
orderRefunds=[];
// list fails: receipt still fine
listMode='fail'; await hook('CASH3',{refunded_money:{amount:100,currency:'LKR'}}); t=await page('CASH3');
ok('if Square cannot list refunds the receipt still works (no reason line)',t.includes('Refunded')&&!t.includes('Customer changed mind'));
// list has nothing for this payment
listMode='none'; await hook('CASH4',{refunded_money:{amount:100,currency:'LKR'}}); ok('nothing found: receipt unchanged',(await page('CASH4')).includes('Refunded'));

// ---- Check a refund page
listMode='match';
let r=await call('/admin/api/refund-peek'); ok('the page needs the admin sign-in',r.status===401);
r=await call('/admin/api/refund-peek?id=CASH1',{headers:H}); t=await r.text();
ok('it opens for the admin and is readable JSON',r.status===200&&JSON.parse(t).id==='CASH1'&&t.includes('\n  '));
const j=JSON.parse(t);
ok('it shows payment, order, Square refund list and what the receipt stored',j.payment.source_type==='CASH'&&j.order.tenders[0].type==='CASH'&&j.order.returns.length===1&&j.squareRefundList.some(x=>x.reason==='Customer changed mind')&&j.storedOnReceipt.refunds.length===1);
ok('it never contains the token',!t.includes(TOK)&&!t.includes('SECRET'));
r=await call('/admin/api/refund-peek',{headers:H}); const j2=await r.json(); ok('without an id it picks a refunded sale',r.status===200&&!!j2.id&&!!j2.storedOnReceipt.refunded);
r=await call('/admin/api/refund-peek?id=bad%20id',{headers:H}); ok('a bad id is refused',r.status===404);
const adm=await (await call('/admin',{headers:H})).text(); ok('Settings has the Check a refund link',adm.includes('/admin/api/refund-peek')&&adm.includes('Check a refund'));
console.log(`${pass} passed, ${fail} failed`); if(fail) process.exit(1);
