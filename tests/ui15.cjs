const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const errs=[];
for(const [name,vp,scheme] of [['d-light',{width:1440,height:900},'light'],['d-dark',{width:1100,height:800},'dark'],['m-light',{width:390,height:800},'light']]){
 const ctx=await b.newContext({viewport:vp,colorScheme:scheme});const p=await ctx.newPage();
 p.on('pageerror',e=>errs.push(name+': '+e.message));p.on('dialog',d=>d.accept());
 await p.goto('http://localhost:3082/admin');await p.screenshot({path:`u15-${name}-login.png`});
 await p.fill('#t','adm-secret');await p.click('button');await p.waitForTimeout(900);
 if(await p.$('.wiz')){await p.evaluate(()=>{wiz=0;tab='home';draw&&0});}
 await p.evaluate(()=>{try{tab='home';S.config.setupDone=true;redraw()}catch(e){}});await p.waitForTimeout(400);
 for(const t of ['home','design','locations','cards','customers','settings']){
  await p.evaluate(k=>setTab(k),t);await p.waitForTimeout(500);
  await p.screenshot({path:`u15-${name}-${t}.png`});
  const ov=await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);if(ov)errs.push(`${name}/${t}: horizontal overflow`);
 }
}
console.log(errs.length?errs.join('\n'):'no errors');await b.close()})();
