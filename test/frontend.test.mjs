import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const sources=await Promise.all(['catalog.js','audio-core.js','conversation.js','player.js','experience.js','app.js'].map(name=>readFile(new URL('../public/'+name,import.meta.url),'utf8')));
const settle=async()=>{for(let i=0;i<25;i++)await Promise.resolve();};
async function browser(localStorage={getItem:()=>'{"language":"de"}',setItem(){}}){
 const elements=new Map(),tracks=[],constraints=[],calls=[],recorders=[],contexts=[],worklets=[],utterances=[],revoked=[],createdWhileLive=[];
 let now=0,serial=0,amplitude=0;const timers=new Map(),frames=new Map();
 function element(id=''){
  const values={level:'A1',language:'de',mode:'auto',threshold:'-42',silence:'1800'};
  return {id,paused:true,value:values[id]||'',checked:['autoplay','autosend','previewFirst','micProcessing'].includes(id),disabled:false,textContent:'',children:[],options:[],width:800,height:110,hidden:false,
   append(...xs){for(const x of xs)if(typeof x==='object')x.parent=this;this.children.push(...xs);},remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);},replaceChildren(...xs){this.children=xs;this.options=xs;},add(x){this.options.push(x);},get length(){return this.options.length;},
   setAttribute(key,value){this[key]=value;},focus(){this.focused=true;},pause(){this.paused=true;},load(){},removeAttribute(key){delete this[key];},async play(){this.paused=false;this.onplay?.();},getContext(){return {clearRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){}};}};
 }
 const get=id=>{if(!elements.has(id))elements.set(id,element(id));return elements.get(id);};
 class Recorder{
  static isTypeSupported(){return true;}
  constructor(stream,opts){this.stream=stream;this.mimeType=opts?.mimeType||'audio/webm';this.state='inactive';recorders.push(this);}
  start(){this.state='recording';}
  stop(){this.state='inactive';this.done=Promise.resolve().then(()=>{this.ondataavailable?.({data:new Blob(['audio'])});return this.onstop?.();});}
 }
 function node(){return {connections:[],connect(other){this.connections.push(other);},disconnect(){this.disconnected=true;}};}
 class Context{
  constructor(){this.state='suspended';this.sampleRate=16000;this.audioWorklet={addModule:async()=>{}};contexts.push(this);}
  async resume(){if(harness.blockMeter)return new Promise(()=>{});this.state='running';}async suspend(){this.state='suspended';}async close(){this.state='closed';}
  createMediaStreamSource(){return node();}
  createAnalyser(){return {...node(),fftSize:2048,getFloatTimeDomainData(samples){samples.fill(amplitude);}};}
 }
 class Worklet{
  constructor(ctx,name,options){this.options=options;this.port={onmessage:null,postMessage(){},close(){this.closed=true;}};worklets.push(this);}
  disconnect(){this.disconnected=true;}
 }
 const synth={voices:[],getVoices(){return this.voices;},addEventListener(){},cancel(){},speak(u){utterances.push(u);}};
 const harness={response:null,delayMic:null};
 const context=vm.createContext({localStorage,document:{getElementById:get,createElement:()=>element(),createElementNS:()=>element(),addEventListener(name,fn){this[name]=fn;},hidden:false},Option:class{constructor(text,value){this.text=text;this.value=value;}},window:{MediaRecorder:Recorder,AudioContext:Context,AudioWorkletNode:Worklet,speechSynthesis:synth,addEventListener(){}},navigator:{mediaDevices:{async getUserMedia(c){constraints.push(c);if(harness.delayMic)await harness.delayMic;const track={label:'USB microphone',enabled:true,muted:false,readyState:'live',stops:0,getSettings:()=>({deviceId:'selected-mic',sampleRate:48000,channelCount:1}),stop(){this.stops++;this.readyState='ended';}};tracks.push(track);return {getTracks:()=>[track],getAudioTracks:()=>[track]};},async enumerateDevices(){return [{kind:'audioinput',deviceId:'selected-mic',label:'USB mic'}];},addEventListener(){}}},MediaRecorder:Recorder,SpeechSynthesisUtterance:class{constructor(text){this.text=text;}},Blob,AbortSignal,AbortController,DOMException,URLSearchParams,URL:{createObjectURL:()=> {createdWhileLive.push(tracks.at(-1)?.stops===0);return 'blob:test-'+(++serial);},revokeObjectURL:url=>revoked.push(url)},performance:{now:()=>now},setTimeout:(fn,ms)=>{const id=++serial;timers.set(id,{fn,at:now+ms});return id;},clearTimeout:id=>timers.delete(id),setInterval:()=>0,requestAnimationFrame:fn=>{const id=++serial;frames.set(id,fn);return id;},cancelAnimationFrame:id=>frames.delete(id),fetch:async(path,opts)=>{calls.push({path,opts});if(harness.response)return harness.response(path,opts);return Response.json(path==='/api/health'?{ok:true}:path.startsWith('/api/transcribe')?{text:'Ich lernen Deutsch.',ms:20,diagnostics:{rms:.02}}:{corrected:'Ich lerne Deutsch.',feedback:'Sửa động từ.',reply:'Warum lernst du Deutsch?',ms:30,queueMs:0,tokens:15,tps:100});}});
 for(const source of sources)vm.runInContext(source,context);await settle();
 async function advance(ms){const end=now+ms;while(true){const item=[...timers].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!item)break;now=item[1].at;timers.delete(item[0]);item[1].fn();await settle();}now=end;await settle();}
 async function pcm(level,ms){for(let passed=0;passed<ms;passed+=64){now+=64;worklets.at(-1)?.port.onmessage?.({data:new Float32Array(1024).fill(level)});await settle();}}
 async function frame(level){amplitude=level;now+=16;const pending=[...frames.values()];frames.clear();for(const fn of pending)fn();await settle();}
 return {timers,frames,get,tracks,constraints,calls,recorders,contexts,worklets,utterances,revoked,createdWhileLive,synth,harness,context,advance,pcm,frame,state:()=>vm.runInContext('state',context)};
}
function voices(b){b.synth.voices=[{lang:'de-DE',voiceURI:'de',name:'German',localService:true},{lang:'en-US',voiceURI:'en',name:'English',localService:true}];}


test('listening-first mode hides and reveals AI text globally and per message and persists',async()=>{
 let saved;
 const storage={getItem:()=>saved||'{"language":"en"}',setItem:(_,v)=>saved=v};
 const b=await browser(storage);b.get('autoplay').checked=false;
 const greeting=vm.runInContext('greeting',b.context);
 assert.equal(b.get('hideAiText').checked,false);
 assert.equal(greeting.textEl.hidden,false);
 assert.equal(greeting.maskNote.hidden,true);
 assert.equal(greeting.listenToggle['aria-pressed'],'false');
 assert.equal(greeting.reveal.hidden,true);

 // Turn on listening-first mode from the visible welcome toggle.
 greeting.listenToggle.onclick();
 assert.equal(b.get('hideAiText').checked,true);
 assert.equal(JSON.parse(saved).hideAiText,true);
 assert.equal(greeting.textEl.hidden,true);
 assert.equal(greeting.maskNote.hidden,false);
 assert.equal(greeting.listenToggle['aria-pressed'],'true');

 // Peeking at the opener reveals only it and shows the re-hide button.
 greeting.maskNote.onclick();
 assert.equal(greeting.textEl.hidden,false);
 assert.equal(greeting.maskNote.hidden,true);
 assert.equal(greeting.reveal.hidden,false);

 // New AI replies inherit the global listening-first preference.
 b.get('transcript').value='Hello!';
 await b.get('send').onclick();await settle();
 const reply=vm.runInContext('replies[0]',b.context);
 assert.equal(reply.textEl.hidden,true);
 assert.equal(reply.maskNote.hidden,false);
 assert.equal(reply.copy.hidden,true);
 assert.equal(reply.reveal['aria-pressed'],'true');

 // Revealing one reply does not disable the global preference.
 reply.reveal.onclick();
 assert.equal(reply.textEl.hidden,false);
 assert.equal(reply.copy.hidden,false);
 assert.equal(b.get('hideAiText').checked,true);
 assert.equal(JSON.parse(saved).hideAiText,true);

 // Reload preserves the saved listening-first preference.
 const reloaded=await browser(storage);
 assert.equal(reloaded.get('hideAiText').checked,true);
 assert.equal(vm.runInContext('greeting',reloaded.context).textEl.hidden,true);
});

