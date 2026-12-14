// v1.39.11: Bearer guesses share the lockout; sessions expire on the server and "Sign out" cancels them.
import { env, call, store, worker } from './harness.mjs';
let pass=0,fail=0; const ok=(n,c)=>{ if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)} };
const bearer=(ip,tok,path='/admin/api/state')=>worker.fetch(new Request('https://x.dev'+path,{headers:{'CF-Connecting-IP':ip,Authorization:'Bearer '+tok}}),env);
ok('right Bearer works',(await bearer('3.3.3.3','adm-secret')).status===200);
for(let i=0;i<5;i++) ok('wrong Bearer rejected '+i,(await bearer('4.4.4.4','nope')).status===401);
ok('right Bearer from the locked address is refused',(await bearer('4.4.4.4','adm-secret')).status===429);
ok('Bearer from another address still works',(await bearer('5.5.5.5','adm-secret')).status===200);
const login=ip=>worker.fetch(new Request('https://x.dev/admin/login',{method:'POST',headers:{'CF-Connecting-IP':ip},body:JSON.stringify({token:'adm-secret'})}),env);
ok('sign-in form is locked for that address too',(await login('4.4.4.4')).status===429);
// sessions
const li=await login('6.6.6.6'); const ck=(li.headers.get('set-cookie')||'').match(/ra_session=([^;]+)/)[1];
const withCk=(c,path='/admin/api/state')=>worker.fetch(new Request('https://x.dev'+path,{headers:{Cookie:'ra_session='+c}}),env);
ok('cookie holds a time and a signature',/^\d{13}\.[0-9a-f]{64}$/.test(ck));
ok('fresh session works',(await withCk(ck)).status===200);
ok('tampered signature refused',(await withCk(ck.slice(0,-1)+(ck.endsWith('0')?'1':'0'))).status===401);
const oldTs=Date.now()-8*864e5; const [,sig]=ck.split('.');
ok('old time with a copied signature refused',(await withCk(oldTs+'.'+sig)).status===401);
const ck2=(await (await login('7.7.7.7')).headers.get('set-cookie')).match(/ra_session=([^;]+)/)[1];
const lo=await worker.fetch(new Request('https://x.dev/admin/logout',{method:'POST',headers:{Cookie:'ra_session='+ck,'X-Admin':'1'}}),env);
ok('sign out works',lo.status===200);
ok('sign out cancels this session',(await withCk(ck)).status===401);
ok('sign out cancels the other device too',(await withCk(ck2)).status===401);
ok('a new sign-in works afterwards',(await withCk((await (await login('8.8.8.8')).headers.get('set-cookie')).match(/ra_session=([^;]+)/)[1])).status===200);
console.log(`${pass} passed, ${fail} failed`); if(fail) process.exit(1);
