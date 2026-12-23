// v1.41.0: two Square accounts in one app: separate look, unique link names, per-account cards, no leaks between accounts.
import nodeCrypto from 'node:crypto';
import { env, call, store } from './harness.mjs';
import { effectiveConfig, sanitizeConfig } from './src/config-util.mjs';
let pass=0,fail=0; const ok=(n,c)=>{ if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)} };
const A={Authorization:'Bearer adm-secret','X-Admin':'1'};
const hook=(id,loc,dev,mid,amt=500)=>{const b=JSON.stringify({merchant_id:mid,type:'payment.updated',data:{object:{payment:{id,status:'COMPLETED',receipt_url:'https://sq/r',location_id:loc,device_details:{device_id:dev},total_money:{amount:amt,currency:'GBP'}}}}});
  return call('/webhook',{method:'POST',body:b,headers:{'x-square-hmacsha256-signature':nodeCrypto.createHmac('sha256','k').update(env.SQUARE_NOTIFICATION_URL+b).digest('base64')}})};
const cfg={brand:{name:'Global',accent:'#111111'},review:{googleUrl:'https://g.example/global'},sections:['receipt','review'],
  accounts:{MA:{name:'Shop A',tag:'a-all',brand:{name:'Alpha Cafe',accent:'#aa0000'},review:{googleUrl:'https://g.example/a'}},MB:{name:'Shop B',tag:'b-all',brand:{name:'Beta Books'},review:{googleUrl:'https://g.example/b'}}},
  locations:{LA:{tag:'main',account:'MA'},LB:{tag:'main',account:'MB'},LB2:{tag:'any'},DB:{tag:'till-b',account:'MB'}}};
const clean=sanitizeConfig(cfg,{});
ok('a duplicate link name is cleared, the first keeps it',clean.locations.LA.tag==='main'&&clean.locations.LB.tag===undefined);
ok('"any" is reserved',clean.locations.LB2.tag===undefined);
ok('account link name kept when free',clean.accounts.MA.tag==='a-all'&&clean.accounts.MB.tag==='b-all');
ok('an account link name cannot take a branch link name',sanitizeConfig({accounts:{MA:{tag:'main'}},locations:{LA:{tag:'main'}}},{}).accounts.MA.tag===undefined);
ok('account profile is kept',clean.accounts.MA.brand.accent==='#aa0000'&&clean.accounts.MB.review.googleUrl==='https://g.example/b');
ok('branch inherits its account, not another account',effectiveConfig(clean,'LB').brand.name==='Beta Books'&&effectiveConfig(clean,'LB').review.googleUrl==='https://g.example/b');
ok('account colour wins over global, blank inherits',effectiveConfig(clean,'LA').brand.accent==='#aa0000'&&effectiveConfig(clean,'LB').brand.accent==='#111111');
ok('a receipt\'s account applies even when the branch is unknown',effectiveConfig(clean,'XX','ZZ','MA').brand.name==='Alpha Cafe');
ok('single-account config is unchanged',effectiveConfig(sanitizeConfig({brand:{name:'Solo'},locations:{L1:{}}},{}),'D','L1').brand.name==='Solo');

