import nodeCrypto from 'node:crypto';
import { call, env, store } from './harness.mjs';
const ok=(n,c)=>console.log(c?'PASS':'FAIL',n);
const H={'Content-Type':'application/json','X-Admin':'1'};
const li=await call('/admin/login',{method:'POST',headers:H,body:JSON.stringify({token:'adm-secret'})});
const A={...H,Cookie:li.headers.get('Set-Cookie').split(';')[0]};
const put=c=>call('/admin/api/config',{method:'PUT',headers:A,body:JSON.stringify(c)});
const prev=async(c,loc)=>(await (await call('/admin/api/preview',{method:'POST',headers:A,body:JSON.stringify({config:c,locationId:loc})})).json()).html;
const hook=p=>{const b=JSON.stringify({type:'payment.updated',data:{object:{payment:p}}});
  return call('/webhook',{method:'POST',body:b,headers:{'x-square-hmacsha256-signature':nodeCrypto.createHmac('sha256','k').update(env.SQUARE_NOTIFICATION_URL+b).digest('base64')}})};
await hook({id:'P1',status:'COMPLETED',device_details:{device_id:'DEV_0'},receipt_url:'https://sq/r',location_id:'L1',total_money:{amount:6500,currency:'GBP'},tip_money:{amount:500,currency:'GBP'},source_type:'CARD',card_details:{card:{card_brand:'VISA',last_4:'4242'}}});
const base=(await (await call('/admin/api/state',{headers:A})).json()).config;
ok('defaults: appearance + show present', base.appearance.font==='system' && base.show.tax===true && base.show.header===true);
let pg=await (await call('/receipt/P1')).text();
ok('default page shows review + signup + payment line', pg.includes('How was your visit') && pg.includes('Join the list') && pg.includes('Paid by Visa'));

const c=structuredClone(base);
c.sections=c.sections.filter(s=>s!=='review'&&s!=='signup'&&s!=='social');
c.show.payment=false; c.show.squareLink=false; c.show.header=false; c.show.tip=false;
c.appearance={font:'serif',radius:'sharp',cards:'shadow',buttons:'square',logoSize:'large'};
c.brand.bg='#0f1115'; c.brand.ink='#e8eaf0'; c.brand.accent='#7bc4a8';
await put(c);
pg=await (await call('/receipt/P1')).text();
ok('switched-off sections disappear', !pg.includes('How was your visit') && !pg.includes('Join the list') && !pg.includes('Follow '));
ok('switched-off receipt lines disappear', !pg.includes('Paid by') && !pg.includes('Official Square receipt') && !pg.includes('>Tip<'));
ok('header hidden', !pg.includes('<header>'));
ok('total always shown', pg.includes('£65.00') && pg.includes('Total'));
ok('font applied', pg.includes('Georgia'));
ok('sharp corners + square buttons applied', pg.includes('border-radius:4px') && pg.includes('border-radius:3px'));
ok('shadow cards applied', pg.includes('box-shadow:0 2px 16px'));
ok('dark theme colours applied', pg.includes('background:#0f1115') && pg.includes('color:#e8eaf0'));
ok('light accent gets dark button text (contrast)', /\.primary\{background:#7bc4a8;color:#14192b\}/.test(pg));
ok('no unsupported colour functions (image export safe)', !/color-mix|rgba?\(.*var\(/.test(pg));

// invalid values are rejected, not rendered
const bad=structuredClone(base); bad.appearance={font:'comic</style><script>alert(1)</script>',radius:'x',cards:'y',buttons:'z',logoSize:'q'}; bad.brand.accent='#12345'; bad.show={tax:'no',header:0};
const sv=(await (await put(bad)).json()).config;
ok('bad appearance values fall back to defaults', sv.appearance.font==='system' && sv.appearance.radius==='soft' && sv.appearance.cards==='outline');
ok('5-digit hex colour rejected', sv.brand.accent==='#1b3b34');
ok('only literal false hides a line', sv.show.tax===true && sv.show.header===true);

// preview: unsaved, no storage side effects
const before=JSON.stringify(await (await call('/admin/api/state',{headers:A})).json());
const p1=structuredClone(base); p1.brand.name='Preview Cafe'; p1.sections=['receipt']; p1.show.address=false; p1.brand.address='1 Hidden St';
const html=await prev(p1);
ok('preview renders unsaved settings', html.includes('Preview Cafe') && !html.includes('How was your visit') && !html.includes('<div class="muted small">1 Hidden St') && html.includes('exp-only'));
ok('preview uses sample sale, not TEST banner', html.includes('Flat white') && !html.includes('TEST RECEIPT'));
ok('preview stores nothing', JSON.stringify(await (await call('/admin/api/state',{headers:A})).json())===before);
const p2=structuredClone(base); p2.locations={L1:{label:'One',brand:{name:'Branch One'}}};
ok('preview can show a location', (await prev(p2,'L1')).includes('Branch One') && !(await prev(p2)).includes('Branch One'));
ok('preview needs login', (await call('/admin/api/preview',{method:'POST',headers:{'Content-Type':'application/json','X-Admin':'1'},body:'{}'})).status===401);
ok('preview survives garbage input', (await call('/admin/api/preview',{method:'POST',headers:A,body:'not json'})).status===200);
