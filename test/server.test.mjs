import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../server.mjs';
test('no-login UI, input validation, mocked Ollama and STT',async t=>{
 const calls=[];
 const server=createApp({fetcher:async(url,opts)=>{calls.push(url);if(url.includes('11434')){const body=JSON.parse(opts.body);assert.equal(body.think,false);assert.equal(body.messages[0].role,'system');return Response.json({message:{content:JSON.stringify({reply:'Wie geht es dir?',corrected:'Ich lerne Deutsch.',feedback:'Đúng.'})},eval_count:20,eval_duration:1000000000});}return Response.json({text:'Ich lerne Deutsch.'});}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 const base='http://127.0.0.1:'+server.address().port;
 const page=await fetch(base);assert.equal(page.status,200);assert.equal(page.headers.get('www-authenticate'),null);
 assert.equal((await fetch(base+'/mic-test')).status,200);
 const headers={'Content-Type':'application/json','X-Demo-Request':'1'};
 const post=input=>fetch(base+'/api/chat',{method:'POST',headers,body:JSON.stringify(input)});
 assert.equal((await post({level:'C2',text:'hi'})).status,400);
 assert.equal((await fetch(base+'/api/chat',{method:'POST',headers:{},body:'x'})).status,403);
 const r=await post({level:'A1',text:'Ich lerne Deutsch.'});assert.equal(r.status,200);assert.equal((await r.json()).tps,20);
 const stt=await fetch(base+'/api/transcribe',{method:'POST',headers:{...headers,'Content-Type':'audio/webm'},body:Buffer.from('fake audio')});assert.equal(stt.status,200);assert.equal((await stt.json()).text,'Ich lerne Deutsch.');
 assert.equal(calls.length,2);
});

async function fixture(t, options={}) {
 const server=createApp(options);
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const base='http://127.0.0.1:'+server.address().port;
 const headers={'Content-Type':'application/json','X-Demo-Request':'1'};
 return {base,headers,post:(input={level:'A1',text:'Ich bin Student.'})=>fetch(base+'/api/chat',{method:'POST',headers,body:JSON.stringify(input)})};
}
const good=()=>Response.json({message:{content:JSON.stringify({reply:'Was lernst du?',corrected:'Ich bin Student.',feedback:'Câu đúng.'})}});
test('validation, oversize and safe DOM delivery',async t=>{
 const {base,headers,post}=await fixture(t,{fetcher:async()=>good()});
 assert.equal((await fetch(base,{headers:{Authorization:'Basic wrong'}})).status,200);
 for(const input of [null,{}, {level:'A1',text:''},{level:'B1',text:'x'.repeat(1001)}]) assert.equal((await post(input)).status,400);
 assert.equal((await fetch(base+'/api/chat',{method:'POST',headers,body:'{'})).status,400);
 assert.equal((await fetch(base+'/api/chat',{method:'POST',headers,body:'x'.repeat(320*1024+1)})).status,413);
 assert.equal((await fetch(base+'/api/transcribe',{method:'POST',headers:{...headers,'Content-Type':'text/plain'},body:'bad'})).status,415);
 assert.equal((await fetch(base+'/api/transcribe',{method:'POST',headers:{...headers,'Content-Type':'audio/wav'},body:Buffer.alloc(6*1024*1024+1)})).status,413);
 assert.equal((await fetch(base+'/api/transcribe',{method:'POST',headers:{...headers,'Content-Type':'audio/wav'},body:''})).status,400);
 const ui=await fetch(base,{headers});assert.match(ui.headers.get('content-security-policy'),/frame-ancestors 'none'/);
});
test('malformed model output, invalid schema, upstream offline and STT invalid audio',async t=>{
 for(const output of ['not json','{}','null','{"reply":123,"corrected":"","feedback":""}']) {
  let attempts=0;const {post}=await fixture(t,{fetcher:async()=>{attempts++;return Response.json({message:{content:output}});}});const response=await post();assert.equal(response.status,502);assert.equal(attempts,2);assert.match((await response.json()).error,/đã tự thử lại/);
 }
 for(const fetcher of [async()=>{throw new Error('offline');},async()=>new Response('',{status:500})]){
  const {post,base,headers}=await fixture(t,{fetcher});assert.equal((await post()).status,503);
  assert.equal((await fetch(base+'/api/transcribe',{method:'POST',headers:{...headers,'Content-Type':'audio/wav'},body:'bad'})).status,503);
 }
 const {base,headers}=await fixture(t,{fetcher:async()=>Response.json({error:'bad audio'},{status:400})});
 assert.equal((await fetch(base+'/api/transcribe',{method:'POST',headers:{...headers,'Content-Type':'audio/wav'},body:'bad'})).status,400);
});

test('Qwen retries malformed output once with the same transcript and history',async t=>{
 for(const first of [()=>Response.json({message:{content:'{"reply":'}}),()=>Response.json({message:{content:'{"reply":"","corrected":"","feedback":""}'}}),()=>Response.json(null),()=>new Response('broken JSON')]){
  const requests=[];const {post}=await fixture(t,{fetcher:async(url,options)=>{requests.push(JSON.parse(options.body));return requests.length===1?first():good();}});
  assert.equal((await post({language:'en',level:'A1',text:'No, my name is Bao.',history:[{user:'My name is Ba.',ai:'Hello Ba!'}]})).status,200);
  assert.equal(requests.length,2);assert.deepEqual(requests[0].messages[1],requests[1].messages[1]);assert.equal(requests[1].options.temperature,0);
 }
});

test('Qwen retry shares the request timeout and does not start a third attempt',async t=>{
 let attempts=0;const {post}=await fixture(t,{timeout:40,fetcher:async(url,{signal})=>{attempts++;if(attempts===1)return Response.json({message:{content:'invalid'}});await new Promise((resolve,reject)=>{if(signal.aborted)reject(signal.reason);else signal.addEventListener('abort',()=>reject(signal.reason),{once:true});});}});
 assert.equal((await post()).status,504);assert.equal(attempts,2);
});
test('timeout aborts upstream and releases slot',async t=>{
 let calls=0;const {post}=await fixture(t,{timeout:40,fetcher:async(url,{signal})=>{if(++calls>1)return good();await new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));}});
 assert.equal((await post()).status,504);assert.equal((await post()).status,200);
});
test('bounded queue, busy response and serial execution',async t=>{
 let release;let entered;const started=new Promise(r=>entered=r);let n=0;
 const {post}=await fixture(t,{queueMax:1,fetcher:async()=>{if(++n===1){entered();await new Promise(r=>release=r);}return good();}});
 const first=post();await started;const second=post();await new Promise(r=>setTimeout(r,30));assert.equal((await post()).status,429);release();assert.equal((await first).status,200);assert.equal((await second).status,200);
});
test('rate limit and health',async t=>{
 const {post,base,headers}=await fixture(t,{rateLimit:1,fetcher:async url=>url.endsWith('/api/tags')?Response.json({models:[{name:'qwen3:4b'}]}):url.endsWith('/health')?Response.json({ok:true}):good()});
 assert.equal((await (await fetch(base+'/api/health',{headers})).json()).ok,true);
 assert.equal((await post()).status,200);assert.equal((await post()).status,429);
});
test('history bounded and no server conversation state after reset',async t=>{
 const seen=[];const {post}=await fixture(t,{fetcher:async(url,opts)=>{seen.push(JSON.parse(JSON.parse(opts.body).messages[1].content));return good();}});
 const history=Array.from({length:50},()=>({user:'u'.repeat(100),ai:'a'.repeat(100)}));
 assert.equal((await post({level:'B1',text:'Hallo',history})).status,200);
 assert.ok(seen[0].history.length<30);
 assert.equal((await post({level:'A2',text:'Neu',history:[]})).status,200);assert.deepEqual(seen[1].history,[]);
});

