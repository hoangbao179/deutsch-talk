import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import '../public/catalog.js';
import '../public/conversation.js';
const {resolve,adapt,Endpoint,detector}=globalThis.Practice;
const plan={language:'en',levelMode:'range',minLevel:'B2',maxLevel:'C1',currentLevel:'B2'};

test('level validation includes old fixed schema and rejects mixed or invalid plans',()=>{
 assert.equal(resolve({level:'A1'}).levelMode,'fixed');
 assert.equal(resolve(plan).currentLevel,'B2');
 for(const overrides of [{language:'de'},{maxLevel:'A2'},{currentLevel:'C2'},{level:'B1'},
    {levelMode:'other'},{levelMode:'fixed'},{levelMode:'auto'},{minLevel:'A1'}, {currentLevel:42}])
   assert.equal(resolve({...plan,...overrides}),null);
});
test('short and uncertain replies do not demote, three consistent signals move only one level',()=>{
 let current={level:'B2',evidence:[]};
 const step=(signal,text='Here are my thoughts on the matter.')=>{
  current=adapt({...plan,currentLevel:current.level},current.evidence,text,signal);
  return current.level;
 };
 for(let i=0;i<6;i++)assert.equal(step('down','Yes.'),'B2');
 for(const signal of ['up',null,'hold','up','up'])assert.equal(step(signal),'B2');
 assert.equal(step('up'),'C1');
 for(let i=0;i<4;i++)assert.equal(step('up'),'C1');
 assert.equal(step('down'),'C1');assert.equal(step('down'),'C1');assert.equal(step('down'),'B2');
 for(let i=0;i<4;i++)assert.equal(step('down'),'B2');
});
function sequence(delay=2500,profile){
 const gate=new Endpoint(delay,profile);
 let now=0;
 const feed=(voice,n,rms=.001)=>{
   for(let i=0;i<n;i++){gate.frame(voice,now,rms);now+=20;}
 };
 return {gate,feed,time:()=>now};
}
test('silence is confirmed before display but delay includes confirmation',()=>{
 for(const delay of [1500,2500,4000,5000]){
  const {gate:g,feed}=sequence(delay);
  feed(true,200);feed(false,7);assert.equal(g.deadline,null);
  feed(false,1);assert.equal(g.deadline,4000+delay);
  assert.equal(g.remaining(4200),delay-200);
  assert.ok(g.ready(4000+delay));
 }
});
test('20–100ms bursts cannot change confirmed voice, deadline or progress',()=>{
 const {gate:g,feed}=sequence();
 feed(true,12);feed(false,8);
 const last=g.lastVoice;
 for(const n of [1,2,4,5,5,5,5]){
  feed(true,n);feed(false,3);
  assert.equal(g.lastVoice,last);assert.equal(g.deadline,2740);
 }
 assert.equal(g.rejected,7);assert.equal(g.resets,0);
});
test('hesitation, tiny voice below estimated floor, gaps and sustained resume',()=>{
 const {gate:g,feed,time}=sequence();
 feed(false,500,.01);assert.equal(g.detected,undefined);
 feed(true,5,.0001);feed(false,2);feed(true,5,.0001);
 assert.ok(g.detected);feed(false,6);feed(true,4);assert.equal(g.deadline,null);
 feed(false,10,.01);feed(true,6);feed(false,1);feed(true,10);
 assert.equal(g.resets,1);assert.equal(g.deadline,null);
 assert.ok(g.debug(time()).confirmed);assert.equal(g.floor,.01);
});
test('pre-deadline speech gets bounded grace without moving the progress bar',()=>{
 for(const real of [false,true]){
  const {gate:g,feed,time}=sequence(1500);
  feed(true,12);feed(false,74);feed(true,1);
  assert.equal(g.remaining(time()),0);assert.equal(g.ready(time()),false);
  assert.ok(g.ready(g.deadline+240));
  feed(real,16);
  assert.equal(g.resets,Number(real));
  assert.equal(g.ready(time()),!real);
 }
});
test('repeated background impulses expire and profiles set mode and window',()=>{
 for(const [profile,mode,n] of [['high',2,10],['balanced',2,12],['noise',3,15]]){
  const {gate:g,feed,time}=sequence(1500,profile);
  assert.equal(g.profile.mode,mode);assert.equal(g.profile.resume,n);
  for(let i=0;i<100;i++){feed(true,4);feed(false,4);}
  assert.equal(g.detected,undefined);
  feed(true,20);feed(false,10);
  for(let i=0;i<100;i++){feed(true,4);feed(false,4);}
  assert.ok(g.ready(time()));assert.equal(g.resets,0);
 }
});
test('vendored WebRTC binary ignores digital silence and isolated noise on uneven buffers',async()=>{
 const wasm=await WebAssembly.compile(await readFile(new URL('../public/libfvad-2.0.7.wasm',import.meta.url)));
 const gate=new Endpoint(1500);
 let count=0;
 const push=detector(wasm,16000,voice=>gate.frame(voice,++count*20));
 const input=new Float32Array(48000);
 input[16000]=.9;
 for(let i=0;i<input.length;i+=231)push(input.subarray(i,i+231));
 assert.equal(count,150);assert.equal(gate.detected,undefined);
});

