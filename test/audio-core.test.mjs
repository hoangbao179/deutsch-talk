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
