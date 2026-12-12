import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
const moduleRoot=process.env.PLAYWRIGHT_NODE_MODULES;
if(!moduleRoot)throw new Error('PLAYWRIGHT_NODE_MODULES is not set.');
const require=createRequire(path.join(moduleRoot,'playwright','package.json'));
const {chromium}=require('playwright');
execFileSync(process.execPath,['scripts/prepare-desktop-frontend.mjs'],{stdio:'inherit'});
const html=await readFile(path.resolve('dist/index.html'),'utf8');
const browser=await chromium.launch({headless:true});
const page=await browser.newPage({viewport:{width:1280,height:720}});
const pageErrors=[];
page.on('pageerror',error=>pageErrors.push(error.message));
const previewDirectory=path.join(process.env.RUNNER_TEMP||process.cwd(),'tombola-preview');
await mkdir(previewDirectory,{recursive:true});
async function capturePreview(name){
  await page.screenshot({path:path.join(previewDirectory,name+'.png'),fullPage:false});
}
async function assertElementsInsideViewport(selectors,viewport,stage){
  const bounds=await page.evaluate(selectors=>selectors.map(selector=>{
    const element=document.querySelector(selector);
    if(!element)return {selector,missing:true};
    const r=element.getBoundingClientRect();
    return {selector,left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height};
  }),selectors);
  for(const item of bounds){
    assert.ok(!item.missing,stage+' missing '+item.selector);
    assert.ok(item.width>0&&item.height>0,stage+' has zero-sized '+item.selector+': '+JSON.stringify(item));
    assert.ok(item.left>=-1&&item.top>=-1&&item.right<=viewport.width+1&&item.bottom<=viewport.height+1,
      stage+' element outside '+viewport.width+'x'+viewport.height+': '+JSON.stringify(item));
  }
}
try{
  await page.setContent(html,{waitUntil:'load'});
  // Check and capture the welcome screen before entering the game.
  for(const viewport of [{width:1280,height:720},{width:1024,height:768},{width:920,height:640}]){
    await page.setViewportSize(viewport);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await assertElementsInsideViewport(['#welcomeBrand img','#welcomeBrand .brand','#welcomeBrand .sub'],viewport,'Welcome brand');
    await capturePreview('welcome-'+viewport.width+'x'+viewport.height);
  }
  await page.setViewportSize({width:1280,height:720});
  const headerSpacing=await page.evaluate(()=>{
    const header=document.querySelector('header'),sub=document.querySelector('header .sub');
    const h=header.getBoundingClientRect(),s=sub.getBoundingClientRect();
    const border=parseFloat(getComputedStyle(header).borderBottomWidth)||0;
    return h.bottom-border-s.bottom;
  });
  assert.ok(headerSpacing>=7,'The TOM tagline is still too close to the red rule: '+headerSpacing+'px.');
  const eyeSequence=await page.locator('.art-rail img').evaluateAll(imgs=>imgs.map(img=>img.alt==='Occhio'));
  assert.equal(eyeSequence.length,14,'Expected all 14 illustrations in the art rail.');
  assert.equal(eyeSequence.filter(Boolean).length,7,'Expected seven eye illustrations.');
  for(let i=1;i<eyeSequence.length;i++)assert.ok(!(eyeSequence[i-1]&&eyeSequence[i]),'Two eye illustrations are adjacent at positions '+i+' and '+(i+1)+'.');
  await page.evaluate(()=>{
    if(typeof AudioContext!=='function'||!window.AudioBufferSourceNode)throw new Error('Web Audio API is unavailable in Chromium.');
    window.__tomWaveStarts=0;
    const original=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args){window.__tomWaveStarts++;return original.apply(this,args);};
  });
  await page.locator('#enterGame').click();await page.evaluate(()=>document.fonts.ready.then(()=>true));
  for(const viewport of [{width:1280,height:720},{width:1024,height:768},{width:920,height:640}]){
    await page.setViewportSize(viewport);await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await assertElementsInsideViewport(['header .brand-lockup img','header .brand','header .sub'],viewport,'Game header');
    await capturePreview('game-'+viewport.width+'x'+viewport.height);
    const layout=await page.evaluate(()=>{const grid=document.querySelector('#grid');const cells=[...grid.querySelectorAll('.cell')];const columns=[...grid.querySelectorAll('.number-col')];const gr=grid.getBoundingClientRect();const controlsTop=document.querySelector('.game-controls').getBoundingClientRect().top;const rects=cells.map(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height}});const overlaps=[];for(let i=0;i<rects.length;i++)for(let j=i+1;j<rects.length;j++){const a=rects[i],b=rects[j],w=Math.min(a.right,b.right)-Math.max(a.x,b.x),h=Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y);if(w>1&&h>1)overlaps.push([i,j]);}return {grid:{height:gr.height},columns:columns.length,cells:cells.length,overlaps,invalid:rects.filter(r=>r.width<10||r.height<10||r.x<0||r.y<0||r.right>innerWidth+1||r.bottom>innerHeight+1||r.bottom>controlsTop+1).length};});
    assert.equal(layout.columns,9,JSON.stringify({viewport,layout}));assert.equal(layout.cells,90,JSON.stringify({viewport,layout}));assert.equal(layout.overlaps.length,0,JSON.stringify({viewport,layout}));assert.equal(layout.invalid,0,JSON.stringify({viewport,layout}));assert.ok(layout.grid.height>100,JSON.stringify({viewport,layout}));
  }
  await page.setViewportSize({width:1280,height:720});await page.evaluate(()=>{window.__tomNumberChanges=0;new MutationObserver(()=>window.__tomNumberChanges++).observe(document.querySelector('#number'),{childList:true,characterData:true,subtree:true});});
  const started=Date.now();await page.locator('#draw').click();
  await page.waitForFunction(()=>!document.querySelector('#drawPopup').hidden&&document.querySelector('#drawPopup').getAttribute('aria-busy')==='true',null,{timeout:1000});await page.waitForTimeout(120);
  assert.equal(await page.locator('#drawPopup').isVisible(),true,'Popup did not appear at the start of extraction.');assert.equal(await page.locator('#closePopup').isDisabled(),true,'Popup must remain open during the number roll.');
  assert.ok(await page.evaluate(()=>window.__tomNumberChanges)>=2,'The popup did not show a changing number sequence.');
  assert.ok(await page.evaluate(()=>window.__tomWaveStarts>=1),'Sea ambience did not start while the popup was rolling.');
  await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Estratto il numero'),null,{timeout:7000});
  const elapsed=Date.now()-started;assert.ok(elapsed>=3500&&elapsed<=6000,'The number sequence lasted '+elapsed+'ms instead of about four seconds.');
  const result=await page.evaluate(()=>({number:document.querySelector('#number').textContent,latest:document.querySelector('#history .pill')?.textContent,boardLatest:document.querySelector('#grid .cell.latest')?.textContent,popupVisible:!document.querySelector('#drawPopup').hidden,busy:document.querySelector('#drawPopup').getAttribute('aria-busy'),waveStarts:window.__tomWaveStarts,changes:window.__tomNumberChanges}));
  assert.equal(result.popupVisible,true);assert.equal(result.busy,'false');assert.equal(result.number,result.latest);assert.equal(result.number,result.boardLatest);assert.ok(result.changes>=10,JSON.stringify(result));assert.ok(result.waveStarts>=1,'Sea ambience did not start during the roll: '+JSON.stringify(result));
  await page.locator('#closePopup').click();assert.equal(await page.locator('#drawPopup').isVisible(),false);await page.locator('.options-panel summary').click();await page.locator('#undo').click();assert.equal(await page.locator('#progress').textContent(),'0 / 90');assert.equal(await page.locator('#number').textContent(),'—');
  await page.locator('#draw').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Estratto il numero'),null,{timeout:7000});await page.locator('#closePopup').click();page.once('dialog',dialog=>dialog.accept());await page.locator('#reset').click();
  assert.equal(await page.locator('#progress').textContent(),'0 / 90');assert.equal(await page.locator('#number').textContent(),'—');assert.equal(await page.locator('#drawPopup').isVisible(),false);assert.deepEqual(pageErrors,[],'Browser runtime errors: '+pageErrors.join('; '));
  console.log('PASS: welcome and game branding inside viewport at 1280x720, 1024x768 and 920x640; screenshots saved; grid geometry; popup; four-second sequence; sea audio; undo and reset.');
}finally{await browser.close();}