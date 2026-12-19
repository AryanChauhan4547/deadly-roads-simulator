import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const server=spawn('npx',['vite','preview','--port','4173','--host','127.0.0.1'],{stdio:'ignore'});
try{
 for(let i=0;i<40;i++){try{const r=await fetch('http://127.0.0.1:4173/');if(r.ok)break;}catch{} await wait(500);}
 const browser=await chromium.launch({executablePath:process.env.HOME+'/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome',args:['--use-gl=swiftshader','--enable-unsafe-swiftshader','--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1280,height:720}});
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await page.goto('http://127.0.0.1:4173/?level=border-checkpoint',{waitUntil:'domcontentloaded'});
 await page.waitForSelector('[data-testid="btn-free-roam"]',{timeout:120000});
 await wait(4000);
 await page.evaluate(()=>document.querySelector('[data-testid="btn-open-garage"]').click());
 await page.waitForSelector('[data-testid="garage-modal"]',{timeout:60000});
 await page.evaluate(()=>document.querySelector('[data-testid="fleet-category-bus"]')?.click());
 await wait(1500);
 await page.evaluate(()=>document.querySelector('[data-testid^="fleet-item-fleet-bus"]')?.click());
 await wait(6000);
 await page.evaluate(()=>document.querySelector('[data-testid="fleet-drive"]')?.click());
 await wait(4000);
 const out=await page.evaluate(()=>{const d=window.__DEADLY_ROADS_DEBUG__;const rows=[];
  for(let i=0;i<4;i++){d.advanceSimulationForTest(1);const s=d.getSnapshot();const r=d.getRoadGraphSample(s.playerPose.segmentId,s.playerPose.sNorm);
   rows.push({t:i+1,dy:+(s.playerPose.worldPos.y-r.worldPos.y).toFixed(2),speed:+s.vehicle.speedKmh.toFixed(1),width:r.widthM});}
  d.setVehicleInputOverride({throttle:0.7,brake:0,steer:0});d.advanceSimulationForTest(6);d.setVehicleInputOverride(null);
  const s=d.getSnapshot();return{rows,after:{speed:+s.vehicle.speedKmh.toFixed(1),seg:s.playerPose.segmentId},ai:s.aiVehicles?.length,perf:s.performance};});
 console.log(JSON.stringify(out),'errors',JSON.stringify(errors.slice(0,5)));
 await wait(6000);
 await page.screenshot({timeout:120000,path:'docs/graphics-overhaul/screenshots/m8-glitch-bus-grounded.png'});
 await browser.close();
}finally{server.kill();}
console.log('DONE');
