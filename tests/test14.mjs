// v1.15.0: several Square accounts, "Connect to Square" (OAuth), per-account rules.
import nodeCrypto from 'node:crypto';
import { env, call, store, worker } from './harness.mjs';
let pass=0,fail=0; const ok=(n,c)=>{ if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)} };
const A={headers:{Authorization:'Bearer adm-secret'}}, AJ={headers:{Authorization:'Bearer adm-secret','X-Admin':'1','Content-Type':'application/json'}};
env.SQUARE_NOTIFICATION_URL='https://x.dev/webhook';
const calls=[]; const rf=globalThis.fetch;
const J=(d,s=200)=>new Response(JSON.stringify(d),{status:s});
globalThis.fetch=async(u,o={})=>{u=String(u);const auth=(o.headers||{}).Authorization||'';calls.push({u,auth,body:o.body});
  if(u.endsWith('/oauth2/token')){const b=JSON.parse(o.body);
    if(b.grant_type==='authorization_code')return J({access_token:'tokB',refresh_token:'refB',expires_at:'2099-01-01T00:00:00Z',merchant_id:'MERCH_B'});
    if(b.grant_type==='refresh_token')return J({access_token:'tokB2',expires_at:'2099-02-01T00:00:00Z',merchant_id:'MERCH_B'})}
  if(u.endsWith('/oauth2/revoke'))return J({success:true});
  if(u.includes('/v2/merchants/me')){const a=auth.replace('Bearer ','');return a==='tokA'?J({merchant:{id:'MERCH_A',business_name:'Acme One',country:'LK',currency:'LKR'}}):a.startsWith('tokB')?J({merchant:{id:'MERCH_B',business_name:'Acme Two',country:'LK',currency:'LKR'}}):J({errors:[{detail:'bad token'}]},401)}
  if(u.includes('/v2/locations')){const a=auth.replace('Bearer ','');return a==='tokA'?J({locations:[{id:'LA1',name:'Springfield',status:'ACTIVE'},{id:'LA2',name:'Shelbyville',status:'ACTIVE'}]}):a.startsWith('tokB')?J({locations:[{id:'LB1',name:'Elm',status:'ACTIVE'}]}):J({errors:[{detail:'bad token'}]},401)}
  if(u.includes('/v2/orders/'))return J({order:{line_items:[{name:'Cone',quantity:'1',gross_sales_money:{amount:500}}]}});
  return rf(u,o)};
const hook=(mid,pay)=>{const b=JSON.stringify({merchant_id:mid,type:'payment.updated',data:{object:{payment:{status:'COMPLETED',receipt_url:'https://sq/r',created_at:new Date().toISOString(),device_details:{device_id:'D_'+pay.id},application_details:{square_product:'SQUARE_POS'},total_money:{amount:900,currency:'LKR'},...pay}}}});
  return call('/webhook',{method:'POST',body:b,headers:{'x-square-hmacsha256-signature':nodeCrypto.createHmac('sha256','k').update(env.SQUARE_NOTIFICATION_URL+b).digest('base64')}})};

// --- not configured yet
let r=await call('/admin/square/connect',A); ok('connect needs the app secrets first',(await r.text()).includes('SQUARE_APP_ID'));
ok('connect requires login',(await call('/admin/square/connect')).status===401);
let st=await (await call('/admin/api/state',A)).json(); ok('no accounts, oauth not ready',st.accounts.length===0&&st.oauth.ready===false&&st.oauth.redirectUri==='https://x.dev/oauth/square/callback');
ok('square import explains no account',(await call('/admin/api/square',A)).status===400);

// --- connect button
env.SQUARE_APP_ID='APP1'; env.SQUARE_APP_SECRET='shh-secret';
r=await call('/admin/square/connect',A); const loc=r.headers.get('Location')||'';
ok('connect redirects to Square',r.status===302&&loc.startsWith('https://connect.squareup.com/oauth2/authorize?client_id=APP1'));
ok('scopes + session=false + redirect uri',loc.includes('scope=MERCHANT_PROFILE_READ+PAYMENTS_READ+ORDERS_READ+LOYALTY_READ')&&loc.includes('session=false')&&loc.includes(encodeURIComponent('https://x.dev/oauth/square/callback')));
const state=new URL(loc).searchParams.get('state'); ok('state is a uuid',/^[0-9a-f-]{36}$/.test(state));
ok('app secret never in the Square link',!loc.includes('shh-secret'));

