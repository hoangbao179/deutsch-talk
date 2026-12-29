// Offline. Uses the same synthetic mono PCM16 WAV as the audio integration suite.
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import '../public/catalog.js';
import '../public/conversation.js';
const {Endpoint,detector}=globalThis.Practice;
const wasm=await WebAssembly.compile(await readFile('public/libfvad-2.0.7.wasm'));
const wav=await readFile('.runtime/english-test.wav');
const offset=wav.indexOf('data')+8;
assert.ok(offset>8 && wav.readUInt16LE(22)===1 && wav.readUInt16LE(34)===16);
const rate=wav.readUInt32LE(24);
const decoded=Float32Array.from({length:Math.floor(wav.readUInt32LE(offset-4)/2*16000/rate)},
  (_,i)=>wav.readInt16LE(offset+2*Math.floor(i*rate/16000))/32768);
// Exclude trailing digital silence from the endpoint delay.
const speech=decoded.subarray(0,decoded.findLastIndex(v=>v!==0)+1);
const repeated=new Float32Array(speech.length*2+32000);
repeated.set(speech);
repeated.set(speech,speech.length+32000);
function trial(name,gain,profile,delay,seed){
  const gate=new Endpoint(delay,profile);
  if(name==='distantStart' && profile==='auto')gate.reference=.05;
  const clip=name==='pause2s'?repeated:speech;
  const onset=name==='immediate'?0:32000;
  const end=onset+(gain?clip.length:0);
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/2147483648-1);
  const input=Float32Array.from({length:end+80000},(_,i)=>{
    const t=i/16000;
    let sample=(clip[i-onset]||0)*gain;
    if(name==='distantStart' || name==='distantResume')sample+=(speech[i-end-9600]||0)*.02;
    const since=(i-end)/16000;
    if(name==='breath' && since>.5 && since<.68)
      sample+=.012*random()*Math.sin(Math.PI*(since-.5)/.18);
    if(name==='louder')sample+=(t<1?.0001:.004)*Math.sin(2*Math.PI*120*t)+.0001*random();
    if(name==='typing')sample+=.0003*random()+(t%.16<.025?.04*random():0);
    if((name==='after' && i>=end)||name==='fan'||(name==='change'&&t>1))
      sample+=.002*Math.sin(2*Math.PI*120*t)+.001*random();
    if(name==='keys' && t%.29<.02)sample+=.035*random();
    return sample;
  });
  let now=0,finish,reset=0;
  const consume=detector(wasm,16000,(v,rms,strict)=>{
    now+=20;
    if(finish)return;
    gate.frame(v,now,rms,strict);
    if(now<=end/16)reset=gate.resets;
    if(gate.ready(now))finish=now;
  },gate.profile.mode,gate.profile.verify);
  consume(input);
  return {early:gate.detected<onset/16 || (!gain && gate.detected!=null),
    missed:!!gain && !(gate.detected<=end/16),resets:gate.resets-reset,
    late:!!gain && !finish,cut:!!finish && (!gain || finish<end/16),
    onset:gate.detected-onset/16,delay:finish-end/16};
}
const cases=[
 ['distantStart',0],['distantResume',1],['quiet',1],['immediate',1],['fan',0],['fan',1],['keys',0],['keys',1],
 ['quiet',.02],['quiet',.005],['fan',.1],['change',1],['after',1],
 ['louder',0],['typing',0],['typing',1],['breath',1],['pause2s',1]
];
for(const [profile,delay] of [['balanced',2500],['auto',3500],['auto',2500]]){
 const start=performance.now();
 for(const [name,gain] of cases){
   const rows=Array.from({length:10},(_,i)=>trial(name,gain,profile,delay,42+i));
   const sum=k=>rows.reduce((n,r)=>n+Number(r[k]),0);
   console.log(profile,delay,name,gain,'falseStart',sum('early'),'miss',sum('missed'),'resets',sum('resets'),
     'late',sum('late'),'falseEndpoint',sum('cut'),'onset',sum('onset')/10||'-','delay',Math.round(sum('delay')/10)||'-');
 }
 console.log(profile,'ms incl. fixture generation',Math.round(performance.now()-start));
}
