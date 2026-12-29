import {createRequire} from 'node:module';

// Optional local Playwright installation. Never use a remote speech voice in the benchmark.
export async function withPlayback(base,measure) {
  const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH);
  const browser=await chromium.launch({channel:'chrome',headless:true,
    args:['--autoplay-policy=no-user-gesture-required']});
  try {
    const page=await browser.newPage();
    await page.goto(base+'/mic-test');
    await page.evaluate(()=>speechSynthesis.getVoices().length);
    await page.waitForTimeout(500);
    await measure((lang,text,audio)=>page.evaluate(({lang,text,data})=>new Promise(resolve=>{
      const url=data && URL.createObjectURL(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'audio/wav'}));
      const player=url ? new Audio(url) : new SpeechSynthesisUtterance(text);
      const timer=setTimeout(()=>finish(false),3000);
      function finish(ok) {
        clearTimeout(timer);
        player.onerror=null;
        if(url) {
          player.pause();
          URL.revokeObjectURL(url);
        } else speechSynthesis.cancel();
        resolve(ok);
      }
      player.onerror=()=>finish(false);
      if(url) {
        player.onplaying=()=>finish(true);
        player.play().catch(()=>finish(false));
      } else {
        player.voice=speechSynthesis.getVoices().find(v=>v.localService && v.lang.startsWith(lang));
        if(!player.voice)return finish(false);
        player.onstart=()=>finish(true);
        speechSynthesis.speak(player);
      }
    }),{lang,text,data:audio?.toString('base64')}));
  } finally { await browser.close(); }
}