test('two mic presses publish complete audio before cleanup/upload and auto-run one STT/LLM turn',async()=>{
 const b=await browser();b.get('autoplay').checked=false;b.get('mic').value='selected-mic';
 await b.get('talk').onclick();await b.frame(.02);assert.equal(b.state(),'RECORDING');assert.equal(b.constraints[0].audio.deviceId.exact,'selected-mic');
 b.recorders[0].ondataavailable({data:new Blob(['first-'])});
 let playerExisted=false,trackReleased=false;b.harness.response=async(path)=>{if(path.startsWith('/api/transcribe')){playerExisted=b.get('chat').children[0]?.children.some(x=>x.className==='voiceRow');trackReleased=b.tracks[0].stops===1;return Response.json({text:'Ich lerne Deutsch.',ms:20,diagnostics:{rms:.02}});}return Response.json({reply:'Was lernst du?',corrected:'Ich lerne Deutsch.',feedback:'Đúng.',ms:30});};
 await b.get('talk').onclick();await settle();const turn=vm.runInContext('turns[0]',b.context);
 assert.equal(await turn.blob.text(),'first-audio');assert.equal(playerExisted,true);assert.equal(trackReleased,true);assert.equal(b.createdWhileLive[0],true);assert.equal(turn.transcript.textContent,'Ich lerne Deutsch.');assert.equal(turn.audio.src,turn.url);turn.audio.muted=true;turn.audio.volume=0;await turn.play.onclick();assert.equal(turn.audio.muted,false);assert.equal(turn.audio.volume,1);
 assert.equal(b.calls.filter(x=>x.path.startsWith('/api/transcribe')).length,1);assert.equal(b.calls.filter(x=>x.path==='/api/chat').length,1);assert.equal(b.worklets.length,0);assert.equal(b.state(),'IDLE');
});
test('recordings from several turns keep independent URLs across next recording, language switch and stop',async()=>{
 const b=await browser();b.get('autoplay').checked=false;
 await b.get('talk').onclick();await b.get('talk').onclick();await settle();const first=vm.runInContext('turns[0]',b.context);
 b.get('language').value='en';b.get('language').onchange();await b.get('talk').onclick();await b.get('talk').onclick();await settle();const second=vm.runInContext('turns[1]',b.context);
 assert.notEqual(first.url,second.url);assert.equal(first.audio.src,first.url);assert.equal(b.revoked.length,0);assert.equal(second.language,'en');assert.match(b.calls.filter(x=>x.path.startsWith('/api/transcribe')).at(-1).path,/language=en/);
 await b.get('cancel').onclick();assert.equal(b.revoked.length,0);await b.get('reset').onclick();assert.deepEqual(b.revoked.sort(),[first.url,second.url].sort());
});
test('Stop while recording waits for final data and keeps a player with retry instead of discarding',async()=>{
 const b=await browser();await b.get('talk').onclick();const stop=b.get('cancel').onclick();await b.recorders[0].done;await stop;
 const turn=vm.runInContext('turns[0]',b.context);assert.ok(turn.blob.size>0);assert.equal(turn.audio.controls,false);assert.equal(turn.audio.hidden,true);assert.ok(turn.play);assert.equal(turn.error.hidden,false);assert.equal(turn.retry.disabled,false);assert.equal(b.calls.filter(x=>x.path.startsWith('/api/transcribe')).length,0);assert.equal(b.revoked.length,0);
});
test('Whisper empty/error and Ollama failure remain attached to the original audio and can retry',async()=>{
 for(const failure of ['empty','timeout','llm']){
  const b=await browser();b.get('autoplay').checked=false;
  b.harness.response=async(path,opts)=>{if(path.startsWith('/api/transcribe')){if(failure==='empty')return Response.json({error:'Bản thu im lặng',code:'SILENT_AUDIO',diagnostics:{rms:0,peak:0}},{status:422});if(failure==='timeout')return new Promise((resolve,reject)=>opts.signal.addEventListener('abort',()=>reject(new DOMException('Timeout','AbortError')),{once:true}));return Response.json({text:'Hello!',ms:20});}return Response.json({error:'Ollama offline'},{status:503});};
  await b.get('talk').onclick();await b.get('talk').onclick();await settle();if(failure==='timeout')await b.advance(130000);
  const turn=vm.runInContext('turns[0]',b.context),url=turn.url;assert.equal(turn.audio.src,url);assert.equal(turn.error.hidden,false);assert.equal(b.revoked.length,0);if(failure==='llm')assert.equal(turn.transcript.textContent,'Hello!');
  const sttCalls=b.calls.filter(x=>x.path.startsWith('/api/transcribe')).length;
  if(failure==='llm')assert.equal(turn.retry.textContent,'Thử lại AI');
  b.harness.response=null;await turn.retry.onclick();await settle();assert.equal(turn.url,url);assert.equal(turn.error.hidden,true);assert.equal(turn.transcript.textContent,failure==='llm'?'Hello!':'Ich lernen Deutsch.');
  assert.equal(b.calls.filter(x=>x.path.startsWith('/api/transcribe')).length,sttCalls+(failure==='llm'?0:1));
  if(failure==='llm')assert.equal(JSON.parse(b.calls.filter(x=>x.path==='/api/chat').at(-1).opts.body).text,'Hello!');
 }
});
test('stopping a pending backend request never removes audio or locks the mic',async()=>{
 const b=await browser();let entered;const started=new Promise(r=>entered=r);b.harness.response=async(path,opts)=>new Promise((resolve,reject)=>{entered();opts.signal.addEventListener('abort',()=>reject(new DOMException('Stop','AbortError')),{once:true});});
 await b.get('talk').onclick();await b.get('talk').onclick();await started;await b.get('cancel').onclick();await settle();
 const turn=vm.runInContext('turns[0]',b.context);assert.equal(turn.audio.src,turn.url);assert.equal(turn.error.hidden,false);assert.equal(b.get('talk').disabled,false);assert.equal(b.revoked.length,0);
});
test('TTS reads only the AI reply, is replayable and never starts recording the next turn',async()=>{
 const b=await browser();voices(b);await b.get('talk').onclick();await b.get('talk').onclick();await settle();assert.equal(b.state(),'SPEAKING');assert.equal(b.tracks[0].stops,1);
 const reply=vm.runInContext('replies[0]',b.context);assert.equal(b.utterances[0].text,reply.text);b.utterances[0].onstart();b.utterances[0].onend();await settle();await b.advance(2000);assert.equal(b.tracks.length,1);assert.equal(b.state(),'IDLE');
 const replay=reply.replay.onclick();await settle();assert.equal(b.utterances.length,2);b.utterances[1].onerror();await replay;assert.equal(reply.ttsError.hidden,false);assert.equal(vm.runInContext('turns[0].audio.src',b.context),vm.runInContext('turns[0].url',b.context));
});

