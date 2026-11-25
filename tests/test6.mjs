import nodeCrypto from 'node:crypto';
import { call, env, store } from './harness.mjs';
const ok=(n,c)=>console.log(c?'PASS':'FAIL',n);
const H={'Content-Type':'application/json','X-Admin':'1'};
const li=await call('/admin/login',{method:'POST',headers:H,body:JSON.stringify({token:'adm-secret'})});
const A={...H,Cookie:li.headers.get('Set-Cookie').split(';')[0]};
const hook=p=>{const b=JSON.stringify({type:'payment.updated',data:{object:{payment:{status:'COMPLETED',location_id:'L1',total_money:{amount:1000,currency:'GBP'},...p}}}});
  return call('/webhook',{method:'POST',body:b,headers:{'x-square-hmacsha256-signature':nodeCrypto.createHmac('sha256','k').update(env.SQUARE_NOTIFICATION_URL+b).digest('base64')}})};
const state=async()=>(await call('/admin/api/state',{headers:A})).json();
const cfgPut=async f=>{const c=(await state()).config;f(c);return call('/admin/api/config',{method:'PUT',headers:A,body:JSON.stringify(c)})};

// counter sale from a register
await hook({id:'C1',device_details:{device_id:'REG_FRONT',device_name:'Front counter'}});
ok('counter sale stored + becomes the tap target', !!(await store.get('receipt:C1')) && (await store.get('latest:any')).id==='C1');
// web order arrives afterwards (Square Online)
await hook({id:'W1',application_details:{square_product:'ONLINE_STORE'},customer_id:'CUST9',card_details:{card:{card_brand:'VISA',last_4:'1111'}}});
ok('web order (Square Online) is not stored', !(await store.get('receipt:W1')));
ok('web order does not steal the tap pointer', (await store.get('latest:any')).id==='C1' && (await store.get('latest:L1')).id==='C1');
ok('tap still opens the counter customer\'s receipt', (await call('/r/any')).headers.get('Location')==='/receipt/C1');
// third-party web shop: no device, no product
await hook({id:'W2'});
ok('web order from another shop (no device) ignored too', !(await store.get('receipt:W2')) && (await store.get('latest:any')).id==='C1');
// POS app sale without device details but marked as POS
await hook({id:'C2',application_details:{square_product:'SQUARE_POS'}});
ok('Square POS sale is a counter sale', !!(await store.get('receipt:C2')));
// repeated updates of the same web order count once
await hook({id:'W2'}); await hook({id:'W2'});
const dg=await (await call('/admin/api/diagnostics',{headers:A})).json();
ok('diagnostics counts each web order once, no customer data', dg.onlineSkipped.n===2 && !JSON.stringify(dg.onlineSkipped).includes('CUST9') && !JSON.stringify(dg.onlineSkipped).includes('1111'));
// switch off -> web orders behave like any sale
await cfgPut(c=>{c.ignoreOnline=false});
await hook({id:'W3'});
ok('with the switch off, web orders are treated as sales', !!(await store.get('receipt:W3')));
await cfgPut(c=>{c.ignoreOnline=true});
ok('switch defaults to on and persists', (await state()).config.ignoreOnline===true);

// registers list
await hook({id:'C3',device_details:{device_id:'REG_FRONT',device_name:'Front counter'}});
await hook({id:'C4',device_details:{device_id:'REG_BAR',device_name:'Bar iPad'}});
const reg=(await state()).registers;
ok('registers aggregated from real sales', reg.length>=2 && reg.find(r=>r.deviceId==='REG_FRONT').count===2 && reg.find(r=>r.deviceId==='REG_FRONT').name==='Front counter');
ok('registers exclude online + test sales', !reg.some(r=>!r.deviceId) && reg.every(r=>r.deviceId));
// "Name it" = location entry keyed by device id, as the admin does
await cfgPut(c=>{c.locations={...c.locations,REG_BAR:{label:'Bar iPad',tag:'bar',brand:{}},REG_FRONT:{label:'Front counter',tag:'front',brand:{}}}});
ok('each register tag opens its own register\'s last sale', (await call('/r/bar')).headers.get('Location')==='/receipt/C4' && (await call('/r/front')).headers.get('Location')==='/receipt/C3');
