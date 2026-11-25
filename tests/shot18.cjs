const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();
for(const [n,w,h] of [['d',1100,800],['m',390,800]]){const p=await b.newPage({viewport:{width:w,height:h}});await p.goto('http://localhost:3090/sales');await p.waitForSelector('.row');await p.screenshot({path:'sales_'+n+'.png'});}
await b.close()})()