test('late browser voices load before speaking; missing voices and speech error codes are explicit',async()=>{
 const b=await browser();b.get('autoplay').checked=false;await b.get('talk').onclick();await b.get('talk').onclick();await settle();
 const reply=vm.runInContext('replies[0]',b.context);
 const delayed=reply.replay.onclick();await settle();assert.equal(b.utterances.length,0);
 b.synth.voices=[{lang:'de_DE',voiceURI:'late-de',name:'German',localService:true}];await b.advance(100);
 assert.equal(b.utterances.length,1);assert.equal(b.utterances[0].voice.voiceURI,'late-de');assert.match(b.get('voiceStatus').textContent,/1 giọng/);
 b.utterances[0].onerror({error:'not-allowed'});await delayed;assert.match(reply.ttsError.textContent,/not-allowed/);
 b.synth.voices=[];const empty=reply.replay.onclick();await b.advance(2100);await empty;assert.match(reply.ttsError.textContent,/chưa cung cấp giọng đọc nào/);assert.equal(b.state(),'IDLE');
 b.synth.voices=[{lang:'en-US',voiceURI:'en',name:'English',localService:true}];const wrongLanguage=reply.replay.onclick();await b.advance(2100);await wrongLanguage;assert.match(reply.ttsError.textContent,/Có 1 giọng nhưng chưa có tiếng Đức/);assert.equal(b.utterances.length,1);
 const reload=b.get('reloadVoices').onclick();voices(b);await b.advance(100);await reload;assert.equal(b.get('reloadVoices').disabled,false);assert.match(b.get('voiceStatus').textContent,/1 giọng/);
});

test('cancelling while voices load never plays stale AI after a new recording starts',async()=>{
 const b=await browser();b.get('autoplay').checked=false;await b.get('talk').onclick();await b.get('talk').onclick();await settle();
 const reply=vm.runInContext('replies[0]',b.context),play=reply.replay.onclick();await settle();
 await b.get('talk').onclick();voices(b);await b.advance(100);await play;assert.equal(b.utterances.length,0);assert.equal(b.state(),'RECORDING');
});
test('a suspended waveform meter cannot prevent raw recording and the 60s safety stop preserves audio',async()=>{
 const b=await browser();b.harness.blockMeter=true;b.get('autoplay').checked=false;await b.get('talk').onclick();assert.equal(b.recorders[0].state,'recording');await b.advance(60000);await b.recorders[0].done;await settle();
 assert.equal(vm.runInContext('turns.length',b.context),1);assert.equal(b.tracks[0].stops,1);assert.equal(b.worklets.length,0);
});
test('cancelling microphone permission and clearing a conversation suppress late callbacks',async()=>{
 const b=await browser();let release;b.harness.delayMic=new Promise(r=>release=r);const opening=b.get('talk').onclick();await settle();await b.get('cancel').onclick();release();await opening;assert.equal(b.tracks[0].stops,1);assert.equal(vm.runInContext('turns.length',b.context),0);
 b.harness.delayMic=null;await b.get('talk').onclick();await b.get('cancel').onclick();await b.get('reset').onclick();assert.equal(vm.runInContext('turns.length',b.context),0);
});

const selectScenario=(b,id)=>b.get('scenarios').children.find(x=>x.className==='choice '+id).onclick();
const send=async(b,text)=>{b.get('transcript').value=text;await b.get('send').onclick();};
const latestChat=b=>JSON.parse(b.calls.filter(c=>c.path==='/api/chat').at(-1).opts.body);

test('scenario, level and language changes isolate retries while retaining audio',async()=>{
 const b=await browser(); b.get('autoplay').checked=false;
 selectScenario(b,'restaurant');
 await send(b,'Kaffee');
 await b.get('talk').onclick(); await b.get('talk').onclick(); await settle();
 const original=latestChat(b);
 assert.equal(original.history[0].user,'Kaffee');
 const first=vm.runInContext('turns[0]',b.context);
 selectScenario(b,'shopping'); await send(b,'Hemd');
 assert.deepEqual(latestChat(b).history,[]);
 b.get('level').value='B2'; b.get('level').onchange();
 await send(b,'Preis'); assert.deepEqual(latestChat(b).history,[]);
 b.get('language').value='en'; b.get('language').onchange();
 await send(b,'Hat'); assert.deepEqual(latestChat(b).history,[]);
 await first.retry.onclick();
 assert.deepEqual(latestChat(b),original);
 assert.equal(b.calls.at(-2).path,'/api/transcribe?language=de');
 await send(b,'Price');
 assert.deepEqual(latestChat(b).history.map(x=>x.user),['Hat']);
 assert.equal(first.audio.src,first.url); assert.equal(b.revoked.length,0);
});

test('cancel and reset ignore a late response even if transport ignores abort',async()=>{
 const b=await browser(); b.get('autoplay').checked=false;
 let release;
 b.harness.response=()=>new Promise(r=>release=r);
 const pending=send(b,'Late');
 assert.equal(b.get('scenarios').children[0].disabled,true);
 await b.get('cancel').onclick(); await b.get('reset').onclick();
 b.harness.response=null; selectScenario(b,'travel'); await send(b,'Neu');
 release(Response.json({reply:'stale'})); await pending;
 await send(b,'Weiter');
 assert.deepEqual(latestChat(b).history.map(x=>x.user),['Neu']);
 assert.equal(vm.runInContext('replies.length',b.context),2);
});

test('preferences validate storage, restore local voices by language and exclude conversations',async()=>{
 for(const raw of ['{','null','{"language":"constructor","level":"Z9","scenario":"bad","rate":4,"autoplay":0}']){
   const b=await browser({getItem:()=>raw,setItem(){throw Error();}});
   assert.equal(b.get('language').value,'en');assert.equal(b.get('level').value,'A1');
   assert.equal(b.get('autoplay').checked,true);assert.equal(b.get('rate').value,1);
   b.get('soundToggle').onclick();
 }
 let saved;
 const storage={getItem:()=>saved,setItem:(_,value)=>saved=value};
 const b=await browser(storage);voices(b);
 b.synth.voices.push({lang:'en-GB',name:'UK',voiceURI:'uk',localService:true});
 for(const [lang,voice] of [['de','de'],['en','uk']]){
   b.get('language').value=lang;b.get('language').onchange();
   b.get('voice').value=voice;b.get('voice').onchange();
 }
 b.get('rate').value='1.25'; b.get('rate').oninput(); b.get('soundToggle').onclick();
 await send(b,'private text'); selectScenario(b,'shopping');
 assert.doesNotMatch(saved,/private text|history|transcript|blob/i);
 assert.deepEqual(JSON.parse(saved).voices,{de:'de',en:'uk'});
 const next=await browser(storage);voices(next);await next.advance(100);
 assert.equal(next.get('voice').value,'en');assert.equal(next.get('rate').value,1.25);
 next.synth.voices=b.synth.voices;await next.get('reloadVoices').onclick();
 assert.equal(next.get('voice').value,'uk');
 assert.equal(next.get('autoplay').checked,false);
});

test('end-to-speech timing waits for onstart and ignores replay',async()=>{
 const b=await browser();voices(b);await b.get('talk').onclick();await b.get('talk').onclick();await settle();
 assert.doesNotMatch(b.get('metrics').textContent,/→ TTS/);
 await b.advance(237);b.utterances[0].onstart();b.utterances[0].onend();await settle();
 assert.match(b.get('metrics').textContent,/→ TTS 237 ms/);
 const replay=vm.runInContext('replies[0]',b.context).replay.onclick();
 await b.advance(100);b.utterances[1].onstart();b.utterances[1].onend();await replay;
 assert.match(b.get('metrics').textContent,/→ TTS 237 ms/);
});