// --- callback
ok('callback without a valid state is refused',(await (await call('/oauth/square/callback?code=c&state=00000000-0000-0000-0000-000000000000')).text()).includes('expired'));
ok('callback works without the admin cookie (state is the proof)',(await call('/oauth/square/callback?error=access_denied&state='+state)).status===200);
ok('state is single use',(await (await call('/oauth/square/callback?code=c&state='+state)).text()).includes('expired'));
r=await call('/admin/square/connect',A); const st2=new URL(r.headers.get('Location')).searchParams.get('state');
const cb=await call('/oauth/square/callback?code=CODE1&state='+st2); const cbt=await cb.text();
ok('callback connects the account',cb.status===200&&cbt.includes('connected'));
const tokCall=calls.find(c=>c.u.endsWith('/oauth2/token')&&JSON.parse(c.body).code==='CODE1');
ok('code exchanged with app id + secret + redirect',tokCall&&JSON.parse(tokCall.body).client_secret==='shh-secret'&&JSON.parse(tokCall.body).redirect_uri==='https://x.dev/oauth/square/callback');
ok('callback page escapes text',!cbt.includes('<script>alert'));

// --- second account via secret token (first account), both listed
env.SQUARE_ACCESS_TOKEN='tokA';
st=await (await call('/admin/api/state',A)).json();
ok('two accounts listed',st.accounts.length===2&&st.accounts.map(a=>a.id).sort().join()==='MERCH_A,MERCH_B');
const ab=st.accounts.find(a=>a.id==='MERCH_B'),aa=st.accounts.find(a=>a.id==='MERCH_A');
ok('details from Square',ab.businessName==='Acme Two'&&ab.currency==='LKR'&&ab.source==='oauth'&&aa.source==='secret');
ok('branches grouped under their account',aa.locations.length===2&&ab.locations[0].name==='Elm');
ok('branch names include both accounts',st.branches.LA2==='Shelbyville'&&st.branches.LB1==='Elm');
ok('tokens and secrets never reach the admin page',!JSON.stringify(st).match(/tokA|tokB|refB|shh-secret/));
const sqr=await (await call('/admin/api/square',A)).json();
ok('import lists branches of both accounts with account id',sqr.locations.length===3&&sqr.locations.find(l=>l.id==='LB1').accountId==='MERCH_B'&&sqr.locations.find(l=>l.id==='LA1').accountId==='MERCH_A');

// --- webhook picks the right account's token
calls.length=0;
r=await hook('MERCH_B',{id:'PB1',location_id:'LB1',order_id:'ORD1'}); ok('webhook from account B accepted',r.status===200);
ok('order for B fetched with B token',calls.some(c=>c.u.includes('/v2/orders/ORD1')&&c.auth==='Bearer tokB'));
calls.length=0; await hook('MERCH_A',{id:'PA1',location_id:'LA1',order_id:'ORD2'});
ok('order for A fetched with A token (secret)',calls.some(c=>c.u.includes('/v2/orders/ORD2')&&c.auth==='Bearer tokA'));
const rb=await store.get('receipt:PB1'); ok('receipt remembers its account',rb&&rb.merchantId==='MERCH_B'&&rb.items[0].name==='Cone');
st=await (await call('/admin/api/state',A)).json();
ok('sales counted per account',st.accounts.find(a=>a.id==='MERCH_B').sales===1&&st.accounts.find(a=>a.id==='MERCH_A').sales===1);
ok('last notification time per account',!!st.accounts.find(a=>a.id==='MERCH_B').lastWebhookAt);
r=await call('/webhook',{method:'POST',body:'{"merchant_id":"MERCH_B"}',headers:{'x-square-hmacsha256-signature':'bad'}}); ok('bad signature still refused',r.status===403);
ok('tap works for a branch of account B',(await call('/r/LB1')).status===302);

