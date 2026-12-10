// v1.37.1: Italy trunk 0, 00 prefix, empty order keeps receipt, TAGS=null, feedback retry, update.sh safety.
import nodeCrypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { env, call, store, worker } from './harness.mjs';
let pass=0,fail=0; const ok=(n,c)=>{ if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)} };
const J=d=>new Response(JSON.stringify(d)); const rf=globalThis.fetch; let country='IT', created=[], orderBody={order:{line_items:[{name:'Tea',quantity:'1',total_money:{amount:500}}],total_money:{amount:500}}};
globalThis.fetch=async(u,o={})=>{u=String(u);
  if(u.includes('/v2/merchants/me'))return J({merchant:{id:'M1',business_name:'Shop',country}});
  if(u.includes('/v2/locations'))return J({locations:[{id:'L1',name:'Main',status:'ACTIVE'}]});
  if(u.includes('/v2/customers/search'))return J({customers:[]});
  if(u.includes('/v2/customers')&&o.method==='POST'){created.push(JSON.parse(o.body));return J({customer:{id:'C1'}})}
  if(/\/v2\/orders\//.test(u))return J(orderBody);
  return rf(u,o)};
env.SQUARE_ACCESS_TOKEN='tok';
const A={Authorization:'Bearer adm-secret','X-Admin':'1','Content-Type':'application/json'};
const st=(await (await call('/admin/api/state',{headers:A})).json()).config; st.signup={...st.signup,toSquare:true};
await call('/admin/api/config',{method:'PUT',headers:A,body:JSON.stringify(st)});
await store.put('receipt:I1',{id:'I1',at:Date.now(),paidAt:Date.now(),total:500,currency:'EUR',items:[]});
const sg=(id,phone,ip)=>call('/signup',{method:'POST',headers:{'CF-Connecting-IP':ip},body:JSON.stringify({id,consent:true,email:id+'@x.co',name:'A B',phone})});
await sg('I1','0612345678','1.1.1.1');
ok('Italy keeps the 0 after +39',created.at(-1)?.phone_number==='+390612345678');
country='GB'; await store.del('meta:sqinfo'); try{for(const [k] of await store.list('sqinfo'))await store.del(k)}catch{}
await store.put('receipt:I2',{id:'I2',at:Date.now(),paidAt:Date.now(),total:500,currency:'GBP',items:[]});
await sg('I2','00447700900123','2.2.2.2');
ok('00 prefix becomes +',created.at(-1)?.phone_number==='+447700900123');
// empty order must not wipe a saved receipt
const sign=b=>({'x-square-hmacsha256-signature':nodeCrypto.createHmac('sha256','k').update(env.SQUARE_NOTIFICATION_URL+b).digest('base64')});
await store.put('receipt:E1',{id:'E1',at:1,paidAt:1,total:500,tax:50,items:[{name:'Tea',qty:'1',total:500}],orderId:'OE',locationId:'L1'});
orderBody={order:{}};
const b=JSON.stringify({type:'payment.updated',data:{object:{payment:{id:'E1',status:'COMPLETED',order_id:'OE',location_id:'L1',total_money:{amount:500,currency:'GBP'}}}}});
await call('/webhook',{method:'POST',body:b,headers:sign(b)});
const k=await store.get('receipt:E1'); ok('empty Square order keeps items and tax',k.items.length===1&&k.tax===50);
// TAGS=null
const x=await worker.fetch(new Request('https://x.dev/r/counter'),{...env,TAGS:'null'}); ok('TAGS=null does not crash',x.status<500);
// feedback retry after a failed save
const real=store.append.bind(store); let boom=true; store.append=async(...a)=>{ if(boom&&a[0]==='feedback'){boom=false;throw new Error('x')} return real(...a) };
const fb=()=>call('/feedback',{method:'POST',headers:{'CF-Connecting-IP':'3.3.3.3'},body:JSON.stringify({id:'I1',stars:4,text:'hi'})});
await fb(); await fb(); store.append=real;
ok('feedback saved on the retry',(await store.list('feedback')).length===1);
// update.sh refuses a partial folder and handles zip shops
const root=new URL('./',import.meta.url).pathname.replace(/wt\/$/,'');
const shop=mkdtempSync(tmpdir()+'/shop-'), part=mkdtempSync(tmpdir()+'/part-');
try{
  cpSync(root+'src',shop+'/src',{recursive:true}); cpSync(root+'tools',shop+'/tools',{recursive:true});
  mkdirSync(part+'/src'); writeFileSync(part+'/src/version.js',"export const VERSION = '9.9.9';"); mkdirSync(part+'/tools'); cpSync(root+'tools/update.sh',part+'/tools/update.sh');
  writeFileSync(shop+'/.upstream','SOURCE=\nBRANCH=stable\n');
  let out=''; try{ out=execSync(`cd ${shop} && bash tools/update.sh --from ${part} 2>&1`,{encoding:'utf8'}) }catch(e){ out=String(e.stdout||'') }
  ok('update.sh refuses a partial folder',/partial|FULL/i.test(out));
  writeFileSync(shop+'/.upstream','MODE=zip\n');
  out=''; try{ out=execSync(`cd ${shop} && bash tools/update.sh 2>&1`,{encoding:'utf8'}) }catch(e){ out=String(e.stdout||'') }
  ok('zip shop without --from is told updates are manual',/MANUAL/.test(out));
}catch(e){ ok('update.sh checks ran: '+e.message,false) }
console.log(pass+' passed, '+fail+' failed');