test('new users get English, Kokoro and advanced levels, German stays on browser voice',async()=>{
 const b=await browser({getItem:()=>null,setItem(){}});
 assert.equal(b.get('language').value,'en');
 assert.equal(b.get('rate').value,1);
 b.harness.response=async()=>Response.json({voices:['af_heart','am_michael','af_bella']});
 await vm.runInContext('discoverVoices()',b.context);
 assert.equal(b.get('voice').value,'af_bella');
 assert.equal(b.get('engine').value,'kokoro');
 b.get('level').value='C2';b.get('level').onchange();
 b.get('language').value='de';b.get('language').onchange();
 assert.equal(b.get('level').value,'B2');
 assert.equal(b.get('engine').value,'browser');
 assert.equal(b.get('engineField').hidden,true);
});

test('Kokoro late response is discarded, error falls back once, replay and mic release audio',async()=>{
 const b=await browser({getItem:()=>null,setItem(){}});
 voices(b);
 const players=[];
 b.context.Audio=class{
  constructor(url){this.src=url;players.push(this);}
  play(){this.onplaying();return Promise.resolve();}
  pause(){this.paused=true;}
  removeAttribute(){this.src='';}
  load(){}
 };
 b.harness.response=async()=>Response.json({voices:['af_heart']});
 await vm.runInContext('discoverVoices()',b.context);
 let release;
 b.harness.response=()=>new Promise(resolve=>release=resolve);
 const waiting=b.get('previewVoice').onclick();
 await b.get('cancel').onclick();
 release(new Response('late'));await waiting;
 assert.equal(players.length,0);assert.equal(b.utterances.length,0);
 b.harness.response=async()=>new Response('',{status:503});
 const failed=b.get('previewVoice').onclick();await settle();
 assert.equal(b.utterances.length,1);
 b.utterances[0].onend();await failed;
 b.harness.response=async(path,opts)=>{
  if(path==='/api/chat')return Response.json({reply:'Only this.',feedback:'Private',corrected:'Never read'});
  assert.equal(path,'/api/tts');assert.equal(JSON.parse(opts.body).text,'Only this.');
  return new Response('wave');
 };
 const sent=send(b,'test');await settle();
 assert.equal(players.length,1);
 const replay=vm.runInContext('replies[0].replay.onclick()',b.context);
 await settle();assert.equal(players[0].paused,true);assert.equal(players.length,2);
 await b.get('talk').onclick();await sent;await replay;
 assert.equal(players[1].paused,true);
 assert.equal(b.revoked.length,2);assert.equal(b.utterances.length,1);
 assert.equal(b.state(),'RECORDING');
});

const inspect=(b,code)=>vm.runInContext(code,b.context);
const vadWasm=await WebAssembly.compile(await readFile(new URL('../public/libfvad-2.0.7.wasm',import.meta.url)));
function vad(b){
 b.context.wasm=vadWasm;
 inspect(b,'vadModule=wasm;controls()');
}
async function say(b){
 await settle();
 inspect(b,'for(let i=0;i<14;i++)capture.gate.frame(true,performance.now());for(let i=0;i<8;i++)capture.gate.frame(false,performance.now())');
 await b.frame(0);
}
test('first run, existing preferences, device denial and private sample',async()=>{
 const b=await browser({getItem:()=>null,setItem(){}});
 assert.equal(inspect(b,'prefs.selection'),'auto');
 assert.equal(b.tracks.length,0);
 b.context.navigator.mediaDevices.getUserMedia=async()=>{throw Error('denied')};
 await b.get('permission').onclick();
 assert.equal(b.state(),'ERROR');assert.equal(b.get('talk').disabled,false);
 const old=await browser({getItem:()=>JSON.stringify({language:'de',level:'B1',mic:'selected-mic',voices:{de:'voice'},rate:1.1}),setItem(){}});
 assert.equal(old.get('mic').value,'selected-mic');assert.equal(inspect(old,'prefs.selection'),'fixed');
 await old.get('sample').onclick();await old.advance(5000);
 assert.equal(old.tracks[0].stops,1);assert.equal(old.get('chat').children.length,0);
 assert.equal(old.calls.filter(c=>c.opts?.method==='POST').length,0);
 assert.equal(old.get('sampleAudio').hidden,false);
});
test('range and manual difficulty preserve history, audio and respect bounds',async()=>{
 const b=await browser();b.get('autoplay').checked=false;
 b.get('learning').value='A2–B1';b.get('learning').onchange();
 await b.get('talk').onclick();await b.get('talk').onclick();await settle();
 b.get('harder').onclick();b.get('harder').onclick();
 await send(b,'Hallo');
 assert.equal(latestChat(b).level,'B1');assert.equal(latestChat(b).history.length,1);
 b.get('easier').onclick();b.get('easier').onclick();
 assert.equal(inspect(b,'plan.currentLevel'),'A2');assert.equal(b.revoked.length,0);
});
test('each recording limit stops once, including concurrent finish',async()=>{
 for(const duration of [30,60,120]){
  const b=await browser();b.get('autoplay').checked=false;
  b.get('duration').value=duration;b.get('duration').onchange();
  await b.get('talk').onclick();await b.advance(duration*1000-5016);await b.frame(0);
  assert.equal(b.get('remaining')['data-tone'],'end');
  const atLimit=b.advance(5000);await inspect(b,'finishCapture()');await atLimit;
  assert.equal(b.recorders.length,1);assert.equal(b.tracks[0].stops,1);
  assert.equal(b.calls.filter(c=>c.path.startsWith('/api/transcribe')).length,1);
 }
});
test('countdown clears on resumed speech, discard and redo never upload old audio',async()=>{
 const b=await browser();vad(b);
 await b.get('talk').onclick();await say(b);
 assert.equal(b.get('countdown').hidden,false);
 inspect(b,'for(let i=0;i<12;i++)capture.gate.frame(true,performance.now())');await b.frame(0);
 assert.equal(b.get('countdown').hidden,true);
 await b.advance(2000);await b.frame(0);assert.equal(b.tracks[0].stops,0);
 await say(b);await b.get('redo').onclick();
 assert.equal(b.tracks.length,2);assert.equal(b.tracks[0].stops,1);
 await say(b);await b.get('discard').onclick();
 assert.equal(b.tracks[1].stops,1);assert.equal(b.get('chat').children.length,0);
 assert.equal(b.calls.filter(c=>c.opts.method==='POST').length,0);
 assert.equal(b.timers.size,0);assert.equal(b.frames.size,0);
});
test('no speech and short impulses do not upload, hidden tab cannot resume',async()=>{
 const b=await browser();vad(b);
 await b.get('talk').onclick();await settle();
 inspect(b,'capture.gate.frame(true,1);capture.gate.frame(false,20)');
 await b.advance(15000);await b.frame(0);
 assert.equal(b.tracks[0].stops,1);assert.equal(b.get('chat').children.length,0);
 await b.get('talk').onclick();b.context.document.hidden=true;
 b.context.document.visibilitychange();await settle();
 b.context.document.hidden=false;b.context.document.visibilitychange();await settle();
 assert.equal(b.tracks.length,2);assert.equal(b.tracks[1].stops,1);
 assert.equal(b.calls.filter(c=>c.opts.method==='POST').length,0);
});
test('draft edits, undo paired audio plus reply and restore prior context',async()=>{
 const b=await browser();b.get('autoplay').checked=false;
 await send(b,'First');
 b.get('review').checked=true;b.get('review').onchange();
 await b.get('talk').onclick();await b.get('talk').onclick();await settle();
 assert.equal(b.state(),'REVIEWING');assert.equal(b.calls.filter(c=>c.path==='/api/chat').length,1);
 const t=inspect(b,'draft');t.editor.value='Edited';t.editor.oninput();
 await t.submit.onclick();assert.equal(latestChat(b).text,'Edited');
 assert.equal(t.original,'Ich lernen Deutsch.');assert.equal(t.metadata.edited,true);
 await t.undo.onclick();
 assert.equal(b.get('chat').children.length,2);
 assert.deepEqual(b.revoked,[t.url]);await send(b,'After');
 assert.deepEqual(latestChat(b).history.map(x=>x.user),['First']);
 await b.get('talk').onclick();await b.get('talk').onclick();await settle();
 const draft=inspect(b,'draft');await draft.remove.onclick();
 assert.equal(b.revoked.length,2);assert.equal(inspect(b,'draft'),null);
});
test('hands-free: five turns, no live tracks during speech, pause neutralizes late end',async()=>{
 const b=await browser();voices(b);vad(b);
 const start=b.get('hands').onclick();await settle();
 assert.equal(b.tracks.length,0);b.utterances[0].onend();await start;
 for(let i=0;i<5;i++){
  assert.equal(b.tracks.length,i+1);
  await say(b);await b.advance(2500);await b.frame(0);await settle();
  assert.equal(b.state(),'SPEAKING');
  assert.equal(b.tracks[i].stops,1);
  if(i<4){b.utterances.at(-1).onend();await settle();}
 }
 await b.get('pause').onclick();b.utterances.at(-1).onend();await settle();
 assert.equal(b.state(),'PAUSED');assert.equal(b.tracks.length,5);
 assert.equal(b.calls.filter(c=>c.path==='/api/chat').length,5);
 assert.equal(b.frames.size,0);assert.equal(b.timers.size,0);
 await b.get('resume').onclick();assert.equal(b.tracks.length,6);
 await b.get('endHands').onclick();assert.equal(b.tracks[5].stops,1);
});
test('hands-free speech error pauses without recording',async()=>{
 const b=await browser();voices(b);vad(b);
 const opening=b.get('hands').onclick();await settle();b.utterances[0].onerror();await opening;
 assert.equal(b.state(),'PAUSED');assert.equal(b.tracks.length,0);
});

