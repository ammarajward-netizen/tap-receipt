import http from 'node:http';
import { env, call, store } from './harness.mjs';
const A={Authorization:'Bearer adm-secret'};
const now=Date.now(); const names=['Sundae','Cone','Waffle','Shake'];
for(let i=0;i<8;i++) await store.put('receipt:S'+i,{id:'S'+i,at:now-i*36e5,paidAt:now-i*36e5,total:(450+i*120)*100,currency:'LKR',items:[{name:names[i%4],qty:String(1+i%3)},{name:'Brownie',qty:'1'}],card:i%2?'Cash':'Visa ••4242',deviceName:'Counter '+(i%2+1),locationId:'L1',buyer:i%3===0?{name:'Nimal Perera',phone:'+94771234567'}:undefined});
await store.put('wa:S1',now-1000);
http.createServer(async(q,s)=>{const r=await call(q.url,{headers:A});s.writeHead(r.status,{'content-type':r.headers.get('content-type')});s.end(await r.text())}).listen(3090);
