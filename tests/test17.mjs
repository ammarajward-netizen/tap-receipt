// v1.17.0: own loyalty program. A sale with a Square customer attached earns a stamp, with no tap needed.
import nodeCrypto from 'node:crypto';
import { env, call, store } from './harness.mjs';
let pass=0,fail=0; const ok=(n,c)=>{ if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)} };
const A={Authorization:'Bearer adm-secret'}, AJ={...A,'X-Admin':'1','Content-Type':'application/json'};
const J=(d,s=200)=>new Response(JSON.stringify(d),{status:s}); const rf=globalThis.fetch;
const customers={CUST1:{given_name:'Nimal',family_name:'Perera',phone_number:'+94771234567',email_address:'nimal@x.co'},CUST2:{given_name:'Kamal',phone_number:'+94770000000'}};
let totals={}, custCalls=0;
globalThis.fetch=async(u,o={})=>{u=String(u);
  const m=u.match(/\/v2\/orders\/(\w+)/); if(m)return J({order:{line_items:[{name:'Cone',quantity:'1',gross_sales_money:{amount:50000}}],total_money:{amount:totals[m[1]]??50000},tenders:[]}});
  const c=!u.endsWith('/search')&&u.match(/\/v2\/customers\/(\w+)$/); if(c){custCalls++;return customers[c[1]]?J({customer:customers[c[1]]}):J({errors:[{detail:'nope'}]},404)}
  if(u.endsWith('/v2/customers/search')){const f=JSON.parse(o.body).query.filter;const hit=Object.entries(customers).find(([,x])=>(f.email_address&&x.email_address===f.email_address.exact)||(f.phone_number&&x.phone_number===f.phone_number.exact));return J({customers:hit?[{id:hit[0],...hit[1]}]:[]})}
  if(u.includes('/v2/merchants/me'))return J({merchant:{id:'M1',business_name:'Amore',country:'LK',currency:'LKR'}});
  if(u.includes('/v2/locations'))return J({locations:[{id:'L1',name:'Colombo'}]});
  return rf(u,o)};
env.SQUARE_ACCESS_TOKEN='tok';
const hook=(id,order,cust,extra={})=>{const b=JSON.stringify({merchant_id:'M1',type:'payment.updated',data:{object:{payment:{id,status:'COMPLETED',receipt_url:'https://sq/r',order_id:order,customer_id:cust,created_at:new Date().toISOString(),location_id:'L1',device_details:{device_id:'D'+id},application_details:{square_product:'SQUARE_POS'},total_money:{amount:50000,currency:'LKR'},...extra}}}});
  return call('/webhook',{method:'POST',body:b,headers:{'x-square-hmacsha256-signature':nodeCrypto.createHmac('sha256','k').update(env.SQUARE_NOTIFICATION_URL+b).digest('base64')}})};
const state=async()=>(await call('/admin/api/state',{headers:A})).json();
const setL=async o=>{const c=(await state()).config;c.loyalty={...c.loyalty,...o};if(!c.sections.includes('loyalty'))c.sections.push('loyalty');await call('/admin/api/config',{method:'PUT',headers:AJ,body:JSON.stringify(c)})};
const page=async id=>(await call('/receipt/'+id)).text();

let st=await state(); ok('defaults: own program off, no minimum',st.config.loyalty.auto===false&&st.config.loyalty.minAmount===0&&st.loyalty.length===0);
// off: nothing is recorded
await hook('P0','O0','CUST1'); ok('program off: no stamp',(await state()).loyalty.length===0);

custCalls=0; await setL({auto:true,stamps:3,reward:'Free cone',title:'Stamp card',minAmount:0});
await hook('P1','O1','CUST1'); st=await state();
ok('a sale with a customer earns a stamp, without any tap',st.loyalty.length===1&&st.loyalty[0].stamps===1);
ok('name, phone and email filled from Square',st.loyalty[0].name==='Nimal Perera'&&st.loyalty[0].phone==='+94771234567'&&st.loyalty[0].email==='nimal@x.co');
await hook('P1','O1','CUST1'); await hook('P1','O1','CUST1'); ok('the same payment updated again adds no stamp',(await state()).loyalty[0].stamps===1);
ok('customer details fetched only once',custCalls===1);
await hook('P1b','O1','CUST1'); ok('second part of the same order (split bill) adds no stamp',(await state()).loyalty[0].stamps===1);
await hook('P2','O2','CUST1'); await hook('P3','O3','CUST2'); st=await state();
ok('next order adds a stamp; another customer is separate',st.loyalty.find(x=>x.name==='Nimal Perera').stamps===2&&st.loyalty.find(x=>x.name==='Kamal').stamps===1);
await hook('P4','O4',undefined); ok('a sale with no customer adds nothing',(await state()).loyalty.length===2);

