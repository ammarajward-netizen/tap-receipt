// v1.27.0: Test sale tab (Square items + checkout -> test receipt).
import { env, call, store } from './harness.mjs';
let pass=0,fail=0; const ok=(n,c)=>{ if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)} };
const A={Authorization:'Bearer adm-secret'},AJ={...A,'Content-Type':'application/json','X-Admin':'1'};
const J=d=>new Response(JSON.stringify(d)); const rf=globalThis.fetch; let pages=0;
globalThis.fetch=async(u,o={})=>{u=String(u);
  if(/\/v2\/catalog\/list/.test(u)){pages++;return J({objects:[{type:'ITEM',id:'I1',item_data:{name:'Hijab',variations:[{id:'V1',item_variation_data:{name:'Cotton',price_money:{amount:120000,currency:'LKR'}}},{id:'V2',item_variation_data:{name:'Silk',price_money:{amount:260000,currency:'LKR'}}}]}},{type:'ITEM',id:'I2',is_deleted:true,item_data:{name:'Gone',variations:[{id:'V3',item_variation_data:{name:'x',price_money:{amount:1,currency:'LKR'}}}]}},{type:'CATEGORY',id:'C1'}]})}
  if(/\/v2\/locations/.test(u))return J({locations:[{id:'L1',name:'Main',status:'ACTIVE'}]});
  if(/\/v2\/merchants/.test(u))return J({merchant:[{id:'M1',business_name:'Shop',country:'LK',currency:'LKR'}]});
  return rf(u,o)};
env.SQUARE_ACCESS_TOKEN='tok';
let r=await (await call('/admin/api/catalog',{headers:A})).json();
ok('catalog lists items with variations, skips deleted/categories',r.items.length===1&&r.items[0].name==='Hijab'&&r.items[0].variations.length===2&&r.items[0].variations[1].price===260000);
await call('/admin/api/catalog',{headers:A}); ok('catalog is cached',pages===1);
ok('catalog needs the admin login',(await call('/admin/api/catalog')).status!==200);
// checkout
let x=await call('/admin/api/test-sale',{method:'POST',headers:AJ,body:JSON.stringify({items:[{name:'Hijab',variation:'Silk',qty:2,price:260000}]})});
ok('checkout refused while test mode is off',x.status===400);
await call('/admin/api/testmode',{method:'POST',headers:AJ,body:'{"on":true}'});
x=await (await call('/admin/api/test-sale',{method:'POST',headers:AJ,body:JSON.stringify({currency:'LKR',taxPct:5,tip:10000,discount:20000,items:[{name:'Hijab',variation:'Silk',qty:2,price:260000},{name:'Pin',qty:1,price:5000}]})})).json();
const rec=await store.get('receipt:'+x.id);
ok('receipt has the chosen items',rec.items.length===2&&rec.items[0].qty==='2'&&rec.items[0].total===520000&&rec.items[0].variation==='Silk');
ok('totals: (525000-20000)+5% tax+tip',rec.discount===20000&&rec.tax===25250&&rec.tip===10000&&rec.total===540250);
ok('still a test receipt',rec.test===true&&rec.id===x.id);
x=await (await call('/admin/api/test-sale',{method:'POST',headers:AJ,body:JSON.stringify({items:[{name:'<b>x</b>',qty:-5,price:-1}],taxPct:999,discount:1e12})})).json();
const b=await store.get('receipt:'+x.id); ok('bad numbers are clamped',b.items[0].qty==='1'&&b.items[0].total===0&&b.total===0&&!b.tax);
const page=await (await call('/receipt/'+x.id)).text(); ok('item names are escaped on the receipt',!page.includes('<b>x</b>'));
x=await (await call('/admin/api/test-sale',{method:'POST',headers:AJ,body:'{}'})).json(); ok('old sample test sale still works',(await store.get('receipt:'+x.id)).items[0].name==='Flat white');
console.log(pass+' passed, '+fail+' failed');
