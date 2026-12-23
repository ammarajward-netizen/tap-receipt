// v1.40.0: full backup and restore (moving to another Cloudflare account).
import { env, call, store, sale } from './harness.mjs';
let pass=0,fail=0; const ok=(n,c)=>{ if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)} };
const A={Authorization:'Bearer adm-secret','X-Admin':'1'};
await sale('B1','LB',700); await store.put('lc:m:c1',{cid:'c1',stamps:3}); await store.put('signup:1:a',{email:'a@b.c'});
await store.put('acct:M1',{accessToken:'SECRET'}); await store.put('meta:apptoken',{ct:'x'}); await store.put('meta:sigkey','SIGSECRET'); await store.put('auth:fails:1.1.1.1',{n:1});
ok('backup needs admin',(await call('/admin/api/backup')).status===401);
const txt=await (await call('/admin/api/backup',{headers:A})).text(), b=JSON.parse(txt);
ok('backup holds receipt, loyalty member and signup',!!b.data['receipt:B1']&&b.data['lc:m:c1'].stamps===3&&!!b.data['signup:1:a']);
ok('backup holds no secrets',!/SECRET|SIGSECRET/.test(txt)&&!Object.keys(b.data).some(k=>/^(acct:|meta:apptoken|meta:sigkey|auth:)/.test(k)));
for(const k of ['receipt:B1','lc:m:c1','signup:1:a']) await store.del(k);
ok('restore refuses a settings-only file',(await call('/admin/api/restore',{method:'POST',headers:A,body:JSON.stringify({config:{brand:{}}})})).status===400);
ok('restore needs the X-Admin header',(await call('/admin/api/restore',{method:'POST',headers:{Authorization:'Bearer adm-secret'},body:txt})).status===400);
b.data['acct:EVIL']={accessToken:'x'}; b.data['meta:sigkey']='evil';
const r=await (await call('/admin/api/restore',{method:'POST',headers:A,body:JSON.stringify(b)})).json();
ok('restore brings the data back',r.ok&&(await store.get('receipt:B1'))&&(await store.get('lc:m:c1')).stamps===3&&(await store.get('signup:1:a')));
ok('restore ignores secret-type keys',(await store.get('acct:EVIL'))==null&&(await store.get('meta:sigkey'))==='SIGSECRET'&&r.skipped===2);
console.log(`${pass} passed, ${fail} failed`); if(fail) process.exit(1);
