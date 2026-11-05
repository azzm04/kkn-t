import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const base='http://127.0.0.1:4311';
const overview=await fetch(base+'/api/public/overview').then(r=>r.json());
if(overview.memberCount!==30||overview.programCount!==7||overview.activityCount!==0) throw new Error('Unexpected live seed');
const finance=await fetch(base+'/api/finance');
if(finance.status!==401) throw new Error('Finance privacy failure');
const browser=await chromium.launch();
try {
 const page=await browser.newPage();
 for(const width of [375,768,1024,1440]) {
  await page.setViewportSize({width,height:1000});
  await page.goto(base); await page.waitForLoadState('networkidle');
  if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)) throw new Error('Overflow '+width);
  console.log('PASS live responsive',width);
 }
 mkdirSync('/home/jasa-raharja/.hermes/cache/images',{recursive:true});
 await page.screenshot({path:'/home/jasa-raharja/.hermes/cache/images/kknt-bima-preview.png'});
 console.log('PASS live roster 30 / 7, empty activities, finance unauthorized 401');
} finally {await browser.close();}
