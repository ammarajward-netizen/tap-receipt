import { esc, html } from './util.js';

export const LOGIN = (err = '') => html(`<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name=color-scheme content="light dark"><title>Receipt admin</title>
<style>:root{--page:#f2f2f7;--card:#fff;--ink:#1e293b;--mute:#64748b;--line:#e2e8f0;--ctl:#f1f3f6;--ac:#2f6fdb;--aci:#fff;--bad:#d14343}
@media(prefers-color-scheme:dark){:root{--page:#1c1e20;--card:#191b1c;--ink:#e8eaed;--mute:#9aa0a6;--line:#2b2e31;--ctl:#232527;--ac:#0a84ff;--aci:#00121f;--bad:#ff453a}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-items:center;padding:16px;background:var(--page);color:var(--ink);font:16px/1.45 -apple-system,BlinkMacSystemFont,"SF Pro Text",Inter,system-ui,"Segoe UI",Roboto,sans-serif}
form{width:min(360px,100%);background:var(--card);border:1px solid var(--line);border-radius:16px;padding:28px 24px;display:grid;gap:14px;justify-items:stretch}
svg{width:48px;height:48px;border-radius:12px;justify-self:center}h1{margin:0;font-size:1.3rem;font-weight:800;letter-spacing:-.02em;text-align:center}p.s{margin:-8px 0 4px;text-align:center;color:var(--mute);font-size:.92rem}
input,button{font:inherit;min-height:48px;border-radius:12px;padding:0 14px;width:100%}input{border:1.5px solid transparent;background:var(--ctl);color:var(--ink)}
input:focus{outline:none;border-color:var(--ac)}button{border:0;background:var(--ac);color:var(--aci);font-weight:600;cursor:pointer;transition:transform .2s}button:active{transform:scale(.97)}button:focus-visible{outline:2px solid var(--ac);outline-offset:2px}
#e{margin:0;color:var(--bad);font-size:.9rem;text-align:center;min-height:1.2em}</style>
<body><form id=f><svg viewBox="0 0 32 32" aria-hidden=true><rect width=32 height=32 rx=8 fill="#1b2232"/><rect x=7 y=8 width=13 height=16 rx=3 fill="#2f6fdb"/><rect x=12 y=11 width=13 height=16 rx=3 fill="#6ea2f5"/></svg>
<h1>Receipt admin</h1><p class=s>Enter your admin token to continue.</p>
<input id=t type=password placeholder="Admin token" aria-label="Admin token" autocomplete="current-password" enterkeyhint=go autofocus>
<button type=submit>Sign in</button><p id=e role=alert>${esc(err)}</p></form>
<script>f.onsubmit=async e=>{e.preventDefault();const r=await fetch('/admin/login',{method:'POST',headers:{'Content-Type':'application/json','X-Admin':'1'},body:JSON.stringify({token:t.value})});
if(r.ok)location.reload();else e.target.querySelector('#e').textContent=r.status==429?'Too many attempts. Try again in 15 minutes.':'Wrong token.'}</script>`);

// Small branded page used for the tap steps (waiting / "is this your total?" / nothing found).
export const themed = (cfg, body, refresh) => html(`<!doctype html><html lang="${esc(cfg.labels?.lang || 'en')}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${refresh ? `<meta http-equiv="refresh" content="${refresh}">` : ''}<title>${esc(cfg.brand.name)}</title></head>
<body style="margin:0;background:${cfg.brand.bg};color:${cfg.brand.ink};font:18px/1.45 system-ui,-apple-system,'Segoe UI',sans-serif;display:grid;place-items:center;min-height:100vh;min-height:100dvh;text-align:center;padding:24px"><main style="max-width:380px;width:100%"><p style="margin:0 0 18px;font-weight:700;letter-spacing:.04em">${esc(cfg.brand.name)}</p>${body}</main></body></html>`);