test('sensitivity is validated, saved independently and visible in debug',async()=>{
 let saved;
 const b=await browser({getItem:()=>'{"language":"de","delay":800,"sensitivity":"bad"}',setItem:(_,s)=>saved=JSON.parse(s)});
 vad(b);
 assert.equal(b.get('sensitivity').value,'balanced');
 b.get('sensitivity').value='noise';b.get('sensitivity').onchange();
 assert.equal(saved.sensitivity,'noise');assert.equal(saved.delay,1500);
 b.get('debug').checked=true;await b.get('talk').onclick();await say(b);
 assert.equal(JSON.parse(b.get('debugData').textContent).vad.mode,3);
 await b.get('discard').onclick();
});

async function handsBrowser(){
 const b=await browser();voices(b);vad(b);
 const start=b.get('hands').onclick();await settle();b.utterances[0].onend();await start;
 return b;
}
const uploads=b=>b.calls.filter(c=>c.path.startsWith('/api/transcribe'));
async function miss(b,code,status=422){
 b.harness.response=async()=>Response.json({code,error:'test',diagnostics:{rms:.02}},{status});
 await say(b);await b.advance(2500);await b.frame(0);await settle();
}
test('hands-free thinking keeps mic open without posting silence, timeout releases it',async()=>{
 const b=await handsBrowser();
 assert.equal(b.get('waitSeconds').value,'60');
 assert.equal(b.get('status').textContent,'Đến lượt bạn');
 await b.advance(10000);await b.frame(0);
 assert.equal(b.get('status').textContent,'Bạn cứ từ từ suy nghĩ nhé');
 await b.advance(10000);await b.frame(0);
 assert.equal(b.get('status').textContent,'Tôi vẫn đang lắng nghe...');
 assert.equal(b.get('recordInfo').hidden,true);
 await b.advance(40000);
 assert.equal(b.state(),'PAUSED');assert.equal(b.tracks[0].stops,1);
 assert.equal(b.get('chat').children.length,0);assert.equal(uploads(b).length,0);
 assert.equal(b.timers.size,0);assert.equal(b.frames.size,0);
});
test('20s and 50s thinking leave full 60s to speak, WAV retains onset only once',async()=>{
 for(const delay of [20000,50000]){
  const b=await handsBrowser();await b.advance(delay);
  inspect(b,'capture.pre.push(new Float32Array(16000));capture.pre.push(new Float32Array(4000).fill(.25))');
  await say(b);
  inspect(b,'for(let i=0;i<12;i++)capture.gate.frame(true,performance.now())');
  await b.advance(59999);assert.equal(uploads(b).length,0);
  await b.advance(1);assert.equal(uploads(b).length,1);
  const wav=uploads(b)[0].opts.body;assert.equal(wav.type,'audio/wav');
  assert.equal(wav.size,44+2*10240);
  assert.equal(new DataView(await wav.arrayBuffer()).getInt16(wav.size-2,true),8192);
  await b.get('endHands').onclick();
 }
});
test('three recognized 422 codes recover with fresh streams until the third miss',async()=>{
 const b=await handsBrowser();
 for(const [i,code] of ['EMPTY_TRANSCRIPT','SILENT_AUDIO','NO_SPEECH_AFTER_VAD'].entries()){
  await miss(b,code);assert.equal(b.get('chat').children.length,0);
  assert.equal(inspect(b,'turns.length'),0);assert.equal(b.tracks[i].stops,1);
  assert.equal(b.state(),i===2?'PAUSED':'WAITING_FOR_SPEECH');
  await b.advance(401);
  if(i<2)assert.equal(inspect(b,'capture.wait.error.code'),code);
 }
 assert.equal(b.tracks.length,3);assert.equal(uploads(b).length,3);
 assert.equal(b.calls.filter(c=>c.path==='/api/chat').length,0);
 assert.equal(b.get('lastMiss').hidden,false);assert.equal(b.timers.size,0);
});
test('pause, end, reset and hidden tab cancel pending no-speech recovery',async()=>{
 for(const action of ['pause','endHands','reset','hidden']){
  const b=await handsBrowser();await miss(b,'SILENT_AUDIO');
  if(action==='hidden'){b.context.document.hidden=true;b.context.document.visibilitychange();}
  else await b.get(action).onclick();
  await b.advance(1000);assert.equal(b.tracks.length,1);assert.equal(b.revoked.length,1);
  assert.equal(b.timers.size,0);
 }
});
test('a failed turn cannot renew the original thinking deadline',async()=>{
 const b=await handsBrowser();await b.advance(57000);await miss(b,'EMPTY_TRANSCRIPT');
 await b.advance(600);assert.equal(b.state(),'PAUSED');assert.equal(uploads(b).length,1);
});
test('unexpected 422, HTTP 503 and network failure retain audio and report errors',async()=>{
 for(const status of [422,503,0]){
  const b=await handsBrowser();
  if(status)await miss(b,status===422?'INVALID_AUDIO':'EMPTY_TRANSCRIPT',status);
  else{
   b.harness.response=async()=>{throw Error('Network');};
   await say(b);await b.advance(2500);await b.frame(0);
  }
  assert.equal(b.state(),'ERROR');assert.equal(inspect(b,'turns.length'),1);
  assert.equal(b.tracks.length,1);
 }
});

