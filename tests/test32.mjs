// v1.37.3: registers are read from Square's sales history (no sale needed), web orders skipped, merged with receipt-seen registers.
import { env, call, store } from './harness.mjs';
let pass=0,fail=0; const ok=(n,c)=>{ if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)} };
const J=d=>new Response(JSON.stringify(d)); const rf=globalThis.fetch; let calls=[];
globalThis.fetch=async(u,o={})=>{u=String(u);
  if(u.includes('/v2/merchants/me'))return J({merchant:{id:'M1',business_name:'Shop',country:'LK',currency:'LKR'}});
  if(u.includes('/v2/locations'))return J({locations:[{id:'L1',name:'Main',status:'ACTIVE'},{id:'L2',name:'Old',status:'INACTIVE'}]});
  if(u.includes('/v2/payments')){calls.push(u);
    if(u.includes('cursor=P2'))return J({payments:[{id:'p3',location_id:'L1',created_at:'2026-12-01T10:00:00Z',device_details:{device_id:'dev-A',device_name:'Counter 1'}}]});
    return J({payments:[
      {id:'p1',location_id:'L1',created_at:'2026-12-05T10:00:00Z',device_details:{device_id:'dev-A',device_name:'Counter 1'}},
      {id:'p2',location_id:'L1',created_at:'2026-12-06T10:00:00Z',device_details:{device_id:'dev-B',device_name:'Counter 2'}},
      {id:'p4',location_id:'L1',created_at:'2026-12-06T11:00:00Z'},
      {id:'p5',location_id:'L1',created_at:'2026-12-06T12:00:00Z',device_details:{device_id:'bad id!',device_name:'X'}}],cursor:'P2'})}
  return rf(u,o)};
env.SQUARE_ACCESS_TOKEN='tok';
const A={Authorization:'Bearer adm-secret','X-Admin':'1','Content-Type':'application/json'};
let st=await (await call('/admin/api/state',{headers:A})).json();
ok('no registers before import',st.registers.length===0);
const r=await (await call('/admin/api/registers/import',{method:'POST',headers:A,body:'{}'})).json();
ok('import finds 2 registers',r.found===2);
ok('only active branch asked',calls.every(u=>u.includes('location_id=L1')));
st=await (await call('/admin/api/state',{headers:A})).json();
const a=st.registers.find(x=>x.deviceId==='dev-A'), b=st.registers.find(x=>x.deviceId==='dev-B');
ok('registers appear with name and branch',a&&b&&a.name==='Counter 1'&&a.locationId==='L1');
ok('counts across pages',a.count===2&&b.count===1);
ok('web order and bad id skipped',st.registers.length===2);
// a real receipt for dev-A takes over; dev-B stays from Square
await store.put('receipt:R1',{id:'R1',at:Date.now(),paidAt:Date.now(),total:100,currency:'LKR',items:[],deviceId:'dev-A',deviceName:'Counter 1',locationId:'L1'});
st=await (await call('/admin/api/state',{headers:A})).json();
ok('no duplicate once a sale arrives',st.registers.filter(x=>x.deviceId==='dev-A').length===1&&st.registers.length===2);
// needs admin header
const bad=await call('/admin/api/registers/import',{method:'POST',headers:{Authorization:'Bearer adm-secret'},body:'{}'});
ok('import needs the admin header',bad.status>=400);
console.log(`\n${pass} passed, ${fail} failed`); if(fail)process.exit(1);
