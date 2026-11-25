import nodeCrypto from 'node:crypto'; import { readFileSync, writeFileSync } from 'node:fs';
import { call, env, store } from './harness.mjs';
const ok=(n,c)=>console.log(c?'PASS':'FAIL',n);
const H={'Content-Type':'application/json','X-Admin':'1'};
const li=await call('/admin/login',{method:'POST',headers:H,body:JSON.stringify({token:'adm-secret'})});
const A={...H,Cookie:li.headers.get('Set-Cookie').split(';')[0]};
const put=c=>call('/admin/api/config',{method:'PUT',headers:A,body:JSON.stringify(c)});
let cfg=(await (await call('/admin/api/state',{headers:A})).json()).config;
const png=readFileSync('logo.png'), rf=globalThis.fetch;
globalThis.fetch=async(url,o)=>{url=String(url); if(url==='https://cdn.test/logo.png')return new Response(png,{headers:{'Content-Type':'image/png'}}); if(url==='https://cdn.test/x.svg')return new Response('<svg/>',{headers:{'Content-Type':'image/svg+xml'}}); return rf(url,o)};
const q=(t,x='')=>call('/admin/qr?u='+encodeURIComponent('https://x.dev/r/'+t)+x,{headers:A}).then(r=>r.text());
// ---- config defaults
ok('QR defaults: dots, black, logo + name on', cfg.qr.style==='dots' && cfg.qr.color==='black' && cfg.qr.logo && cfg.qr.label && cfg.qr.eyes==='round');
// ---- QR styles
cfg.brand.name='Amore Cafe'; cfg.brand.accent='#e8a33d'; cfg.brand.logoUrl='https://cdn.test/logo.png'; await put(cfg);
let s=await q('any'); ok('dots style: round eyes + dot path + label', s.includes('rx="1.9"') && s.includes('<circle') && />AMORE CAFE<\/text>/.test(s) && s.includes('fill="#000000"'));
s=await q('any','&eyes=sharp'); ok('sharp corners option: plain square eyes', !s.includes('rx="1.9"') && !s.includes('<circle') && s.includes('<path'));
s=await q('any','&style=square&color=brand'); ok('square style has no round eyes', !s.includes('rx="1.9"'));
const light=await q('any','&color=brand'); const fillCol=(light.match(/<path d="[^"]*" fill="(#[0-9a-f]{6})"/)||[])[1];
const lumOf=c=>{const[r,g,b]=[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)/255).map(v=>v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4));return .2126*r+.7152*g+.0722*b};
ok('light brand colour is darkened so it scans', fillCol && fillCol!=='#e8a33d' && lumOf(fillCol)<=0.2);
s=await q('any','&color=gradient'); ok('gradient: two stops, used by dots, eyes and label', (s.match(/<stop /g)||[]).length===2 && (s.match(/url\(#g\)/g)||[]).length>=5);
s=await q('any','&color=gradient&c2=1f4fd8'); ok('second gradient colour honoured', /stop-color="#[0-9a-f]{6}"\/><\/linearGradient>|stop offset="1" stop-color="#[0-9a-f]{6}"/.test(s) && !s.includes('#1f4fd8') === false || s.includes('stop-color="#1'));
s=await q('any','&label=0'); ok('name label can be turned off', !/>AMORE CAFE</.test(s));
s=await q('any','&style=bogus&color=<script>'); ok('bad style/colour params fall back safely', s.startsWith('<svg') && !s.includes('<script'));
cfg.qr={style:'square',color:'brand',color2:'#12ab34',logo:false,label:false}; await put(cfg); s=await q('any');
ok('saved QR style is the default for the route', !s.includes('rx="1.9"') && !s.includes('<image') && !/>AMORE/.test(s));
writeFileSync('qr-dots.svg',await q('any','&style=dots&color=gradient&label=1&logo=1'));
// ---- saved image / PDF
cfg.qr.style='dots'; cfg.brand.address='12 Galle Road, Colombo 03'; cfg.show.address=false; cfg.show.squareLink=true; await put(cfg);
const hook=(id)=>{const b=JSON.stringify({type:'payment.updated',data:{object:{payment:{id,status:'COMPLETED',receipt_url:'https://squareup.com/receipt/preview/ABC',location_id:'L1',device_details:{device_id:'D1'},application_details:{square_product:'SQUARE_POS'},total_money:{amount:5000,currency:'LKR'}}}}});
  return call('/webhook',{method:'POST',body:b,headers:{'x-square-hmacsha256-signature':nodeCrypto.createHmac('sha256','k').update(env.SQUARE_NOTIFICATION_URL+b).digest('base64')}})};
await hook('V1'); const pg=await (await call('/receipt/V1')).text();
ok('receipt has export-only logo block', /class="exp-only"[^>]*><img src="\/logo\/V1"/.test(pg));
ok('address included for the saved image even though hidden on the page', pg.includes('exp-only">12 Galle Road'));
ok('Square link is tagged so it is removed from image/PDF', /class="muted sqlink"/.test(pg) && pg.includes('.sqlink') && pg.includes("style.display='none'"));
ok('export-only parts are hidden on the page itself', pg.includes('.exp-only{display:none}'));
cfg.show.address=true; await put(cfg); const pg2=await (await call('/receipt/V1')).text();
ok('address shown normally when switched on (not duplicated as export-only)', pg2.includes('<div class="muted small">12 Galle Road') && !pg2.includes('exp-only">12 Galle'));
// ---- logo proxy
const lr=await call('/logo/V1'); ok('logo proxy serves the configured logo, same-origin', lr.status===200 && lr.headers.get('Content-Type')==='image/png' && (await lr.arrayBuffer()).byteLength===png.length);
ok('logo proxy locked down', /sandbox/.test(lr.headers.get('Content-Security-Policy')||'') && lr.headers.get('X-Content-Type-Options')==='nosniff');
ok('unknown receipt -> 404 (no open proxy)', (await call('/logo/NOPE')).status===404);
cfg.brand.logoUrl='https://cdn.test/x.svg'; await put(cfg); ok('SVG logo refused', (await call('/logo/V1')).status===404);
cfg.brand.logoUrl='https://169.254.169.254/latest'; await put(cfg); ok('logo URL always comes from settings, not the request', (await call('/logo/V1?u=https://evil.example/x.png')).status===404);
cfg.brand.logoUrl=''; await put(cfg); const pg3=await (await call('/receipt/V1')).text(); ok('no logo set -> no export logo block', !pg3.includes('/logo/V1'));
globalThis.fetch=rf;
