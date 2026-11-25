// Mock server on :3085 with two Square accounts, for visual checks of the Accounts section.
import http from 'node:http';
import nodeCrypto from 'node:crypto';
import { worker, env, call, store } from './harness.mjs';
env.SQUARE_ACCESS_TOKEN='tokA'; env.SQUARE_NOTIFICATION_URL='http://localhost:3085/webhook';
const rf=globalThis.fetch,J=d=>new Response(JSON.stringify(d));
globalThis.fetch=async(u,o={})=>{u=String(u);const a=((o.headers||{}).Authorization||'').replace('Bearer ','');
  if(u.includes('/merchants/me'))return a==='tokA'?J({merchant:{id:'MERCH_A',business_name:'Amore Colombo & Kandy',country:'LK',currency:'LKR'}}):J({merchant:{id:'MERCH_B',business_name:'Amore Galle',country:'LK',currency:'LKR'}});
  if(u.includes('/v2/locations'))return a==='tokA'?J({locations:[{id:'LA1',name:'Colombo 07',status:'ACTIVE'},{id:'LA2',name:'Kandy',status:'ACTIVE'}]}):J({locations:[{id:'LB1',name:'Galle Fort',status:'ACTIVE'}]});
  return rf(u,o)};
const hk=(mid,id,loc,dev)=>{const b=JSON.stringify({merchant_id:mid,type:'payment.updated',data:{object:{payment:{id,status:'COMPLETED',receipt_url:'https://sq/r',created_at:new Date().toISOString(),location_id:loc,device_details:{device_id:dev,device_name:dev},application_details:{square_product:'SQUARE_POS'},total_money:{amount:250000,currency:'LKR'}}}}});
  return call('/webhook',{method:'POST',body:b,headers:{'x-square-hmacsha256-signature':nodeCrypto.createHmac('sha256','k').update(env.SQUARE_NOTIFICATION_URL+b).digest('base64')}})};
await hk('MERCH_A','P1','LA1','Front');
await store.put('signup:1',{at:new Date().toISOString(),email:'nimal@example.com',name:'Nimal de Silva',phone:'+94771234567',square:'added'});await store.put('signup:2',{at:new Date().toISOString(),email:'kamal@example.com',name:'Kamal Perera',phone:'',square:'existing'});await store.put('signup:3',{at:new Date().toISOString(),email:'sara@example.com',name:'Sara',phone:'',square:'failed',squareError:'This request could not be authorized.'});
http.createServer(async(req,res)=>{const ch=[];for await(const c of req)ch.push(c);const body=Buffer.concat(ch);
  const r=await worker.fetch(new Request('http://localhost:3085'+req.url,{method:req.method,headers:req.headers,body:['GET','HEAD'].includes(req.method)?undefined:body,redirect:'manual'}),env);
  const h={};r.headers.forEach((v,k)=>h[k]=v);const sc=r.headers.getSetCookie?.();if(sc?.length)h['set-cookie']=sc;res.writeHead(r.status,h);res.end(Buffer.from(await r.arrayBuffer()))}).listen(3085,()=>console.log('up'));
