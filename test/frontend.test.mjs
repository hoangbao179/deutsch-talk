import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../public/app.js',import.meta.url),'utf8');
function browser(){
 const elements=new Map();
 function element(id=''){return {id,value:id==='level'?'A1':id==='language'?'de':'',checked:['autoplay','autosend'].includes(id),disabled:false,textContent:'',children:[],options:[],append(...xs){this.children.push(...xs);},replaceChildren(...xs){this.children=xs;this.options=xs;},add(x){this.options.push(x);},get length(){return this.options.length;}};}
 const get=id=>{if(!elements.has(id))elements.set(id,element(id));return elements.get(id);};
 const tracks=[];const constraints=[];const calls=[];const recorders=[];
 class Recorder {static isTypeSupported(){return true;} constructor(stream,opts){this.stream=stream;this.mimeType=opts?.mimeType||'audio/webm';this.state='inactive';recorders.push(this);}start(){this.state='recording';}stop(){this.state='inactive';this.ondataavailable?.({data:new Blob(['audio'])});this.done=Promise.resolve().then(()=>this.onstop?.());}}
 const context=vm.createContext({document:{getElementById:get,createElement:()=>element()},Option:class{constructor(text,value){this.text=text;this.value=value;}},window:{MediaRecorder:Recorder,speechSynthesis:{getVoices:()=>[],addEventListener(){},cancel(){}},addEventListener(){}},navigator:{mediaDevices:{async getUserMedia(c){constraints.push(c);const track={stops:0,stop(){this.stops++;}};tracks.push(track);return {getTracks:()=>[track],getAudioTracks:()=>[track]};},async enumerateDevices(){return [{kind:'audioinput',deviceId:'selected-mic',label:'USB mic'}];},addEventListener(){}}},MediaRecorder:Recorder,Blob,AbortSignal,performance,setTimeout,clearTimeout,setInterval:()=>0,fetch:async(path,opts)=>{calls.push({path,opts});return Response.json(path==='/api/health'?{ok:true}:path.startsWith('/api/transcribe')?{text:'Ich lernen Deutsch.',ms:20}:{corrected:'Ich lerne Deutsch.',feedback:'Sửa động từ.',reply:'Warum lernst du Deutsch?',ms:30,queueMs:0,tokens:15,tps:100});}});
 vm.runInContext(source,context);
 return {get,tracks,constraints,calls,recorders,context};
}
test('frontend uses exact selected microphone, releases tracks, preserves original and edited text',async()=>{
 const b=browser();b.get('autoplay').checked=false;b.get('autosend').checked=false;
 await b.get('permission').onclick();assert.equal(b.tracks[0].stops,1);
 b.get('mic').value='selected-mic';await b.get('record').onclick();assert.equal(b.constraints[1].audio.deviceId.exact,'selected-mic');assert.equal(b.get('send').disabled,true);
 b.get('stop').onclick();await b.recorders[0].done;assert.equal(b.tracks[1].stops,1);
 const original=b.get('chat').children.find(x=>x.children[0]?.textContent==='Whisper · nhận diện nguyên văn');assert.equal(original.children[1].textContent,'Ich lernen Deutsch.');
 b.get('transcript').value='Ich lerne jeden Tag Deutsch.';await b.get('send').onclick();assert.equal(original.children[1].textContent,'Ich lernen Deutsch.');
 const sent=JSON.parse(b.calls.find(x=>x.path==='/api/chat').opts.body);assert.equal(sent.text,'Ich lerne jeden Tag Deutsch.');assert.equal(b.get('send').disabled,false);
 b.get('reset').onclick();assert.equal(vm.runInContext('history.length',b.context),1);assert.equal(b.get('transcript').value,'');
});
test('recorder error followed by stale onstop does not transcribe or stop a newer recording',async()=>{
 const b=browser();await b.get('record').onclick();const failed=b.recorders[0];failed.onerror();await b.get('record').onclick();await failed.done;
 assert.equal(b.tracks[1].stops,0);assert.equal(b.calls.filter(x=>x.path==='/api/transcribe').length,0);
 b.get('stop').onclick();await b.recorders[1].done;
});
test('missing German voice never selects English and leaves text controls available',()=>{
 const b=browser();b.get('replay').onclick();assert.match(b.get('status').textContent,/Không có giọng tiếng Đức/);assert.equal(b.get('send').disabled,false);
});

test('switching to English resets history, filters voices and sends language to chat and STT',async()=>{
 const b=browser();b.get('autoplay').checked=false;b.get('autosend').checked=false;
 vm.runInContext("synth.getVoices=()=>[{lang:'de-DE',voiceURI:'de',name:'German',localService:true},{lang:'en-US',voiceURI:'en',name:'English',localService:true}]",b.context);
 b.get('language').value='en';b.get('language').onchange();
 assert.match(b.get('chat').children[0].children[1].textContent,/Hello/);
 assert.equal(b.get('voice').value,'en');assert.equal(b.get('voice').options.length,1);
 b.get('transcript').value='I learn English.';await b.get('send').onclick();
 assert.equal(JSON.parse(b.calls.find(x=>x.path==='/api/chat').opts.body).language,'en');
 await b.get('record').onclick();assert.equal(b.get('language').disabled,true);b.get('stop').onclick();await b.recorders[0].done;
 assert.equal(b.calls.find(x=>x.path.startsWith('/api/transcribe')).path,'/api/transcribe?language=en');
 b.get('language').value='de';b.get('language').onchange();assert.equal(vm.runInContext('history.length',b.context),1);assert.equal(b.get('voice').value,'de');
});
