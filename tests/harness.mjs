import nodeCrypto from 'node:crypto';
crypto.subtle.timingSafeEqual = (a,b)=>nodeCrypto.timingSafeEqual(a,b);
const { default: worker, Store } = await import('./src/index.mjs');
const map = new Map();
const ctx = { storage: { get: async k=>map.get(k), put: async (k,v)=>{map.set(k,v)}, delete: async ks=>{[].concat(ks).forEach(k=>map.delete(k))},
  list: async ({prefix,limit})=>new Map([...map].filter(([k])=>k.startsWith(prefix)).sort().slice(0,limit||1e9))}};
export const store = new Store(ctx, {});
export const env = { STORE:{ idFromName:()=>1, get:()=>store }, SQUARE_WEBHOOK_SIGNATURE_KEY:'k', SQUARE_NOTIFICATION_URL:'https://x.dev/webhook', ADMIN_TOKEN:'adm-secret', TAGS:{} };
export const call=(p,o={})=>worker.fetch(new Request('https://x.dev'+p,o),env);
export const sale=(id,loc,amt,dev)=>{const b=JSON.stringify({type:'payment.updated',data:{object:{payment:{id,status:'COMPLETED',receipt_url:'https://sq/r',location_id:loc,device_details:{device_id:dev||'DEV_0'},total_money:{amount:amt,currency:'GBP'}}}}});
  return call('/webhook',{method:'POST',body:b,headers:{'x-square-hmacsha256-signature':nodeCrypto.createHmac('sha256','k').update(env.SQUARE_NOTIFICATION_URL+b).digest('base64')}})};
export { worker };
