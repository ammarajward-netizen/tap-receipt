import nodeCrypto from 'node:crypto';
import { call, env, store } from './harness.mjs';
const ok=(n,c)=>console.log(c?'PASS':'FAIL',n);
const H={'Content-Type':'application/json','X-Admin':'1'};
const li=await call('/admin/login',{method:'POST',headers:H,body:JSON.stringify({token:'adm-secret'})});
const A={...H,Cookie:li.headers.get('Set-Cookie').split(';')[0]};
const post=(p,b)=>call(p,{method:'POST',headers:A,body:JSON.stringify(b||{})});
const hook=p=>{const b=JSON.stringify({type:'payment.updated',data:{object:{payment:p}}});
  return call('/webhook',{method:'POST',body:b,headers:{'x-square-hmacsha256-signature':nodeCrypto.createHmac('sha256','k').update(env.SQUARE_NOTIFICATION_URL+b).digest('base64')}})};
const cur=()=>new Response('x');
// ---- mock Square ----
env.SQUARE_ACCESS_TOKEN='tok'; const realFetch=globalThis.fetch; const calls=[];
const orders={
 ORD_ADD:{line_items:[{name:'Latte',quantity:'2',gross_sales_money:{amount:1000},total_money:{amount:1080}}],taxes:[{type:'ADDITIVE'}],total_tax_money:{amount:80},total_discount_money:{amount:0}},
 ORD_INC:{line_items:[{name:'Tea',quantity:'1',variation_name:'Regular',gross_sales_money:{amount:500},total_money:{amount:500}}],taxes:[{type:'INCLUSIVE'}],total_tax_money:{amount:45}},
};
globalThis.fetch=async(u,o={})=>{u=String(u);calls.push(u);
  const J=(d,s=200)=>new Response(JSON.stringify(d),{status:s});
  const m=u.match(/\/v2\/orders\/(\w+)/); if(m) return J({order:orders[m[1]]});
  if(u.includes('/v2/merchants/me')) return J({merchant:{id:'M1',business_name:'Amore Cafe'}});
  if(u.includes('/v2/webhooks/subscriptions')) return J({subscriptions:[{notification_url:env.SQUARE_NOTIFICATION_URL,enabled:true,event_types:['payment.updated']}]});
  if(u.includes('/loyalty/programs/main')) return J({program:{status:'ACTIVE',terminology:{other:'points'},reward_tiers:[{points:10,name:'Free coffee'}]}});
  if(u.includes('/loyalty/accounts/search')) return J({loyalty_accounts:[{balance:7}]});
  return realFetch(u,o)};
const pay=(id,order,extra={})=>({id,status:'COMPLETED',order_id:order,receipt_url:'https://sq/r/'+id,location_id:'L1',created_at:'2026-11-01T04:00:00Z',customer_id:'C1',
  total_money:{amount:1180,currency:'GBP'},tip_money:{amount:100,currency:'GBP'},device_details:{device_id:'DEV_0'},source_type:'CARD',card_details:{card:{card_brand:'VISA',last_4:'4242'}},...extra});

// ---- real data from Square ----
await hook(pay('PA','ORD_ADD'));
let pg=await (await call('/receipt/PA')).text();
ok('item line uses pre-tax amount (£10.00), not tax-inclusive', pg.includes('£10.00') && !pg.includes('£10.80'));
ok('additive tax shown as a row', pg.includes('>Tax<') && pg.includes('£0.80'));
ok('tip + total + card shown', pg.includes('£1.00') && pg.includes('£11.80') && pg.includes('Visa ••4242'));
ok('receipt shows payment time (04:00Z), not arrival time', pg.includes('1 Nov 2026'));
await hook(pay('PI','ORD_INC',{total_money:{amount:600,currency:'GBP'}}));
pg=await (await call('/receipt/PI')).text();
ok('inclusive tax NOT added as a charge', !pg.includes('>Tax<') && pg.includes('Includes tax of £0.45'));
// updates must not move the tap pointer/time
const before=await store.get('receipt:PA'); const lat=await store.get('latest:any');
await new Promise(r=>setTimeout(r,15));
await hook(pay('PA','ORD_ADD',{refunded_money:{amount:300,currency:'GBP'}}));
const after=await store.get('receipt:PA');
ok('refund update keeps first-seen time', after.at===before.at);
ok('refund update does not steal the tap pointer', (await store.get('latest:any')).id===lat.id);
ok('refund shown on receipt', (await (await call('/receipt/PA')).text()).includes('Refunded'));
const cfg0=(await (await call('/admin/api/state',{headers:A})).json()).config;
cfg0.sections=cfg0.sections.filter(x=>x!=='loyalty'); await call('/admin/api/config',{method:'PUT',headers:A,body:JSON.stringify(cfg0)});
calls.length=0; await call('/receipt/PA');
ok('loyalty looked up only when section shown', calls.some(u=>u.includes('loyalty/accounts')) === false);
const cfg=(await (await call('/admin/api/state',{headers:A})).json()).config;
cfg.sections=[...cfg.sections,'loyalty']; await call('/admin/api/config',{method:'PUT',headers:A,body:JSON.stringify(cfg)});
pg=await (await call('/receipt/PI')).text();
ok('real Square loyalty balance shown', pg.includes('7 points') && pg.includes('3 more for Free coffee'));

