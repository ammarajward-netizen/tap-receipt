// v1.16.0: signups (name, email, phone) are added to Square customers, skipping people already there.
import { env, call, sale, store } from './harness.mjs';
let pass=0,fail=0; const ok=(n,c)=>{ if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)} };
const A={Authorization:'Bearer adm-secret'}, AJ={...A,'X-Admin':'1','Content-Type':'application/json'};
const J=(d,s=200)=>new Response(JSON.stringify(d),{status:s});
let existing=[], created=[], searches=[], failCreate=null, failPhoneOnly=false, authSeen=[];
const rf=globalThis.fetch;
globalThis.fetch=async(u,o={})=>{u=String(u);
  if(u.endsWith('/v2/customers/search')){const f=JSON.parse(o.body).query.filter;searches.push(f);authSeen.push(o.headers.Authorization);
    const hit=existing.find(c=>(f.email_address&&c.email_address===f.email_address.exact)||(f.phone_number&&c.phone_number===f.phone_number.exact));return J({customers:hit?[hit]:[]})}
  if(u.endsWith('/v2/customers')&&o.method==='POST'){const b=JSON.parse(o.body);
    if(failCreate)return J({errors:[{detail:failCreate}]},403);
    if(failPhoneOnly&&b.phone_number)return J({errors:[{detail:'Invalid phone'}]},400);
    created.push(b);return J({customer:{id:'C'+created.length}})}
  if(u.includes('/v2/merchants/me'))return J({merchant:{id:'M1',business_name:'Amore',country:'LK',currency:'LKR'}});
  if(u.includes('/v2/locations'))return J({locations:[{id:'L1',name:'Colombo'}]});
  return rf(u,o)};
const reset=async()=>{for(const [k] of await store.list('rl:'))await store.del(k);existing=[];created=[];searches=[];failCreate=null;failPhoneOnly=false};
const setCfg=async(over)=>{const c=(await (await call('/admin/api/state',{headers:A})).json()).config;c.signup={...c.signup,...over};await call('/admin/api/config',{method:'PUT',headers:AJ,body:JSON.stringify(c)})};
const sig=(o)=>call('/signup',{method:'POST',body:JSON.stringify({consent:true,...o})});
const list=async()=>(await (await call('/admin/api/state',{headers:A})).json()).signups;

env.SQUARE_ACCESS_TOKEN='tok';
await sale('R1','L1',1000,'D1'); await sale('R2','L1',1000,'D2'); await sale('R3','L1',1000,'D3'); await sale('R4','L1',1000,'D4');
let st=await (await call('/admin/api/state',{headers:A})).json();
ok('defaults: ask name+phone, not sent to Square',st.config.signup.askName===true&&st.config.signup.askPhone===true&&st.config.signup.toSquare===false);

// off by default
await sig({id:'R1',email:'Off@x.co',name:'Off Person'}); ok('feature off: nothing sent to Square',created.length===0&&searches.length===0);
let L=await list(); ok('feature off: name and email kept, lower-cased email',L[0].email==='off@x.co'&&L[0].name==='Off Person'&&!L[0].square);

// on: new customer
await setCfg({toSquare:true});
await reset(); await sig({id:'R2',email:'New@X.co',name:'Nimal de Silva',phone:'077 123 4567'});
ok('new person is created in Square',created.length===1);
ok('name split into given and family name',created[0].given_name==='Nimal'&&created[0].family_name==='de Silva');
ok('email lower-cased, Sri Lanka phone made international',created[0].email_address==='new@x.co'&&created[0].phone_number==='+94771234567');
ok('searched by email first, then phone',searches[0].email_address.exact==='new@x.co'&&searches[1].phone_number.exact==='+94771234567');
ok('uses an idempotency key',/^su-[0-9a-f]{40}$/.test(created[0].idempotency_key));
L=await list(); ok('status saved as added',L.at(-1).square==='added');