// receipt page
let p=await page('P1'); ok('receipt shows real stamps for the attached customer',p.includes('Stamp card')&&p.includes('2 / 3')&&p.includes('1 more to your reward.'));
ok('receipt never shows name, phone or email',!/Nimal|Perera|771234567|nimal@x\.co/.test(p));
p=await page('P4'); ok('sale without a customer shows how to join',p.includes('Give your phone number at the till'));
await hook('P5','O5','CUST1'); p=await page('P5'); ok('3 of 3 shows reward ready',p.includes('3 / 3')&&p.includes('Reward ready'));
// minimum amount
await setL({minAmount:1000}); totals.O6=50000; await hook('P6','O6','CUST2'); ok('sale under the minimum earns nothing (Rs 1000 vs Rs 500)',(await state()).loyalty.find(x=>x.name==='Kamal').stamps===1);
totals.O7=150000; await hook('P7','O7','CUST2'); ok('sale over the minimum earns a stamp',(await state()).loyalty.find(x=>x.name==='Kamal').stamps===2);
await setL({minAmount:0});

// admin actions
st=await state(); const nimal=st.loyalty.find(x=>x.name==='Nimal Perera'), kamal=st.loyalty.find(x=>x.name==='Kamal');
const act=(key,action)=>call('/admin/api/loyalty',{method:'POST',headers:AJ,body:JSON.stringify({key,action})});
ok('redeem refused when not enough stamps',(await act(kamal.key,'redeem')).status===400);
ok('redeem takes the stamps and counts the reward',(await act(nimal.key,'redeem')).status===200&&(await state()).loyalty.find(x=>x.name==='Nimal Perera').stamps===0&&(await state()).loyalty.find(x=>x.name==='Nimal Perera').redeemed===1);
await act(kamal.key,'add'); ok('+1 by hand',(await state()).loyalty.find(x=>x.name==='Kamal').stamps===3);
await act(kamal.key,'remove'); await act(kamal.key,'remove'); await act(kamal.key,'remove'); await act(kamal.key,'remove'); ok('-1 never goes below zero',(await state()).loyalty.find(x=>x.name==='Kamal').stamps===0);
ok('bad key refused',(await act('config','add')).status===400&&(await act('lc:x:y','add')).status===404);
ok('actions need the admin header',(await call('/admin/api/loyalty',{method:'POST',headers:A,body:JSON.stringify({key:kamal.key,action:'add'})})).status===400);

// find + add by hand
let r=await call('/admin/api/loyalty/find',{method:'POST',headers:AJ,body:JSON.stringify({q:'077 000 0000'})}); let f=await r.json();
ok('find by phone (Sri Lanka format) in Square',f.found.length===1&&f.found[0].id==='CUST2');
f=await (await call('/admin/api/loyalty/find',{method:'POST',headers:AJ,body:JSON.stringify({q:'NIMAL@x.co'})})).json(); ok('find by email, case ignored',f.found.length===1&&f.found[0].id==='CUST1');
ok('short text is refused',(await call('/admin/api/loyalty/find',{method:'POST',headers:AJ,body:JSON.stringify({q:'ni'})})).status===400);
f=await (await call('/admin/api/loyalty/find',{method:'POST',headers:AJ,body:JSON.stringify({q:'0771111111'})})).json(); ok('no match gives an empty list',f.found.length===0);
customers.CUST3={given_name:'Sara',phone_number:'+94775555555'};
f=await (await call('/admin/api/loyalty/find',{method:'POST',headers:AJ,body:JSON.stringify({q:'0775555555'})})).json();
await call('/admin/api/loyalty/member',{method:'POST',headers:AJ,body:JSON.stringify(f.found[0])}); const sara=(await state()).loyalty.find(x=>x.name==='Sara');
ok('hand-added member starts at 0 and keeps the Square merchant',sara&&sara.stamps===0&&sara.key==='lc:M1:CUST3');
await hook('P8','O8','CUST3'); ok('a later sale adds to the hand-added member (same key)',(await state()).loyalty.find(x=>x.name==='Sara').stamps===1);
ok('bad customer id refused',(await call('/admin/api/loyalty/member',{method:'POST',headers:AJ,body:JSON.stringify({id:'bad id!'})})).status===400);
await act(sara.key,'delete'); ok('member can be removed',!(await state()).loyalty.some(x=>x.name==='Sara'));

// demo preview + switch off again keeps data
await setL({auto:false,enabled:true}); p=await page('P1'); ok('program off again: back to the fixed card, no real numbers',p.includes('0 / 3')&&!p.includes('Reward ready'));
ok('stamps are kept when the program is switched off',(await state()).loyalty.length>=2);
console.log(`${pass} passed, ${fail} failed`);