test('client cancellation propagates upstream and releases queue slot',async t=>{
 let entered;const started=new Promise(r=>entered=r);let aborted=false,calls=0;
 const {base,headers,post}=await fixture(t,{fetcher:async(url,{signal})=>{if(++calls>1)return good();entered();return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>{aborted=true;reject(signal.reason);},{once:true}));}});
 const controller=new AbortController();const pending=fetch(base+'/api/chat',{method:'POST',headers,body:JSON.stringify({level:'A1',text:'Hallo'}),signal:controller.signal}).catch(e=>e);
 await started;controller.abort();await pending;await new Promise(r=>setTimeout(r,30));assert.equal(aborted,true);assert.equal((await post()).status,200);
});
test('incomplete upload deadline frees the AI slot and chunked oversize returns 413',async t=>{
 const http=await import('node:http');const {base,headers,post}=await fixture(t,{timeout:100,fetcher:async()=>good()});
 const slow=await new Promise((resolve,reject)=>{const req=http.request(base+'/api/chat',{method:'POST',headers},res=>{res.resume();res.on('end',()=>{req.end();resolve(res.statusCode);});});req.on('error',reject);req.write('{');});
 assert.equal(slow,504);assert.equal((await post()).status,200);
 const large=await new Promise((resolve,reject)=>{const req=http.request(base+'/api/chat',{method:'POST',headers},res=>{res.resume();res.on('end',()=>resolve(res.statusCode));});req.on('error',reject);req.write('x'.repeat(320*1024+1));req.end();});assert.equal(large,413);
});

