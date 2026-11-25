// v1.21.0: return policy, custom text and socials pulled from Square (switches, default off).
import { env, call, store } from './harness.mjs';
let pass=0,fail=0; const ok=(n,c)=>{ if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)} };
const A={Authorization:'Bearer adm-secret'},AJ={...A,'Content-Type':'application/json','X-Admin':'1'};
const J=d=>new Response(JSON.stringify(d)); const rf=globalThis.fetch;
globalThis.fetch=async(u,o={})=>{u=String(u);
  if(/\/v2\/locations/.test(u)){globalThis.__ver=o.headers['Square-Version'];return J({locations:[{id:'L1',name:'Main',status:'ACTIVE',business_name:'Shop',return_policy:'No returns on melted <b>ice</b>.',custom_receipt_text:'See you soon!',instagram_username:'shop_lk',facebook_url:'https://facebook.com/shoplk',twitter_username:'shop_x'},{id:'L2',name:'Other',status:'ACTIVE'}]})}
  if(/\/v2\/merchants/.test(u))return J({merchant:[{id:'M1',business_name:'Shop',country:'LK',currency:'LKR'}]});
  return rf(u,o)};
env.SQUARE_ACCESS_TOKEN='tok';
await store.put('receipt:A1',{id:'A1',at:Date.now(),paidAt:Date.now(),total:1000,currency:'LKR',items:[{name:'Cone',qty:'1'}],locationId:'L1'});
await store.put('receipt:A2',{id:'A2',at:Date.now(),paidAt:Date.now(),total:1000,currency:'LKR',items:[{name:'Cone',qty:'1'}],locationId:'L2'});
const page=async id=>(await call('/receipt/'+id)).text();
// stale cache from an older version (no version marker, no policy fields) must not hide the new fields
await store.put('cache:branches',{at:Date.now(),m:{M1:{}},names:{L1:'Main'},acct:{L1:'M1'},locs:[{id:'L1',name:'Main'}]});
let t=await page('A1'); ok('off by default: nothing extra shown',!t.includes('No returns')&&!t.includes('See you soon'));
const st=await (await call('/admin/api/state',{headers:A})).json(); const cfg=st.config;
ok('defaults are off',cfg.fromSquare&&!cfg.fromSquare.social&&!cfg.fromSquare.policy&&!cfg.fromSquare.text);
if(!cfg.sections.includes('social'))cfg.sections.push('social'); cfg.social=[{name:'Manual',url:'https://manual.example'}];
cfg.fromSquare={social:true,policy:true,text:true};
await call('/admin/api/config',{method:'PUT',headers:AJ,body:JSON.stringify(cfg)});
t=await page('A1');
ok('asks Square for the newer API version',globalThis.__ver==='2026-08-19');
ok('return policy shown (escaped)',t.includes('Return policy')&&t.includes('No returns on melted &lt;b&gt;ice&lt;/b&gt;.')&&!t.includes('<b>ice'));
ok('custom text shown',t.includes('See you soon!'));
ok('socials come from Square',t.includes('instagram.com/shop_lk')&&t.includes('facebook.com/shoplk')&&t.includes('x.com/shop_x')&&!t.includes('manual.example'));
t=await page('A2'); ok('branch with nothing in Square: no extra text, manual socials kept',!t.includes('Return policy')&&t.includes('manual.example'));
cfg.fromSquare={social:false,policy:true,text:false}; await call('/admin/api/config',{method:'PUT',headers:AJ,body:JSON.stringify(cfg)});
t=await page('A1'); ok('switches work one by one',t.includes('Return policy')&&!t.includes('See you soon')&&t.includes('manual.example'));
// placement: the policy sits right under the receipt card, before the buttons
t=await page('A1'); const pi=t.indexOf('Return policy</b>'), bi=t.indexOf('class="btns"');
ok('policy is directly under the receipt, above the buttons',pi>0&&(bi<0||pi<bi));
console.log(`${pass} passed, ${fail} failed`);
