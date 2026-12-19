import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const server=spawn('npx',['vite','preview','--port','4173','--host','127.0.0.1'],{stdio:'ignore'});
try{
 for(let i=0;i<40;i++){try{const r=await fetch('http://127.0.0.1:4173/');if(r.ok)break;}catch{} await wait(500);}
 const browser=await chromium.launch({executablePath:process.env.HOME+'/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome',args:['--use-gl=swiftshader','--enable-unsafe-swiftshader','--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1280,height:720}});
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await page.goto('http://127.0.0.1:4173/',{waitUntil:'domcontentloaded'});
 await page.waitForSelector('[data-testid="btn-free-roam"]',{timeout:120000});
 await page.evaluate(()=>document.querySelector('[data-testid="btn-free-roam"]').click());
 await wait(8000);
 for(const preset of ['Low','Medium','Cinematic']){
   await page.evaluate((p)=>window.__DEADLY_ROADS_DEBUG__.setGraphicsPreset(p),preset);
   await wait(6000);
   const s=await page.evaluate(()=>window.__DEADLY_ROADS_DEBUG__.getSnapshot());
   console.log(preset,JSON.stringify(s.performance));
   if(preset==='Medium') await page.screenshot({timeout:120000,path:'docs/graphics-overhaul/screenshots/perf-lag-fix-driving.png'});
 }
 console.log('errors',JSON.stringify(errors.slice(0,5)));
 await browser.close();
}finally{server.kill();}
console.log('DONE');