test('immediate speech can continue through the playback guard, brief echo cannot',async()=>{
 for(const continued of [true,false]){
  const b=await handsBrowser();
  assert.equal(b.constraints[0].audio.echoCancellation,true);
  const s=inspect(b,'capture'),feed=inspect(b,'feedVoice');
  for(let t=0;t<360;t+=20)feed(s,s.gate,true,t,.05,true);
  assert.equal(s.gate.detected,undefined);
  feed(s,s.gate,continued,360,continued?.05:0,continued);
  assert.equal(s.gate.detected,continued?360:undefined);
  await b.get('endHands').onclick();
 }
});
test('wait preference validation and complete speech reset the recovery budget',async()=>{
 let saved;
 const b=await browser({getItem:()=>'{"language":"de","waitSeconds":999}',setItem:(_,v)=>saved=JSON.parse(v)});
 assert.equal(b.get('waitSeconds').value,'60');
 b.get('waitSeconds').value='30';b.get('waitSeconds').onchange();
 assert.equal(saved.waitSeconds,30);
 voices(b);vad(b);
 const start=b.get('hands').onclick();await settle();b.utterances[0].onend();await start;
 await miss(b,'EMPTY_TRANSCRIPT');await b.advance(401);
 assert.equal(inspect(b,'capture.wait.failures'),1);
 b.harness.response=null;await say(b);await b.advance(2500);await b.frame(0);
 b.utterances.at(-1).onend();await settle();
 assert.equal(inspect(b,'capture.wait.failures'),0);
 assert.equal(inspect(b,'capture.wait.until-capture.wait.since'),30000);
 await b.get('endHands').onclick();
});

async function message(language='de'){
 const b=await browser({getItem:()=>JSON.stringify({language,level:'A1',autoplay:false}),setItem(){}});
 voices(b);b.get('autoplay').checked=false;
 await b.get('talk').onclick();await b.advance(2300);await b.get('talk').onclick();await settle();
 const t=inspect(b,'turns[0]');t.compare.onclick();
 return {b,t};
}
test('voice player handles unknown metadata, seek, pause, resume, replay and competing recordings',async()=>{
 const {b,t}=await message();
 assert.equal(t.peaks,undefined); // No OfflineAudioContext: usable slider remains.
 t.audio.duration=Infinity;t.paint();t.seek.value=500;t.seek.oninput();
 assert.equal(t.audio.currentTime,t.metadata.durationMs/2000);
 await t.play.onclick();assert.equal(t.audio.paused,false);
 await t.play.onclick();assert.equal(t.audio.paused,true);
 await t.play.onclick();assert.equal(t.audio.currentTime,1.15);
 t.audio.ended=true;t.audio.onended();await t.play.onclick();assert.equal(t.audio.currentTime,0);
 await b.get('talk').onclick();await b.get('talk').onclick();await settle();
 const second=inspect(b,'turns[1]');await t.mine.onclick();await second.play.onclick();
 assert.ok(t.audio.paused);assert.equal(second.audio.paused,false);
 await b.get('reset').onclick();assert.equal(b.revoked.length,2);
});
test('comparison waits for actual ended + 500ms, isolates corrections, rate and original language',async()=>{
 const {b,t}=await message();const count=b.calls.length;
 const history=inspect(b,'history');const original=t.text;
 b.get('language').value='en';b.get('language').onchange();
 t.sampleInput.value='Wie geht es dir?';t.sampleInput.oninput();t.sampleSpeed.value='0.85';
 await t.both.onclick();await b.advance(3000);assert.equal(b.utterances.length,0);
 t.audio.onended();await b.advance(499);assert.equal(b.utterances.length,0);
 await b.advance(1);const u=b.utterances[0];assert.equal(u.lang,'de-DE');assert.equal(u.rate,.85);
 assert.equal(u.text,'Wie geht es dir?');assert.equal(t.text,original);
 assert.equal(history[0].user,original);assert.equal(b.calls.length,count);
 u.onend();await settle();assert.equal(inspect(b,'listening'),null);
 t.sampleInput.value=' ';t.sampleInput.oninput();assert.equal(t.model.disabled,true);
});
test('cancel comparison during gap via stop, mic, reset or hidden tab',async()=>{
 for(const action of ['stop','talk','reset','hidden']){
  const {b,t}=await message();await t.both.onclick();t.audio.onended();
  if(action==='stop')t.stopSample.onclick();
  else if(action==='hidden'){b.context.document.hidden=true;b.context.document.visibilitychange();}
  else await b.get(action).onclick();
  await b.advance(700);assert.equal(b.utterances.length,0);assert.equal(inspect(b,'listening'),null);
 }
});
test('comparing while waiting releases hands-free and never reopens mic',async()=>{
 const {b,t}=await message();vad(b);
 const start=b.get('hands').onclick();await settle();b.utterances.at(-1).onend();await start;
 assert.equal(b.state(),'WAITING_FOR_SPEECH');await t.both.onclick();
 assert.equal(b.tracks.at(-1).stops,1);assert.equal(inspect(b,'hands'),'paused');
 t.audio.onended();await b.advance(500);b.utterances.at(-1).onend();await b.advance(2500);
 assert.equal(b.get('resume').hidden,false);assert.equal(b.tracks.length,2);
});
test('Kokoro comparison caches by text, speed and voice, cancels stale playback and falls back',async()=>{
 const {b,t}=await message('en');const players=[],requests=[];
 b.context.Audio=class{
  constructor(){players.push(this);}
  play(){this.onplaying();return Promise.resolve();}
  pause(){}removeAttribute(){}load(){}
 };
 inspect(b,"kokoroVoices=['af_heart','bf_emma'];prefs.engine='kokoro';prefs.kokoro='af_heart'");
 b.harness.response=async(_,opts)=>{requests.push(JSON.parse(opts.body));return {ok:true,blob:async()=>new Blob(['wav'])};};
 const play=async()=>{const p=t.model.onclick();await settle();players.at(-1).onended();await p;};
 await play();await play();assert.equal(requests.length,1);
 t.sampleSpeed.value='1.15';await play();assert.equal(requests[1].speed,1.15);
 inspect(b,"prefs.kokoro='bf_emma'");await play();assert.equal(requests[2].voice,'bf_emma');
 t.sampleInput.value='A new phrase';t.sampleInput.oninput();
 let release;b.harness.response=()=>new Promise(r=>release=r);
 const pending=t.model.onclick();await settle();t.stopSample.onclick();release(new Response('late'));await pending;
 assert.equal(players.length,4);assert.equal(b.revoked.length,4);
 b.harness.response=async()=>new Response('',{status:503});
 const fallback=t.model.onclick();await settle();assert.equal(b.utterances.at(-1).text,'A new phrase');
 b.utterances.at(-1).onend();await fallback;
 await b.get('reset').onclick();assert.equal(inspect(b,'sampleBytes'),0);
});
test('sample cache coalesces concurrent requests, bounds bytes and splits long sentences',async()=>{
 const b=await browser();let calls=0;
 b.harness.response=async()=>{calls++;return {ok:true,blob:async()=>({size:14*1024*1024})};};
 await inspect(b,"Promise.all([1,2].map(()=>ttsBlob({voice:'af_heart',speed:1,text:'one'},new AbortController(),true)))");
 assert.equal(calls,1);
 await inspect(b,"ttsBlob({voice:'af_heart',speed:1,text:'two'},new AbortController(),true)");
 assert.equal(inspect(b,'sampleCache.size'),1);
 assert.ok(inspect(b,"splitSample('One. '+ 'word '.repeat(195)).every(x=>x.length<=600)"));
});

test('compact draft sends STT once, successful turns hide retry and slow reading preserves settings',async()=>{
 const b=await browser();voices(b);b.get('autoplay').checked=false;
 await b.get('talk').onclick();await b.get('cancel').onclick();
 const t=inspect(b,'turns[0]');assert.ok(t.quick);assert.equal(t.retry.hidden,true);
 await t.quick.children[0].onclick();assert.equal(uploads(b).length,1);
 assert.equal(t.quick,null);assert.equal(t.retry.hidden,true);
 const rate=inspect(b,'prefs.rate'),count=b.calls.length;
 const play=inspect(b,'replies[0].slow.onclick()');await settle();
 assert.ok(b.utterances[0].rate<=.8);b.utterances[0].onend();await play;
 assert.equal(inspect(b,'prefs.rate'),rate);assert.equal(b.calls.length,count);
});
test('measured peaks retain position and silent buffers remain flat',async()=>{
 const b=await browser();
 assert.deepEqual(Array.from(inspect(b,'audioPeaks({getChannelData:()=>[0,0,-1,0,.25,0]},3)')),[0,1,.5]);
 assert.deepEqual(Array.from(inspect(b,'audioPeaks({getChannelData:()=>[0,0]},2)')),[0,0]);
});

