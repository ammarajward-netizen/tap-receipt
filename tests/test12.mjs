import nodeCrypto from 'node:crypto'; import { readFileSync, writeFileSync } from 'node:fs';
import { call, env, store } from './harness.mjs';
const ok=(n,c)=>console.log(c?'PASS':'FAIL',n);
const H={'Content-Type':'application/json','X-Admin':'1'};
const li=await call('/admin/login',{method:'POST',headers:H,body:JSON.stringify({token:'adm-secret'})});
const A={...H,Cookie:li.headers.get('Set-Cookie').split(';')[0]};
const put=c=>call('/admin/api/config',{method:'PUT',headers:A,body:JSON.stringify(c)});
let cfg=(await (await call('/admin/api/state',{headers:A})).json()).config;
const u=t=>'/admin/qr?u='+encodeURIComponent('https://x.dev/r/'+t);
// monogram badge (no logo set)
cfg.brand.name='Acme'; cfg.brand.accent='#8a1c3b'; await put(cfg);
let s=await (await call(u('any'),{headers:A})).text();
ok('no logo set -> monogram badge in the middle', s.includes('<text') && s.includes('>A</text>') && s.includes('#8a1c3b'));
// real logo image embedded
const png=readFileSync('logo.png'), rf=globalThis.fetch; let hits=0;
globalThis.fetch=async(url,o)=>{ url=String(url); if(url.startsWith('https://cdn.test/')){hits++; return url.endsWith('.svg')?new Response('<svg onload=alert(1)/>',{headers:{'Content-Type':'image/svg+xml'}}):new Response(png,{headers:{'Content-Type':'image/png'}})} return rf(url,o)};
cfg.brand.logoUrl='https://cdn.test/logo.png'; await put(cfg);
const r=await call(u('any')+'&download=1',{headers:A}); s=await r.text();
ok('logo image embedded as data URI (self-contained SVG)', s.includes('<image href="data:image/png;base64,') && !/https:\/\/cdn\.test/.test(s));
ok('download header gives a .svg file', /attachment; filename="qr-any\.svg"/.test(r.headers.get('Content-Disposition')||''));
await call(u('any'),{headers:A}); ok('logo fetch is cached', hits===1);
s=await (await call(u('any')+'&logo=0&label=0',{headers:A})).text(); ok('logo can be switched off', !s.includes('<image') && !s.includes('font-weight="700"'));
cfg.brand.logoUrl='https://cdn.test/evil.svg'; await put(cfg); s=await (await call(u('any'),{headers:A})).text();
ok('SVG logos are refused (falls back to badge)', !s.includes('<image') && s.includes('<text'));
cfg.brand.logoUrl='http://insecure/logo.png'; await put(cfg); s=await (await call(u('any'),{headers:A})).text(); ok('non-https logo ignored', !s.includes('<image'));
// per-location logo
cfg.brand.logoUrl=''; cfg.locations={L1:{label:'Main',tag:'main',brand:{logoUrl:'https://cdn.test/main.png',name:'Main Branch'}}}; await put(cfg);
s=await (await call(u('main'),{headers:A})).text(); ok('location tag uses that location\'s logo', s.includes('<image'));
writeFileSync('qr-logo.svg', await (await call(u('main'),{headers:A})).text());
globalThis.fetch=rf;
// branches in state
env.SQUARE_ACCESS_TOKEN='tok';
globalThis.fetch=async(url,o)=>{url=String(url); if(url.includes('/v2/locations'))return new Response(JSON.stringify({locations:[{id:'LOC_A',name:'Springfield 07'},{id:'LOC_B',name:'Shelbyville City Centre'}]})); return rf(url,o)};
const st=await (await call('/admin/api/state',{headers:A})).json();
ok('state carries Square branch names', st.branches.LOC_A==='Springfield 07' && st.branches.LOC_B==='Shelbyville City Centre');
globalThis.fetch=async()=>{throw new Error('down')}; const st2=await (await call('/admin/api/state',{headers:A})).json();
ok('branch names survive Square being down (cache)', st2.branches.LOC_A==='Springfield 07');
globalThis.fetch=rf; delete env.SQUARE_ACCESS_TOKEN;