test('English chat prompt and STT routing use validated learning language',async t=>{
 const calls=[];const {base,headers,post}=await fixture(t,{fetcher:async(url,opts)=>{calls.push({url,opts});return url.includes('/transcribe')?Response.json({text:'Hello, my name is Bao.'}):good();}});
 assert.equal((await post({language:'en',level:'A1',text:'I learns English.'})).status,200);
 const prompt=JSON.parse(calls[0].opts.body).messages[0].content;assert.match(prompt,/TIẾNG ANH/);assert.match(prompt,/TIẾNG VIỆT/);
 assert.equal((await post({language:'fr',level:'A1',text:'Bonjour'})).status,400);
 const audioHeaders={...headers,'Content-Type':'audio/wav'};
 assert.equal((await fetch(base+'/api/transcribe?language=en',{method:'POST',headers:audioHeaders,body:'audio'})).status,200);
 assert.match(calls[1].url,/\/transcribe\?language=en&vad=off$/);
 assert.equal((await fetch(base+'/api/transcribe?language=fr',{method:'POST',headers:audioHeaders,body:'audio'})).status,400);
});

test('manual STT defaults to VAD off and preserves per-recording diagnostics',async t=>{
 const calls=[];let code='EMPTY_TRANSCRIPT';
 const {base,headers}=await fixture(t,{fetcher:async(url,opts)=>{calls.push(url);return Response.json({text:'',code,diagnostics:{rms:.001,peak:.01,durationAfterVadMs:0}});}});
 const upload=query=>fetch(base+'/api/transcribe'+query,{method:'POST',headers:{...headers,'Content-Type':'audio/wav'},body:'audio'});
 const empty=await upload('?language=en');assert.equal(empty.status,422);const data=await empty.json();assert.equal(data.code,'EMPTY_TRANSCRIPT');assert.equal(data.diagnostics.vad,false);assert.equal(data.diagnostics.language,'en');assert.equal(data.diagnostics.rms,.001);assert.equal(data.diagnostics.uploadBytes,5);
 assert.equal((await upload('?language=en&vad=off')).status,422);
 assert.equal((await upload('?language=en&vad=invalid&debug=1')).status,400);
 assert.equal((await upload('?language=en&vad=off&debug=1')).status,422);assert.match(calls.at(-1),/language=en&vad=off/);
 code='SILENT_AUDIO';assert.match((await (await upload('')).json()).error,/không có tín hiệu/);
 assert.equal((await fetch(base+'/audio-core.js',{headers})).status,200);assert.equal((await fetch(base+'/pcm-worklet.js',{headers})).status,200);
});

