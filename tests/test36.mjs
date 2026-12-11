// v1.39.0: Square token saved from the admin (encrypted, write-only, tested before it is saved).
import nodeCrypto from 'node:crypto';
import { env, call, store } from './harness.mjs';
let pass=0,fail=0; const ok=(n,c)=>{ if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)} };
const H={Authorization:'Bearer adm-secret','X-Admin':'1','Content-Type':'application/json'};
const GOOD='EAAAGoodTokenForTesting1234567890abcdefXYZ', OLD='EAAAOldSecretTokenFromCloudflare1234567890', BAD='EAAAWrongTokenWrongTokenWrong1234567890';
const J=(d,s=200)=>new Response(JSON.stringify(d),{status:s}); const rf=globalThis.fetch; const used=[]; let subsFor={}; let created=0;
globalThis.fetch=async(u,o={})=>{u=String(u); const auth=(o.headers&&o.headers.Authorization)||''; const tok=auth.replace('Bearer ','');
  if(!/connect\.squareup\.com/.test(u))return rf(u,o); used.push({u:u.replace('https://connect.squareup.com',''),tok});
  if(tok===BAD)return J({errors:[{detail:'This request could not be authorized.'}]},401);
  if(/\/v2\/merchants\/me/.test(u))return J({merchant:{id:'M1',business_name:tok===GOOD?'New Shop':'Old Shop',country:'LK',currency:'LKR'}});
  if(/\/v2\/locations/.test(u))return J({locations:[{id:'L1',name:'Main',status:'ACTIVE'}]});
  if(/\/v2\/webhooks\/subscriptions$/.test(u)&&(o.method||'GET')==='GET')return J({subscriptions:subsFor[tok]||[]});
  if(/\/v2\/webhooks\/subscriptions$/.test(u)&&o.method==='POST'){created++;return J({subscription:{id:'S1',signature_key:'newkey-'+created}})}
  if(/\/v2\/orders\//.test(u))return J({order:{line_items:[{name:'Tea',quantity:'1',gross_sales_money:{amount:500}}]}});
  return J({});};
const post=(p,b,h=H)=>call(p,{method:'POST',headers:h,body:JSON.stringify(b)});
const hook=async id=>{const b=JSON.stringify({type:'payment.updated',data:{object:{payment:{id,status:'COMPLETED',receipt_url:'https://sq/r',order_id:'O'+id,created_at:new Date().toISOString(),location_id:'L1',device_details:{device_id:'D1'},total_money:{amount:500,currency:'LKR'}}}}});
  return call('/webhook',{method:'POST',body:b,headers:{'x-square-hmacsha256-signature':nodeCrypto.createHmac('sha256','k').update(env.SQUARE_NOTIFICATION_URL+b).digest('base64')}})};
const diag=async()=>(await call('/admin/api/diagnostics',{headers:H})).json();

env.SQUARE_ACCESS_TOKEN=OLD;
let r=await post('/admin/api/square-token',{token:GOOD},{'Content-Type':'application/json'}); ok('anonymous cannot set a token',r.status===401);
r=await post('/admin/api/square-token',{token:GOOD},{Authorization:'Bearer adm-secret'}); ok('a request without the admin header is refused',r.status===400);
let d=await diag(); ok('starts with the Cloudflare secret in use',d.tokenSource==='secret'&&d.tokenSet===true);

r=await (await post('/admin/api/square-token',{token:'short'})).json(); ok('something that is not a token is refused',r.ok===false&&/does not look like/.test(r.error));
r=await (await post('/admin/api/square-token',{token:'has spaces in it and is long enough 123456'})).json(); ok('text with spaces is refused',r.ok===false);
r=await (await post('/admin/api/square-token',{token:BAD})).json();
ok('a token Square rejects is refused and nothing changes',r.ok===false&&/Nothing was changed/.test(r.error)&&!(await store.get('meta:apptoken'))&&(await diag()).tokenSource==='secret');

subsFor[GOOD]=[]; r=await (await post('/admin/api/square-token',{token:'  '+GOOD+'  '})).json();
ok('a working token is saved (spaces trimmed) and the shop name shown',r.ok===true&&r.business==='New Shop');
ok('it warns when the Square app has no webhook for this shop yet',r.webhookFound===false);
const saved=await store.get('meta:apptoken'); ok('what is stored is scrambled, not the token',!!saved&&!JSON.stringify(saved).includes(GOOD)&&!JSON.stringify(saved).includes('GoodToken'));
d=await diag(); ok('diagnostics say the saved token is in use',d.tokenSource==='admin'&&d.tokenSavedAt>0&&d.tokenUnreadable===false);
const all=JSON.stringify(d)+JSON.stringify(await (await call('/admin/api/state',{headers:H})).json())+JSON.stringify(r);
ok('no admin answer ever contains the token',!all.includes(GOOD)&&!all.includes('GoodToken')&&!all.includes(OLD));
used.length=0; await hook('P1');
ok('sales now use the saved token (not the old secret)',used.some(x=>x.u.startsWith('/v2/orders/')&&x.tok===GOOD)&&!used.some(x=>x.tok===OLD));

// webhook button uses the saved token (it only runs when no signature-key secret is set)
delete env.SQUARE_WEBHOOK_SIGNATURE_KEY;
used.length=0; r=await (await post('/admin/api/webhook/create',{})).json();
ok('"Create the webhook" works with the saved token',r.ok===true&&used.some(x=>x.u.includes('webhooks')&&x.tok===GOOD)&&!used.some(x=>x.tok===OLD));
subsFor[GOOD]=[{id:'S1',notification_url:env.SQUARE_NOTIFICATION_URL,enabled:true,event_types:['payment.updated']}];
r=await (await post('/admin/api/square-token',{token:GOOD})).json(); ok('webhookFound is true when the app already has this address',r.ok&&r.webhookFound===true);

env.SQUARE_WEBHOOK_SIGNATURE_KEY='k'; await store.del('meta:sigkey');
// remove: back to the secret
r=await (await post('/admin/api/square-token/remove',{})).json(); ok('removing the saved token falls back to the secret',r.ok&&r.source==='secret'&&!(await store.get('meta:apptoken')));
used.length=0; await hook('P2'); ok('sales use the secret again',used.some(x=>x.u.startsWith('/v2/orders/')&&x.tok===OLD));

// changing the admin password makes the saved token unreadable: ignored safely
await post('/admin/api/square-token',{token:GOOD}); env.ADMIN_TOKEN='adm-secret-2';
const H2={...H,Authorization:'Bearer adm-secret-2'};
d=await (await call('/admin/api/diagnostics',{headers:H2})).json();
ok('after the admin password changes the saved token is ignored, secret used, and the page is told',d.tokenUnreadable===true&&d.tokenSource==='secret'&&d.tokenSet===true);
used.length=0; await hook('P3'); ok('sales keep working (secret) with an unreadable saved token',used.some(x=>x.u.startsWith('/v2/orders/')&&x.tok===OLD));
r=await (await call('/admin/api/square-token',{method:'POST',headers:H2,body:JSON.stringify({token:GOOD})})).json(); ok('pasting it again fixes it',r.ok&&(await (await call('/admin/api/diagnostics',{headers:H2})).json()).tokenSource==='admin');

// no secret and no saved token
env.ADMIN_TOKEN='adm-secret'; await store.del('meta:apptoken'); delete env.SQUARE_ACCESS_TOKEN;
d=await diag(); ok('with neither, setup says no token',d.tokenSource==='none'&&d.tokenSet===false&&d.canAutoWebhook===false);
r=await (await post('/admin/api/webhook/create',{})).json(); ok('the webhook button explains what to do first',r.ok===false&&/Save your Square token/.test(r.error));
// the admin page has the card
const page=await (await call('/admin',{headers:H})).text(); ok('admin page has the Square token card',/function tokenCard\(\)/.test(page)&&/type="password"/.test(page));
console.log(`${pass} passed, ${fail} failed`); if(fail) process.exit(1);