test('legacy countdown migrates once, manual and new presets survive reload',async()=>{
 for(const [delay,expected] of [[800,1500],[1500,2500],[2000,4000],[3000,5000],[0,0],[2800,1500],[3500,2500],[4000,4000],[5000,5000],[999,2500]]){
  let json=JSON.stringify({delay,voiceMode:delay===0?'manual':'smart',waitSeconds:120,duration:30});
  const storage={getItem:()=>json,setItem:(_,value)=>json=value};
  for(let i=0;i<2;i++){
   const b=await browser(storage);vad(b);
   assert.equal(inspect(b,'prefs.delay'),expected);
   assert.equal(b.get('delay').value,String(expected));
   assert.equal(inspect(b,'prefs.waitSeconds'),120);assert.equal(inspect(b,'prefs.duration'),30);
   assert.equal(JSON.parse(json).delay,expected);assert.equal(JSON.parse(json).schemaVersion,1);
  }
 }
});
test('Smart Voice resumes after 2s or 2.4s and sends once at 2500ms or immediately on click',async()=>{
 for(const pause of [2000,2400,2500,0]){
  const b=await browser();vad(b);await b.get('talk').onclick();await say(b);
  assert.equal(inspect(b,'capture.gate.delay'),2500);
  if(!pause)await b.get('talk').onclick();
  else{
   await b.advance(pause-16);await b.frame(0);
   if(pause<2500){
    assert.equal(uploads(b).length,0);
    inspect(b,'for(let i=0;i<12;i++)capture.gate.frame(true,performance.now())');
    await b.advance(3600);await b.frame(0);assert.equal(uploads(b).length,0);
    await b.get('talk').onclick();
   }
  }
  await b.frame(0);await settle();assert.equal(uploads(b).length,1);
 }
});

test('auto is usable on first launch, persisted manual sensitivity is never replaced',async()=>{
 for(const value of [null,'auto','high','balanced','noise']){
  const b=await browser({getItem:()=>value?JSON.stringify({sensitivity:value}):null,setItem(){}});
  vad(b);assert.equal(b.get('sensitivity').value,value||'auto');
  await b.get('talk').onclick();await settle();
  const audio=b.constraints.at(-1).audio;
  assert.ok(audio.echoCancellation && audio.noiseSuppression && audio.autoGainControl);
  assert.equal(inspect(b,'!!capture.gate.ambient'),!value||value==='auto');
  await b.get('discard').onclick();
  assert.equal(uploads(b).length,0);
 }
});

test('selecting Fast after upgrading Normal persists 1500 across reloads',async()=>{
 let json=JSON.stringify({delay:1500,sensitivity:'high'});
 const storage={getItem:()=>json,setItem:(_,v)=>json=v};
 const b=await browser(storage);vad(b);
 assert.equal(b.get('delay').value,'2500');
 b.get('delay').value='1500';b.get('delay').onchange();
 for(let i=0;i<2;i++){
  const reloaded=await browser(storage);vad(reloaded);
  assert.equal(reloaded.get('delay').value,'1500');
  assert.equal(reloaded.get('sensitivity').value,'high');
 }
});

test('hands-free automatic finish publishes one trimmed WAV for playback and STT',async()=>{
 const b=await handsBrowser();
 const s=inspect(b,'capture');
 s.pre.push(new Float32Array(10240).fill(.1));
 s.analyzedSamples=32000;
 await say(b);
 const onset=s.pcmOrigin;
 assert.equal(onset,32000-10240);
 inspect(b,'appendSpeech(capture,new Float32Array(40000))');
 s.analyzedSamples+=40000;s.gate.lastVoiceSample=32000;
 await b.advance(2500);await b.frame(0);
 const turn=inspect(b,'turns[0]');
 assert.equal(turn.metadata.durationMs,1040);
 assert.equal(turn.metadata.trim.beforeMs,3140);
 assert.equal(turn.blob.size,44+16640*2);
 assert.equal(turn.blob,uploads(b)[0].opts.body);
 assert.equal(turn.url,turn.audio.src);
 assert.equal(uploads(b).length,1);
});

test('conversation sends 30 previous exchanges, then slides forward and resets on new topic',async()=>{
 const b=await browser();b.get('autoplay').checked=false;
 for(let i=1;i<=31;i++)await send(b,'Question '+i);
 const h=latestChat(b).history;
 assert.equal(h.length,30);assert.equal(h[0].user,'Question 1');assert.equal(h.at(-1).user,'Question 30');
 await send(b,'Question 32');assert.equal(latestChat(b).history[0].user,'Question 2');
 b.get('language').value='en';b.get('language').onchange();await send(b,'Fresh');
 assert.deepEqual(latestChat(b).history,[]);
});

test('voice shortcuts cancel safely and replace only the last pair without another transcription',async()=>{
 const b=await browser();b.get('autoplay').checked=false;
 await send(b,'First');
 await b.get('talk').onclick();await b.get('talk').onclick();await settle();
 const t=inspect(b,'turns.at(-1)');
 assert.equal(t.shortcuts.hidden,false);
 await t.editTurn.onclick();t.cancelEdit.onclick();
 assert.equal(inspect(b,'history.length'),2);
 await t.editTurn.onclick();t.editor.value='My intended sentence';t.editor.oninput();
 await t.submit.onclick();
 assert.equal(latestChat(b).text,'My intended sentence');
 assert.deepEqual(latestChat(b).history.map(x=>x.user),['First']);
 assert.equal(b.calls.filter(c=>c.path.startsWith('/api/transcribe')).length,1);
 assert.equal(inspect(b,'history.length'),2);
 await t.retryVoice.onclick();await b.get('talk').onclick();await settle();
 assert.equal(inspect(b,'turns.at(-1).hint.hidden'),false);
 assert.equal(inspect(b,'history.length'),2);
});

test('coaching leaves conversation untouched and topic accompanies only the next answer',async()=>{
 const b=await browser();b.get('autoplay').checked=false;
 b.harness.response=async(path,opts)=>Response.json(JSON.parse(opts.body).assist?{items:['A','B','C']}:{reply:'Sounds good.'});
 await b.get('switchTopic').onclick();
 const topic=inspect(b,'topicPrompt');assert.ok(topic);
 await b.get('ideas').onclick();assert.equal(latestChat(b).text,topic);
 await b.get('words').onclick();assert.equal(latestChat(b).assist,'words');
 assert.equal(inspect(b,'history.length'),0);
 await send(b,'Berlin');assert.equal(latestChat(b).topic,topic);
 await send(b,'On Monday');assert.equal(latestChat(b).topic,undefined);
 assert.equal(inspect(b,'history.length'),2);
});

