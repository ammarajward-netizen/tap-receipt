import nodeCrypto from 'node:crypto';
import { call, env, store } from './harness.mjs';
const ok=(n,c)=>console.log(c?'PASS':'FAIL',n);
const H={'Content-Type':'application/json','X-Admin':'1'};
const li=await call('/admin/login',{method:'POST',headers:H,body:JSON.stringify({token:'adm-secret'})});
const A={...H,Cookie:li.headers.get('Set-Cookie').split(';')[0]};
const put=c=>call('/admin/api/config',{method:'PUT',headers:A,body:JSON.stringify(c)});
const state=async()=>(await call('/admin/api/state',{headers:A})).json();
const hook=(id,dev='REG1',loc='L1')=>{const b=JSON.stringify({type:'payment.updated',data:{object:{payment:{id,status:'COMPLETED',receipt_url:'https://sq/r',location_id:loc,device_details:{device_id:dev},application_details:{square_product:'SQUARE_POS'},total_money:{amount:5000,currency:'LKR'}}}}});
  return call('/webhook',{method:'POST',body:b,headers:{'x-square-hmacsha256-signature':nodeCrypto.createHmac('sha256','k').update(env.SQUARE_NOTIFICATION_URL+b).digest('base64')}})};
let cfg=(await state()).config;

// ---- QR route
const qr=await call('/admin/qr?u='+encodeURIComponent('https://x.dev/r/springfield'),{headers:A}); const svg=await qr.text();
ok('QR route returns an SVG for tap links', qr.status===200 && /^image\/svg/.test(qr.headers.get('Content-Type')) && svg.startsWith('<svg'));
ok('QR needs login', (await call('/admin/qr?u='+encodeURIComponent('https://x.dev/r/a'))).status===401);
ok('QR refuses other sites / other paths', (await call('/admin/qr?u='+encodeURIComponent('https://evil.com/r/a'),{headers:A})).status===400 && (await call('/admin/qr?u='+encodeURIComponent('https://x.dev/admin'),{headers:A})).status===400);

// ---- wording + language
cfg.labels={total:'මුළු එකතුව',saveToPhotos:'ඡායාරූප ලෙස සුරකින්න',lang:'si',feedbackThanks:'ස්තූතියි </script><b>'};
cfg.locations={L1:{label:'Main',tag:'main',labels:{total:'Total (Main)'},sections:['receipt','review'],brand:{}}};
const r=await put(cfg); ok('settings save', r.status===200);
await hook('W1'); let pg=await (await call('/receipt/W1')).text();
ok('location wording overrides default wording', pg.includes('Total (Main)'));
ok('location sections override page sections', !pg.includes('Save to photos') && !pg.includes('ඡායාරූප') && pg.includes('id="stars"'));
ok('language set on page', pg.includes('<html lang="si"'));
ok('label text cannot break out of the script', !/<\/script><b>/.test(pg));
await hook('W2','REG7','LX'); pg=await (await call('/receipt/W2')).text();
ok('other location uses default sections + Sinhala wording', pg.includes('මුළු එකතුව') && pg.includes('ඡායාරූප ලෙස සුරකින්න'));
const bad=await put({...cfg,labels:{lang:'not a language!!',total:'x'.repeat(500)}}); const bs=(await bad.json()).config;
ok('bad language code and long text are cleaned', !bs.labels.lang && bs.labels.total.length<=160);
await put(cfg);

// ---- retention
const now=Date.now(), real=Date.now;
await store.put('receipt:OLD1',{id:'OLD1',at:now-100*864e5,total:1,currency:'LKR',deviceId:'REGX',items:[]});
await store.put('receipt:NEW1',{id:'NEW1',at:now-1*864e5,total:1,currency:'LKR',deviceId:'REGX',items:[]});
await store.put('ev:OLD1:views',1); await store.put('claim:OLD1',{at:now-100*864e5,nonce:'n'});
await store.put('feedback:1',{at:new Date(now-100*864e5).toISOString(),stars:1,text:'old'}); await store.put('feedback:2',{at:new Date().toISOString(),stars:5,text:'new'});
await store.put('signup:1',{at:new Date(now-400*864e5).toISOString(),email:'old@x.co'});
await store.maint(true);
ok('receipts older than retention (90d default) are deleted', !(await store.get('receipt:OLD1')) && !!(await store.get('receipt:NEW1')));
ok('their helper records go too', !(await store.get('ev:OLD1:views')) && !(await store.get('claim:OLD1')));
ok('old private feedback deleted, recent kept', !(await store.get('feedback:1')) && !!(await store.get('feedback:2')));
ok('email signups are never auto-deleted', !!(await store.get('signup:1')));
cfg.retentionDays=0; await put(cfg); await store.put('receipt:OLD2',{id:'OLD2',at:now-500*864e5,total:1,currency:'LKR',deviceId:'REGX',items:[]}); await store.maint(true);
ok('"Forever" keeps old receipts', !!(await store.get('receipt:OLD2')));
cfg.retentionDays=30; const sv=await (await put(cfg)).json(); ok('retention saved as 30', sv.config.retentionDays===30);
await store.maint(true); ok('30-day setting removes older receipts', !(await store.get('receipt:OLD2')));

// ---- no-sales alert
const sent=[]; const rf=globalThis.fetch; globalThis.fetch=async(u,o)=>{ if(String(u).startsWith('https://ntfy.sh/')){sent.push({u,o});return new Response('ok')} return rf(u,o) };
cfg.retentionDays=0; cfg.alerts={noSalesHours:1,notifyUrl:'https://ntfy.sh/acme-test'}; await put(cfg);
await store.maint(true); ok('no alert while sales are recent', sent.length===0 && !(await state()).alert.stale);
Date.now=()=>real()+3*3600e3; await store.maint(true);
const st=await state();
ok('banner flag after quiet period', st.alert.stale===true && st.alert.hours===1);
ok('phone alert sent once', sent.length===1 && /no sales/i.test(sent[0].o.body));
await store.maint(true); ok('not repeated for the same quiet spell', sent.length===1);
cfg.alerts.notifyUrl='http://insecure.example'; ok('alert link must be https', (await (await put(cfg)).json()).config.alerts.notifyUrl==='');
Date.now=real; globalThis.fetch=rf;

// ---- webhook rejected banner
await call('/webhook',{method:'POST',body:'{}',headers:{'x-square-hmacsha256-signature':'bad'}});
await new Promise(r=>setTimeout(r,5)); await store.put('meta:lastWebhook',{at:Date.now()-60000});
ok('rejected-webhook banner flag', !!(await state()).alert.rejected);

// ---- backup round trip
const before=(await state()).config; const back=JSON.parse(JSON.stringify({config:before}));
await put({brand:{name:'Changed'}}); const again=await (await put(back.config)).json();
ok('restoring a downloaded backup brings settings back', again.config.labels.total==='මුළු එකතුව' && again.config.locations.L1.tag==='main' && again.config.brand.name===before.brand.name);
