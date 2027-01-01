// Chrome checks for recording ownership, transcript provenance and cache identity.
// Run after QA v23, or separately with the gateway on localhost.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright');
const file=resolve('.runtime/voice-samples/af_bella.wav');
const browser=await chromium.launch({channel:'chrome',args:['--use-fake-device-for-media-stream',
  '--use-fake-ui-for-media-stream','--use-file-for-fake-audio-capture='+file]});
try{
  const real=process.argv.includes('--live');
  const bear=real?execFileSync(resolve('.runtime/pron/Scripts/python.exe'),['-B','-c',
    "import sys,tarfile; a=tarfile.open('.runtime/speechocean.tar.gz','r|gz'); sys.stdout.buffer.write(next(a.extractfile(m).read() for m in a if m.name.endswith('/000010011.WAV')))"]).toString('base64'):null;
  const sample=(await readFile(file)).toString('base64');
  await mkdir('.runtime/v23-shots',{recursive:true});
  for(const width of [1440,390]){
    const p=await browser.newPage({viewport:{width,height:width===390?844:900}});
    const errors=[],requests=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.goto('http://127.0.0.1:'+(process.env.PORT||31789));
    await p.waitForSelector('#wizard[open]');
    await p.keyboard.press('Escape');
    if(real){
      await p.evaluate(data=>{
        const blob=new Blob([Uint8Array.from(atob(data),s=>s.charCodeAt(0))],{type:'audio/wav'});
        const turn=createTurn(blob,{practice:{...snapshot(),language:'en'},started:performance.now()-2580});
        turn.text='We call it pear.';
        return openLab(turn);
      },bear);
      await p.click('.studioPrimary');
      await p.waitForSelector('.labEvidence',{timeout:85000});
      assert.match(await p.locator('.labEvidence').innerText(),/bear/i);
      assert.equal(await p.locator('.labResult .attention').count()>0,true);
      await p.locator('.labResult').scrollIntoViewIfNeeded();
      assert.equal(await p.evaluate(()=>[...document.querySelectorAll('.studio,.labResult,.labEvidence')].every(e=>e.scrollWidth<=e.clientWidth+1)),true);
      await p.screenshot({path:'.runtime/v23-shots/'+width+'-pear.png'});
      await p.click('.studioTop button');
      await p.waitForSelector('.studio',{state:'detached'});
    }
    await p.route('**/pronunciation/assess',async route=>{
      requests.push(route.request().headers());
      await route.fulfill({json:{reliable:false,reasons:['silent'],words:[],scores:{}}});
    });
    await p.evaluate(data=>{
      const blob=new Blob([Uint8Array.from(atob(data),s=>s.charCodeAt(0))],{type:'audio/wav'});
      const t=createTurn(blob,{practice:{...snapshot(),language:'en'},started:performance.now()-1800});
      t.original='Original transcript';
      t.text='Edited transcript';
      t.corrected='Corrected text';
      return openLab(t);
    },sample);
    const click=name=>p.getByRole('button',{name,exact:true}).last().click();
    const assess=async()=>{
      await p.click('.studioPrimary');
      await p.waitForSelector('.labResult strong');
    };
    await assess();
    await assess();
    assert.equal(requests.length,1);
    assert.equal(decodeURIComponent(requests[0]['x-original']),'Original transcript');
    assert.equal(decodeURIComponent(requests[0]['x-reference']),'Edited transcript');
    await p.evaluate(()=>{
      window.realMic=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia=async()=>{throw Error('QA denied');};
    });
    await click('Luyện lại');
    await p.waitForSelector('.studioPrimary:disabled');
    await click('Dùng lại bản thu trước');
    await p.getByText('Đang sử dụng bản thu trước',{exact:true}).waitFor();
    await assess();
    assert.equal(requests.length,1);
    await p.evaluate(()=>{navigator.mediaDevices.getUserMedia=window.realMic;});
    for(let i=0;i<2;i++){
      await click('Luyện lại');
      await p.waitForFunction(()=>typeof capture?.test==='function'&&capture.recorder.state==='recording');
      if(i===0)await p.evaluate(()=>{window.oldReceiver=capture.test;});
      else await p.evaluate(()=>window.oldReceiver(new Blob(['stale'])));
      await p.waitForTimeout(850);
      await click('Dừng thu');
      await assess();
      assert.equal(requests.length,2+i);
      assert.equal(requests.at(-1)['x-mode'],'read-aloud');
      assert.equal(requests.at(-1)['x-original']||'','');
    }
    assert.equal(await p.evaluate(()=>turns.at(-1).text),'Edited transcript');
    assert.deepEqual(errors,[]);
    await p.close();
    console.log(width,'restore, late callback, edited reference and fresh Blob PASS');
  }
}finally{await browser.close();}
