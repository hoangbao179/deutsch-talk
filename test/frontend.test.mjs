import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const sources=await Promise.all(['audio-core.js','app.js'].map(name=>readFile(new URL('../public/'+name,import.meta.url),'utf8')));
const settle=async()=>{for(let i=0;i<25;i++)await Promise.resolve();};
async function browser(){
 const elements=new Map(),tracks=[],constraints=[],calls=[],recorders=[],contexts=[],worklets=[],utterances=[],revoked=[];
 let now=0,serial=0,amplitude=0;const timers=new Map(),frames=new Map();
 function element(id=''){
  const values={level:'A1',language:'de',mode:'auto',threshold:'-42',silence:'1800'};
  return {id,value:values[id]||'',checked:['autoplay','autosend','previewFirst','micProcessing'].includes(id),disabled:false,textContent:'',children:[],options:[],width:800,height:110,hidden:false,
   append(...xs){this.children.push(...xs);},replaceChildren(...xs){this.children=xs;this.options=xs;},add(x){this.options.push(x);},get length(){return this.options.length;},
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
  async resume(){this.state='running';}async suspend(){this.state='suspended';}async close(){this.state='closed';}
  createMediaStreamSource(){return node();}
  createAnalyser(){return {...node(),fftSize:2048,getFloatTimeDomainData(samples){samples.fill(amplitude);}};}
 }
 class Worklet{
  constructor(ctx,name,options){this.options=options;this.port={onmessage:null,postMessage(){},close(){this.closed=true;}};worklets.push(this);}
  disconnect(){this.disconnected=true;}
 }
 const synth={voices:[],getVoices(){return this.voices;},addEventListener(){},cancel(){},speak(u){utterances.push(u);}};
 const harness={response:null,delayMic:null};
 const context=vm.createContext({document:{getElementById:get,createElement:()=>element(),addEventListener(){},hidden:false},Option:class{constructor(text,value){this.text=text;this.value=value;}},window:{MediaRecorder:Recorder,AudioContext:Context,AudioWorkletNode:Worklet,speechSynthesis:synth,addEventListener(){}},navigator:{mediaDevices:{async getUserMedia(c){constraints.push(c);if(harness.delayMic)await harness.delayMic;const track={label:'USB microphone',enabled:true,muted:false,readyState:'live',stops:0,getSettings:()=>({deviceId:'selected-mic',sampleRate:48000,channelCount:1}),stop(){this.stops++;this.readyState='ended';}};tracks.push(track);return {getTracks:()=>[track],getAudioTracks:()=>[track]};},async enumerateDevices(){return [{kind:'audioinput',deviceId:'selected-mic',label:'USB mic'}];},addEventListener(){}}},MediaRecorder:Recorder,SpeechSynthesisUtterance:class{constructor(text){this.text=text;}},Blob,AbortSignal,AbortController,DOMException,URLSearchParams,URL:{createObjectURL:()=> 'blob:test-'+(++serial),revokeObjectURL:url=>revoked.push(url)},performance:{now:()=>now},setTimeout:(fn,ms)=>{const id=++serial;timers.set(id,{fn,at:now+ms});return id;},clearTimeout:id=>timers.delete(id),setInterval:()=>0,requestAnimationFrame:fn=>{const id=++serial;frames.set(id,fn);return id;},cancelAnimationFrame:id=>frames.delete(id),fetch:async(path,opts)=>{calls.push({path,opts});if(harness.response)return harness.response(path,opts);return Response.json(path==='/api/health'?{ok:true}:path.startsWith('/api/transcribe')?{text:'Ich lernen Deutsch.',ms:20,diagnostics:{rms:.02}}:{corrected:'Ich lerne Deutsch.',feedback:'Sửa động từ.',reply:'Warum lernst du Deutsch?',ms:30,queueMs:0,tokens:15,tps:100});}});
 for(const source of sources)vm.runInContext(source,context);await settle();
 async function advance(ms){const end=now+ms;while(true){const item=[...timers].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!item)break;now=item[1].at;timers.delete(item[0]);item[1].fn();await settle();}now=end;await settle();}
 async function pcm(level,ms){for(let passed=0;passed<ms;passed+=64){now+=64;worklets.at(-1)?.port.onmessage?.({data:new Float32Array(1024).fill(level)});await settle();}}
 async function frame(level){amplitude=level;now+=16;const pending=[...frames.values()];frames.clear();for(const fn of pending)fn();await settle();}
 return {get,tracks,constraints,calls,recorders,contexts,worklets,utterances,revoked,synth,harness,context,advance,pcm,frame,state:()=>vm.runInContext('state',context)};
}
function voices(b){b.synth.voices=[{lang:'de-DE',voiceURI:'de',name:'German',localService:true},{lang:'en-US',voiceURI:'en',name:'English',localService:true}];}

