const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage({viewport:{width:1596,height:1013}});
  page.setDefaultTimeout(9000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const studio=page.getByRole('region',{name:'Widget Studio'});
  async function open(){
   await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Dashboards',exact:true}).click();
   await page.getByRole('button',{name:'Widget Studio',exact:true}).click();
   await studio.waitFor();
  }
  const button=(name,root=studio)=>root.getByRole('button',{name,exact:true});
  const card=name=>studio.getByRole('article',{name,exact:true});
  const order=()=>studio.locator('.ws-grid>article h3').allTextContents();
  const move=async(from,to)=>{
   await page.mouse.move(from.x,from.y);await page.mouse.down();await page.mouse.move(to.x,to.y,{steps:16});await page.mouse.up();
  };
  await page.goto(process.argv[2]||'http://127.0.0.1:8791/');await open();
  await button('Load sample data').click();
  const palette=await studio.locator('svg.ws-cartesian rect[fill]').evaluateAll(rects=>rects.map(r=>r.getAttribute('fill')));
  assert(palette.includes('#1f77b4')&&palette.includes('#ff7f0e'));
  assert(!palette.includes('#6476d8'),'old palette should not be used');

  assert.equal(await studio.getByRole('button',{name:/^Settings for /}).count(),0);
  assert.equal(await button('+ Add widget').count(),0);
  await button('Edit layout').click();
  assert.equal(await studio.getByRole('button',{name:/^Settings for /}).count(),8);
  const grab=button('Drag Active requests');
  await grab.scrollIntoViewIfNeeded();
  const g=await grab.boundingBox(),target=await card('Requests by status').boundingBox();
  await move({x:g.x+g.width/2,y:g.y+g.height/2},{x:target.x+target.width*.78,y:target.y+80});
  assert.deepEqual((await order()).slice(0,2),['Requests by status','Active requests']);
  const handle=button('Resize Active requests');
  await handle.scrollIntoViewIfNeeded();
  const h=await handle.boundingBox();
  const old=await card('Active requests').boundingBox();
  await move({x:h.x+h.width/2,y:h.y+h.height/2},{x:h.x+h.width/2+old.width*.45,y:h.y+h.height/2+85});
  const resized=card('Active requests');
  assert.equal(await resized.getAttribute('data-span'),'3');
  assert(Number(await resized.getAttribute('data-height'))>=Math.round(old.height+75));
  await button('Insert after Requests by status').click();
  const edit=page.getByRole('dialog',{name:'Widget settings',exact:true});await edit.getByLabel('Widget title',{exact:true}).fill('Inserted test widget');
  await button('Save widget',edit).click();
  assert.deepEqual((await order()).slice(0,3),['Requests by status','Inserted test widget','Active requests']);
  await button('Settings for Inserted test widget').click();
  await edit.getByLabel('Source database',{exact:true}).selectOption('sessions');
  await edit.getByLabel('Widget width',{exact:true}).selectOption('4');
  await edit.getByLabel('Widget height',{exact:true}).fill('320');
  await button('Save widget',edit).click();
  assert.equal(await card('Inserted test widget').getAttribute('data-span'),'4');
  assert.equal(await card('Inserted test widget').getAttribute('data-height'),'320');
  await button('Drag Inserted test widget').focus();await page.keyboard.press('ArrowRight');
  assert.deepEqual((await order()).slice(0,3),['Requests by status','Active requests','Inserted test widget']);
  await button('Done editing').click();
  assert.equal(await button('Settings for Inserted test widget').count(),0);
  assert.equal(await button('Resize Active requests').count(),0);
  await page.reload();await open();
  assert.deepEqual((await order()).slice(0,3),['Requests by status','Active requests','Inserted test widget']);
  assert.equal(await card('Active requests').getAttribute('data-span'),'3');
  assert.equal(await card('Inserted test widget').getAttribute('data-height'),'320');
  await page.locator('header.top .controls select').first().selectOption('Jordan');
  await page.locator('header.top .controls select').nth(1).selectOption('Manager');
  await open();
  assert.equal(await button('Edit layout').count(),0,'Manager without admin permission must be read-only');
  assert.equal(await studio.getByRole('button',{name:/^Filters for /}).count(),0);
  assert.equal(await studio.getByRole('button',{name:/^Settings for /}).count(),0);
  assert.equal(await studio.getByRole('button',{name:/^View .* records$/}).count()>0,true);
  await page.evaluate(()=>{
   const k='localization-workspace-review-v1';
   const s=JSON.parse(localStorage.getItem(k));s.profiles.Jordan.accessLevel='superadmin';localStorage.setItem(k,JSON.stringify(s));
  });
  await page.reload();await open();await button('Edit layout').click();
  assert.equal(await studio.getByRole('button',{name:/^Settings for /}).count(),8,'Superadmin may edit every widget');
  await button('Done editing').click();
  await page.setViewportSize({width:390,height:844});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.deepEqual(errors,[]);
  console.log('PASS: locked view, edit settings on all widgets, real pointer reorder and corner resize, anchored insertion, keyboard reorder, reload persistence, and mobile viewport.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