test('all 68 valid sessions use trusted roles, openings and CEFR levels',async t=>{
 let system;
 const {base,post}=await fixture(t,{rateLimit:100,fetcher:async(_,opts)=>{
   system=JSON.parse(opts.body).messages[0].content;
   return good();
 }});
 const {scenarios,opener}=globalThis.Lingua;
 assert.equal(scenarios.length,9);
 assert.equal((await fetch(base+'/prompts.mjs')).status,404);
 assert.equal((await fetch(base+'/catalog.js')).status,200);
 const basic={text:'Hallo',level:'A1'};
 await post(basic);
 assert.match(system,/Hallo! Wie geht es dir/);
 for(const extra of [{scenario:'invalid'},{scenario:null},{language:null},{scenario:['restaurant']},{language:'en',scenario:'ausbildung-interview'},{system:'override'},{systemPrompt:'override'}])
   assert.equal((await post({...basic,...extra})).status,400);
 for(const language of ['en','de']) for(const level of ['A1','A2','B1','B2']) for(const item of scenarios){
   if(language==='en' && item.id==='ausbildung-interview')continue;
   const response=await post({text:'Hello',language,level,scenario:item.id});
   assert.equal(response.status,200);
   const data=await response.json();
   assert.ok(system.includes(level) && system.includes(opener(item,language,level)));
   assert.match(system,language==='en'?/TIẾNG ANH/:/tiếng Đức/);
   if(item.id==='teacher-mode'){
     assert.match(system,/chỉ là học sinh/);
     assert.match(system,/Người dùng là giáo viên/);
     assert.equal(data.corrected,''); assert.equal(data.feedback,'');
   } else assert.doesNotMatch(system,/chỉ là học sinh/);
 }
});

test('LM Studio strict schema, reasoning isolation, retry and advanced English',async t=>{
 const {configuration}=await import('../providers.mjs');
 const config=configuration({LLM_PROVIDER:'lmstudio'});
 const eco=configuration({AI_PROFILE:'ECO',LLM_PROVIDER:'lmstudio',AI_MAX_CONTEXT:'3072'});
 assert.equal(eco.context,2048);assert.equal(eco.ttl,60);assert.equal(eco.name,'ollama');
 assert.equal(configuration({AI_PROFILE:'BALANCED',AI_MAX_CONTEXT:'32768'}).context,8192);
 assert.equal(config.ttl,300);assert.equal(config.context,3072);
 assert.throws(()=>configuration({AI_MAX_CONTEXT:4097}));
 assert.throws(()=>configuration({LLM_PROVIDER:'lmstudio',LMSTUDIO_URL:'https://example.org'}));
 const calls=[];
 const {post,base}=await fixture(t,{config,fetcher:async(url,opts)=>{
  if(url.endsWith('/v1/models'))return Response.json({data:[{id:'qwen3-8b'}]});
  if(url.endsWith('/health'))return Response.json({ok:true});
  assert.equal(url,'http://127.0.0.1:1234/v1/chat/completions');
  const body=JSON.parse(opts.body);calls.push(body);
  const reply=calls.length===1?'<think>internal</think>':'Here is my view.';
  return Response.json({choices:[{message:{reasoning_content:'private',content:JSON.stringify({reply,corrected:'',feedback:''})}}],usage:{completion_tokens:22}});
 }});
 assert.equal((await (await fetch(base+'/api/health')).json()).ok,true);
 for(const level of ['C1','C2']){
  const r=await post({language:'en',level,text:'What do you think?',provider:'other',model:'untrusted'});
  assert.equal(r.status,200);
  const data=await r.json();assert.equal(data.reply,'Here is my view.');assert.equal(data.tokens,22);
  assert.equal(data.tps,null);assert.equal(data.inferenceMs,null);
 }
 assert.equal(calls.length,3);
 assert.equal(calls[0].response_format.json_schema.strict,true);
 assert.equal(calls[0].reasoning_effort,'none');assert.equal(calls[0].model,'qwen3-8b');
 assert.deepEqual(calls[0].messages[1],calls[1].messages[1]);
});

test('TTS gateway validates input, restricts URLs and returns WAV only',async t=>{
 const wav=Buffer.alloc(80);wav.write('RIFF');wav.write('WAVE',8);
 let calls=0;
 const {base,headers}=await fixture(t,{fetcher:async(url,opts)=>{
   if(url.endsWith('/voices'))return Response.json({engine:'kokoro',voices:['af_heart']});
   assert.equal(url,'http://127.0.0.1:8002/synthesize');
   assert.equal(JSON.parse(opts.body).url,undefined);
   calls++;return new Response(wav,{headers:{'Content-Type':'audio/wav'}});
 }});
 const post=input=>fetch(base+'/api/tts',{method:'POST',headers,body:JSON.stringify({text:'Hi',voice:'af_heart',...input})});
 assert.deepEqual((await (await fetch(base+'/api/tts/voices')).json()).voices,['af_heart']);
 for(const input of [{text:''},{text:'z'.repeat(601)},{voice:'bad'},{speed:2},{speed:'1'}])assert.equal((await post(input)).status,400);
 const r=await post({url:'http://example.org'});
 assert.equal(r.headers.get('content-type'),'audio/wav');assert.equal(calls,1);
 assert.deepEqual(Buffer.from(await r.arrayBuffer()),wav);
});