test('manual previews exact selected mic audio before STT, preserving original and edited transcript',async()=>{
 const b=await browser();b.get('autoplay').checked=false;b.get('autosend').checked=false;
 await b.get('permission').onclick();assert.equal(b.tracks[0].stops,1);
 b.get('mic').value='selected-mic';await b.get('record').onclick();await b.frame(.02);
 assert.equal(b.constraints[1].audio.deviceId.exact,'selected-mic');assert.equal(b.state(),'RECORDING');assert.match(b.get('micStatus').textContent,/dBFS/);
 b.get('stop').onclick();await b.recorders[0].done;await settle();assert.equal(b.tracks[1].stops,1);assert.equal(b.contexts[0].state,'closed');
 assert.equal(b.calls.filter(c=>c.path.startsWith('/api/transcribe')).length,0);
 await b.get('preview').onclick();await b.get('transcribe').onclick();
 const original=b.get('chat').children.find(x=>x.children[0]?.textContent==='Bạn');assert.equal(original.children[1].textContent,'Ich lernen Deutsch.');
 b.get('transcript').value='Ich lerne jeden Tag Deutsch.';await b.get('send').onclick();assert.equal(original.children[1].textContent,'Ich lernen Deutsch.');
 assert.equal(JSON.parse(b.calls.find(c=>c.path==='/api/chat').opts.body).text,'Ich lerne jeden Tag Deutsch.');
 await b.get('reset').onclick();assert.equal(vm.runInContext('history.length',b.context),1);assert.equal(b.revoked.length,1);
});
test('stale recorder stop after error cannot transcribe or close newer capture',async()=>{
 const b=await browser();await b.get('record').onclick();const failed=b.recorders[0],stale=failed.onstop;
 await failed.onerror();await settle();await b.get('record').onclick();await stale();
 assert.equal(b.tracks[1].stops,0);assert.equal(b.calls.filter(c=>c.path.startsWith('/api/transcribe')).length,0);
 await b.get('cancel').onclick();assert.equal(b.contexts[1].state,'closed');
});
test('missing voice is actionable and English switch routes chat, STT and voices consistently',async()=>{
 const b=await browser();await b.get('replay').onclick();assert.match(b.get('status').textContent,/Không có giọng tiếng Đức/);assert.equal(b.get('send').disabled,false);
 voices(b);b.get('autoplay').checked=false;b.get('autosend').checked=false;b.get('language').value='en';await b.get('language').onchange();
 assert.match(b.get('chat').children[0].children[1].textContent,/Hello/);assert.equal(b.get('voice').value,'en');assert.equal(b.get('voice').options.length,1);
 b.get('transcript').value='I learn English.';await b.get('send').onclick();assert.equal(JSON.parse(b.calls.find(c=>c.path==='/api/chat').opts.body).language,'en');
 await b.get('record').onclick();b.get('stop').onclick();await b.recorders[0].done;await b.get('transcribe').onclick();assert.equal(b.calls.find(c=>c.path.startsWith('/api/transcribe')).path,'/api/transcribe?language=en');
 b.get('language').value='de';await b.get('language').onchange();assert.equal(b.get('voice').value,'de');assert.equal(vm.runInContext('history.length',b.context),1);
});
test('auto ignores silence and short noise, preserves pre-roll, waits through hesitation and sends once',async()=>{
 const b=await browser();b.get('mode').value='auto';b.get('autoplay').checked=false;
 await b.get('autoStart').onclick();assert.equal(b.state(),'LISTENING');assert.equal(b.worklets[0].options.numberOfOutputs,0);
 await b.pcm(0,2200);assert.equal(b.state(),'LISTENING');assert.equal(b.calls.filter(c=>c.path.startsWith('/api/transcribe')).length,0);
 await b.pcm(.03,128);await b.pcm(0,1900);assert.equal(b.state(),'LISTENING');assert.equal(b.calls.filter(c=>c.path.startsWith('/api/transcribe')).length,0);
 await b.pcm(.03,512);await b.pcm(0,1000);assert.equal(b.state(),'RECORDING');await b.pcm(.03,512);await b.pcm(0,1900);
 assert.equal(b.calls.filter(c=>c.path.startsWith('/api/transcribe')).length,1);assert.equal(b.calls.filter(c=>c.path==='/api/chat').length,1);
 const clip=vm.runInContext('lastClip',b.context);assert.equal(clip.blob.type,'audio/wav');assert.ok(clip.durationMs>=400+512+1000+512+1800);
 assert.equal(b.tracks[0].stops,1);await b.get('cancel').onclick();await b.advance(1000);assert.equal(b.tracks.length,1);assert.equal(b.contexts[0].state,'closed');
});
test('one main mic click listens first, then waits for reply TTS before rearming',async()=>{
 const b=await browser();voices(b);await b.get('talk').onclick();
 assert.equal(b.state(),'LISTENING');assert.equal(b.utterances.length,0);
 await b.pcm(.03,600);await b.pcm(0,1900);assert.equal(b.state(),'SPEAKING');assert.equal(b.tracks[0].stops,1);
 const utterance=b.utterances.at(-1);utterance.onstart();utterance.onend();await settle();await b.advance(350);
 assert.equal(b.state(),'LISTENING');assert.equal(b.tracks.length,2);
 await b.get('cancel').onclick();utterance.onend();await b.advance(1000);assert.equal(b.tracks.length,2);assert.equal(b.state(),'CANCELLED');
});
test('TTS failure or blocked autoplay unlocks auto and closes audio context',async()=>{
 for(const blocked of [false,true]){
  const b=await browser();voices(b);await b.get('talk').onclick();await b.pcm(.03,600);await b.pcm(0,1900);
  assert.equal(b.state(),'SPEAKING');
  if(blocked)await b.advance(5000);else b.utterances.at(-1).onerror({error:'not-allowed'});
  await settle();assert.equal(b.state(),'ERROR');assert.equal(b.get('send').disabled,false);assert.equal(b.contexts[0].state,'closed');assert.equal(b.tracks[0].stops,1);
 }
});
test('empty STT retains audio diagnostics; VAD retry requires preview plus explicit confirmation',async()=>{
 const b=await browser();b.get('autoplay').checked=false;b.get('autosend').checked=false;
 b.harness.response=async path=>Response.json({error:'VAD did not retain speech',code:'NO_SPEECH_AFTER_VAD',diagnostics:{rms:.001,peak:.01,durationAfterVadMs:0}},{status:422});
 await b.get('record').onclick();b.get('stop').onclick();await b.recorders[0].done;await b.get('transcribe').onclick();assert.equal(b.state(),'ERROR');
 assert.equal(vm.runInContext('diagnostics.whisper.rms',b.context),.001);assert.equal(b.calls.filter(c=>c.path==='/api/chat').length,0);
 b.get('debug').checked=true;b.get('debug').onchange();await b.get('retryNoVad').onclick();assert.equal(b.calls.filter(c=>c.path.startsWith('/api/transcribe')).length,1);
 await b.get('preview').onclick();b.get('confirmedSpeech').checked=true;b.get('confirmedSpeech').onchange();await b.get('retryNoVad').onclick();assert.match(b.calls.at(-1).path,/debug=1&vad=off/);
});
test('stop during getUserMedia or network request never revives stale work',async()=>{
 const b=await browser();let release;b.harness.delayMic=new Promise(r=>release=r);const pending=b.get('record').onclick();await settle();await b.get('cancel').onclick();release();await pending;assert.equal(b.tracks[0].stops,1);assert.equal(b.state(),'CANCELLED');
 b.harness.delayMic=null;b.get('transcript').value='Hallo';let entered;const started=new Promise(r=>entered=r);
 b.harness.response=async(path,opts)=>new Promise((resolve,reject)=>{entered();opts.signal.addEventListener('abort',()=>reject(new DOMException('Cancelled','AbortError')),{once:true});});
 const sending=b.get('send').onclick();await started;await b.get('cancel').onclick();await sending;assert.equal(b.state(),'CANCELLED');assert.equal(b.get('transcript').value,'Hallo');
});

