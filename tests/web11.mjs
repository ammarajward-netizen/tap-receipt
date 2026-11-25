import http from 'node:http';
import { readFileSync } from 'node:fs';
import { worker, env, call, store } from './harness.mjs'; import nodeCrypto from 'node:crypto';
env.SQUARE_ACCESS_TOKEN='tok'; env.SQUARE_NOTIFICATION_URL='http://localhost:3082/webhook';
const png=readFileSync('logo.png'); const rf=globalThis.fetch;
globalThis.fetch=async(u,o)=>{u=String(u);const J=d=>new Response(JSON.stringify(d));
  if(u.startsWith('https://cdn.squarecdn.test/'))return new Response(png,{headers:{'Content-Type':'image/png'}});
  if(u.includes('/merchants/me'))return J({merchant:{id:'M',business_name:'Amore Cafe'}});
  if(u.includes('/v2/locations'))return J({locations:[{id:'LOC_A',name:'Colombo 07',business_name:'Amore Cafe',status:'ACTIVE',timezone:'Asia/Colombo',logo_url:'https://cdn.squarecdn.test/logo.png',address:{address_line_1:'12 Galle Rd',locality:'Colombo'},phone_number:'+94 11 234 5678',website_url:'https://amore.lk',instagram_username:'amore.lk'}]});
  return rf(u,o)};

const hk=(id,amt,dev,loc)=>{const b=JSON.stringify({type:'payment.updated',data:{object:{payment:{id,status:'COMPLETED',receipt_url:'https://sq/r',created_at:new Date().toISOString(),location_id:loc,device_details:{device_id:dev,device_name:dev==='DEV_FRONT'?'Front counter':'Bar'},application_details:{square_product:'SQUARE_POS'},total_money:{amount:amt,currency:'LKR'}}}}});
  return call('/webhook',{method:'POST',body:b,headers:{'x-square-hmacsha256-signature':nodeCrypto.createHmac('sha256','k').update(env.SQUARE_NOTIFICATION_URL+b).digest('base64')}})};
await hk('P1',640000,'DEV_FRONT','LOC_A'); await hk('P2',125000,'DEV_BAR','LOC_A');
await store.put('stat:'+new Date().toISOString().slice(0,10),{c:{taps:12,views:11,saves:5,reviews:3,signups:2},r:{DEV_FRONT:{taps:8,views:7,saves:4,reviews:2,signups:1},DEV_BAR:{taps:4,views:4,saves:1,reviews:1,signups:1}}});
await store.put('stat:2026-10-31',{c:{taps:7,views:7},r:{DEV_FRONT:{taps:7,views:7}}});
http.createServer(async (req,res)=>{
  const chunks=[];for await(const c of req)chunks.push(c);const body=Buffer.concat(chunks);
  const r=await worker.fetch(new Request('http://localhost:3082'+req.url,{method:req.method,headers:req.headers,body:['GET','HEAD'].includes(req.method)?undefined:body,redirect:'manual'}),env);
  const h={};r.headers.forEach((v,k)=>h[k]=v);const sc=r.headers.getSetCookie?.();if(sc?.length)h['set-cookie']=sc;
  res.writeHead(r.status,h);res.end(Buffer.from(await r.arrayBuffer()));
}).listen(3082,()=>console.log('up'));