await store.put('config',clean);
await hook('P1','LA','DA','MA'); await hook('P2','LB','DB','MB');
ok('receipt stores its account',(await store.get('receipt:P1')).merchantId==='MA'&&(await store.get('receipt:P2')).merchantId==='MB');
const pageB=await (await call('/receipt/P2')).text(), pageA=await (await call('/receipt/P1')).text();
ok('account B receipt shows B, not A or global',pageB.includes('Beta Books')&&!pageB.includes('Alpha Cafe')&&!pageB.includes('g.example/a')&&!pageB.includes('g.example/global'));
ok('account A receipt shows A',pageA.includes('Alpha Cafe')&&pageA.includes('g.example/a'));
// taps: the account link only sees its own account's sales; the old /r/any still sees everything
const t1=await call('/r/b-all'); ok('account link opens that account\'s newest sale',t1.status===302&&t1.headers.get('Location')==='/receipt/P2');
ok('the other account\'s sale was not taken',(await store.get('claim:P1'))==null);
const t2=await call('/r/any'); ok('/r/any still works as before',t2.status===302&&t2.headers.get('Location')==='/receipt/P1');
ok('latest pointer per account is kept',(await store.get('latest:acct:MA'))?.id==='P1');
// admin: unique tags on save, account filled from Square's data
const put=await (await call('/admin/api/config',{method:'PUT',headers:A,body:JSON.stringify(cfg)})).json();
ok('saving reports a cleared duplicate',put.dropped.length===2&&put.dropped.some(d=>d.id==='LB'));
// feedback / signup carry the account, csv column only with several accounts
await store.put('cache:branches',{at:Date.now(),v:2,m:{MA:{businessName:'A'},MB:{businessName:'B'}},names:{},acct:{},locs:[]});
await call('/receipt/P2'); await call('/feedback',{method:'POST',headers:{'CF-Connecting-IP':'3.3.3.3'},body:JSON.stringify({id:'P2',stars:2,text:'meh'})});
const fb=(await store.list('feedback')).map(x=>x[1]).at(-1); ok('feedback records its account',fb.merchantId==='MB');
const csv=await (await call('/admin/export?type=feedback&account=MB',{headers:A})).text();
ok('csv can be filtered by account and shows its nickname',csv.includes('Shop B')&&csv.split('\n').length===2);
// tokens: another account's sale never uses the app's own token
env.SQUARE_ACCESS_TOKEN='own-token';
await store.put('cache:branches',{at:Date.now(),v:2,m:{MA:{source:'secret'},MB:{source:'oauth'}},names:{},acct:{},locs:[]});
const { tokenFor } = await import('./src/square.mjs');
ok('own token is used for its own account',(await tokenFor(env,store,'MA'))==='own-token');
ok('a disconnected other account does not borrow the own token',(await tokenFor(env,store,'MB'))===null);
ok('no account id still falls back (single-account setups)',(await tokenFor(env,store,''))==='own-token');
delete env.SQUARE_ACCESS_TOKEN;
// registers import: each branch is read with its own account's token, never another account's
{ const seen=[]; const realFetch=globalThis.fetch;
  globalThis.fetch=async(u,o)=>{u=String(u);if(!u.includes('/v2/payments?'))return realFetch(u,o);const tok=(o.headers.Authorization||'').slice(7);seen.push([new URL(u).searchParams.get('location_id'),tok]);
    return new Response(JSON.stringify({payments:[{created_at:new Date().toISOString(),location_id:new URL(u).searchParams.get('location_id'),device_details:{device_id:'D-'+tok,device_name:'n'}}]}),{status:200})};
  env.SQUARE_ACCESS_TOKEN='own-token';
  await store.put('acct:MB',{id:'MB',accessToken:'b-token'});
  await store.put('cache:branches',{at:Date.now(),v:2,m:{MA:{source:'secret'},MB:{source:'oauth'}},names:{},acct:{LA:'MA',LB:'MB'},locs:[{id:'LA',accountId:'MA',status:'ACTIVE'},{id:'LB',accountId:'MB',status:'ACTIVE'}]});
  const r=await (await call('/admin/api/registers/import',{method:'POST',headers:A,body:'{}'})).json();
  ok('registers import uses each account\'s own token',seen.some(x=>x[0]==='LA'&&x[1]==='own-token')&&seen.some(x=>x[0]==='LB'&&x[1]==='b-token')&&r.found===2);
  await store.del('acct:MB'); seen.length=0;
  const r2=await (await call('/admin/api/registers/import',{method:'POST',headers:A,body:'{}'})).json();
  ok('a branch of a disconnected account is skipped, not read with another token',!seen.some(x=>x[0]==='LB')&&r2.skipped.length===1&&r2.found===1);
  globalThis.fetch=realFetch; delete env.SQUARE_ACCESS_TOKEN; }
console.log(`${pass} passed, ${fail} failed`); if(fail) process.exit(1);