test('manual max duration stops and retains a preview instead of uploading an unfinished recording',async()=>{
 const b=await browser();await b.get('record').onclick();await b.advance(25000);await b.recorders[0].done;
 assert.equal(b.state(),'IDLE');assert.equal(b.tracks[0].stops,1);assert.equal(vm.runInContext('lastClip.durationMs',b.context),25000);assert.equal(b.calls.filter(c=>c.path.startsWith('/api/transcribe')).length,0);
});
test('noise calibration uses measured input and low background never starts a turn',async()=>{
 const b=await browser();b.get('mode').value='auto';b.get('autoplay').checked=false;await b.get('autoStart').onclick();
 b.get('calibrate').onclick();await b.pcm(.001,1600);assert.equal(Number(b.get('threshold').value),-50);assert.equal(b.state(),'LISTENING');
 await b.pcm(.001,2000);assert.equal(b.calls.filter(c=>c.path.startsWith('/api/transcribe')).length,0);
 await b.get('cancel').onclick();
});
test('microphone disconnect releases all resources and exposes a recoverable error',async()=>{
 const b=await browser();await b.get('record').onclick();b.tracks[0].onended();await settle();assert.equal(b.state(),'ERROR');assert.equal(b.tracks[0].stops,1);assert.equal(b.contexts[0].state,'closed');assert.equal(b.get('record').disabled,false);assert.equal(b.calls.filter(c=>c.path.startsWith('/api/transcribe')).length,0);
});
test('API deadline preserves the captured blob and does not leave controls locked',async()=>{
 const b=await browser();await b.get('record').onclick();b.get('stop').onclick();await b.recorders[0].done;
 b.harness.response=async(path,opts)=>new Promise((resolve,reject)=>opts.signal.addEventListener('abort',()=>reject(new DOMException('Timeout','AbortError')),{once:true}));
 const pending=b.get('transcribe').onclick();await settle();await b.advance(70000);await pending;
 assert.equal(b.state(),'ERROR');assert.ok(vm.runInContext('lastClip.blob.size',b.context)>0);assert.equal(b.get('transcribe').disabled,false);assert.match(b.get('status').textContent,/thời gian chờ/);
});


