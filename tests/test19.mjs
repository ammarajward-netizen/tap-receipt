// v1.19.0: signing up from a receipt puts that sale under the person.
import nodeCrypto from 'node:crypto';
import { env, call, store } from './harness.mjs';
let pass=0,fail=0; const ok=(n,c)=>{ if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)} };
const A={Authorization:'Bearer adm-secret'},AJ={...A,'Content-Type':'application/json','X-Admin':'1'};
const J=d=>new Response(JSON.stringify(d)); const rf=globalThis.fetch; let created=0, existing=null;
globalThis.fetch=async(u,o={})=>{u=String(u);
  if(u.endsWith('/v2/customers/search'))return J({customers:existing?[existing]:[]});
  if(u.endsWith('/v2/customers')&&o.method==='POST'){created++;return J({customer:{id:'NEWC'}})}
  if(/\/v2\/orders\//.test(u))return J({order:{line_items:[{name:'Cone',quantity:'1',gross_sales_money:{amount:50000}}]}});
  return rf(u,o)};
env.SQUARE_ACCESS_TOKEN='tok';
const hook=(id,extra={})=>{const b=JSON.stringify({type:'payment.updated',data:{object:{payment:{id,status:'COMPLETED',receipt_url:'https://sq/r',order_id:'O'+id,created_at:new Date().toISOString(),location_id:'L1',device_details:{device_id:'D1'},total_money:{amount:50000,currency:'LKR'},...extra}}}});
  return call('/webhook',{method:'POST',body:b,headers:{'x-square-hmacsha256-signature':nodeCrypto.createHmac('sha256','k').update(env.SQUARE_NOTIFICATION_URL+b).digest('base64')}})};
const signup=(id,name,email,phone)=>call('/signup',{method:'POST',body:JSON.stringify({id,name,email,phone,consent:true})});
const state=async()=>(await call('/admin/api/state',{headers:A})).json();
const sales=async()=>(await call('/admin/api/sales',{headers:A})).json();
const cfg=(await state()).config; cfg.signup.toSquare=true; cfg.loyalty={...cfg.loyalty,auto:true}; if(!cfg.sections.includes('loyalty'))cfg.sections.push('loyalty');
await call('/admin/api/config',{method:'PUT',headers:AJ,body:JSON.stringify(cfg)});
await hook('S1'); await hook('S2');
await signup('S1','Kamal Silva','k@x.co','0771112222');
let s=(await sales()).sales.find(x=>x.id==='S1');
ok('sale now shows the name and phone',s.name==='Kamal Silva'&&s.phone==='0771112222');
ok('person added to Square once',created===1);
let st=await state(); ok('first stamp given for that sale',st.loyalty.length===1&&st.loyalty[0].stamps===1&&st.loyalty[0].name==='Kamal Silva');
await hook('S1'); st=await state(); ok('a later update of the same sale adds no stamp and keeps the name',st.loyalty[0].stamps===1&&(await sales()).sales.find(x=>x.id==='S1').name==='Kamal Silva');
await signup('S1','Kamal Silva','k@x.co','0771112222'); st=await state(); ok('signing up twice from one sale gives one stamp',st.loyalty[0].stamps===1);
ok('signup list has no customer id leaked',!JSON.stringify(st.signups).includes('NEWC'));
// existing Square customer: no new customer, stamp still goes to them
existing={id:'OLDC'}; await signup('S2','Ruwan','r@x.co','');
st=await state(); ok('existing customer not created again',created===1);
ok('stamp goes to the existing customer',st.loyalty.some(m=>m.stamps===1&&m.name==='Ruwan'));
// program off: name saved, no stamp
cfg.loyalty.auto=false; await call('/admin/api/config',{method:'PUT',headers:AJ,body:JSON.stringify(cfg)});
await hook('S3'); existing=null; await signup('S3','Nuwan','n@x.co','0713334444');
st=await state(); ok('program off: name on sale but no new member',(await sales()).sales.find(x=>x.id==='S3').name==='Nuwan'&&st.loyalty.length===2);
console.log(`${pass} passed, ${fail} failed`);