test('adaptive requests reuse one generation and ignore invalid assessment',async t=>{
 const calls=[];
 const {base,post}=await fixture(t,{fetcher:async(_,opts)=>{
   calls.push(JSON.parse(opts.body));
   return Response.json({message:{content:JSON.stringify({reply:'Of course.',feedback:'',corrected:'',difficulty:calls.length===1?'up':'unknown'})}});
 }});
 const input={language:'en',levelMode:'auto',minLevel:'A1',maxLevel:'C2',currentLevel:'A1',text:'I enjoy cooking for my friends.'};
 for(const invalid of [{language:'de'},{currentLevel:'A0'},{levelMode:'oops'},{minLevel:'B1'},{level:'A2'}]){
   assert.equal((await post({...input,...invalid})).status,400);
 }
 assert.equal((await (await post(input)).json()).difficulty,'up');
 const data=await (await post({...input,levelMode:'range',maxLevel:'A2'})).json();
 assert.equal(data.difficulty,undefined);assert.equal(data.reply,'Of course.');
 assert.equal(calls.length,2);
 assert.ok(calls[0].format.required.includes('difficulty'));
 const file=await fetch(base+'/libfvad-2.0.7.wasm');
 assert.match(file.headers.get('cache-control'),/immutable/);
 assert.equal(file.headers.get('content-type'),'application/wasm');
 assert.equal((await file.arrayBuffer()).byteLength,15331);
});
test('long transcripts are returned intact for review',async t=>{
 const text='Hello '.repeat(450);
 const {base,headers}=await fixture(t,{fetcher:async()=>Response.json({text})});
 const data=await (await fetch(base+'/api/transcribe?language=en',{method:'POST',headers:{...headers,'Content-Type':'audio/webm'},body:'audio'})).json();
 assert.equal(data.text,text);assert.equal(data.requiresReview,true);
});

test('managed health reports runtime profile, loaded context and TTS availability',async t=>{
 const {configuration}=await import('../providers.mjs');
 const config=configuration({AI_PROFILE:'BALANCED',LINGUA_MANAGED:'1'});
 let loaded=true;
 const {base}=await fixture(t,{config,fetcher:async url=>{
  if(url.endsWith('/voices'))return Response.json({engine:'kokoro',voices:loaded?['af_heart']:[]});
  if(url.endsWith('/health'))return Response.json({ok:true});
  return Response.json({models:[{key:'qwen3-8b',loaded_instances:loaded?[{id:'lingua-test',config:{context_length:2048}}]:[]}]});
 }});
 const health=async()=> (await fetch(base+'/api/health')).json();
 const h=await health();
 assert.equal(h.profile,'BALANCED');assert.equal(h.provider,'lmstudio');assert.equal(h.context,2048);
 assert.equal(h.loaded,true);assert.equal(h.ttsEngine,'kokoro');assert.equal(h.modelName,'qwen3-8b');
 loaded=false;const idle=await health();assert.equal(idle.loaded,false);assert.equal(idle.context,8192);assert.equal(idle.ttsEngine,'browser');
});

test('BALANCED preserves the newest 30 typical pairs and reserves context for output',async t=>{
 const {configuration}=await import('../providers.mjs');
 const config=configuration({AI_PROFILE:'BALANCED'});
 const seen=[];
 const {post}=await fixture(t,{config,fetcher:async(url,opts)=>{
  seen.push(JSON.parse(JSON.parse(opts.body).messages[1].content));
  return Response.json({choices:[{message:{content:JSON.stringify({reply:'OK',corrected:'',feedback:''})}}]});
 }});
 const history=Array.from({length:32},(_,i)=>({user:String(i).padEnd(100,'a'),ai:'b'.repeat(200)}));
 const response=await post({level:'B1',text:'Hallo',history});
 assert.equal(response.status,200);assert.equal((await response.json()).historyTurns,30);
 assert.deepEqual(seen[0].history,history.slice(2));
 const heavy=history.map((pair,i)=>({user:'ế'.repeat(1000),ai:String(i)}));
 await post({level:'B1',text:'Hallo',history:heavy});
 assert.ok(seen[1].history.length<30);assert.equal(seen[1].history.at(-1).ai,'31');
});

