// v1.26.1: preview = real receipt (policy/text/socials from Square), PDF tab, policy in PDF.
import { env, call, store } from './harness.mjs';
let pass=0,fail=0; const ok=(n,c)=>{ if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)} };
const A={Authorization:'Bearer adm-secret'},AJ={...A,'Content-Type':'application/json','X-Admin':'1'};
const J=d=>new Response(JSON.stringify(d)); const rf=globalThis.fetch;
globalThis.fetch=async(u,o={})=>{u=String(u);
  if(/\/v2\/locations/.test(u))return J({locations:[{id:'L1',name:'Main',status:'ACTIVE',business_name:'Shop',return_policy:'Exchange within 7 days.',custom_receipt_text:'See you soon!',social_media:{instagram_username:'shop_lk'}}]});
  if(/\/v2\/merchants/.test(u))return J({merchant:[{id:'M1',business_name:'Shop',country:'LK',currency:'LKR'}]});
  return rf(u,o)};
env.SQUARE_ACCESS_TOKEN='tok';
await store.put('receipt:P1',{id:'P1',number:'1',at:Date.now(),paidAt:Date.now(),total:100000,currency:'LKR',items:[{name:'Cone',qty:'1',total:100000}],locationId:'L1'});
const cfg=(await (await call('/admin/api/state',{headers:A})).json()).config;
cfg.fromSquare={social:true,policy:true,text:true}; if(!cfg.sections.includes('social'))cfg.sections.push('social');
await call('/admin/api/config',{method:'PUT',headers:AJ,body:JSON.stringify(cfg)});
const prev=async b=>(await (await call('/admin/api/preview',{method:'POST',headers:AJ,body:JSON.stringify({config:cfg,...b})})).json()).html;
let h=await prev({});
ok('preview shows Square policy + text',h.includes('Exchange within 7 days.')&&h.includes('See you soon!'));
const real=await (await call('/receipt/P1')).text();
ok('real receipt shows them too',real.includes('Exchange within 7 days.'));
ok('pdf block has the policy (real receipt)',/id="pdfdoc"[\s\S]*Exchange within 7 days\.[\s\S]*See you soon!/.test(real));
h=await prev({pdf:true});
ok('pdf preview shows the page on screen',h.includes('#pdfdoc{display:block!important;width:794px')&&/id="pdfdoc"[\s\S]*Exchange within 7 days\./.test(h));
h=await prev({locationId:'L1'}); ok('preview with branch picked',h.includes('Exchange within 7 days.'));
console.log(pass+' passed, '+fail+' failed');
{ await call('/admin/api/testmode',{method:'POST',headers:AJ,body:JSON.stringify({on:true})});
  await store.put('receipt:TEST-X',{id:'TEST-X',test:true,at:Date.now(),currency:'LKR',number:'TEST',items:[{name:'Cone',qty:'1',total:100}],total:100});
  const t=await (await call('/receipt/TEST-X')).text(); ok('test receipt (no branch) shows Square policy',t.includes('Exchange within 7 days.'));
  const d=await (await call('/receipt/demo')).text(); ok('demo receipt shows Square policy',d.includes('Exchange within 7 days.')); }
console.log(pass+' passed, '+fail+' failed');