// --- rules per account
const cfg=(await (await call('/admin/api/state',A)).json()).config;
cfg.accounts={MERCH_B:{name:'Elm shop',ignoreOnline:'inherit',paused:true},MERCH_A:{name:'  Main ',ignoreOnline:'weird',paused:false},'bad id!':{name:'x'}};
let put=await (await call('/admin/api/config',{method:'PUT',...AJ,body:JSON.stringify(cfg)})).json();
ok('rules saved + cleaned',put.config.accounts.MERCH_B.paused===true&&put.config.accounts.MERCH_A.ignoreOnline==='inherit'&&put.config.accounts.MERCH_A.name==='Main'&&!put.config.accounts['bad id!']);
await hook('MERCH_B',{id:'PB2',location_id:'LB1'}); ok('paused account stores no receipt',!(await store.get('receipt:PB2')));
await hook('MERCH_A',{id:'PA2',location_id:'LA1'}); ok('other account still works',!!(await store.get('receipt:PA2')));
cfg.accounts.MERCH_B.paused=false; cfg.accounts.MERCH_B.ignoreOnline='no'; cfg.ignoreOnline=true;
await call('/admin/api/config',{method:'PUT',...AJ,body:JSON.stringify(cfg)});
await hook('MERCH_B',{id:'PB3',location_id:'LB1',device_details:undefined,application_details:{square_product:'ONLINE_STORE'}});
ok('account rule "include web orders" overrides main setting',!!(await store.get('receipt:PB3')));
await hook('MERCH_A',{id:'PA3',location_id:'LA1',device_details:undefined,application_details:{square_product:'ONLINE_STORE'}});
ok('account following main setting still ignores web orders',!(await store.get('receipt:PA3')));

// --- token renewal
await store.put('acct:MERCH_B',{...(await store.get('acct:MERCH_B')),expiresAt:new Date(Date.now()+2*864e5).toISOString()});
calls.length=0; await hook('MERCH_B',{id:'PB4',location_id:'LB1',order_id:'ORD4'});
ok('token close to expiry is renewed first',calls.some(c=>c.u.endsWith('/oauth2/token')&&JSON.parse(c.body).grant_type==='refresh_token'));
ok('new token used and saved',calls.some(c=>c.u.includes('/v2/orders/ORD4')&&c.auth==='Bearer tokB2')&&(await store.get('acct:MERCH_B')).accessToken==='tokB2');
// --- failed renewal is surfaced, not fatal
const bakFetch=globalThis.fetch; const f2=globalThis.fetch;
globalThis.fetch=async(u,o={})=>String(u).endsWith('/oauth2/token')?J({errors:[{detail:'revoked'}]},401):f2(u,o);
await store.put('acct:MERCH_B',{...(await store.get('acct:MERCH_B')),expiresAt:new Date(Date.now()+864e5).toISOString()});
await call('/admin/api/account/refresh',{method:'POST',...AJ,body:'{}'});
await hook('MERCH_B',{id:'PB5',location_id:'LB1'}); ok('sale still stored when renewal fails',!!(await store.get('receipt:PB5')));
ok('renewal problem is recorded',/Could not renew/.test((await store.get('acct:MERCH_B')).error));
globalThis.fetch=bakFetch;

// --- disconnect
ok('disconnect needs the admin header',(await call('/admin/api/account/disconnect',{method:'POST',headers:{Authorization:'Bearer adm-secret'},body:'{"id":"MERCH_B"}'})).status===400);
calls.length=0; r=await call('/admin/api/account/disconnect',{method:'POST',...AJ,body:JSON.stringify({id:'MERCH_B'})}); ok('disconnect ok',r.status===200);
ok('token revoked at Square with the app secret',calls.some(c=>c.u.endsWith('/oauth2/revoke')&&c.auth==='Client shh-secret'));
ok('account removed',!(await store.get('acct:MERCH_B')));
st=await (await call('/admin/api/state',A)).json(); ok('only one account left',st.accounts.length===1&&st.accounts[0].id==='MERCH_A');
ok('unknown account id refused',(await call('/admin/api/account/disconnect',{method:'POST',...AJ,body:'{"id":"nope"}'})).status===404);
// --- diagnostics
const dg=await (await call('/admin/api/diagnostics',A)).json(); ok('diagnostics lists accounts',dg.accounts.length===1&&dg.accounts[0].ok&&dg.tokenSet&&dg.oauthReady);
console.log(`${pass} passed, ${fail} failed`);
