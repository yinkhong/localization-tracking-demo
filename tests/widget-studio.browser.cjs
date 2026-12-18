const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:1000},acceptDownloads:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(8000);
  const studio=page.getByRole('region',{name:'Widget Studio'});
  const nav=page.getByRole('navigation',{name:'Main navigation'});
  const choose=async()=>{await nav.getByRole('button',{name:'Dashboards',exact:true}).click();await page.getByRole('button',{name:'Widget Studio',exact:true}).click();};
  const button=(name,scope=studio)=>scope.getByRole('button',{name,exact:true});
  await page.goto(process.argv[2]||'http://127.0.0.1:8784/');await choose();
  await button('Load sample data').click();
  assert.equal(await studio.locator('.ws-widget').count(),8);
  const line=studio.getByRole('article',{name:'Monthly file count by account',exact:true});
  const lineSvg=line.locator('svg.ws-cartesian');
  async function alignment(width){
   await page.setViewportSize({width,height:969});
   if(width>=900){
    await page.waitForFunction(()=>{const plot=document.querySelector('article[aria-label="Monthly file count by account"] svg');const c=plot?.closest('article');return plot&&c&&plot.viewBox.baseVal.width>c.clientWidth-32;});
   }
   const dims=await lineSvg.evaluate(svg=>{
    const b=svg.getBoundingClientRect(),box=svg.viewBox.baseVal, card=svg.closest('article').getBoundingClientRect();
    const tick=svg.querySelector('.ws-chart-grid');
    const from=new DOMPoint(tick.x1.baseVal.value,tick.y1.baseVal.value).matrixTransform(svg.getScreenCTM());
    const to=new DOMPoint(tick.x2.baseVal.value,tick.y2.baseVal.value).matrixTransform(svg.getScreenCTM());
    return {card:card.width,physicalWidth:b.width,physicalHeight:b.height,viewWidth:box.width,plotWidth:to.x-from.x,inset:from.x-card.left};
   });
   assert(Math.abs(dims.physicalWidth-dims.viewWidth)<2,'SVG uses physical dimensions, so text does not distort');
   assert(dims.physicalHeight>=200,'plot maintains a useful height');
   if(width>=900){assert(dims.plotWidth>=dims.card*.80,'wide chart fills its card: '+JSON.stringify(dims));assert(dims.inset<90,'axis is not centered in blank space');}
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'dashboard must not scroll sideways');
  }
  await alignment(1634);
  const firstRow=await studio.locator('.ws-widget').evaluateAll(nodes=>nodes.slice(0,3).map(e=>[e.getBoundingClientRect().top,e.querySelector('footer').getBoundingClientRect().top]));
  assert.equal(new Set(firstRow.map(x=>x[0])).size,1,'first card row tops align');
  assert.equal(new Set(firstRow.map(x=>x[1])).size,1,'first card row footers align');
  await alignment(1280);
  await alignment(390);
  await page.setViewportSize({width:1440,height:1000});
  assert.equal(await studio.getByRole('button',{name:/^Settings for /}).count(),0);
  await button('Edit layout').click();
  const monthly=studio.getByRole('article',{name:'Requests by account (monthly)',exact:true});
  await button('Filters for Requests by account (monthly)',monthly).click();
  const edit=page.getByRole('dialog',{name:'Widget settings',exact:true});
  assert.equal(await edit.getByLabel('Filter 1 condition',{exact:true}).inputValue(),'this-month');
  assert.equal(await edit.getByLabel('Source database',{exact:true}).inputValue(),'requests');
  await button('Cancel',edit).click();
  await button('+ Add widget').click();
  await edit.getByLabel('Widget title',{exact:true}).fill('Audio hours by month');
  await edit.getByLabel('Source database',{exact:true}).selectOption('sessions');
  await button('Line',edit).click();
  await edit.getByLabel('Group by property',{exact:true}).selectOption('workedMonth');
  await edit.getByLabel('Calculation',{exact:true}).selectOption('sum');
  await edit.getByLabel('Value property',{exact:true}).selectOption('minutes');
  await edit.getByLabel('Group into series',{exact:true}).selectOption('operator');
  await edit.getByLabel('Sort categories',{exact:true}).selectOption('label-asc');
  await edit.getByLabel('Cumulative values',{exact:true}).check();
  await button('+ Add filter',edit).click();
  await edit.getByLabel('Filter 1 property',{exact:true}).selectOption('operator');
  await edit.getByLabel('Filter 1 value',{exact:true}).selectOption('Operator A');
  await button('+ Add filter',edit).click();
  await edit.getByLabel('Filter 2 property',{exact:true}).selectOption('minutes');
  await edit.getByLabel('Filter 2 condition',{exact:true}).selectOption('gt');
  await edit.getByLabel('Filter 2 value',{exact:true}).fill('1');
  await button('Save widget',edit).click();
  const custom=studio.getByRole('article',{name:'Audio hours by month',exact:true});
  assert.equal(await custom.locator('header small').innerText(),'Work sessions');
  assert.equal(await custom.locator('svg.ws-cartesian').count(),1);
  await custom.getByRole('button',{name:/^View \d+ records$/}).click();
  const detail=page.getByRole('dialog',{name:'Widget records',exact:true});
  assert(await detail.locator('tbody tr').count()>0);
  await button('Close',detail).click();
  await button('Settings for Audio hours by month',custom).click();
  await edit.getByLabel('Source database',{exact:true}).selectOption('defects');
  assert.equal(await edit.getByLabel('Filter 1 property',{exact:true}).count(),0);
  await button('Cancel',edit).click();
  await custom.getByRole('button',{name:'Duplicate',exact:true}).click();
  const duplicate=studio.getByRole('article',{name:'Audio hours by month copy',exact:true});
  await duplicate.waitFor();
  await duplicate.getByRole('button',{name:'Remove',exact:true}).click();
  assert.equal(await duplicate.count(),0);
  await page.reload();await choose();await button('Load sample data').click();
  await custom.waitFor();
  await button('Edit layout').click();
  await button('Settings for Audio hours by month',custom).click();
  assert.equal(await edit.getByLabel('Filter 2 condition',{exact:true}).inputValue(),'gt');
  await button('Cancel',edit).click();
  await button('Done editing').click();
  await page.setViewportSize({width:390,height:844});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),JSON.stringify(await page.evaluate(()=>Array.from(document.querySelectorAll('*')).filter(e=>e.getBoundingClientRect().right>window.innerWidth+1).map(e=>[e.tagName,e.getAttribute('class'),Math.round(e.getBoundingClientRect().right)]).slice(0,18))));
  assert.deepEqual(errors,[]);
  console.log('PASS: dataset-first widget, relative preset filter, custom series/aggregation and AND criteria, live results, drilldown, source-change cleanup, copy/remove, persistence, mobile.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
