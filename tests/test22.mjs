// v1.22.0: Square-style look (font option + preset) and restyled Sales page.
import { env, call, store } from './harness.mjs';
let pass=0,fail=0; const ok=(n,c)=>{ if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)} };
const A={Authorization:'Bearer adm-secret'},AJ={...A,'Content-Type':'application/json','X-Admin':'1'};
await store.put('receipt:Q1',{id:'Q1',at:Date.now(),paidAt:Date.now(),total:1000,currency:'LKR',items:[{name:'Cone',qty:'1'}]});
let t=await (await call('/receipt/Q1')).text(); ok('default look loads no web font',!t.includes('sqmarket')&&!t.includes('googleapis'));
const cfg=(await (await call('/admin/api/state',{headers:A})).json()).config;
cfg.appearance={...cfg.appearance,font:'square',cards:'flat',buttons:'rounded'};
await call('/admin/api/config',{method:'PUT',headers:AJ,body:JSON.stringify(cfg)});
t=await (await call('/receipt/Q1')).text();
ok('Square-style font is saved and used (no Google)',t.includes('"SQ Market"')&&!t.includes('googleapis'));
cfg.appearance.font='nonsense'; await call('/admin/api/config',{method:'PUT',headers:AJ,body:JSON.stringify(cfg)});
t=await (await call('/receipt/Q1')).text(); ok('unknown font falls back to default',!t.includes('sqmarket'));
const adm=await (await call('/admin',{headers:A})).text(); ok('admin has the Square look preset',adm.includes("n:'Square look'")&&adm.includes('Square-style'));
const sp=await (await call('/sales',{headers:A})).text(); ok('sales page uses the new look',sp.includes('/fonts/sqmarket-bold.woff')&&sp.includes('class="th"')&&!sp.includes('googleapis'));
ok('admin has the Square dashboard look (sidebar, black buttons)',adm.includes('Square Dashboard look')&&adm.includes('grid-template-columns:224px'));
ok('public version ships no font files: route answers 404, no crash',(await call('/fonts/sqmarket-regular.woff')).status===404);
ok('admin uses its embedded DM Sans and never loads from Google',adm.includes('"DM Sans"')&&adm.includes('font/woff2;base64')&&!adm.includes('googleapis'));
console.log(`${pass} passed, ${fail} failed`);
