import { call, sale, env } from './harness.mjs';
const ok=(n,c)=>console.log(c?'PASS':'FAIL',n);
const H={'Content-Type':'application/json','X-Admin':'1'};
const li=await call('/admin/login',{method:'POST',headers:H,body:JSON.stringify({token:'adm-secret'})});
const A={...H,Cookie:li.headers.get('Set-Cookie').split(';')[0]};
// no token configured
ok('square import explains missing token', (await call('/admin/api/square',{headers:A})).status===400);
// mock Square
env.SQUARE_ACCESS_TOKEN='tok';
const realFetch=globalThis.fetch; let seenAuth='';
globalThis.fetch=async(u,o)=>{ if(String(u).includes('/v2/locations')){seenAuth=o.headers.Authorization;
  return new Response(JSON.stringify({locations:[{id:'LOC_A',name:'Springfield 07',business_name:'Acme Cafe',status:'ACTIVE',timezone:'America/New_York',currency:'LKR',
   address:{address_line_1:'12 Elm Rd',locality:'Springfield',postal_code:'00700'},phone_number:'+94 11 234 5678',website_url:'https://acme.example',logo_url:'https://acme.example/logo.png',
   instagram_username:'acme.example',twitter_username:'bad name!',facebook_url:'javascript:alert(1)'}]}),{status:200})} return realFetch(u,o)};
const sq=await (await call('/admin/api/square',{headers:A})).json(); const q=sq.locations[0];
ok('square token sent as bearer', seenAuth==='Bearer tok');
ok('square fields mapped', q.businessName==='Acme Cafe' && q.address==='12 Elm Rd, Springfield, 00700' && q.timezone==='America/New_York' && q.phone.startsWith('+94'));
ok('social handles built safely', q.instagram==='https://instagram.com/acme.example' && q.twitter==='' && q.facebook==='');
ok('square import requires login', (await call('/admin/api/square')).status===401);
globalThis.fetch=async()=>new Response(JSON.stringify({errors:[{detail:'This request could not be authorized.'}]}),{status:401});
const bad=await call('/admin/api/square',{headers:A}); ok('square error surfaced', bad.status===502 && (await bad.json()).error.includes('authorized'));
globalThis.fetch=realFetch;
// save imported data + layering + tz
await sale('P1','LOC_A',6500,'DEV_1');
const cfg=(await (await call('/admin/api/state',{headers:A})).json()).config;
cfg.brand.name='Acme Cafe'; cfg.brand.tagline='Default tagline';
cfg.locations={LOC_A:{label:'Springfield 07',tag:'springfield',brand:{name:'Acme Springfield',address:'12 Elm Rd, Springfield',phone:'+94 11 234 5678',timezone:'America/New_York',website:'https://acme.example'}},
  DEV_1:{label:'Register 1',tag:'reg1',brand:{tagline:'Counter 1'}}, BAD:{label:'x',brand:{timezone:'Not/AZone'}}};
const saved=(await (await call('/admin/api/config',{method:'PUT',headers:A,body:JSON.stringify(cfg)})).json()).config;
ok('invalid timezone dropped', saved.locations.BAD.brand.timezone==='');
const page=await (await call('/receipt/P1')).text();
ok('register inherits location name', page.includes('Acme Springfield'));
ok('register overrides tagline', page.includes('Counter 1') && !page.includes('Default tagline'));
ok('address + phone on receipt', page.includes('12 Elm Rd, Springfield') && page.includes('+94 11 234 5678') && page.includes('acme.example'));
const fmt=()=>new Date().toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'America/New_York'});
ok('receipt time uses location timezone', page.includes(fmt()) || page.includes(fmt()));
const utc=new Date().toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'UTC'});
ok('not shown in UTC', !page.includes(utc));
ok('register tag works', (await call('/r/reg1')).headers.get('Location')==='/receipt/P1');
const st=await (await call('/admin/api/state',{headers:A})).json();
ok('state exposes device ids', st.receipts[0].deviceId==='DEV_1');