// ---- diagnostics ----
const dg=await (await call('/admin/api/diagnostics',{headers:A})).json();
ok('diagnostics: token ok + webhook registered', dg.token?.ok && dg.token.business==='Amore Cafe' && dg.webhook?.registered && dg.webhook.hasEvent);
ok('diagnostics: records last webhook', dg.lastWebhook?.type==='payment.updated');
ok('diagnostics never leaks secrets', !JSON.stringify(dg).includes('tok"') && !JSON.stringify(dg).includes('adm-secret'));
await call('/webhook',{method:'POST',body:'{}',headers:{'x-square-hmacsha256-signature':'bad'}});
await call('/webhook',{method:'POST',body:'{}',headers:{'x-square-hmacsha256-signature':'bad'}});
const dg2=await (await call('/admin/api/diagnostics',{headers:A})).json();
ok('bad signatures counted but writes throttled', dg2.rejected.n===1);

// ---- test mode ----
ok('test sale refused while test mode off', (await post('/admin/api/test-sale')).status===400);
ok('demo receipt hidden while live', (await (await call('/receipt/demo')).text()).includes('not found'));
await post('/admin/api/testmode',{on:true});
const st=await (await call('/admin/api/state',{headers:A})).json(); ok('test mode on in state', st.config.testMode===true);
const t=await (await post('/admin/api/test-sale',{locationId:'L1'})).json();
ok('test sale created', /^TEST-/.test(t.id));
ok('tap in test mode opens the test sale', (await call('/r/L1')).headers.get('Location')==='/receipt/'+t.id);
let tp=await (await call('/receipt/'+t.id)).text();
ok('test receipt carries a banner + sample data', tp.includes('TEST RECEIPT') && tp.includes('Flat white'));
ok('demo receipt renders in test mode', (await (await call('/receipt/demo')).text()).includes('TEST RECEIPT'));
// 10 minutes later the tap still works in test mode but not in live mode
const realNow=Date.now; Date.now=()=>realNow()+10*60e3;
ok('test mode: old receipt still opens (no 3-min limit)', (await call('/r/L1')).status===302);
Date.now=realNow;
// auto-off after 48h
Date.now=()=>realNow()+49*3600e3;
const exp=await (await call('/admin/api/state',{headers:A})).json();
ok('test mode switches itself off after 48h', exp.config.testMode===false);
ok('after expiry old receipts no longer open on tap', (await call('/r/L1')).status===200);
Date.now=realNow;
// live: test receipts never reach customers
await post('/admin/api/testmode',{on:true}); await post('/admin/api/test-sale',{locationId:'L1'});
await post('/admin/api/testmode',{on:false});
const live=await call('/r/L1'); const lt=await live.text(); ok('live mode: tap never serves a test receipt', live.status===200 && !/TEST-/.test(lt) && !/TEST RECEIPT/.test(lt));
ok('live mode: test receipt page hidden', (await (await call('/receipt/'+t.id)).text()).includes('not found'));
await post('/admin/api/testmode',{on:true});
const cl=await (await post('/admin/api/clear-test')).json(); ok('clear test data removes test receipts only', cl.removed>=2 && !!(await store.get('receipt:PA')));
await post('/admin/api/testmode',{on:false});
// saving settings must not silently flip test mode
await post('/admin/api/testmode',{on:true});
const c2=(await (await call('/admin/api/state',{headers:A})).json()).config; c2.brand.name='Saved Name';
await call('/admin/api/config',{method:'PUT',headers:A,body:JSON.stringify(c2)});
ok('saving settings keeps test mode on', (await (await call('/admin/api/state',{headers:A})).json()).config.testMode===true);