test('Smart Voice uses AudioWorklet on the audio thread, cleans up on stop, falls back on failure and throttles canvas FPS',async()=>{
 const b=await browser();vad(b);b.get('autoplay').checked=false;
 let strokes=0;
 b.get('waveform').getContext=()=>({clearRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){strokes++;}});
 await b.get('talk').onclick();await settle();
 assert.equal(b.worklets.length,1);
 assert.equal(b.worklets[0].options.numberOfOutputs,0);
 assert.equal(strokes,1);
 const sent=[];
 b.worklets[0].port.postMessage=msg=>sent.push(msg);
 // Next frame at +16ms must not redraw the 24 FPS (~42ms) throttled canvas.
 await b.frame(.05);assert.equal(strokes,1);
 await b.advance(30);await b.frame(.05);assert.equal(strokes,2);
 await b.pcm(0,128);
 assert.equal(inspect(b,'capture.analyzedSamples'),2048);
 await b.get('discard').onclick();
 assert.deepEqual(sent,['stop']);
 assert.equal(b.worklets[0].port.closed,true);
 assert.equal(b.worklets[0].disconnected,true);

 // If AudioWorklet module loading fails, recording continues cleanly with AnalyserNode fallback.
 b.context.window.AudioWorkletNode=class{constructor(){throw Error('worklet blocked');}};
 await b.get('talk').onclick();await settle();
 assert.equal(inspect(b,'capture.useWorklet'),false);
 assert.equal(inspect(b,'diagnostics.captureMode'),'analyser');
 await b.get('discard').onclick();
});

test('Coach unlocks for roleplay scenarios while hiding topic switcher and C1 renders natural phrasing upgrade',async()=>{
 const b=await browser({getItem:()=>'{"language":"en","level":"C1"}',setItem(){}});
 b.get('autoplay').checked=false;
 selectScenario(b,'job-interview');
 assert.equal(b.get('coach').hidden,false);
 assert.equal(b.get('switchTopic').hidden,true);
 selectScenario(b,'teacher-mode');
 assert.equal(b.get('coach').hidden,true);
 selectScenario(b,'job-interview');
 const text='I think my experience is very good for this team.';
 const tip='Gợi ý C1: "My background aligns closely with this team’s goals."';
 b.harness.response=async()=>Response.json({reply:'Tell me more.',corrected:text,feedback:tip});
 await send(b,text);
 const turn=inspect(b,'userTurns.at(-1)');
 const aiBox=inspect(b,'replies.at(-1).box');
 const details=aiBox.children.find(x=>x.children?.[0]?.textContent==='Gợi ý diễn đạt · C1');
 assert.ok(details);
 assert.equal(details.children[1].textContent,tip);
 assert.equal(turn.corrected,null);
});

const extraSources=await Promise.all(['voice-library.js','pronunciation.js','session-tools.js'].map(name=>readFile(new URL('../public/'+name,import.meta.url),'utf8')));
async function attachSessionTools(b){
 const doc=b.context.document;
 const baseCreate=doc.createElement;
 const downloads=[];
 let copied='';
 doc.body=b.get('body');
 doc.createElement=tag=>{
  const node=baseCreate(tag);
  node.tag=tag;
  node.listeners={};
  node.addEventListener=(ev,fn)=>{node.listeners[ev]=[...(node.listeners[ev]||[]),fn];};
  node.showModal=()=>{node.open=true;};
  node.close=()=>{node.open=false;for(const fn of node.listeners.close||[])fn();};
  node.click=()=>{downloads.push({href:node.href,download:node.download});};
  return node;
 };
 doc.querySelector=sel=>sel==='.studio'?doc.body.children.find(c=>c.className==='studio'&&c.open):null;
 b.context.navigator.clipboard={writeText:async text=>{copied=text;}};
 for(const src of extraSources)vm.runInContext(src,b.context);
 await settle();
 return {downloads,copied:()=>copied};
}

test('teacher-mode persona bar persists only enum ID and attaches studentPersona exclusively in teacher-mode',async()=>{
 const saved=new Map([['lingua.preferences','{"language":"en","level":"B2"}'],['lingua.studentPersona','invalid-value']]);
 const storage={getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)};
 const b=await browser(storage);b.get('autoplay').checked=false;
 await attachSessionTools(b);
 assert.equal(b.get('teacherBar').hidden,true);
 await send(b,'Hello in free talk');
 assert.equal(latestChat(b).studentPersona,undefined);

 selectScenario(b,'teacher-mode');
 assert.equal(b.get('teacherBar').hidden,false);
 assert.equal(b.get('personaChoices').children.length,4);
 assert.equal(b.get('personaChoices').children[0]['aria-pressed'],'true');

 // Switch to common-errors persona
 b.get('personaChoices').children[1].onclick();
 assert.equal(saved.get('lingua.studentPersona'),'common-errors');
 assert.equal(b.get('personaChoices').children[1]['aria-pressed'],'true');
 await send(b,'Please use the past tense in a sentence.');
 assert.equal(latestChat(b).studentPersona,'common-errors');

 // Switching back to job-interview hides teacherBar and stops sending studentPersona
 selectScenario(b,'job-interview');
 assert.equal(b.get('teacherBar').hidden,true);
 await send(b,'I managed a team of teachers.');
 assert.equal(latestChat(b).studentPersona,undefined);
});

test('RAM-only session recap aggregates grammar, C1 upgrades, Coach words and pronunciation, tracks undo/reset and revokes download URLs',async()=>{
 const stored=new Map([['lingua.preferences','{"language":"en","level":"C1"}']]);
 const storage={getItem:k=>stored.get(k)??null,setItem:(k,v)=>stored.set(k,v)};
 const b=await browser(storage);b.get('autoplay').checked=false;
 const tools=await attachSessionTools(b);

 // 1. Coach lookup
 b.harness.response=async(path,opts)=>{
  const body=JSON.parse(opts.body);
  if(body.assist==='words')return Response.json({items:['pedagogical scaffolding — dẫn dắt sư phạm']});
  if(body.text.includes('has taught'))return Response.json({
   reply:'That is impressive.',
   corrected:'I have taught English for six years.',
   feedback:'Với chủ ngữ I, dùng have taught.'
  });
  return Response.json({
   reply:'Good point.',
   corrected:body.text,
   feedback:'Gợi ý C1: "This methodology fosters learner autonomy."'
  });
 };
 await b.get('words').onclick();
 // 2. Grammar correction turn
 await send(b,'I has taught English for six years.');
 // 3. Natural phrasing upgrade turn
 await send(b,'I think this method helps students work alone.');
 // 4. Pronunciation Lab entry in RAM
 inspect(b,`labHistory.set('I would like to improve.',[{scores:{overall:78},words:[{word:'improve',attention:true,expected:['IH','M'],detected:['IY','M']}]}])`);

 // Verify nothing personal leaked to localStorage
 for(const val of stored.values()){
  assert.doesNotMatch(val,/taught|scaffolding|autonomy|improve/i);
 }

 // Open recap modal, copy and download Markdown
 await b.get('openRecap').onclick();
 const modal=b.context.document.querySelector('.studio');
 assert.ok(modal);
 const buttons=modal.children.find(c=>c.className==='studioRow').children;
 await buttons[0].onclick();
 const md=tools.copied();
 assert.match(md,/I have taught English for six years\./);
 assert.match(md,/fosters learner autonomy/);
 assert.match(md,/pedagogical scaffolding/);
 assert.match(md,/improve \(mẫu: IH M · nghe được: IY M\)/);

 const revokedBefore=b.revoked.length;
 buttons[1].onclick();
 assert.equal(tools.downloads.length,1);
 assert.match(tools.downloads[0].download,/^lingua-talk-en-c1-.*\.md$/);
 await b.advance(300);
 assert.equal(b.revoked.length,revokedBefore+1);
 modal.close();

 // Undoing the last turn immediately removes the C1 upgrade turn from recap
 await inspect(b,'userTurns.at(-1).undo.onclick()');
 const afterUndo=inspect(b,'formatRecapMarkdown(buildRecapData())');
 assert.doesNotMatch(afterUndo,/fosters learner autonomy/);
 assert.match(afterUndo,/I have taught English for six years\./);

 // Reset clears all RAM notes (conversation, coachNotes, labHistory)
 await b.get('reset').onclick();
 assert.equal(inspect(b,'buildRecapData().isEmpty'),true);
});