// already in Square by email
await reset(); existing=[{id:'X',email_address:'dup@x.co'}];
await sig({id:'R3',email:'dup@x.co',name:'Dup Person'}); ok('same email: nothing created',created.length===0);
L=await list(); ok('same email: marked already in Square',L.at(-1).square==='existing');
// already in Square by phone
await reset(); existing=[{id:'Y',email_address:'other@x.co',phone_number:'+94770000000'}];
await sig({id:'R4',email:'fresh@x.co',name:'Fresh',phone:'0770000000'}); ok('same phone: nothing created',created.length===0&&(await list()).at(-1).square==='existing');

// one signup per receipt, only real receipts
await reset(); await sig({id:'R2',email:'second@x.co',name:'Second'}); ok('second signup from the same receipt is not sent',created.length===0&&(await list()).at(-1).square==='skipped');
await reset(); await sig({id:'NOPE',email:'ghost@x.co',name:'Ghost'}); ok('unknown receipt id is not sent',created.length===0&&(await list()).at(-1).square==='skipped');
await reset(); await sig({email:'noid@x.co'}); ok('no receipt id is not sent',created.length===0);
await reset(); await sig({id:'R1',email:'nc@x.co',consent:false}); ok('no consent: nothing stored or sent',created.length===0&&!(await list()).some(x=>x.email==='nc@x.co'));

// failures are recorded and can be retried
await sale('R5','L1',1000,'D5'); await reset(); failCreate='Insufficient permissions';
await sig({id:'R5',email:'fail@x.co',name:'Fail Case'}); L=await list(); const f=L.at(-1);
ok('Square refusal is recorded, signup still kept',f.square==='failed'&&/Insufficient/.test(f.squareError)&&f.email==='fail@x.co');
failCreate=null; let r=await (await call('/admin/api/signup/square',{method:'POST',headers:AJ,body:JSON.stringify({key:f.key})})).json();
ok('try again works',r.square==='added'&&created.length===1);
ok('retry on a finished one does nothing more',(await (await call('/admin/api/signup/square',{method:'POST',headers:AJ,body:JSON.stringify({key:f.key})})).json()).square==='added'&&created.length===1);
ok('retry needs a real signup key',(await call('/admin/api/signup/square',{method:'POST',headers:AJ,body:JSON.stringify({key:'config'})})).status===404);

// phone refused by Square: person is kept, phone dropped
await sale('R6','L1',1000,'D6'); await reset(); failPhoneOnly=true;
await sig({id:'R6',email:'ph@x.co',name:'Phone Bad',phone:'12345678'}); ok('bad phone: customer still added without it',created.length===1&&!created[0].phone_number&&(await list()).at(-1).square==='added');

// input cleaning + csv + escaping
await sale('R7','L1',1000,'D7'); await reset();
await sig({id:'R7',email:'x@y.co',name:'<b>Bold</b>\n=evil',phone:'abc+94 77'}); const last=(await list()).at(-1);
ok('name cleaned of tags and control characters',!/[<>\n]/.test(last.name));
const csv=await (await call('/admin/export?type=signup',{headers:A})).text();
ok('csv has name, phone and Square columns',csv.split('\n')[0]==='"at","name","email","phone","square"');
ok('csv still blocks formula injection',!csv.split('\n').some(l=>/,"=evil/.test(l)));
// labels + page
const page=await (await call('/receipt/R1')).text();
ok('receipt page asks for name and phone',page.includes('id="suName"')&&page.includes('id="suPhone"')&&page.includes('Your name'));
await setCfg({askName:false,askPhone:false}); const p2=await (await call('/receipt/R1')).text();
ok('name and phone boxes can be switched off',!p2.includes('id="suName"')&&!p2.includes('id="suPhone"')&&p2.includes('id="em"'));
// token choice
await store.put('acct:M2',{id:'M2',accessToken:'tokM2',refreshToken:'',expiresAt:'',connectedAt:1});
await sale('R8','L1',1000,'D8'); const rc=await store.get('receipt:R8'); await store.put('receipt:R8',{...rc,merchantId:'M2'}); await reset(); authSeen=[];
await setCfg({askName:true,askPhone:true}); await sig({id:'R8',email:'m2@x.co',name:'Em Two'});
ok('uses the token of the account that took the sale',authSeen[0]==='Bearer tokM2');
console.log(`${pass} passed, ${fail} failed`);