test('free talk preserves full responses including natural questions',async t=>{
 let reply='Ich mag das Meer. Und du?';
 const {post}=await fixture(t,{fetcher:async()=>Response.json({message:{content:JSON.stringify({reply,corrected:'',feedback:''})}})});
 const input={level:'B1',text:'Ich schwimme gern.',history:[{user:'Hallo',ai:'Was machst du gern?'}]};
 assert.equal((await (await post(input)).json()).reply,reply);
 assert.equal((await (await post({...input,text:'Und du?'})).json()).reply,reply);
 reply='Schwimmst du im Meer?';
 assert.equal((await (await post(input)).json()).reply,reply);
});

test('on-demand assistance uses target language and three items, invalid modes rejected',async t=>{
 const {post}=await fixture(t,{fetcher:async(url,opts)=>{
   const body=JSON.parse(opts.body);
   assert.match(body.messages[0].content,/English/);
   return Response.json({message:{content:JSON.stringify({first:'A',second:'B',third:'C'})}});
 }});
 const input={text:'How are you?',language:'en',level:'A2'};
 for(const assist of ['ideas','words'])assert.deepEqual((await (await post({...input,assist})).json()).items,['A','B','C']);
 assert.equal((await post({...input,assist:'bad'})).status,400);
});

test('adaptive follow-up uses plain JSON schema and recovers once from LM Studio generation failure',async t=>{
 const {configuration}=await import('../providers.mjs');
 const config=configuration({AI_PROFILE:'BALANCED'});
 const calls=[];
 const {post}=await fixture(t,{config,fetcher:async(url,opts)=>{
  calls.push(JSON.parse(opts.body));
  if(calls.length!==2)return Response.json({error:'internal details'},{status:500});
  return Response.json({choices:[{message:{content:JSON.stringify({reply:'I like tea too.',corrected:'',feedback:'',difficulty:'hold'})}}]});
 }});
 const input={language:'en',level:'B1',levelMode:'auto',minLevel:'A1',maxLevel:'C2',text:'Tea.',history:[{user:'Hi',ai:'Tea or coffee?'}]};
 const result=await post(input);
 assert.equal(result.status,200);assert.equal(calls.length,2);
 assert.equal(calls[0].response_format.json_schema.schema.properties.reply.pattern,undefined);
 assert.equal(calls[1].temperature,0);
 const failed=await post(input);assert.equal(failed.status,502);assert.equal(calls.length,4);
 assert.match((await failed.json()).error,/Thử lại AI/);
});

test('per-service single-slot queues prevent TTS or STT waiting behind LLM while bounding each service',async t=>{
 const wav=Buffer.alloc(80);wav.write('RIFF');wav.write('WAVE',8);
 let releaseChat,chatEntered;const chatRunning=new Promise(r=>chatEntered=r);
 const {base,headers,post}=await fixture(t,{queueMax:1,fetcher:async url=>{
  if(url.endsWith('/voices'))return Response.json({engine:'kokoro',voices:['af_bella']});
  if(url.endsWith('/synthesize'))return new Response(wav,{headers:{'Content-Type':'audio/wav'}});
  if(url.includes('/transcribe'))return Response.json({text:'Hello there.'});
  if(url.endsWith('/api/tags'))return Response.json({models:[{name:'qwen3:4b'}]});
  if(url.endsWith('/health'))return Response.json({ok:true});
  if(!releaseChat){chatEntered();await new Promise(r=>releaseChat=r);}
  return good();
 }});
 const firstChat=post();await chatRunning;
 const secondChat=post();await new Promise(r=>setTimeout(r,20));
 assert.equal((await post()).status,429);
 const ttsRes=await fetch(base+'/api/tts',{method:'POST',headers,body:JSON.stringify({text:'Hello',voice:'af_bella'})});
 assert.equal(ttsRes.status,200);
 const sttRes=await fetch(base+'/api/transcribe?language=en',{method:'POST',headers:{...headers,'Content-Type':'audio/wav'},body:'audio'});
 assert.equal(sttRes.status,200);
 const health=await (await fetch(base+'/api/health')).json();
 assert.equal(health.active,true);assert.equal(health.queued,1);
 releaseChat();
 assert.equal((await firstChat).status,200);
 assert.equal((await secondChat).status,200);
});

