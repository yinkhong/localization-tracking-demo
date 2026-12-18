const {chromium}=require('playwright');
const {performance}=require('node:perf_hooks');
const assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const stats={queue:[],previous:[]};
 for(let i=0;i<6;i++){
  const ctx=await b.newContext({viewport:{width:1440,height:1000}});
  const p=await ctx.newPage();await p.goto(process.argv[2]);p.setDefaultTimeout(9000);
  await p.getByRole('button',{name:'Open 1,000-request practice queue',exact:true}).click();
  const root=p.locator('.review-drawer header');
  const nav=p.getByRole('navigation',{name:'Main navigation'});
  const legacy=i%2!==0;
  let clicks=0;
  if(legacy)await nav.getByRole('button',{name:'Overview',exact:true}).click();
  const time=performance.now();
  if(legacy){
   await p.locator('.attention .record').filter({hasText:'Handbook release 0001'}).click();clicks++;
   await p.getByRole('region',{name:'Request workspace views'}).getByRole('button',{name:'Formatting',exact:true}).first().click();clicks++;
  }else{
   await p.getByRole('button',{name:'Review first exception',exact:true}).click();clicks++;
  }
  await root.getByText('LT-0001 · LAB-0001',{exact:true}).waitFor();
  assert.match(await root.innerText(),/Formatting/);
  stats[legacy?'previous':'queue'].push({clicks,ms:Math.round(performance.now()-time)});
  await ctx.close();
 }
 console.log(JSON.stringify(stats));
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exit(1)});