test('isolated vote during silence confirmation does not shift the timer',()=>{
 const {gate:g,feed}=sequence();
 feed(true,12);feed(false,4);feed(true,1);feed(false,3);
 assert.equal(g.deadline,2740);assert.equal(g.lastVoice,220);
});
test('real WASM rejects short synthetic clicks and breath during countdown',async()=>{
 const wasm=await WebAssembly.compile(await readFile(new URL('../public/libfvad-2.0.7.wasm',import.meta.url)));
 for(const sensitivity of ['balanced','noise']){
  const {gate:g,feed}=sequence(2500,sensitivity);
  feed(true,16);feed(false,10);
  let seed=42,now=520;
  const push=detector(wasm,16000,(v,rms)=>{g.frame(v,now,rms);now+=20;},g.profile.mode);
  const samples=Float32Array.from({length:64000},(_,i)=>{
   const noise=(seed=Math.imul(1664525,seed)+1013904223>>>0)/2147483648-1;
   if(i>3000 && i<4600)return .014*noise;
   return i%6400<320?.035*noise:0;
  });
  push(samples);
  assert.equal(g.resets,0);assert.ok(g.ready(now));
 }
});

test('automatic sensitivity learns only quiet frames, with hysteresis and no calibration',()=>{
 const g=new Endpoint(2500,'auto');
 let time=0;
 const feed=(n,raw,rms,strict=false)=>{
  for(let i=0;i<n;i++)g.frame(raw,time+=20,rms,strict);
 };
 feed(15,false,.002);assert.equal(g.floor,.002);
 feed(15,false,.0023);assert.equal(g.floor,.002);
 feed(15,false,.004);assert.equal(g.floor,.004);
 feed(15,false,.001);assert.equal(g.floor,.001);
 const profile=g.profile;
 // The first frame resembles the previous quiet window.
 for(let i=0;i<13;i++)feed(1,true,i%2?.0004:.0009);
 assert.ok(g.detected);assert.equal(g.floor,.001);
 feed(40,true,.05,true);assert.equal(g.floor,.001);
 feed(8,false,.003);assert.equal(g.floor,.001);
 feed(15,false,.003);assert.equal(g.floor,.003);
 assert.equal(g.profile,profile);
 const instant=new Endpoint(2500,'auto');
 for(let i=1;i<=12;i++)instant.frame(true,20*i,.0001,true);
 assert.equal(instant.detected,240);assert.equal(instant.floor,undefined);
});
test('auto ignores stationary disputed votes and retains the same silence deadline',()=>{
 const g=new Endpoint(2500,'auto');
 for(let i=0;i<60;i++)g.frame(true,20*i,.002,false);
 assert.equal(g.detected,undefined);
 for(let i=60;i<85;i++)g.frame(true,20*i,.02,true);
 for(let i=85;i<130;i++)g.frame(false,20*i,.002);
 const deadline=g.deadline;
 for(let i=130;i<200;i++)g.frame(true,20*i,.002,false);
 assert.equal(g.deadline,deadline);assert.equal(g.resets,0);
});

test('a confirmed resumption replaces the trim marker without removing a mid-sentence pause',()=>{
 const gate=new Endpoint(2500,'balanced');
 let i=0;
 function frames(n,voice,rms){
  while(n--){gate.sampleEnd=++i*320;gate.frame(voice,20*i,rms);}
 }
 frames(20,true,.04);frames(100,false,0);
 assert.equal(gate.lastVoiceSample,20*320);
 frames(15,true,.0002);frames(125,false,0);
 assert.equal(gate.lastVoiceSample,135*320);
 frames(1,true,.03);frames(3,false,0);
 assert.equal(gate.lastVoiceSample,135*320);
});

test('auto filters relative distant speech on start and resume but keeps soft endings',()=>{
 const g=new Endpoint(2500,'auto');g.reference=.04;
 let now=0;
 const speak=(n,v)=>{for(let i=0;i<n;i++)g.frame(v>0,now+=20,v*(i%2?1:.6),true);};
 speak(40,.002);assert.equal(g.detected,undefined);
 speak(40,.035);speak(20,.002);assert.equal(g.lastVoice,now);
 speak(15,0);const deadline=g.deadline;
 speak(40,.002);assert.equal(g.deadline,deadline);assert.equal(g.resets,0);
 speak(25,.018);assert.equal(g.resets,1);
});