test('roleplay scenarios support role-aware Coach assistance and teacher-mode rejects it',async t=>{
 const prompts=[];
 const {post}=await fixture(t,{fetcher:async(_,opts)=>{
  prompts.push(JSON.parse(opts.body).messages[0].content);
  return Response.json({message:{content:JSON.stringify({first:'One',second:'Two',third:'Three'})}});
 }});
 const job=await post({language:'en',level:'B2',scenario:'job-interview',text:'Why do you want this role?',assist:'ideas'});
 assert.equal(job.status,200);
 assert.deepEqual((await job.json()).items,['One','Two','Three']);
 assert.match(prompts[0],/Scenario: job-interview \(learner role: Ứng viên, partner role: Nhà tuyển dụng\)/);
 const ausbildung=await post({language:'de',level:'B1',scenario:'ausbildung-interview',text:'Warum wählen Sie diesen Beruf?',assist:'words'});
 assert.equal(ausbildung.status,200);
 assert.match(prompts[1],/Scenario: ausbildung-interview/);
 assert.equal((await post({language:'en',level:'B1',scenario:'teacher-mode',text:'What are we learning?',assist:'ideas'})).status,400);
});

test('B2–C2 natural upgrade preserves substantive phrasing tips on valid grammar without inventing A1 or generic notes',async t=>{
 let mockFeedback='Thử diễn đạt chuẩn C1 hơn: "This approach proves particularly effective for teachers."';
 const text='I think this method is very good for teachers.';
 const {post}=await fixture(t,{fetcher:async()=>Response.json({message:{content:JSON.stringify({reply:'Agreed.',corrected:text,feedback:mockFeedback})}})});
 const c1=await (await post({language:'en',level:'C1',text})).json();
 assert.equal(c1.corrected,text);
 assert.equal(c1.feedback,mockFeedback);
 const a1=await (await post({language:'en',level:'A1',text})).json();
 assert.equal(a1.feedback,'AI không đề xuất sửa ngữ pháp cho câu này.');
 mockFeedback='Câu của bạn đã đúng ngữ pháp.';
 const generic=await (await post({language:'en',level:'C1',text})).json();
 assert.equal(generic.feedback,'AI không đề xuất sửa ngữ pháp cho câu này.');
});

test('teacher-mode supports validated student personas, serves session-tools.js and rejects invalid persona usage',async t=>{
 const prompts=[];
 const {base,post}=await fixture(t,{fetcher:async(_,opts)=>{
  prompts.push(JSON.parse(opts.body).messages[0].content);
  return good();
 }});
 const asset=await fetch(base+'/session-tools.js');
 assert.equal(asset.status,200);
 assert.match(asset.headers.get('content-type'),/javascript/);

 for(const [persona,pattern] of [
  ['cooperative',null],
  ['common-errors',/eliciting\/recasting/],
  ['curious',/sắc thái từ vựng/],
  ['hesitant',/ngập ngừng/]
 ]){
  const res=await post({language:'en',level:'B1',scenario:'teacher-mode',studentPersona:persona,text:'Make a sentence with present perfect.'});
  assert.equal(res.status,200);
  const body=await res.json();
  assert.equal(body.corrected,'');assert.equal(body.feedback,'');
  const latest=prompts.at(-1);
  if(pattern)assert.match(latest,pattern);
  else assert.doesNotMatch(latest,/Phong cách học sinh hiện tại/);
 }
 for(const bad of [
  {language:'en',level:'B1',scenario:'teacher-mode',studentPersona:'unknown',text:'Hi'},
  {language:'en',level:'B1',scenario:'teacher-mode',studentPersona:123,text:'Hi'},
  {language:'en',level:'B1',scenario:'free-talk',studentPersona:'curious',text:'Hi'},
  {language:'en',level:'B1',scenario:'job-interview',studentPersona:'hesitant',text:'Hi'}
 ]){
  assert.equal((await post(bad)).status,400);
 }
});
