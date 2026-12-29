import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {withPlayback} from './playback.mjs';
import {pathToFileURL} from 'node:url';

export const cases = [
  ['en','B2','How do you usually unwind after a long day?'],
  ['en','C2','Should public libraries lend tools as well as books? Give one concrete trade-off.'],
  ['en','B1','She go to work every day.'],
  ['en','C1','What is a more natural way to say I am very busy this week?'],
  ['en','C2','Suggest two precise alternatives to the word important in a policy debate.'],
  ['en','C1','I would have called you if I had known about the delay.'],
  ['en','C1','Which of my preferences should shape the itinerary most?',[
    ['I prefer walking.','What about food?'],['I love fresh bread.','Do you like art?'],
    ['I enjoy sculpture.','How long can you stay?'],['Just two days.','Where will you stay?'],
    ['Near the river.','Any budget limits?'],['Under 100 euros.','We can keep it affordable.']
  ].map(([user,ai])=>({user,ai}))],
  ['en','B2','What would you do differently if you could start your career again?'],
  ['de','A1','Ich lernen Deutsch.'],['de','B2','Welche Vorteile hat eine Ausbildung?']
].map(([language,level,text,history=[]])=>({language,level,text,history}));

export function stats(values) {
  const sorted=values.filter(Number.isFinite).sort((a,b)=>a-b);
  const at=p=>sorted[Math.ceil(p*sorted.length)-1]??null;
  return {n:sorted.length,p50:at(.5),p95:at(.95)};
}

export async function measure(base, engine, playback) {
  const headers={'X-Demo-Request':'1','Content-Type':'application/json'};
  const rows=[];
  const fixture=await readFile('.runtime/english-test.wav').catch(()=>null);
  const health=await (await fetch(base+'/api/health')).json();
  const voices=(await (await fetch(base+'/api/tts/voices')).json()).voices;
  if(engine==='kokoro' && !voices.includes('af_heart')) throw Error('Kokoro unavailable. Use npm run benchmark -- browser for chat-only measurements.');
  const local=engine==='kokoro' && voices.includes('af_heart');
  const post=async(path,data,type='application/json')=>{
    const r=await fetch(base+'/api/'+path,{method:'POST',headers:{...headers,'Content-Type':type},
      body:typeof data==='object'&&!Buffer.isBuffer(data)?JSON.stringify(data):data,signal:AbortSignal.timeout(75000)});
    if (!r.ok) throw Error(path+' HTTP '+r.status);
    return r;
  };
  for (const input of cases) {
    const start=performance.now();
    const result=await (await post('chat',input)).json();
    const chat=Math.round(performance.now()-start);
    if(!result.reply || /<\/?think/i.test(JSON.stringify(result))) throw Error('Invalid reply');
    const useLocal=local && input.language==='en';
    const audio=useLocal ? Buffer.from(await (await post('tts',{text:result.reply,voice:'af_heart',speed:1})).arrayBuffer()) : null;
    const tts=useLocal ? Math.round(performance.now()-start-chat) : null;
    const played=playback ? await playback(input.language,result.reply,audio) : null;
    rows.push({chat,tts,play:played?Math.round(performance.now()-start):null,tps:result.tps,
      tokens:result.tokens,queue:result.queueMs,decode:result.inferenceMs});
  }
  // A separate round trip, with real transcription used as the next chat input.
  const chain=[];
  if(fixture) for(let i=0;i<3;i++){
    const start=performance.now();
    const stt=await (await post('transcribe?language=en',fixture,'audio/wav')).json();
    const transcribed=performance.now();
    const {reply}=await (await post('chat',{text:stt.text,language:'en',level:'B2'})).json();
    const audio=local ? Buffer.from(await (await post('tts',{text:reply,voice:'af_heart',speed:1})).arrayBuffer()) : null;
    const played=playback ? await playback('en',reply,audio) : null;
    chain.push({stt:Math.round(transcribed-start),endToEnd:played?Math.round(performance.now()-start):null});
  }
  const summary=Object.fromEntries(['chat','tts','play','tps','stt','endToEnd'].map(k=>[k,stats([...rows,...chain].map(r=>r[k]))]));
  const report={provider:health.provider,engine:local?'kokoro':'browser',summary,rows,chain};
  await mkdir('.runtime',{recursive:true});
  await writeFile('.runtime/'+health.provider+'-'+report.engine+'.json',JSON.stringify(report,null,2));
  console.log(JSON.stringify(summary));
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const port=Number(process.env.PORT||31789);
  if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid PORT');
  const base='http://127.0.0.1:'+port;
  const engine=process.argv[2]||'kokoro';
  if(!['kokoro','browser'].includes(engine)) throw Error('Use kokoro or browser');
  if(process.env.PLAYWRIGHT_PATH) await withPlayback(base,play=>measure(base,engine,play));
  else await measure(base,engine);
}
