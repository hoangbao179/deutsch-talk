// Run after scripts/samples.mjs. Synthetic turn, real gateway, mocked outage.
import {createRequire} from 'node:module';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright');
const file=resolve('.runtime/voice-samples/af_bella.wav');
const sample=(await readFile(file)).toString('base64');
const browser=await chromium.launch({channel:'chrome',args:['--use-fake-device-for-media-stream',
  '--use-fake-ui-for-media-stream','--use-file-for-fake-audio-capture='+file]});
await mkdir('.runtime/v23-shots',{recursive:true});
try{
 for(const [width,height] of [[1440,900],[1366,768],[390,844],[360,800]]){
  const p=await browser.newPage({viewport:{width,height}});
  const errors=[];
  p.on('pageerror',e=>{errors.push(e.message);console.error(e)});
  p.setDefaultTimeout(8000);
  let calls=0;
  p.on('request',r=>{if(r.url().endsWith('/assess'))calls++;});
  await p.addInitScript(()=>{
    window.liveURLs=new Set();
    const create=URL.createObjectURL.bind(URL),revoke=URL.revokeObjectURL.bind(URL);
    URL.createObjectURL=blob=>{const url=create(blob);liveURLs.add(url);return url;};
    URL.revokeObjectURL=url=>{liveURLs.delete(url);revoke(url);};
  });
  await p.goto('http://127.0.0.1:'+(process.env.PORT||31789));
  const shot=async name=>{
    const overflow=await p.evaluate(()=>[...document.querySelectorAll('.studio,.voiceEntry,.studioRow')].some(e=>e.scrollWidth>e.clientWidth+2));
    assert(!overflow,name);
    await p.screenshot({path:'.runtime/v23-shots/'+width+'-'+name+'.png'});
    console.log(width,name);
  };
  const close=()=>p.click('.studioTop button');
  await p.waitForSelector('#wizard[open]');
  await p.keyboard.press('Escape');
  await p.click('#settingsToggle');
  await p.waitForFunction(()=>kokoroVoices.length===28);
  await p.click('#library');
  assert.equal(await p.locator('.voiceEntry').count(),28);
  await shot('library');
  await p.click('.voiceEntry button');
  assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('lingua.favoriteVoices'))),['af_alloy']);
  await p.getByRole('button',{name:'Yêu thích',exact:true}).click();
  assert.equal(await p.locator('.voiceEntry').count(),1);
  await p.click('.voiceEntry button:nth-of-type(2)');
  await p.click('.voiceEntry button:nth-of-type(2)');
  await p.click('.voiceEntry button:last-child');
  assert.equal(await p.evaluate(()=>prefs.kokoro),'af_alloy');
  await p.waitForFunction(()=>!speech);
  await shot('selection');
  await close();await p.click('#settingsClose');
  if(width<760)await p.click('#menu');
  await p.click('#openLab');
  await shot('lab');
  if(width===1440){
    await p.getByRole('button',{name:'Thu âm',exact:true}).click();
    await p.waitForTimeout(2200);
    await p.getByRole('button',{name:'Dừng thu',exact:true}).click();
    await p.waitForSelector('.studioPrimary:enabled');
    await p.click('.studioPrimary');
    await p.waitForSelector('.labResult strong',{timeout:85000});
  }
  await close();
  await p.waitForFunction(()=>liveURLs.size===0);
  await p.evaluate(data=>{
    drawer(false);
    const blob=new Blob([Uint8Array.from(atob(data),s=>s.charCodeAt(0))],{type:'audio/wav'});
    const t=createTurn(blob,{practice:{...snapshot(),language:'en'},started:performance.now()-1800});
    t.transcript.textContent=t.text='What would you like to talk about today?';
    updateMenus();
  },sample);
  await p.locator('.turn-transcript').last().scrollIntoViewIfNeeded();
  await shot('chat');
  await p.getByText('Chấm phát âm',{exact:true}).last().click();
  await p.click('.studioPrimary');
  await p.waitForSelector('.scoreRing',{timeout:85000});
  await shot('result');
  await p.click('.labResult button');
  await p.getByText('Đoạn của tôi',{exact:true}).click();
  await p.waitForFunction(()=>turns.at(-1).audio.paused);
  await shot('word');
  const before=calls;
  await p.click('.studioPrimary');
  assert.equal(calls,before);
  await p.fill('.labText','Yesterday we visited the museum with our friends.');
  await p.click('.studioPrimary');
  await p.waitForSelector('.labResult strong');
  assert.equal(await p.locator('.scoreRing').count(),0);
  await shot('insufficient');
  await close();
  assert.equal(await p.locator('.turn-transcript').last().innerText(),'What would you like to talk about today?');
  await p.route('**/pronunciation/capabilities',r=>r.fulfill({json:{enabled:false}}));
  await p.getByText('Chấm phát âm',{exact:true}).last().click();
  await p.waitForSelector('.studioPrimary:disabled');
  await p.waitForTimeout(150);
  await shot('offline');
  assert.deepEqual(errors,[]);
  await p.close();
 }
}finally{await browser.close();}
