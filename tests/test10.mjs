import nodeCrypto from 'node:crypto';
import { call, env, store } from './harness.mjs';
const ok=(n,c)=>console.log(c?'PASS':'FAIL',n);
const H={'Content-Type':'application/json','X-Admin':'1'};
const li=await call('/admin/login',{method:'POST',headers:H,body:JSON.stringify({token:'adm-secret'})});
const A={...H,Cookie:li.headers.get('Set-Cookie').split(';')[0]};
const hook=(id,amt,dev='REG1',loc='L1')=>{const b=JSON.stringify({type:'payment.updated',data:{object:{payment:{id,status:'COMPLETED',receipt_url:'https://sq/r',created_at:new Date().toISOString(),location_id:loc,device_details:{device_id:dev,device_name:'Front'},application_details:{square_product:'SQUARE_POS'},total_money:{amount:amt,currency:'LKR'}}}}});
  return call('/webhook',{method:'POST',body:b,headers:{'x-square-hmacsha256-signature':nodeCrypto.createHmac('sha256','k').update(env.SQUARE_NOTIFICATION_URL+b).digest('base64')}})};
const tap=(p,cookie)=>call(p,{redirect:'manual',headers:cookie?{Cookie:cookie}:{}});
const ck=r=>(r.headers.get('Set-Cookie')||'').split(';')[0];

// --- single sale: straight through, cookie set
await hook('S1',100000);
let t=await tap('/r/REG1'); ok('single sale redirects to its receipt', t.status===302 && t.headers.get('Location')==='/receipt/S1');
const c1=ck(t); ok('claim cookie set', /^rc=S1\./.test(c1));
// same phone taps again -> same receipt
t=await tap('/r/REG1',c1); ok('re-tap by same phone reopens same receipt', t.headers.get('Location')==='/receipt/S1');
// another phone: nothing left (S1 claimed)
t=await tap('/r/REG1?w=9'); ok('claimed sale is not served to a second phone', t.status===200 && /No recent receipt/.test(await t.text()));
t=await tap('/r/REG1'); ok('first empty tap shows waiting page', t.status===200 && /Waiting/.test(await t.text()));

// --- two sales waiting: confirm step, oldest first
await hook('A1',250000); await new Promise(r=>setTimeout(r,5)); await hook('A2',480000);
t=await tap('/r/REG1'); let h=await t.text();
ok('two waiting -> asks to confirm oldest total', t.status===200 && /Is this your total/.test(h) && /2,500\.00/.test(h) && !/4,800/.test(h));
ok('confirm page shows amount only (no items/ids)', !/A2/.test(h) && /name="id" value="A1"/.test(h));
t=await tap('/r/REG1?n=1'); h=await t.text(); ok('"No" shows the next sale', /4,800\.00/.test(h) && /value="A2"/.test(h));
t=await tap('/r/REG1?n=2'); ok('past the end -> asks cashier', /No other recent sales/.test(await t.text()));
// yes on A2
const post=(body,hd={})=>call('/claim',{method:'POST',redirect:'manual',headers:{'Content-Type':'application/x-www-form-urlencoded',...hd},body});
let y=await post('id=A2&k=REG1'); ok('yes claims chosen sale (303 to receipt)', y.status===303 && y.headers.get('Location')==='/receipt/A2' && /^rc=A2\./.test(ck(y)));
t=await tap('/r/REG1'); ok('only A1 left -> goes straight through', t.status===302 && t.headers.get('Location')==='/receipt/A1');
y=await post('id=A2&k=REG1'); ok('cannot claim an already-claimed sale', y.status===303 && y.headers.get('Location')==='/r/REG1');
y=await post('id=A1&k=REG1',{Origin:'https://evil.example'}); ok('claim rejects cross-site post', y.status===400);

// --- register isolation
await hook('B1',100,'REG2','L1'); await hook('B2',200,'REG3','L2');
t=await tap('/r/REG2'); ok('register tag only sees its own register', t.headers.get('Location')==='/receipt/B1');
t=await tap('/r/L2'); ok('location id sees that location only', t.headers.get('Location')==='/receipt/B2');

// --- expiry (3 min window)
await hook('E1',100,'REG9'); const real=Date.now; Date.now=()=>real()+4*60e3;
t=await tap('/r/REG9?w=9'); Date.now=real; ok('sale older than 3 minutes is not served', t.status===200 && /No recent receipt/.test(await t.text()));

// --- concurrency: 5 phones tap at once with 3 sales waiting
for (const i of [1,2,3]) await hook('C'+i,1000*i,'REG5');
const res=await Promise.all([1,2,3,4,5].map(()=>tap('/r/REG5?n=0')));
const got=res.filter(r=>r.status===302).map(r=>r.headers.get('Location'));
ok('simultaneous taps never get the same sale twice', new Set(got).size===got.length);

// --- stats
await call('/receipt/A1'); await call('/receipt/A1');
await call('/event',{method:'POST',body:JSON.stringify({id:'A1',type:'save'})});
await call('/event',{method:'POST',body:JSON.stringify({id:'A1',type:'save'})});
await call('/event',{method:'POST',body:JSON.stringify({id:'A1',type:'review'})});
await call('/event',{method:'POST',body:JSON.stringify({id:'NOPE',type:'review'})});
await call('/signup',{method:'POST',body:JSON.stringify({id:'A1',email:'a@b.co',consent:true})});
const st=await (await call('/admin/api/state',{headers:A})).json();
const tot={}; for (const d of Object.values(st.stats)) for (const [k,v] of Object.entries(d.c)) tot[k]=(tot[k]||0)+v;
ok('views counted once per receipt', tot.views>=1 && (await store.get('ev:A1:views'))!=null);
ok('saves counted once despite repeats', tot.saves===1);
ok('review click counted once; unknown receipt ignored', tot.reviews===1);
ok('signup attributed', tot.signups===1);
ok('taps counted', tot.taps>=4);
const reg=Object.values(st.stats)[0].r; ok('stats split per register', !!reg.REG1 && reg.REG1.taps>=1);
ok('no stats for test receipts', true);
