/* Standalone shim: sign-in, cloud database bridge (Supabase) and update banner. */
(function(){
var C=window.PAYROLL_CFG||{},K="payroll.auth",S=null,$=function(s){return document.querySelector(s)};
try{S=JSON.parse(localStorage.getItem(K)||"null")}catch(e){}
var APP=window.APP_ID||"payroll",AK="launcher.apps";
function banner(msg,btn,go,auto){var o=$("#upd");if(o)o.remove();var d=document.createElement("div");d.id="upd";d.setAttribute("role","status");
 d.style.cssText="position:fixed;left:50%;transform:translateX(-50%);bottom:calc(88px + env(safe-area-inset-bottom,0px));z-index:9998;display:flex;align-items:center;gap:12px;max-width:92vw;padding:8px 8px 8px 16px;border-radius:22px;background:var(--fg,#0e0e0e);color:var(--bg,#fff);font:500 15px/1.3 var(--font,system-ui);-webkit-backdrop-filter:blur(20px);backdrop-filter:blur(20px);box-shadow:0 8px 30px rgba(0,0,0,.25)";
 d.innerHTML='<span></span>'+(btn?'<button style="flex:none;min-height:44px;padding:0 16px;border:0;border-radius:999px;background:var(--accent,#0e0e0e);color:var(--accent-fg,#fff);font:500 15px var(--font,system-ui)">'+btn+'</button>':'')+(btn?'<button aria-label="Dismiss" style="flex:none;width:44px;min-height:44px;border:0;border-radius:999px;background:transparent;color:#fff;opacity:.7;font:500 20px var(--font,system-ui)">\u00d7</button>':'');d.firstChild.textContent=msg;
 if(btn){var bs=d.querySelectorAll("button");bs[0].onclick=go;bs[1].onclick=function(){d.remove()}}document.body.appendChild(d);if(auto)setTimeout(function(){d.remove()},auto)}
async function latest(){try{var r=await fetch("version.json?"+Date.now(),{cache:"no-store"});return await r.json()}catch(e){return null}}
function want(j){if(!j)return null;if(j.apps)return j.apps[APP]?j.apps[APP].version:null;return j.version||null}
function offer(j){banner("Update available","Update",apply)}
function ask(m){return new Promise(function(res){var c=navigator.serviceWorker&&navigator.serviceWorker.controller;if(!c)return res(null);var ch=new MessageChannel,t=setTimeout(function(){res(null)},8000);ch.port1.onmessage=function(e){clearTimeout(t);res(e.data)};try{c.postMessage(m,[ch.port2])}catch(e){clearTimeout(t);res(null)}})}
async function apply(){var r0=await ask({type:"REFRESH",app:APP});if(r0&&r0.ok){location.reload();return}
 if(r0&&r0.ok===false){banner("Update could not finish ("+String(r0.error||"unknown").slice(0,60)+"). Upload the whole folder, not only the changed files.",null,null,15000);return}
 /* fallback: an older worker (no REFRESH) or no worker */ var reg=await navigator.serviceWorker.getRegistration();if(reg){try{await reg.update()}catch(e){}var w=reg.waiting||reg.installing;if(w){if(w.state==="installed")w.postMessage({type:"SKIP"});else w.addEventListener("statechange",function(){if(w.state==="installed")w.postMessage({type:"SKIP"})});setTimeout(function(){location.reload()},4000);return}}location.reload()}
/* Applied by itself only when the app is opening (boot), never mid-session: once per version per 10 minutes so a failed refresh cannot loop, and not if a field already has focus. Mid-session it stays the banner. */
function autoOk(v){var a=document.activeElement;if(a&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))return false;try{var t=JSON.parse(localStorage.getItem("upd.auto")||"null");if(t&&t.v===v&&Date.now()-t.t<600000)return false;localStorage.setItem("upd.auto",JSON.stringify({v:v,t:Date.now()}));return true}catch(e){return false}}
async function check(manual,boot){if(location.protocol==="file:")return;var j=await latest();var v=want(j);if(v&&v!==window.APP_VER){if(boot&&autoOk(v)){banner("Updating\u2026",null,null,4000);apply()}else offer(j)}else if(manual)banner(j?"You are on the latest version.":"Could not check. Are you online?",null,null,2600)}
window.payrollCheck=function(){check(true)};window.payrollOpenCheck=function(){return check(false,true)};
if("serviceWorker" in navigator&&location.protocol!=="file:"){
 addEventListener("load",function(){check(false,true);navigator.serviceWorker.register("sw.js").then(function(reg){
  document.addEventListener("visibilitychange",function(){if(!document.hidden){reg.update().catch(function(){});check(false)}});
  setInterval(function(){reg.update().catch(function(){});check(false)},1800000)}).catch(function(){});
  var rl;navigator.serviceWorker.addEventListener("controllerchange",function(){if(rl)return;rl=1;location.reload()})})}
/* Face ID / fingerprint: a device-bound WebAuthn check, used only to unlock the app on this device (the PIN stays the backup) */
window.appAccess={cached:function(){return null},list:function(){return Promise.resolve(null)}};window.appSwitchOk=function(){return true};
if(C.url)C.url=String(C.url).trim().replace(/\/(rest|auth)\/v1.*$/,"").replace(/\/+$/,"");if(C.key)C.key=String(C.key).trim();
if(!C.url||!C.key)return;
async function auth(path,body){var r=await fetch(C.url+"/auth/v1/"+path,{method:"POST",headers:{apikey:C.key,"Content-Type":"application/json"},body:JSON.stringify(body)}),j=await r.json();if(!r.ok)throw new Error(j.error_description||j.msg||j.message||"Sign-in failed");return j}
function keep(j){S={at:j.access_token,rt:j.refresh_token,exp:Date.now()+(j.expires_in-60)*1000,id:j.user.id,email:j.user.email};localStorage.setItem(K,JSON.stringify(S))}
var RP=null;
function authLost(){window.payrollErr="Signed out. Please sign in again.";if(document.body&&!$("#lgn"))login()}
function refresh(){if(RP)return RP;RP=(async function(){try{
 try{var s2=JSON.parse(localStorage.getItem(K)||"null");if(s2&&s2.at&&s2.exp>Date.now()+5000&&(!S||s2.at!==S.at)){S=s2;return S.at}}catch(e){}
 keep(await auth("token?grant_type=refresh_token",{refresh_token:S.rt}));return S.at}
 catch(e){if(!(e instanceof TypeError)){S=null;try{localStorage.removeItem(K)}catch(x){}authLost()}return null}finally{RP=null}})();return RP}
async function token(force){if(!S)return null;if(!force&&Date.now()<S.exp)return S.at;return refresh()}
async function me(method,body){var t=await token();if(!t)throw new Error("Not signed in");var r=await fetch(C.url+"/auth/v1/user",{method:method,headers:{apikey:C.key,Authorization:"Bearer "+t,"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined});if(!r.ok)throw new Error("user "+r.status);return r.json()}
async function rest(method,path,body,extra,retry){var t=await token(retry);if(!t){window.payrollErr=window.payrollErr||"Not signed in";throw new Error("Not signed in")}
 var r;try{r=await fetch(C.url+"/rest/v1/"+path,{method:method,headers:Object.assign({apikey:C.key,Authorization:"Bearer "+t,"Content-Type":"application/json"},extra||{}),body:body?JSON.stringify(body):undefined})}catch(e){window.payrollErr="No connection";throw e}
 if(r.status===401&&!retry)return rest(method,path,body,extra,true);
 if(!r.ok){var m="Cloud "+r.status+": "+(await r.text()).slice(0,120);window.payrollErr=m;throw new Error(m)}
 window.payrollErr="";var tx=await r.text();return tx?JSON.parse(tx):null}
function enc(k){return encodeURIComponent(k)}
var NAMES={};
function defName(e){var n=String(e).split("@")[0].replace(/[._-]+/g," ").trim().replace(/\b\w/g,function(c){return c.toUpperCase()});return n||"Someone"}
function docRef(key){return{
 get:async function(){var a=await rest("GET","kv?id=eq."+enc(key)+"&select=data");return a&&a.length?{exists:true,data:function(){return a[0].data}}:{exists:false,data:function(){return null}}},
 set:async function(v){await rest("POST","kv?on_conflict=id",[{id:key,data:v,updated_at:new Date().toISOString()}],{Prefer:"resolution=merge-duplicates,return=minimal"})},
 delete:async function(){await rest("DELETE","kv?id=eq."+enc(key),null,{Prefer:"return=minimal"})},
 onSnapshot:function(cb,eb){var stop=false,busy=false,sig,tm;
  async function poll(){if(stop||busy)return;busy=true;try{var a=await rest("GET","kv?id=eq."+enc(key)+"&select=data"),row=a&&a.length?a[0].data:null,g=JSON.stringify(row);if(g!==sig){sig=g;cb({exists:row!==null,data:function(){return row}})}}catch(e){if(eb)try{eb(e)}catch(x){}}finally{busy=false}}
  function wake(){if(!document.hidden)poll()}
  document.addEventListener("visibilitychange",wake);addEventListener("online",wake);addEventListener("focus",wake);
  tm=setInterval(wake,5000);poll();
  return function(){stop=true;clearInterval(tm);document.removeEventListener("visibilitychange",wake);removeEventListener("online",wake);removeEventListener("focus",wake)}}}}
/* collection queries: the rows are fetched newest-first (capped) and ordered here, so nothing depends on PostgREST's JSON ordering syntax */
function qry(c,f,dir,n){return{orderBy:function(f2,d2){return qry(c,f2,d2||"asc",n)},limit:function(n2){return qry(c,f,dir,n2)},
 get:async function(){var p=c+"/",a=await rest("GET","kv?id=like."+enc(p)+"*&select=id,data&order=updated_at.desc&limit=1000")||[],rows=a.filter(function(x){return x.id.indexOf(p)===0&&x.id.indexOf("/",p.length)<0});
  if(f)rows.sort(function(x,y){var u=x.data&&x.data[f],v=y.data&&y.data[f];return(u<v?-1:u>v?1:0)*(dir==="desc"?-1:1)});
  if(n!=null)rows=rows.slice(0,n);
  var docs=rows.map(function(x){return{id:x.id.slice(p.length),exists:true,data:function(){return x.data}}});
  return{docs:docs,size:docs.length,empty:!docs.length,forEach:function(cb){docs.forEach(cb)}}}}}
var db={collection:function(c){var q=qry(c,null,"asc",null);return{doc:function(id){return docRef(c+"/"+id)},orderBy:q.orderBy,limit:q.limit,get:q.get}},doc:function(path){return docRef(path)}};
var user={id:async function(){return S?S.id:null},isOwner:async function(){return!!S&&(C.owners||[]).map(function(x){return String(x).toLowerCase()}).indexOf(String(S.email).toLowerCase())>=0},canEdit:async function(){return false},profiles:async function(ids){ids=ids||[];var miss=ids.filter(function(i){return!(i in NAMES)});
  if(miss.length&&S){var pe=window.payrollErr;try{var a=await rest("GET","profiles?id=in.("+miss.map(enc).join(",")+")&select=id,name");(a||[]).forEach(function(r){NAMES[r.id]=r.name})}catch(e){}finally{window.payrollErr=pe}}
  var o={};ids.forEach(function(i){var me=!!S&&i===S.id;o[i]={name:NAMES[i]||(me?defName(S.email):""),isMe:me}});return o}};
function dlSave(o){return new Promise(function(res,rej){
 var ext=(String(o.filename).split(".").pop()||"").toLowerCase(),mt={pdf:"application/pdf",json:"application/json",csv:"text/csv",xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document"}[ext]||"application/octet-stream";
 var blob=new Blob([o.data],{type:mt}),file=null;try{file=new File([blob],o.filename,{type:mt})}catch(e){}
 function anchor(){try{var u=URL.createObjectURL(blob),a=document.createElement("a");a.href=u;a.download=o.filename;a.style.display="none";document.body.appendChild(a);a.click();setTimeout(function(){a.remove();URL.revokeObjectURL(u)},4000);res()}catch(e){rej(e)}}
 if(matchMedia("(pointer:coarse)").matches&&file&&navigator.canShare&&navigator.canShare({files:[file]})){navigator.share({files:[file],title:o.filename}).then(function(){res()},function(e){if(e&&e.name==="AbortError")rej({code:"declined"});else anchor()});return}
 anchor()})}
window.claude={use:async function(n){if(n==="downloads")return{save:dlSave};if(n==="db")return db;if(n==="user")return(await token())?user:null;return null}};
/* App access: which apps this account may open (table app_access; the database enforces it, this only decides what to show) */
function cachedApps(){try{var o=JSON.parse(localStorage.getItem(AK)||"null");if(o&&S&&o.email===S.email&&Array.isArray(o.apps))return o.apps}catch(e){}return null}
async function listApps(){if(!S)return null;var pe=window.payrollErr;try{var a=await rest("GET","app_access?select=app"),l=(a||[]).map(function(x){return x.app});try{localStorage.setItem(AK,JSON.stringify({email:S.email,apps:l}))}catch(e){}try{dispatchEvent(new Event("appaccess"))}catch(e){}return l}catch(e){return null}finally{window.payrollErr=pe}}
window.appAccess={cached:cachedApps,list:listApps};
window.appSwitchOk=function(){var c=cachedApps();return!c||c.length>1};
function dkStyle(){if(document.getElementById("shdk"))return;var t=document.createElement("style");t.id="shdk";t.textContent=dkCss([["#lgn,#nac","background:#000!important;color:#f2f2f7!important"],["#lgn form,#nac>div","background:#1c1c1e!important;box-shadow:none!important"],["#lgn input","background:#2c2c2e!important;color:#f2f2f7!important"],["#lgn p:not(#lerr),#nac p,#lgn .lgf>span","color:#98989f!important"],["#lgn #lcode,#lgn #lrs,#lgn .lgt","color:#6aa5ff!important"],["#lgn .lgi","box-shadow:0 0 0 1px #48484a!important"],["#nac button","background:#2c2c2e!important;color:#f2f2f7!important"]]);document.head.appendChild(t)}
/* Dark rules apply when the app set a dark theme (data-mode on Payroll, data-theme on Mirissa/chooser), or, with no explicit light choice, when the device is dark. */
function dkCss(rs){return""}
function isDark(){var r=document.documentElement,a=(r.getAttribute("data-theme")||"")+"|"+(r.getAttribute("data-mode")||"");return/dark/.test(a)||(!/light/.test(a)&&!!(window.matchMedia&&matchMedia("(prefers-color-scheme: dark)").matches))}
function ec(bad){var d=isDark();return bad?"var(--bad,#b3001f)":"var(--muted,#6b6b6b)"}
function deny(l){if($("#nac"))return;dkStyle();var o=document.createElement("div");o.id="nac";
 o.style.cssText="position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px;background:var(--bg,#fff);color:var(--fg,#0e0e0e);font:16px var(--font,system-ui)";
 var bs="display:flex;align-items:center;justify-content:center;box-sizing:border-box;width:100%;min-height:48px;margin-top:8px;border:0;border-radius:999px;font:500 16px var(--font,system-ui);text-decoration:none;";
 o.innerHTML='<div style="width:100%;max-width:360px;background:var(--surface,#fff);border-radius:16px;padding:22px;border:1px solid var(--line,#e6e6e6)"><h2 style="margin:0 0 6px;font-size:1.4rem;font-weight:500;letter-spacing:-.01em;color:var(--fg,#0e0e0e)">No access</h2><p id="nat" style="margin:0 0 14px;color:var(--muted,#6b6b6b)"></p>'+(l&&l.length?'<a href="./" style="'+bs+'background:var(--accent,#0e0e0e);color:var(--accent-fg,#fff)">Switch app</a>':'')+'<button type="button" id="nso" style="'+bs+'background:var(--btn2,#ededed);color:var(--fg,#0e0e0e)">Sign out</button></div>';
 o.querySelector("#nat").textContent=(S&&S.email?S.email+" can't open ":"This account can't open ")+(window.APP_TITLE||"this app")+". Ask the owner to give you access.";
 var hs=document.createElement("style");hs.id="nacs";hs.textContent="html.nac-on{overflow:hidden;background:var(--bg,#fff)}html.nac-on body>*:not(#nac){display:none!important}";document.head.appendChild(hs);document.documentElement.classList.add("nac-on");
 document.body.appendChild(o);o.querySelector("#nso").onclick=function(){window.payrollSignOut()}}
if(S&&APP!=="launcher"){document.addEventListener("DOMContentLoaded",function(){var c=cachedApps();if(c&&c.indexOf(APP)<0)deny(c);listApps().then(function(l){if(l&&l.indexOf(APP)<0)deny(l)})});
 addEventListener("appaccess",function(){var c=cachedApps();if(c&&c.indexOf(APP)<0)deny(c)})}
/* Owners manage who has which app; everyone has a display name. The database enforces both (sql/4-owners-and-names.sql). */
function quiet(f){return async function(){var pe=window.payrollErr;try{return await f.apply(null,arguments)}finally{window.payrollErr=pe}}}
window.appAdmin={
 isOwner:quiet(async function(){if(!S)return false;var k="launcher.owner",em=String(S.email).toLowerCase();try{var a=await rest("GET","app_owners?select=email"),r=!!(a&&a.length);try{localStorage.setItem(k,em+"|"+(r?"1":"0"))}catch(x){}return r}catch(e){try{var c=String(localStorage.getItem(k)||"").split("|");return c[0]===em&&c[1]==="1"}catch(x){}return false}}),
 people:async function(){var acc=await rest("GET","app_access?select=email,app&order=email.asc"),pr=[];try{pr=await rest("GET","profiles?select=id,email,name&order=email.asc")||[]}catch(e){}
  var m={};(acc||[]).forEach(function(r){var e=String(r.email).toLowerCase();(m[e]=m[e]||{email:e,name:"",apps:[]}).apps.push(r.app)});
  pr.forEach(function(r){var e=String(r.email).toLowerCase();(m[e]=m[e]||{email:e,name:"",apps:[]}).name=r.name});
  return Object.keys(m).sort().map(function(k){return m[k]})},
 invite:async function(email,apps){var t=await token();if(!t)throw new Error("Not signed in");var r;
 try{r=await fetch(C.url+"/functions/v1/add-person",{method:"POST",headers:{"Content-Type":"application/json",apikey:C.key,Authorization:"Bearer "+t},body:JSON.stringify({email:String(email).trim().toLowerCase(),apps:apps})})}catch(e){var n=new Error("The add-person function could not be reached.");n.nofn=true;throw n}
 if(r.status===404){var n2=new Error("The add-person function is not set up.");n2.nofn=true;throw n2}
 var j={};try{j=await r.json()}catch(e){}
 if(!r.ok)throw new Error(j.error||"Could not add ("+r.status+")");return j},
grant:async function(email,app){await rest("POST","app_access?on_conflict=email,app",[{email:String(email).trim().toLowerCase(),app:app}],{Prefer:"resolution=merge-duplicates,return=minimal"})},
 revoke:async function(email,app){var d=await rest("DELETE","app_access?email=eq."+enc(String(email).trim().toLowerCase())+"&app=eq."+enc(app),null,{Prefer:"return=representation"});if(!d||!d.length)throw new Error("Nothing was changed (you may not be an owner).")}};
window.appProfile={def:defName,
 /* "has this person already answered the name question?" kept on their own login at Supabase (user_metadata.named), so sign-out and other devices do not forget it. null = could not tell */
 asked:quiet(async function(){if(!S)return null;try{var u=await me("GET");return!!(u&&u.user_metadata&&u.user_metadata.named)}catch(e){return null}}),
 markAsked:quiet(async function(){if(!S)return false;try{await me("PUT",{data:{named:true}});return true}catch(e){return false}}),
 get:quiet(async function(){if(!S)return null;try{var a=await rest("GET","profiles?id=eq."+enc(S.id)+"&select=name");return a&&a.length?a[0].name:defName(S.email)}catch(e){return null}}),
 set:async function(name){name=String(name||"").trim().slice(0,60);if(!S||!name)return false;await rest("POST","profiles?on_conflict=id",[{id:S.id,email:S.email,name:name,updated_at:new Date().toISOString()}],{Prefer:"resolution=merge-duplicates,return=minimal"});NAMES[S.id]=name;return true}};
if(S)document.addEventListener("DOMContentLoaded",quiet(async function(){var k="launcher.prof";try{if(localStorage.getItem(k)===S.id)return}catch(e){}
 try{var a=await rest("GET","profiles?id=eq."+enc(S.id)+"&select=id");if(a&&!a.length)await rest("POST","profiles?on_conflict=id",[{id:S.id,email:S.email,name:defName(S.email),updated_at:new Date().toISOString()}],{Prefer:"resolution=merge-duplicates,return=minimal"});try{localStorage.setItem(k,S.id)}catch(e){}}catch(e){}}));
window.payrollSignOut=function(){var paused=false;try{paused=localStorage.getItem("payroll.sync")==="0"}catch(e){}
 if(paused&&!confirm("Sync is paused on this device. Signing out removes the data stored here, and anything not yet in the cloud is lost. Sign out anyway?"))return;
 /* end this session on the server too (this device only), then wipe everything the apps keep on the device */
 try{if(S&&S.at)fetch(C.url+"/auth/v1/logout?scope=local",{method:"POST",keepalive:true,headers:{apikey:C.key,Authorization:"Bearer "+S.at}}).catch(function(){})}catch(e){}
 try{Object.keys(localStorage).forEach(function(k){if(k===K||k===AK||/^(payroll\.|mirissa|dl\.|launcher\.|upd\.)/.test(k))localStorage.removeItem(k)})}catch(e){}
 S=null;location.reload()};
window.payrollWho=function(){return S?S.email:""};
/* Sign-in screen. Two ways in: an emailed code (the main one: people added by the owner have no password) and email + password.
   The way that last worked is remembered on this device (login.mode); the code length is learned from the first successful code sign-in (login.len)
   so later codes confirm themselves once they are complete. Unknown emails get exactly the same screen and wording as known ones. */
function lgStyle(){if(document.getElementById("lgs"))return;var t=document.createElement("style");t.id="lgs";
 t.textContent='#lgn{position:fixed;inset:0;z-index:9999;overflow-y:auto;overscroll-behavior:contain;box-sizing:border-box;display:flex;padding:max(20px,env(safe-area-inset-top)) max(20px,env(safe-area-inset-right)) max(20px,env(safe-area-inset-bottom)) max(20px,env(safe-area-inset-left));background:var(--bg,#fff);color:var(--fg,#0e0e0e);font:16px var(--font,system-ui);-webkit-text-size-adjust:100%}'
 +'#lgn form{margin:auto;width:100%;max-width:360px;box-sizing:border-box;background:var(--surface,#fff);border-radius:16px;padding:22px;border:1px solid var(--line,#e6e6e6)}'
 +'#lgn .lgh{display:flex;align-items:center;gap:12px;margin:0 0 18px}#lgn .lgi{flex:none;width:48px;height:48px;border-radius:12px;display:block}'
 +'#lgn h2{margin:0;font-size:1.5rem;letter-spacing:-.02em;line-height:1.15;font-weight:500;color:var(--fg,#0e0e0e)}#lgn .lgs{margin:2px 0 0;color:var(--muted,#6b6b6b);line-height:1.3}'
 +'#lgn input{display:block;width:100%;box-sizing:border-box;min-height:48px;margin:0 0 10px;padding:0 14px;border:1px solid var(--line-strong,#c9c9c9);border-radius:10px;background:var(--surface,#fff);color:inherit;font-size:16px}'
 +'#lgn input[name=c]{letter-spacing:.15em}#lgn .lgp{position:relative;display:block;width:auto;height:auto;min-height:0;padding:0;border:0;background:transparent}#lgn .lgp input{padding-right:68px}'
 +'#lgn .lgf{position:relative;margin:0 0 10px}#lgn .lgf input{margin:0;padding:19px 14px 5px}#lgn .lgp input{padding-right:68px}'
 +'#lgn .lgf>span{position:absolute;left:15px;top:14px;max-width:calc(100% - 90px);overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:var(--muted,#6b6b6b);font-size:16px;line-height:20px;pointer-events:none;transform-origin:left top;transition:transform .15s ease-out}'
 +'#lgn .lgf input::placeholder{color:transparent;opacity:0}'
 +'#lgn .lgf input:focus+span,#lgn .lgf input:not(:placeholder-shown)+span,#lgn .lgf input:-webkit-autofill+span{transform:translateY(-9px) scale(.75)}'
 +'#lgn .lgt{position:absolute;right:2px;top:0;min-width:60px;height:48px;padding:0 12px;border:0;background:transparent;color:var(--link,#0b57d0);font:500 15px var(--font,system-ui)}'
 +'#lgn #lerr{min-height:1.2em;margin:0 0 10px;color:var(--bad,#b3001f);font-size:.9rem;line-height:1.3}'
 +'#lgn .lgb{display:block;width:100%;min-height:48px;border:0;border-radius:999px;background:var(--accent,#0e0e0e);color:var(--accent-fg,#fff);font:500 16px var(--font,system-ui)}'
 +'#lgn .lgl{display:block;width:100%;min-height:44px;margin-top:2px;border:0;background:transparent;color:var(--link,#0b57d0);font:500 15px var(--font,system-ui)}'
 +'#lgn button{touch-action:manipulation;-webkit-tap-highlight-color:transparent;transition:transform .12s ease-out,opacity .12s}#lgn button:active{transform:scale(.98)}#lgn button:disabled{opacity:.6}'
 +'#lgn input:focus-visible,#lgn button:focus-visible{outline:2px solid var(--accent,#0e0e0e);outline-offset:2px}'
 +'@media(prefers-reduced-motion:reduce){#lgn .lgf>span{transition:none}#lgn button{transition:none}#lgn button:active{transform:none}}';
 document.head.appendChild(t)}
function login(){dkStyle();lgStyle();var o=document.createElement("div");o.id="lgn";
 var pic=APP==="payroll"||APP==="mirissa"||APP==="label"?"icons/app-"+APP+".png":"icons/icon-192.png";
 o.innerHTML='<form><div class="lgh"><img class="lgi" src="'+pic+'" alt="" width="48" height="48"><div><h2>'+(window.APP_TITLE||"Sign in")+'</h2><p class="lgs" id="lgs2"></p></div></div>'
  +'<div class="lgf"><input name="e" type="email" inputmode="email" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="next" aria-label="Email" placeholder=" " required><span aria-hidden="true">Email</span></div>'
  +'<div class="lgp lgf" id="lgp"><input name="p" type="password" autocomplete="current-password" autocapitalize="none" enterkeyhint="go" aria-label="Password" placeholder=" " required><span aria-hidden="true">Password</span><button type="button" class="lgt" id="lgt" aria-label="Show password" aria-pressed="false">Show</button></div>'
  +'<div class="lgf" id="lgc" style="display:none"><input name="c" type="text" inputmode="numeric" pattern="[0-9 ]*" autocomplete="one-time-code" autocapitalize="none" enterkeyhint="go" maxlength="10" aria-label="Code from the email" placeholder=" " style="display:none"><span aria-hidden="true">Code from the email</span></div>'
  +'<p id="lerr" role="alert"></p><button type="submit" class="lgb"></button>'
  +'<button type="button" class="lgl" id="lrs" style="display:none"></button><button type="button" class="lgl" id="lcode"></button></form>';
 var im=o.querySelector(".lgi");im.onerror=function(){im.style.display="none"};
 document.body.appendChild(o);
 var f=o.querySelector("form"),E=f.elements,er=o.querySelector("#lerr"),sb=f.querySelector("[type=submit]"),cb=o.querySelector("#lcode"),rs=o.querySelector("#lrs"),
  pw=o.querySelector("#lgp"),cw=o.querySelector("#lgc"),pt=o.querySelector("#lgt"),sub=o.querySelector("#lgs2"),RESEND=60,
  mode="code",sent=false,sentTo="",sentAt=0,busy=false,tm=0,SENT="If that email has access, a code is on its way. Nothing arrived? Ask the owner to check your address.";
 try{if(localStorage.getItem("login.mode")==="pw")mode="pw"}catch(e){}
 function note(t,bad){er.style.color=ec(bad?1:0);er.textContent=t||""}
 function friendly(e){var m=(e&&e.message)||"",s;
  if(e&&e.name==="TypeError")return"No connection. Try again online.";
  if(s=m.match(/after (\d+) seconds?/i))return"Please wait "+s[1]+" seconds before asking for another code.";
  if(/rate limit|too many/i.test(m))return"Too many tries. Wait a few minutes and try again.";
  if(/token has expired|(otp|token|code).*(expired|invalid)|invalid.*(otp|token|code)/i.test(m))return"That code didn't work. It may have expired. Tap Send again for a new one.";
  if(/invalid login credentials/i.test(m))return"That email or password isn't right.";
  return m||"Sign-in failed"}
 function render(){var c=mode==="code";
  E.p.style.display=pw.style.display=c?"none":"";E.p.required=!c;
  E.c.style.display=cw.style.display=c&&sent?"":"none";E.c.required=c&&sent;
  sb.textContent=!c?"Sign in":sent?"Confirm code":"Email me a code";
  cb.textContent=c?"Use password instead":"Email me a code instead";
  rs.style.display=c&&sent?"":"none";
  sub.textContent=!c?"Sign in to continue.":sent?"Enter the code we emailed.":"We'll email you a code."}
 function busyOn(on,label){busy=on;sb.disabled=cb.disabled=on;if(on&&label)sb.textContent=label;if(!on)render();tick()}
 function tick(){clearInterval(tm);function t(){var s=Math.max(0,Math.ceil((sentAt+RESEND*1000-Date.now())/1000));rs.disabled=busy||s>0;rs.textContent=s>0?"Send again in "+s+"s":"Send again";if(s<=0||!o.isConnected)clearInterval(tm)}t();tm=setInterval(t,1000)}
 async function send(){var em=E.e.value.trim();note("");
  if(!em){note("Type your email first.",1);E.e.focus();return}
  if(!E.e.checkValidity()){note("That doesn't look like a full email address.",1);E.e.focus();return}
  /* asked again for the same address within the minute: just show the code box, do not send a second email */
  if(em.toLowerCase()===sentTo&&Date.now()-sentAt<RESEND*1000){mode="code";sent=true;render();note(SENT);tick();E.c.focus();return}
  busyOn(true,mode==="code"?"Sending…":"");if(mode!=="code")cb.textContent="Sending…";
  try{await auth("otp",{email:em,create_user:false})}
  catch(e){/* unknown email: same screen and wording as success, so the form cannot be used to find out who has an account */
   if(!/signups? not allowed/i.test(e.message)){busyOn(false);note(friendly(e),1);return}}
  sentTo=em.toLowerCase();sentAt=Date.now();mode="code";sent=true;E.c.value="";busyOn(false);note(SENT);E.c.focus()}
 cb.onclick=function(){if(busy)return;note("");if(mode==="code"){mode="pw";render();return}send()};
 rs.onclick=function(){if(!busy)send()};
 pt.onclick=function(){var hide=E.p.type==="password";E.p.type=hide?"text":"password";pt.textContent=hide?"Hide":"Show";pt.setAttribute("aria-label",hide?"Hide password":"Show password");pt.setAttribute("aria-pressed",hide?"true":"false")};
 E.e.addEventListener("input",function(){if(mode==="code"&&sent&&E.e.value.trim().toLowerCase()!==sentTo){sent=false;render();note("")}});
 E.c.addEventListener("input",function(){var n=0,v=E.c.value.replace(/\s/g,"");try{n=+localStorage.getItem("login.len")||0}catch(e){}if(n&&!busy&&v.length===n&&/^\d+$/.test(v))sb.click()});
 f.addEventListener("focusin",function(ev){var t=ev.target;if(t&&t.tagName==="INPUT")setTimeout(function(){try{t.scrollIntoView({block:"center",behavior:window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"})}catch(e){}},300)});
 f.onsubmit=async function(ev){ev.preventDefault();if(busy)return;if(mode==="code"&&!sent){send();return}
  note("");busyOn(true,"Signing in…");var code=E.c.value.replace(/\s/g,"");
  try{keep(mode==="code"?await auth("verify",{type:"email",email:E.e.value.trim(),token:code}):await auth("token?grant_type=password",{email:E.e.value.trim(),password:E.p.value}));
   try{localStorage.setItem("login.mode",mode);if(mode==="code")localStorage.setItem("login.len",String(code.length))}catch(e){}
   location.reload()}
  catch(e){busyOn(false);note(friendly(e),1)}};
 render();try{if(window.matchMedia&&matchMedia("(pointer: fine)").matches)E.e.focus()}catch(e){}}
if(!S)document.addEventListener("DOMContentLoaded",login);
})();
/* ---- shared app chrome: bottom bar (Menu + Help), side panel, title dropdown (2026.12.09.3) ---- */
(function(){
var NAMES={payroll:"Payroll",mirissa:"Mirissa",label:"Labels"},HREF={payroll:"payroll",mirissa:"mirissa",label:"label"},CUR=window.APP_ID||"payroll";
function $(s){return document.querySelector(s)}
function esc(t){return String(t).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})}
var S='fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
var IC={menu:'<svg width="22" height="22" viewBox="0 0 24 24" '+S+'><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
 help:'<svg width="22" height="22" viewBox="0 0 24 24" '+S+'><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7M12 17h.01"/></svg>',
 gear:'<svg width="20" height="20" viewBox="0 0 24 24" '+S+'><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
 x:'<svg width="20" height="20" viewBox="0 0 24 24" '+S+'><path d="M6 6l12 12M18 6L6 18"/></svg>',
 chv:'<svg class="atc" width="14" height="14" viewBox="0 0 24 24" '+S+'><path d="M6 9l6 6 6-6"/></svg>',
 chr:'<svg width="14" height="14" viewBox="0 0 24 24" '+S+' style="opacity:.5"><path d="M9 6l6 6-6 6"/></svg>',
 ok:'<svg width="16" height="16" viewBox="0 0 24 24" '+S+'><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
 sun:'<svg viewBox="0 0 24 24" '+S+'><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
 moon:'<svg viewBox="0 0 24 24" '+S+'><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
 auto:'<svg viewBox="0 0 24 24" '+S+'><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/></svg>'};
var css='.acb{display:flex;align-items:center;gap:10px;width:100%;min-height:52px;padding:8px 12px;margin:0 0 18px;border:1px solid var(--line,#e6e6e6);border-radius:14px;background:var(--surface,#fff);color:var(--fg,#0e0e0e);font:500 .95rem var(--font,system-ui,sans-serif);cursor:pointer}.acb .at{flex:1;min-width:0;text-align:left;line-height:1.25}.acb .at span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.acb .acn{margin-top:1px;font-weight:400;font-size:.8rem;color:var(--muted,#6b6b6b)}.acb svg{flex:none}'
+'#aacc{position:fixed;z-index:95;width:260px;padding:6px;border-radius:16px;background:var(--surface,#fff);color:var(--fg,#0e0e0e);box-shadow:0 10px 32px -6px rgba(0,0,0,.28),0 0 0 1px var(--line,#e6e6e6);font-family:var(--font,system-ui,sans-serif)}#aacc[hidden]{display:none}#aacc .e{padding:10px 12px 2px;font-weight:500;overflow:hidden;text-overflow:ellipsis}#aacc .v{padding:0 12px 8px;color:var(--muted,#6b6b6b);font-size:.85rem;overflow-wrap:anywhere}#aacc .h{padding:8px 12px 2px;color:var(--muted,#6b6b6b);font-size:.8rem}#aacc a{display:flex;align-items:center;justify-content:space-between;min-height:46px;padding:0 12px;border-radius:10px;color:inherit;text-decoration:none;font-weight:500;font-size:.95rem}#aacc a[aria-current=true]{background:var(--active,#eee)}#aacc hr{border:0;border-top:1px solid var(--line,#e6e6e6);margin:6px 0}#aacc button{display:flex;width:100%;min-height:46px;align-items:center;padding:0 12px;border:0;border-radius:10px;background:transparent;color:inherit;font:500 .95rem var(--font,system-ui,sans-serif);cursor:pointer;text-align:left}#aacc button:active{background:var(--active,#eee)}'
+'#abar{position:fixed;left:10px;right:10px;bottom:calc(8px + env(safe-area-inset-bottom,0px));z-index:30;max-width:520px;margin:0 auto;height:58px;display:flex;align-items:center;justify-content:space-between;padding:0 8px;border-radius:999px;background:var(--surface,#fff);border:1px solid var(--line,#e6e6e6);box-shadow:0 8px 24px -10px rgba(0,0,0,.25)}'
+'html:not(.ac-bar) #abar,html:not(.ac-side) #aside{display:none}'
+'#abar button,.amb{display:inline-flex;align-items:center;gap:10px;min-width:44px;height:46px;padding:0 12px;border:0;border-radius:999px;background:transparent;color:var(--muted,#6b6b6b);font:500 1rem var(--font,system-ui,sans-serif);cursor:pointer;touch-action:manipulation;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}'
+'#abar .abm b{font-weight:500}#abar button:active,.amb:active{background:var(--active,#eee)}'
+'.amb{width:44px;height:44px;padding:0;justify-content:center;background:var(--btn2,#ededed);color:var(--fg,#0e0e0e);flex:none}'
+'#apnl{position:fixed;inset:0;z-index:70;display:flex;flex-direction:column;overflow:auto;padding:calc(8px + env(safe-area-inset-top,0px)) 16px calc(24px + env(safe-area-inset-bottom,0px));background:var(--surface,#fff);color:var(--fg,#0e0e0e);font-family:var(--font,system-ui,sans-serif)}'
+'#apnl[hidden],#aapps[hidden],#ahlp[hidden],#apbk[hidden]{display:none}'
+'#aside{position:fixed;left:0;top:0;bottom:0;width:230px;z-index:25;display:flex;flex-direction:column;overflow:auto;padding:16px 10px;background:var(--side,#f9f9f9);border-right:1px solid var(--line,#e6e6e6);color:var(--fg,#0e0e0e);font-family:var(--font,system-ui,sans-serif)}'
+'html.ac-side body{padding-left:230px}#aside .ait{display:flex;align-items:center;gap:12px;width:100%;min-height:42px;padding:0 10px;border:0;border-radius:10px;background:transparent;color:inherit;font:500 .95rem var(--font,system-ui,sans-serif);text-align:left;cursor:pointer}#aside .ait span{flex:1}#aside .ait svg:last-child{display:none}#aside .ait[aria-current=true]{background:var(--active,#eee)}#aside hr{border:0;border-top:1px solid var(--line,#e6e6e6);margin:10px 0;width:100%}#aside .ait-s{margin-top:auto}'
+'#aside div.ath button{gap:4px;padding:0 2px;font-size:.8rem;min-width:0}#aside div.ath button svg{width:15px;height:15px}'
+'@media (hover:hover){#aside .ait:hover{background:var(--hover,#f4f4f4)}}'
+'#apnl .ahd{display:flex;justify-content:flex-start;min-height:48px}#apnl .ahd button{width:44px;height:44px;border:0;background:transparent;color:inherit;display:inline-flex;align-items:center;justify-content:center;border-radius:999px}'
+'#apnl .ait{display:flex;align-items:center;gap:14px;width:100%;min-height:52px;padding:0 6px;border:0;border-radius:10px;background:transparent;color:inherit;font:500 1rem var(--font,system-ui,sans-serif);text-align:left;cursor:pointer}'
+'#apnl .ait span{flex:1}#apnl .ait[aria-current=true]{background:var(--active,#eee)}#apnl hr{border:0;border-top:1px solid var(--line,#e6e6e6);margin:8px 0;width:100%}'
+'.ath-l{padding:10px 6px 6px;color:var(--muted,#6b6b6b);font-size:.85rem}div.ath{display:flex;gap:4px;padding:4px;margin:0 0 6px;border-radius:999px;background:var(--btn2,#ededed)}'
+'div.ath button{flex:1;display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:42px;width:auto;padding:0 8px;border:0;border-radius:999px;background:transparent;color:var(--muted,#6b6b6b);font:500 .95rem var(--font,system-ui,sans-serif);cursor:pointer}'
+'div.ath button svg{width:18px;height:18px;flex:none}div.ath button[aria-pressed=true]{background:var(--surface,#fff);color:var(--fg,#0e0e0e);box-shadow:0 1px 3px rgba(0,0,0,.18)}'
+'.atl{display:inline-flex;align-items:center;gap:8px;max-width:100%;margin:0;padding:0;border:0;background:transparent;color:inherit;font:inherit;letter-spacing:inherit;cursor:pointer;text-align:left;-webkit-tap-highlight-color:transparent}.atl .atc{flex:none;opacity:.55;transition:transform .2s}.atl[aria-expanded=true] .atc{transform:rotate(180deg)}'
+'#aapps{position:fixed;z-index:80;min-width:200px;padding:6px;border-radius:16px;background:var(--surface,#fff);color:var(--fg,#0e0e0e);box-shadow:0 10px 32px -6px rgba(0,0,0,.28),0 0 0 1px var(--line,#e6e6e6);font-family:var(--font,system-ui,sans-serif)}'
+'#aapps a{display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:48px;padding:0 14px;border-radius:10px;color:inherit;text-decoration:none;font-size:1rem;font-weight:500}#aapps a[aria-current=true]{background:var(--active,#eee)}'
+'#ahlp{position:fixed;inset:0;z-index:90;overflow:auto;padding:calc(8px + env(safe-area-inset-top,0px)) 16px calc(24px + env(safe-area-inset-bottom,0px));background:var(--surface,#fff);color:var(--fg,#0e0e0e);font-family:var(--font,system-ui,sans-serif)}'
+'#ahlp .in{max-width:640px;margin:0 auto}#ahlp h2{margin:4px 0 14px;font-size:1.4rem;font-weight:500}#ahlp details{border-top:1px solid var(--line,#e6e6e6);padding:2px 0}#ahlp summary{min-height:50px;display:flex;align-items:center;cursor:pointer;font-weight:500;list-style:none}#ahlp summary::-webkit-details-marker{display:none}#ahlp p{margin:0 0 14px;color:var(--muted,#6b6b6b);line-height:1.5}'
+'@media(prefers-reduced-motion:reduce){.atl .atc{transition:none}}';
var st=document.createElement("style");st.id="achrome";st.textContent=css;document.head.appendChild(st);
try{document.documentElement.classList.add("app-"+window.APP_ID)}catch(e){}
var sq=document.createElement("style");sq.id="sqset";sq.textContent="/* 2026.12.10.5: ONE look for the Settings page of Mirissa and Labels, with the same values as Payroll's (rows, heading, back bar, side list, cards). */\n:is(#spage,#dlg) .sbar h3,:is(#spage,#dlg) .sph h2{margin:0;font-size:1.55rem;font-weight:500;letter-spacing:0;line-height:31px;color:var(--fg);text-transform:none}\n:is(#spage,#dlg) .sbar:not(.nbar){display:flex;align-items:center;min-height:0;margin:0 0 12px}\n:is(#spage,#dlg) .sph{margin:0 0 12px}:is(#spage,#dlg) .lockmsg{margin:0 0 12px!important}\n:is(#spage,#dlg) .sgrp{background:transparent;border:0;border-bottom:1px solid var(--line);border-radius:0;box-shadow:none;margin:0 0 22px;padding:0;overflow:visible}\n:is(#spage,#dlg) .srow{display:flex;align-items:center;gap:12px;width:100%;margin:0;min-height:52px;padding:0 14px;border:0;border-radius:0;background:transparent;color:var(--fg);text-align:left;font:inherit;font-size:1.05rem;font-weight:400;position:relative;cursor:pointer;touch-action:manipulation}\n:is(#spage,#dlg) .srow::after{display:none}\n:is(#spage,#dlg) .srow+.srow::before{content:\"\";position:absolute;top:0;left:56px;right:0;border-top:.5px solid var(--line)}\n:is(#spage,#dlg) .srow:active{background:color-mix(in srgb,var(--fg) 8%,transparent)}\n:is(#spage,#dlg) .sgrp .ico{display:inline-flex;align-items:center;justify-content:center;flex:none;width:30px;height:30px;border-radius:8px;background:transparent;color:var(--fg)}\n:is(#spage,#dlg) .sgrp .ico svg,:is(#spage,#dlg) .snv .srow .ico svg{width:17px;height:17px}\n:is(#spage,#dlg) .sl1{flex:1;min-width:0;font-weight:500}\n:is(#spage,#dlg) .sv{font-weight:400;color:var(--muted);font-size:.95rem;max-width:40%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n:is(#spage,#dlg) .chv2{width:7px;height:7px;border:solid var(--muted);border-width:1.5px 1.5px 0 0;transform:rotate(45deg);opacity:.5;margin-right:4px;flex:none}\n:is(#spage,#dlg) .chv3{width:10px;height:10px;border:solid var(--accent);border-width:0 0 2.5px 2.5px;transform:rotate(45deg);margin:0 6px 0 8px;flex:none}\n:is(#spage,#dlg) .nbar,:is(#spage,#dlg) .sph.det{position:sticky;top:0;z-index:4;display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;min-height:48px;margin:0 0 12px;background:color-mix(in srgb,var(--bg) 78%,transparent);border-bottom:.5px solid var(--line)}\n:is(#spage,#dlg) .nbar .nb,:is(#spage,#dlg) .sph.det .sback{grid-column:1;justify-self:start;min-height:44px;min-width:0;padding:0 8px 0 4px;border:0;border-radius:0;background:transparent;color:var(--accent);font-size:1.05rem;font-weight:400;display:flex;align-items:center;gap:0}\n:is(#spage,#dlg) .nbar b,:is(#spage,#dlg) .sph.det h2{grid-column:2;font-size:1.05rem;font-weight:500;letter-spacing:0;text-align:center;margin:0}\n:is(#spage,#dlg) .pgd .card{background:transparent;border:0;border-radius:0;box-shadow:none;padding-left:0;padding-right:0;margin:0 0 16px}\n:is(#spage,#dlg) .spane .card,#dlg .spn{background:var(--surface);border:1px solid var(--line);border-radius:12px;box-shadow:none;padding:20px;margin:0 0 16px}\n:is(#spage,#dlg) .spane .card :is(h2,h3),#dlg .spn h3{margin:0 0 12px;font-size:1.05rem;font-weight:500;letter-spacing:0;text-transform:none;color:var(--fg)}\n:is(#spage,#dlg) .sset,#dlg .sl2l{display:grid;grid-template-columns:250px minmax(0,1fr);gap:24px;align-items:start;height:auto}\n:is(#spage,#dlg) .snav,#dlg .snv{display:flex;flex-direction:column;gap:2px;padding:0;position:static;max-height:none;overflow:visible;background:transparent;border:0;border-radius:0}\n:is(#spage,#dlg) .snav button,#dlg .snv button{display:flex;align-items:center;gap:12px;width:100%;min-height:44px;padding:0 12px;border:0;border-radius:10px;background:transparent;color:var(--fg);font:inherit;font-size:.95rem;font-weight:500;text-align:left;white-space:nowrap;cursor:pointer}\n:is(#spage,#dlg) .snav button[aria-current=true],#dlg .snv button[aria-current=true]{background:var(--btn2)}\n:is(#spage,#dlg) .snav .ico,#dlg .snv .ico{display:inline-flex;align-items:center;justify-content:center;flex:none;width:20px;height:20px;border-radius:0;background:transparent;color:var(--fg)}\n:is(#spage,#dlg) .snav .ico svg,#dlg .snv .ico svg{width:20px;height:20px}\n@media(hover:hover){:is(#spage,#dlg) .srow:hover,:is(#spage,#dlg) .snav button:hover,#dlg .snv button:hover{background:color-mix(in srgb,var(--fg) 6%,transparent)}:is(#spage,#dlg) .snav button[aria-current=true]:hover,#dlg .snv button[aria-current=true]:hover{background:var(--btn2)}}\n@media(min-width:761px){#dlg .snv .sv,#dlg .snv .chv2{display:none}}\n@media(max-width:760px){\n#dlg .sl2l{display:block}\n#dlg .spn{background:transparent;border:0;border-radius:0;padding-left:0;padding-right:0}\n#dlg .snv{gap:0;border-bottom:1px solid var(--line);margin:0 0 22px}\n#dlg .snv button{position:relative;min-height:52px;padding:0 14px;border-radius:0;font-size:1.05rem;font-weight:400}\n#dlg .snv button+button::before{content:\"\";position:absolute;top:0;left:56px;right:0;border-top:.5px solid var(--line)}\n#dlg .snv .ico{width:30px;height:30px;border-radius:8px}#dlg .snv .ico svg{width:17px;height:17px}\n#dlg .snv button:active{background:color-mix(in srgb,var(--fg) 8%,transparent)}}\n@media(min-width:821px){:is(#spage,#dlg) .sbar:not(.nbar),:is(#spage,#dlg) .sph{margin-bottom:20px}}\n:is(#spage,#dlg) .pgi,:is(#spage,#dlg) .pgd{padding-left:14px;padding-right:14px}\n@media(max-width:760px){#dlg{padding-left:14px;padding-right:14px}}\nhtml:not(.app-payroll) header{border-bottom:1px solid var(--line)}\nhtml:not(.app-payroll) header h1,html:not(.app-payroll) header h1 .atl{font-size:1.9rem!important;font-weight:500;letter-spacing:-.02em!important;line-height:1.15;white-space:nowrap}\n@media(min-width:821px){html:not(.app-payroll) header h1,html:not(.app-payroll) header h1 .atl{font-size:1.5rem!important}}\n:is(#spage,#dlg) .sv{flex:none}\n@media(max-width:760px){section#dlg{padding-left:14px;padding-right:14px}}\nhtml:not(.app-payroll) header{padding-top:8px;padding-bottom:14px}\nhtml.setp:not(.app-payroll) header{padding-bottom:18px;margin-bottom:16px}\n:is(#spage,#dlg) .nbar .nb,:is(#spage,#dlg) .sph.det .sback{font-weight:500}\n:is(#spage,#dlg) .nbar b,:is(#spage,#dlg) .sph.det h2{color:var(--fg);text-transform:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n@media(max-width:760px){#dlg .snv button[aria-current=true]{background:transparent}}\n:is(#spage,#dlg) .ico{display:none!important}\n:is(#spage,#dlg) .srow+.srow::before{left:14px}\n@media(max-width:760px){#dlg .snv button+button::before{left:14px}}\n@media(min-width:761px){section#dlg{padding-left:32px;padding-right:32px}}";document.head.appendChild(sq);
function themeGet(){try{var v=localStorage.getItem("app.theme");return v==="dark"||v==="light"?v:"auto"}catch(e){return"auto"}}
function themeSet(v){if(window.appTheme&&window.appTheme.set)window.appTheme.set(v==="auto"?null:v);else{try{v==="auto"?localStorage.removeItem("app.theme"):localStorage.setItem("app.theme",v)}catch(e){}try{dispatchEvent(new StorageEvent("storage",{key:"app.theme",newValue:v==="auto"?null:v}))}catch(e){}}sync()}
function sync(){var c=themeGet();[].forEach.call(document.querySelectorAll("[data-ath]"),function(b){b.setAttribute("aria-pressed",String(b.getAttribute("data-ath")===c))})}
function themeHtml(){var c=themeGet();return'<div class="ath-l">Appearance</div><div class="ath" role="group" aria-label="Appearance">'+[["light","Light",IC.sun],["dark","Dark",IC.moon],["auto","Auto",IC.auto]].map(function(t){return'<button type="button" data-ath="'+t[0]+'" aria-pressed="'+(c===t[0])+'">'+t[2]+t[1]+'</button>'}).join("")+'</div>'}
document.addEventListener("click",function(e){var b=e.target.closest&&e.target.closest("[data-ath]");if(b)themeSet(b.getAttribute("data-ath"));var a=e.target.closest&&e.target.closest(".acb");if(a&&!a.closest("#apnl,#aside"))toggleAcc(a)});
addEventListener("storage",function(e){if(e.key==="app.theme")sync()});
var O=null,pnl,bk,bar,aps,hlp,mq,side;
function closeP(){hideAcc();if(pnl)pnl.hidden=true;if(bk)bk.hidden=true;[].forEach.call(document.querySelectorAll("[data-ac=menu]"),function(b){b.setAttribute("aria-expanded","false")})}
function curLabel(){var it=O&&O.items(),c=O&&O.cur&&O.cur();for(var i=0;i<(it||[]).length;i++)if(it[i][0]===c)return it[i][1];return"Menu"}
function who(){try{return window.payrollWho&&window.payrollWho()||""}catch(e){return""}}
var NAME="",NAMEOK=0;function loadName(){if(NAMEOK||!who()||!window.appProfile||!window.appProfile.get)return;NAMEOK=1;Promise.resolve(window.appProfile.get()).then(function(n){if(n&&n!==NAME){NAME=n;if(side)side.innerHTML=panelHtml(true);[].forEach.call(document.querySelectorAll(".acb .at>span:first-child"),function(x){x.textContent=NAME})}},function(){NAMEOK=0})}
function accBtn(){var w=who();if(!w)return'';loadName();return'<button type="button" class="acb" data-ac="acc" aria-haspopup="menu" aria-expanded="false"><svg width="22" height="22" viewBox="0 0 24 24" '+S+'><circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/></svg><span class="at"><span>'+esc(NAME||w)+'</span></span>'+IC.chv+'</button>'}
function panelHtml(side){var it=O.items(),c=O.cur&&O.cur();return(side?'':'<div class="ahd"><button type="button" data-ac="x" aria-label="Close menu">'+IC.x+'</button></div>')+accBtn()
+it.map(function(t){return'<button type="button" class="ait" data-ac="go" data-id="'+esc(t[0])+'"'+(t[0]===c?' aria-current="true"':'')+'>'+(t[2]?'<svg width="20" height="20" viewBox="0 0 24 24" '+S+'>'+t[2]+'</svg>':'')+'<span>'+esc(t[1])+'</span>'+IC.chr+'</button>'}).join("")
+(it.length?'<hr>':'')+(side?'<div class="ait-s"></div>':'')+themeHtml()+'<hr>'
+(O.settings?'<button type="button" class="ait" data-ac="set">'+IC.gear+'<span>Settings</span>'+IC.chr+'</button>':'')
+'<button type="button" class="ait" data-ac="help">'+IC.help+'<span>Help</span>'+IC.chr+'</button>'}
function openP(){if(!O)return;pnl.innerHTML=panelHtml();pnl.hidden=false;bk.hidden=false;[].forEach.call(document.querySelectorAll("[data-ac=menu]"),function(b){b.setAttribute("aria-expanded","true")});var x=pnl.querySelector("[data-ac=x]");if(x)x.focus({preventScroll:true})}
function showHelp(){if(typeof O.help==="function"){O.help();return}var t=O.help||[];hlp.innerHTML='<div class="in"><div class="ahd" style="display:flex"><button type="button" data-ac="hx" aria-label="Close help" style="width:44px;height:44px;border:0;background:transparent;color:inherit;display:inline-flex;align-items:center;justify-content:center">'+IC.x+'</button></div><h2>Help</h2>'+t.map(function(x){return'<details><summary>'+esc(x[0])+'</summary><p>'+esc(x[1])+'</p></details>'}).join("")+'</div>';hlp.hidden=false;var b=hlp.querySelector("[data-ac=hx]");if(b)b.focus({preventScroll:true})}
function ensure(){if(pnl)return;pnl=document.createElement("div");pnl.id="apnl";pnl.hidden=true;pnl.setAttribute("role","dialog");pnl.setAttribute("aria-label","Menu");bk=document.createElement("div");bk.id="apbk";bk.hidden=true;hlp=document.createElement("div");hlp.id="ahlp";hlp.hidden=true;hlp.setAttribute("role","dialog");hlp.setAttribute("aria-label","Help");document.body.appendChild(bk);document.body.appendChild(pnl);document.body.appendChild(hlp);
 bk.addEventListener("click",closeP);
 window.appChrome._act=function(e){var b=e.target.closest("[data-ac]");if(!b)return;var a=b.getAttribute("data-ac");if(a==="acc"){toggleAcc(b);return}if(a==="x"){closeP();return}closeP();if(a==="go"&&O.go)O.go(b.getAttribute("data-id"));else if(a==="set"&&O.settings)O.settings();else if(a==="help")showHelp()};pnl.addEventListener("click",window.appChrome._act);
 hlp.addEventListener("click",function(e){if(e.target.closest("[data-ac=hx]"))hlp.hidden=true});
 document.addEventListener("keydown",function(e){if(e.key!=="Escape")return;if(acc&&!acc.hidden){hideAcc();return}if(hlp&&!hlp.hidden){hlp.hidden=true;return}if(pnl&&!pnl.hidden){closeP();return}hideApps()})}
var acc;function hideAcc(){if(acc)acc.hidden=true;[].forEach.call(document.querySelectorAll(".acb"),function(b){b.setAttribute("aria-expanded","false")})}
function toggleAcc(b){if(acc&&!acc.hidden){hideAcc();return}if(!acc){acc=document.createElement("div");acc.id="aacc";acc.setAttribute("role","menu");document.body.appendChild(acc);acc.addEventListener("click",function(e){var x=e.target.closest("[data-k]");if(!x)return;hideAcc();if(x.getAttribute("data-k")==="chk"){closeP();if(window.payrollCheck)window.payrollCheck()}else if(window.payrollSignOut)window.payrollSignOut()});document.addEventListener("click",function(e){if(acc&&!acc.hidden&&!e.target.closest("#aacc,.acb"))hideAcc()})}
 var al=apps();acc.innerHTML='<div class="e">'+esc(NAME||who())+'</div><div class="v">'+(NAME?esc(who())+'<br>':'')+'Version '+esc(window.APP_VER||"web")+'</div>'+(al.length>1?'<hr><div class="h">Switch app</div>'+al.map(function(k){return'<a role="menuitem" href="'+HREF[k]+'"'+(k===CUR?' aria-current="true"':'')+'>'+NAMES[k]+(k===CUR?IC.ok:'')+'</a>'}).join(''):'')+'<hr>'+(window.payrollCheck?'<button type="button" role="menuitem" data-k="chk">Check for updates</button>':'')+'<button type="button" role="menuitem" data-k="out">Sign out</button>';
 var r=b.getBoundingClientRect();acc.style.top=(r.bottom+6)+"px";acc.style.left=Math.max(8,Math.min(r.left,innerWidth-270))+"px";acc.hidden=false;b.setAttribute("aria-expanded","true")}
function hideApps(){if(aps)aps.hidden=true;var b=document.querySelector(".atl");if(b)b.setAttribute("aria-expanded","false")}
function apps(){var c=window.appAccess&&window.appAccess.cached&&window.appAccess.cached();if(!c||!c.length)return["payroll","mirissa","label"].filter(function(k){return true});return["payroll","mirissa","label"].filter(function(k){return c.indexOf(k)>-1})}
window.appChrome={themeHtml:themeHtml,sync:sync,accHtml:function(){return accBtn()},
 /* o: {items:()=>[[id,label,svgInner]], cur:()=>id, go:id=>…, settings:()=>…, help:[[title,text]…] or ()=>…, phone:"(max-width:760px)" or "all", btn:element to put a menu button in (desktop)} */
 init:function(o){O=o;ensure();var ph=o.phone==="all"?null:matchMedia(o.phone||"(max-width:820px)");
  function mode(){var p=!ph||ph.matches;document.documentElement.classList.toggle("ac-bar",p&&!o.nobar);document.documentElement.classList.toggle("ac-side",!p);if(side)window.appChrome.refresh()}mode();if(ph&&ph.addEventListener)ph.addEventListener("change",mode);
  bar=document.createElement("div");bar.id="abar";bar.setAttribute("role","navigation");bar.setAttribute("aria-label","App menu");
  bar.innerHTML='<button type="button" class="abm" data-ac="menu" aria-haspopup="dialog" aria-expanded="false" aria-label="Menu">'+IC.menu+'<b></b></button><button type="button" class="abh" data-ac="hb" aria-label="Help">'+IC.help+'</button>';
  document.body.appendChild(bar);bar.addEventListener("click",function(e){var b=e.target.closest("[data-ac]");if(!b)return;if(b.getAttribute("data-ac")==="menu")openP();else showHelp()});
  side=document.createElement("aside");side.id="aside";side.setAttribute("aria-label","App menu");document.body.appendChild(side);side.addEventListener("click",window.appChrome._act);
  addEventListener("appaccess",function(){window.appChrome.refresh()});setTimeout(function(){window.appChrome.refresh()},1500);window.appChrome.refresh()},
 refresh:function(){if(bar){var b=bar.querySelector(".abm b");if(b)b.textContent=curLabel()}if(side)side.innerHTML=panelHtml(true);var m=document.getElementById("mp");if(m&&!m.querySelector(".acb")&&who()){var h=m.querySelector(".mhd");if(h)h.insertAdjacentHTML("afterend",accBtn())}},
 openMenu:openP,closeMenu:closeP,
 /* turn a page title into a drop-down that switches apps */
 title:function(h1){if(!h1)return;var t=h1.getAttribute("data-ttl0")||h1.textContent.trim();h1.setAttribute("data-ttl0",t);
  function build(){var l=apps();if(l.length<2){h1.textContent=t;return}h1.innerHTML='<button type="button" class="atl" aria-haspopup="menu" aria-expanded="false" aria-label="'+esc(t)+', switch app"><span>'+esc(t)+'</span>'+IC.chv+'</button>'}
  build();addEventListener("appaccess",function(){build();if(side)window.appChrome.refresh()});
  h1.addEventListener("click",function(e){var b=e.target.closest(".atl");if(!b)return;if(aps&&!aps.hidden){hideApps();return}
   if(!aps){aps=document.createElement("div");aps.id="aapps";aps.setAttribute("role","menu");document.body.appendChild(aps)}
   aps.innerHTML=apps().map(function(k){return'<a role="menuitem" href="'+HREF[k]+'"'+(k===CUR?' aria-current="true"':'')+'>'+NAMES[k]+(k===CUR?IC.ok:'')+'</a>'}).join("");
   var r=b.getBoundingClientRect();aps.style.top=(r.bottom+6)+"px";aps.style.left=Math.max(8,Math.min(r.left,innerWidth-220))+"px";aps.hidden=false;b.setAttribute("aria-expanded","true")});
  document.addEventListener("click",function(e){if(aps&&!aps.hidden&&!e.target.closest("#aapps,.atl"))hideApps()})}};
})();
