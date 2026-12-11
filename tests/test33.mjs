// v1.38.0: html2canvas served from the shop itself, no outside script, licence and public-copy files in place.
import nodeCrypto from 'node:crypto';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { call, store } from './harness.mjs';
let pass=0,fail=0; const ok=(n,c)=>{ if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)} };
const r=await call('/vendor/html2canvas.min.js'); const b=Buffer.from(await r.arrayBuffer());
ok('library is served without a password',r.status===200&&/javascript/.test(r.headers.get('content-type')));
ok('library is the exact html2canvas 1.4.1 file',nodeCrypto.createHash('sha256').update(b).digest('hex')==='e87e550794322e574a1fda0c1549a3c70dae5a93d9113417a429016838eab8cb');
ok('library has a long cache time',/max-age=\d{6,}/.test(r.headers.get('cache-control')||''));
await store.put('receipt:Z1',{id:'Z1',at:Date.now(),paidAt:Date.now(),total:500,currency:'LKR',items:[{name:'Tea',qty:'1',total:500}]});
const page=await (await call('/receipt/Z1')).text();
ok('receipt page loads the library from its own address only',/\/vendor\/html2canvas\.min\.js/.test(page)&&!/cdnjs|unpkg|jsdelivr/.test(page));
const idx=readdirSync('./src').filter(f=>f.endsWith('.mjs')).map(f=>readFileSync('./src/'+f,'utf8')).join('\n'); ok('no outside script host anywhere in the Worker',!/https:\/\/(cdnjs|unpkg|cdn\.jsdelivr)/.test(idx));
ok('settings icon is a gear (no sun rays) on the Sales page',!/M12 3v3M12 18v3/.test(readFileSync('./src/sales.html','utf8')));
const admin=await (await call('/admin',{headers:{Authorization:'Bearer adm-secret'}})).text(); ok('settings icon is a gear in the admin',!/M12 2v3M12 19v3/.test(admin));
console.log(`\n${pass} passed, ${fail} failed`); if(fail)process.exit(1);
