import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const sources=await Promise.all(['audio-core.js','mic-check.js'].map(name=>readFile(new URL('../public/'+name,import.meta.url),'utf8')));
const settle=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
async function lab({pcm=0,blockedMeter=false,blockedDecode=false}={}){
 const elements=new Map(),tracks=[],constraints=[],recorders=[],revoked=[],calls=[];let time=0,serial=0;const timers=new Map(),frames=new Map();
 const get=id=>{if(!elements.has(id))elements.set(id,{value:'',checked:false,disabled:false,textContent:'',options:[],width:800,height:100,hidden:false,muted:false,volume:1,
 replaceChildren(...xs){this.options=xs;},add(x){this.options.push(x);},get length(){return this.options.length;},pause(){},load(){},removeAttribute(name){delete this[name];},async play(){this.played=true;},getContext(){return {clearRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){}};}});return elements.get(id);};
 class Recorder{static isTypeSupported(){return true;}constructor(stream,opts){this.stream=stream;this.mimeType=opts?.mimeType||'audio/webm';this.state='inactive';recorders.push(this);}start(){this.state='recording';}stop(){this.state='inactive';this.done=Promise.resolve().then(()=>{this.ondataavailable?.({data:new Blob(['nonempty encoded audio'])});return this.onstop?.();});}}
 class Context{constructor(){this.state='suspended';}async resume(){if(blockedMeter)return new Promise(()=>{});this.state='running';}async close(){this.state='closed';}createMediaStreamSource(){return {connect(){},disconnect(){}};}createAnalyser(){return {fftSize:2048,getFloatTimeDomainData(samples){samples.fill(pcm);},disconnect(){}};}}
 class OfflineContext{async decodeAudioData(){if(blockedDecode)return new Promise(()=>{});return {numberOfChannels:1,sampleRate:48000,length:240000,duration:5,getChannelData:()=>new Float32Array(240000).fill(pcm)};}}
 const context=vm.createContext({document:{getElementById:get,addEventListener(){},hidden:false},window:{isSecureContext:true,location:{protocol:'https:',host:'existing-tunnel.test'},MediaRecorder:Recorder,AudioContext:Context,OfflineAudioContext:OfflineContext,addEventListener(){}},navigator:{mediaDevices:{async getUserMedia(input){constraints.push(input);const track={id:'track-id',label:'Physical USB microphone',enabled:true,muted:false,readyState:'live',stops:0,getSettings:()=>({deviceId:'physical-id',sampleRate:48000,channelCount:1}),stop(){this.stops++;this.readyState='ended';}};tracks.push(track);return {getTracks:()=>[track],getAudioTracks:()=>[track]};},async enumerateDevices(){return [{kind:'audioinput',deviceId:'default',label:'Default'},{kind:'audioinput',deviceId:'physical-id',label:'Physical USB microphone'}];},addEventListener(){},removeEventListener(){}}},MediaRecorder:Recorder,Blob,Option:class{constructor(text,value){this.text=text;this.value=value;}},URL:{createObjectURL:()=> 'blob:lab-'+(++serial),revokeObjectURL:url=>revoked.push(url)},performance:{now:()=>time},requestAnimationFrame:fn=>{const id=++serial;frames.set(id,fn);return id;},cancelAnimationFrame:id=>frames.delete(id),setTimeout:(fn,ms)=>{const id=++serial;timers.set(id,{fn,at:time+ms});return id;},clearTimeout:id=>timers.delete(id),fetch:async(...args)=>{calls.push(args);throw new Error('Microphone test must not call a backend');}});
 for(const source of sources)vm.runInContext(source,context);await settle();
 async function advance(ms){const end=time+ms;while(true){const entry=[...timers].filter(([,timer])=>timer.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!entry)break;time=entry[1].at;timers.delete(entry[0]);entry[1].fn();await settle();}time=end;await settle();}
 async function choose(){await get('labPermission').onclick();get('labDevice').value='physical-id';get('labDevice').onchange();}
 return {get,tracks,constraints,recorders,revoked,calls,advance,choose};
}
test('independent five-second test uses the exact raw stream, never uploads and detects silent nonempty files',async()=>{
 const b=await lab();await b.choose();assert.equal(b.tracks[0].stops,1);await b.get('labRecord').onclick();
 assert.deepEqual(JSON.parse(JSON.stringify(b.constraints[1].audio)),{deviceId:{exact:'physical-id'},echoCancellation:false,noiseSuppression:false,autoGainControl:false});
 assert.equal(b.recorders[0].stream.getAudioTracks()[0],b.tracks[1]);await b.advance(4999);assert.equal(b.tracks[1].stops,0);await b.advance(1);await b.recorders[0].done;await settle();
 assert.equal(b.tracks[1].stops,1);assert.equal(b.calls.length,0);assert.match(b.get('labResult').textContent,/im lặng/);
 const info=JSON.parse(b.get('labDebug').textContent);assert.equal(info.sameRecorderStream,true);assert.ok(info.clip.bytes>0);assert.equal(info.decoded.channelLevels[0].peak,0);assert.equal(info.trackAtStop.readyState,'live');
 b.get('labAudio').muted=true;b.get('labAudio').volume=0;await b.get('labPlay').onclick();assert.equal(b.get('labAudio').muted,false);assert.equal(b.get('labAudio').volume,1);
});
test('suspended meter does not prevent the five-second MediaRecorder capture or falsely classify PCM as silent',async()=>{
 const b=await lab({pcm:.02,blockedMeter:true});await b.choose();await b.get('labRecord').onclick();await b.advance(5000);await b.recorders[0].done;await settle();
 assert.equal(b.recorders[0].state,'inactive');assert.match(b.get('labResult').textContent,/có tín hiệu PCM/);assert.match(b.get('labDebug').textContent,/suspended/);assert.equal(b.calls.length,0);assert.equal(b.get('labRecord').disabled,false);
});
test('processing is an explicit A/B choice and old callbacks cannot revive a cancelled test',async()=>{
 const b=await lab({pcm:.03});await b.choose();b.get('labProcessing').checked=true;await b.get('labRecord').onclick();const stale=b.recorders[0].onstop;
 assert.equal(b.constraints[1].audio.echoCancellation,true);await b.get('labStop').onclick();await stale();assert.equal(b.get('labPlay').disabled,true);assert.equal(b.tracks[1].stops,1);
 await b.get('labRecord').onclick();await b.advance(5000);await b.recorders[1].done;await settle();assert.equal(b.get('labPlay').disabled,false);assert.equal(b.calls.length,0);
});
test('test page is separate from AI app and main technical controls live inside collapsed Settings',async()=>{
 const page=await readFile(new URL('../public/mic-test.html',import.meta.url),'utf8');assert.ok(!page.includes('src="/app.js"'));assert.ok(page.includes('src="/mic-check.js"'));
 const home=await readFile(new URL('../public/index.html',import.meta.url),'utf8');const main=home.slice(0,home.indexOf('<section id="settingsPanel"'));
 for(const id of ['mic','permission','voice','threshold','preview','transcribe'])assert.ok(!main.includes('id="'+id+'"'));
 assert.match(main,/<aside>[\s\S]*id="level"[\s\S]*<\/aside>/);
 assert.match(home,/id="settingsPanel"[^>]*hidden/);assert.ok(!home.includes('id="mode"'));assert.ok(!home.includes('id="autoStart"'));assert.match(main,/id="talk"/);assert.match(main,/id="textComposer"[^>]*hidden/);
});


test('PCM decoder cannot block listening to the finished recording',async()=>{
 const b=await lab({pcm:.02,blockedDecode:true});await b.choose();await b.get('labRecord').onclick();await b.advance(5000);
 assert.equal(b.tracks[1].stops,1);assert.equal(b.get('labPlay').disabled,false);assert.equal(b.get('labRecord').disabled,false);await b.get('labPlay').onclick();assert.equal(b.get('labAudio').played,true);assert.equal(b.calls.length,0);
});
