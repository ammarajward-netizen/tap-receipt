// v1.37.0: Square country for phone numbers, spam guards, noindex, receipt edge cases, sales/sent guard, lazy image tool.
import { env, call, store } from './harness.mjs';
import { readFileSync } from 'node:fs';
let pass=0,fail=0; const ok=(n,c)=>{ if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)} };
const A={Authorization:'Bearer adm-secret'};
const J=d=>new Response(JSON.stringify(d)); const rf=globalThis.fetch;
globalThis.fetch=async(u,o={})=>{u=String(u);
  if(u.includes('/v2/merchants/me'))return J({merchant:{id:'M1',business_name:'Shop',country:'GB',currency:'GBP'}});
  if(u.includes('/v2/locations'))return J({locations:[{id:'L1',name:'Main',status:'ACTIVE'}]});
  return rf(u,o)};
env.SQUARE_ACCESS_TOKEN='tok';
// phone country follows Square when the setting is empty
await store.put('receipt:S1',{id:'S1',at:Date.now(),paidAt:Date.now(),total:1000,currency:'GBP',items:[]});
let r=await (await call('/admin/api/sales',{headers:A})).json();
ok('empty country follows Square (GB -> 44)',r.wa.country==='44');
const st=await (await call('/admin/api/state',{headers:A})).json();
ok('state tells the admin the automatic country code',st.waAuto==='44');
const cfg=st.config; cfg.whatsapp={...cfg.whatsapp,country:'94'};
await call('/admin/api/config',{method:'PUT',headers:{...A,'X-Admin':'1','Content-Type':'application/json'},body:JSON.stringify(cfg)});
r=await (await call('/admin/api/sales',{headers:A})).json();
ok('a typed country code still wins',r.wa.country==='94');
// import reads the currency from Square
await store.del('meta:currency'); await call('/admin/api/square',{headers:A});
ok('Square import saves the shop currency',(await store.get('meta:currency'))==='GBP');
// sales page: no fixed country or length
const sp=readFileSync(new URL('./src/sales.html',import.meta.url),'utf8');
ok('sales page has no hard-coded 94 or LKR',!/\|\|'94'/.test(sp)&&!/'LKR'/.test(sp)&&!/\+94/.test(sp.replace(/\/\/.*$/gm,'')));
// sent marker needs the header
r=await call('/admin/api/sales/sent',{method:'POST',headers:{...A,'Content-Type':'application/json'},body:JSON.stringify({id:'S1'})});
ok('sent marker without X-Admin refused',r.status===400);
r=await call('/admin/api/sales/sent',{method:'POST',headers:{...A,'X-Admin':'1','Content-Type':'application/json'},body:JSON.stringify({id:'S1'})});
ok('sent marker with X-Admin works',r.status===200);
// noindex + robots
r=await call('/robots.txt'); ok('robots.txt disallows all',/Disallow: \//.test(await r.text()));
await store.put('receipt:Q1',{id:'Q1',at:Date.now(),paidAt:Date.now(),total:1000,tax:150,taxInclAmt:50,currency:'GBP',items:[{name:'Tea',total:1000}]});
r=await call('/receipt/Q1'); const t=await r.text();
ok('receipt pages are noindex',/noindex/.test(r.headers.get('X-Robots-Tag')||''));
ok('missing quantity shows 1, not undefined',!/undefined/.test(t)&&/1 × Tea/.test(t));
ok('mixed tax: added tax row and an "includes" note',/Includes tax of/.test(t)&&/1\.00/.test(t)&&/0\.50/.test(t));
ok('image tool is not loaded with the page',!/<script src="https:\/\/cdnjs/.test(t)&&/loadH2C/.test(t));
// spam guards
const sg=b=>call('/signup',{method:'POST',headers:{'CF-Connecting-IP':'9.9.9.9'},body:JSON.stringify({consent:true,...b})});
const n0=(await store.list('signup')).length;
await sg({id:'Q1',email:'a@x.co'}); await sg({id:'Q1',email:'a@x.co'});
ok('same person twice on one receipt: one row',(await store.list('signup')).length===n0+1);
for(let i=0;i<14;i++) await sg({id:'Q'+i+'z',email:'p'+i+'@x.co'});
ok('one visitor cannot add more than 10 signups an hour',(await store.list('signup')).length<=n0+10);
const fb=b=>call('/feedback',{method:'POST',headers:{'CF-Connecting-IP':'8.8.8.8'},body:JSON.stringify(b)});
await fb({id:'Q1',stars:99,text:'x'}); await fb({id:'Q1',stars:2,text:'again'});
const f=await store.list('feedback');
ok('one feedback per receipt, stars limited to 5',f.length===1&&f[0][1].stars===5);
console.log(pass+' passed, '+fail+' failed');
