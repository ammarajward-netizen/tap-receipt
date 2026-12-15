// v1.26.0: PDF layouts and sales light/dark switch.
import { env, call, store } from './harness.mjs';
import { writeFileSync, readFileSync } from 'node:fs';
let pass=0,fail=0; const ok=(n,c)=>{ if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)} };
const A={Authorization:'Bearer adm-secret'},AJ={...A,'Content-Type':'application/json','X-Admin':'1'};
await store.put('receipt:P1',{id:'P1',number:'4821',at:Date.now(),paidAt:Date.now(),total:890000,tax:0,currency:'LKR',card:'Visa 4242',items:[{name:'Vanilla cone',qty:'2',total:140000},{name:'Brownie sundae',qty:'1',total:290000},{name:'Family tub',qty:'1',total:460000}],locationId:'L1'});
const st=await (await call('/admin/api/state',{headers:A})).json(); const cfg=st.config;
ok('default pdf style is clean',cfg.appearance.pdfStyle==='square');
cfg.brand={...cfg.brand,name:'Your Shop',address:'Main Street, Springfield',phone:'+94 77 123 4567',website:'https://yourshop.example',accent:'#2f6fdb'};
for(const k of ['square','slip','brand']){
  cfg.appearance.pdfStyle=k; await call('/admin/api/config',{method:'PUT',headers:AJ,body:JSON.stringify(cfg)});
  const t=await (await call('/receipt/P1')).text();
  ok(k+': pdf block present',t.includes('id="pdfdoc" class="pd-'+k+'"')&&t.includes('8,900')&&t.includes('Main Street, Springfield'));
  ok(k+': print hides the rest',t.includes('main>*:not(#pdfdoc){display:none!important}'));
  writeFileSync('/tmp/pdf_'+k+'.html',t);
}
cfg.appearance.pdfStyle='bogus'; await call('/admin/api/config',{method:'PUT',headers:AJ,body:JSON.stringify(cfg)});
ok('bad style falls back',(await (await call('/admin/api/state',{headers:A})).json()).config.appearance.pdfStyle==='square');
const s=readFileSync(new URL('./src/sales.html',import.meta.url),'utf8');
ok('sales has theme switch',s.includes('function theme()')&&s.includes('[data-theme=light]')&&s.includes(':root[data-theme=dark]'));
console.log(pass+' passed, '+fail+' failed');