test('settings and text stay collapsed by default; preview resets mute and volume',async()=>{
 const b=await browser();b.get('settingsPanel').hidden=true;b.get('textComposer').hidden=true;
 b.get('settingsToggle').onclick();assert.equal(b.get('settingsPanel').hidden,false);b.get('settingsClose').onclick();assert.equal(b.get('settingsPanel').hidden,true);
 await b.get('textToggle').onclick();assert.equal(b.get('textComposer').hidden,false);assert.equal(b.get('transcript').focused,true);
 await b.get('record').onclick();b.get('stop').onclick();await b.recorders[0].done;
 b.get('audioPreview').muted=true;b.get('audioPreview').volume=0;await b.get('preview').onclick();assert.equal(b.get('audioPreview').muted,false);assert.equal(b.get('audioPreview').volume,1);
});
test('voice chat shows one user bubble and puts correction under AI only when changed',async()=>{
 const b=await browser();b.get('autoplay').checked=false;await b.get('talk').onclick();await b.pcm(.03,600);await b.pcm(0,1900);
 const users=b.get('chat').children.filter(x=>x.className==='bubble user');assert.equal(users.length,1);
 const ai=b.get('chat').children.filter(x=>x.className==='bubble ai').at(-1);assert.equal(ai.children.filter(x=>x.className==='correction').length,1);
 await b.get('cancel').onclick();b.harness.response=async()=>Response.json({reply:'Good! What do you like?',corrected:'I learn English.',feedback:'Correct.',ms:20,tokens:20,tps:100});
 b.get('transcript').value='I learn English.';await b.get('send').onclick();const last=b.get('chat').children.at(-1);assert.equal(last.children.filter(x=>x.className==='correction').length,0);
});


test('text fallback stops a silent auto session and opens an editable composer',async()=>{
 const b=await browser();b.get('textComposer').hidden=true;await b.get('talk').onclick();assert.equal(b.state(),'LISTENING');
 await b.get('textToggle').onclick();assert.equal(b.tracks[0].stops,1);assert.equal(b.state(),'CANCELLED');assert.equal(b.get('textComposer').hidden,false);assert.equal(b.get('transcript').disabled,false);assert.equal(b.get('transcript').focused,true);
});
