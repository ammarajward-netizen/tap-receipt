// v1.20.0: private Sales link (no password) + home-screen icon.
import { env, call, store } from './harness.mjs';
let pass=0,fail=0; const ok=(n,c)=>{ if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)} };
const A={Authorization:'Bearer adm-secret'};
await store.put('receipt:Z1',{id:'Z1',at:Date.now(),paidAt:Date.now(),total:90000,currency:'LKR',items:[{name:'Cone',qty:'1'}]});
const st=await (await call('/admin/api/state',{headers:A})).json(); const link=st.salesLink;
ok('admin gets a private link',/^\/s\/[0-9a-f]{32}$/.test(link));
let r=await call(link); let t=await r.text();
ok('link opens the page with no sign-in',r.status===200&&t.includes('whatsapp://send')&&t.includes('apple-touch-icon'));
ok('shop name in the page title',!t.includes('{{SHOP}}')&&/<title>.+ Sales<\/title>/.test(t));
r=await (await call(link+'/list')).json(); ok('list works through the link',r.sales.some(s=>s.id==='Z1'));
r=await call(link+'/sent',{method:'POST',body:JSON.stringify({id:'Z1'})}); ok('sent marker works through the link',(await r.json()).ok===true);
r=await call('/s/'+'0'.repeat(32)); ok('wrong key gives not found',r.status===404);
r=await call('/s/'+'0'.repeat(32)+'/list'); ok('wrong key cannot read the list',r.status===404);
r=await call('/sales'); ok('plain /sales still asks for sign-in',!(await r.text()).includes('wa.me'));
r=await call('/sales-icon.png'); const b=new Uint8Array(await r.arrayBuffer());
ok('icon is a PNG without sign-in',r.status===200&&r.headers.get('content-type')==='image/png'&&b[1]===0x50&&b[2]===0x4e);
console.log(`${pass} passed, ${fail} failed`);
