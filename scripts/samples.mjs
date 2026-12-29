import {mkdir,writeFile} from 'node:fs/promises';
import {localURL} from '../providers.mjs';
const base=localURL(process.env.TTS_URL,'http://127.0.0.1:8002');
const {voices}=await (await fetch(base+'/voices',{redirect:'error'})).json();
await mkdir('.runtime/voice-samples',{recursive:true});
for(const voice of voices){
  if (!/^[ab][fm]_[a-z]+$/.test(voice)) throw Error('Invalid voice');
  const r=await fetch(base+'/synthesize',{method:'POST',headers:{'Content-Type':'application/json'},
    redirect:'error',signal:AbortSignal.timeout(15000),
    body:JSON.stringify({voice,speed:1,text:'What would you like to talk about today?'})});
  const wav=Buffer.from(await r.arrayBuffer());
  if (!r.ok || wav.length<=44 || wav.toString('ascii',8,12)!=='WAVE') throw Error(voice+' failed');
  await writeFile('.runtime/voice-samples/'+voice+'.wav',wav);
  console.log(voice,wav.length);
}
