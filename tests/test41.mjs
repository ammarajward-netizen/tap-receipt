// v1.39.13: /event anti-inflation, Square webhook path and signup path coverage.
import nodeCrypto from 'node:crypto';
import { env, call, store, sale } from './harness.mjs';
let pass=0,fail=0; const ok=(n,c)=>{ if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)} };
const A={Authorization:'Bearer adm-secret'};
const ev=(id,type,ip='1.1.1.1')=>call('/event',{method:'POST',headers:{'CF-Connecting-IP':ip},body:JSON.stringify({id,type})});
const stats=async()=>{const st=await (await call('/admin/api/state',{headers:A})).json();const t={};for(const d of Object.values(st.stats||{}))for(const [k,v] of Object.entries(d.c))t[k]=(t[k]||0)+v;return t};

// --- webhook
const body=JSON.stringify({type:'payment.updated',data:{object:{payment:{id:'W1',status:'COMPLETED',receipt_url:'https://sq/r',location_id:'LW',total_money:{amount:500,currency:'GBP'}}}}});
const sig=b=>nodeCrypto.createHmac('sha256','k').update(env.SQUARE_NOTIFICATION_URL+b).digest('base64');
ok('webhook without signature refused',(await call('/webhook',{method:'POST',body})).status===403);
ok('webhook with wrong signature refused',(await call('/webhook',{method:'POST',body,headers:{'x-square-hmacsha256-signature':'AAAA'}})).status===403);
ok('webhook with tampered body refused',(await call('/webhook',{method:'POST',body:body.replace('500','5000'),headers:{'x-square-hmacsha256-signature':sig(body)}})).status===403);
ok('a refused webhook stores no receipt',(await store.get('receipt:W1'))==null);
ok('webhook GET is not a route',(await call('/webhook')).status===404);
ok('signed webhook accepted',(await sale('W1','LW',500)).status===200);
ok('signed webhook creates the receipt',(await store.get('receipt:W1'))!=null);
ok('replayed webhook is harmless',(await sale('W1','LW',500)).status===200);
ok('unrelated event type accepted and ignored',(await (async()=>{const b=JSON.stringify({type:'customer.created',data:{}});return call('/webhook',{method:'POST',body:b,headers:{'x-square-hmacsha256-signature':sig(b)}})})()).status===200);
ok('signed junk body gives a retryable error, not ok',(await (async()=>{const b='not json';return call('/webhook',{method:'POST',body:b,headers:{'x-square-hmacsha256-signature':sig(b)}})})()).status===500);

// --- /event
await sale('E1','LE',900); await sale('E2','LE',900);
ok('event before the receipt page was opened is not counted',(await ev('E1','save'),(await store.get('ev:E1:saves'))==null));
await call('/receipt/E1');
await ev('E1','save'); await ev('E1','save'); await ev('E1','review');
ok('event after the page view counts once',(await store.get('ev:E1:saves'))!=null && (await stats()).saves===1);
ok('unknown event type ignored',(await ev('E1','bogus'),(await stats()).bogus===undefined));
ok('unknown receipt ignored',(await ev('NOPE','save')).status===200 && (await store.get('ev:NOPE:saves'))==null);
ok('oversized event refused',(await call('/event',{method:'POST',body:JSON.stringify({id:'E1',type:'save',x:'y'.repeat(400)})})).status===413);
// per-visitor hourly cap: one address cannot sweep many receipts
for(let i=0;i<40;i++){ const id='F'+i; await sale(id,'LE',100+i); await call('/receipt/'+id); await ev(id,'save','9.9.9.9'); }
let counted=0; for(let i=0;i<40;i++) if(await store.get('ev:F'+i+':saves')) counted++;
ok('one address is capped at 30 counted events an hour',counted===30);
await ev('E2','save','8.8.8.8'); await call('/receipt/E2'); await ev('E2','save','8.8.8.8');
ok('another address is unaffected by the cap',(await store.get('ev:E2:saves'))!=null);

// --- signup and feedback
const su=(o,ip='2.2.2.2',path='/signup')=>call(path,{method:'POST',headers:{'CF-Connecting-IP':ip},body:JSON.stringify(o)});
const n=async p=>(await store.list(p)).length;
await sale('S1','LS',700);
ok('signup without consent is not stored',(await su({id:'S1',email:'no@b.co'}),await n('signup:'))===0);
ok('signup with a bad email is not stored',(await su({id:'S1',email:'nonsense',consent:true}),await n('signup:'))===0);
ok('signup with consent answers ok',(await su({id:'S1',email:'Ann@B.co',consent:true,name:'Ann <b>',phone:'+44 12x34'})).status===200);
const recs=await store.list('signup:');
ok('signup is stored once, email lower-cased',recs.length===1 && recs[0][1].email==='ann@b.co');
ok('signup strips markup from the name and junk from the phone',recs[0][1].name==='Ann b' && recs[0][1].phone==='+44 1234');
ok('same person pressing twice stores nothing more',(await su({id:'S1',email:'ann@b.co',consent:true}),await n('signup:'))===1);
ok('invalid JSON is a 400',(await call('/signup',{method:'POST',body:'{'})).status===400);
ok('oversized signup refused',(await call('/signup',{method:'POST',body:JSON.stringify({email:'x@y.zz',consent:true,name:'n'.repeat(6000)})})).status===413);
for(let i=0;i<12;i++) await su({email:`u${i}@b.co`,consent:true},'3.3.3.3');
ok('one address is capped at 10 signups an hour',(await store.list('signup:')).filter(([,r])=>/^u\d+@/.test(r.email)).length===10);
ok('feedback is stored with stars clamped',(await su({id:'S1',stars:99,text:'great'},'4.4.4.4','/feedback'),(await store.list('feedback:'))[0]?.[1].stars===5));
ok('GET /signup is not a route',(await call('/signup')).status===404);
console.log(`${pass} passed, ${fail} failed`); if(fail) process.exit(1);
