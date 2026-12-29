import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const box=vm.createContext({Blob});vm.runInContext(await readFile(new URL('../public/audio-core.js',import.meta.url),'utf8'),box);
const {signalMetrics,SpeechGate,PreRoll,encodeWav}=box.TalkAudio;
test('RMS, peak and dBFS reflect measured samples, including digital silence',()=>{
 assert.deepEqual(JSON.parse(JSON.stringify(signalMetrics([0,0]))),{rms:0,peak:0,dbfs:null});
 const measured=signalMetrics([.1,-.1,.1,-.1]);assert.ok(Math.abs(measured.rms-.1)<1e-8);assert.equal(measured.peak,.1);assert.ok(Math.abs(measured.dbfs+20)<1e-8);
});
test('speech gate never ends before speech and rejects short background impulses',()=>{
 const gate=new SpeechGate();for(let i=0;i<1000;i++)assert.equal(gate.update(.0001,20),'listening');
 assert.equal(gate.update(.03,100),'start');assert.equal(gate.update(0,1800),'discard');assert.equal(gate.started,false);
});
test('speech gate tolerates hesitation and caps long turns at 25 seconds',()=>{
 const gate=new SpeechGate();assert.equal(gate.update(.02,400),'start');assert.equal(gate.update(0,1200),'recording');assert.equal(gate.update(.02,100),'recording');assert.equal(gate.update(0,1700),'recording');assert.equal(gate.update(0,100),'end');
 assert.equal(gate.update(.02,400),'start');assert.equal(gate.update(.02,24500),'recording');assert.equal(gate.update(.02,100),'end');
});
test('400ms pre-roll remains ordered and bounded without losing initial samples',()=>{
 const ring=new PreRoll(10,400);ring.push([1,2,3]);assert.deepEqual(Array.from(ring.snapshot()),[1,2,3]);ring.push([4,5,6]);assert.deepEqual(Array.from(ring.snapshot()),[3,4,5,6]);
});
test('WAV encoder writes valid mono PCM16 with actual sample rate and clamping',async()=>{
 const blob=encodeWav(new Float32Array([0,-2,2,.5]),16000),view=new DataView(await blob.arrayBuffer());
 assert.equal(blob.type,'audio/wav');assert.equal(blob.size,52);assert.equal(view.getUint32(24,true),16000);assert.equal(view.getUint16(22,true),1);assert.equal(view.getInt16(46,true),-32768);assert.equal(view.getInt16(48,true),32767);assert.equal(view.getInt16(50,true),16384);
});
test('AudioWorklet transfers all real input samples in order and stops on command',async()=>{
 const sent=[];let Processor;
 const context=vm.createContext({AudioWorkletProcessor:class{constructor(){this.port={postMessage:value=>sent.push(Array.from(value))};}},registerProcessor:(name,klass)=>{assert.equal(name,'pcm-capture');Processor=klass;}});
 vm.runInContext(await readFile(new URL('../public/pcm-worklet.js',import.meta.url),'utf8'),context);const processor=new Processor();
 for(let i=0;i<8;i++)processor.process([[new Float32Array(128).fill(i/10)]]);
 assert.equal(sent.length,1);assert.equal(sent[0].length,1024);assert.ok(Math.abs(sent[0][900]-.7)<1e-6);
 processor.port.onmessage({data:'stop'});assert.equal(processor.process([[new Float32Array(128)]]),false);
});

function ended(delay=2500){
 const lastVoiceSample=320000+6400;
 return {smart:true,autoEnded:true,process:true,context:{sampleRate:16000},
   handsFree:true,pcmOrigin:320000,analyzedSamples:lastVoiceSample+16*delay+64,
   started:20000,ended:20400+delay+4,
   gate:{lastVoiceSample,detected:20240,lastVoice:20400,ready:now=>now>=20400+delay}};
}
test('automatic trim uses confirmed sample index including pre-roll and partial analyser batches',()=>{
 for(const delay of [1500,2500,4000,5000]){
  const s=ended(delay),length=s.analyzedSamples-s.pcmOrigin;
  assert.equal(box.TalkAudio.trailingCut(s,length,16000),12800);
  s.handsFree=false;
  // MediaRecorder started 200 ms before the analyser clock.
  assert.equal(box.TalkAudio.trailingCut(s,length+3200,16000),16000);
  assert.equal(box.TalkAudio.trailingCut(s,(length+3200)*3,48000),48000);
 }
});
test('manual, send-now, cancellation, capture gaps, stale VAD and unreliable timing leave audio intact',()=>{
 const s=ended(),length=s.analyzedSamples-s.pcmOrigin;
 for(const overrides of [{smart:false},{autoEnded:false},{userSent:true},{expired:true},{discard:true},
    {process:false},{gate:null},{gate:{...s.gate,lastVoiceSample:undefined}},
    {unreliableThrough:s.analyzedSamples},{pcmOrigin:0},{ended:s.ended+500},{ended:s.ended-1e3}]){
  assert.equal(box.TalkAudio.trailingCut({...s,...overrides},length,16000),length);
 }
});
test('container decode failure falls back to the exact original Blob',async()=>{
 const input=new Blob(['invalid'],{type:'audio/mp4'});
 box.OfflineAudioContext=class{async decodeAudioData(){throw Error('codec');}};
 try{assert.equal(await box.TalkAudio.trimContainer(input,ended()),input);}
 finally{delete box.OfflineAudioContext;}
});
test('short PCM retains the first sample and quiet ending, followed by exactly 6400 samples',async()=>{
 const s=ended(),pcm=new Float32Array(s.analyzedSamples-s.pcmOrigin);
 pcm[0]=.3;pcm[6399]=.0002;pcm[12799]=.0001;pcm[12800]=.5;
 const cut=box.TalkAudio.trailingCut(s,pcm.length,16000);
 const view=new DataView(await encodeWav(pcm.subarray(0,cut),16000).arrayBuffer());
 assert.equal(view.byteLength,44+12800*2);
 assert.ok(view.getInt16(44,true)>0);
 assert.ok(view.getInt16(44+6399*2,true)>0);
 assert.ok(view.getInt16(view.byteLength-2,true)>0);
});
