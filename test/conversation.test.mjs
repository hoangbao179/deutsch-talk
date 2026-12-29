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
test('continuous speech and resumed speech share one silence deadline at all delays',()=>{
 for(const delay of [800,1500,2000,3000]){
  const gate=new Endpoint(delay);
  for(let i=0;i<200;i++)gate.frame(true,20*i);
  assert.equal(gate.remaining(4000),null);
  gate.frame(false,4000);gate.frame(false,4020);
  assert.equal(gate.remaining(4200),delay-200);
  gate.frame(true,4000+delay-1);assert.equal(gate.remaining(4000+delay),null);
  gate.frame(false,8000);assert.equal(gate.remaining(8000+delay),0);
 }
});
test('vendored WebRTC binary ignores digital silence and isolated noise on uneven buffers',async()=>{
 const wasm=await WebAssembly.compile(await readFile(new URL('../public/libfvad-2.0.7.wasm',import.meta.url)));
 const gate=new Endpoint(800);
 let count=0;
 const push=detector(wasm,16000,voice=>gate.frame(voice,++count*20));
 const input=new Float32Array(48000);
 input[16000]=.9;
 for(let i=0;i<input.length;i+=231)push(input.subarray(i,i+231));
 assert.equal(count,150);assert.equal(gate.detected,undefined);
});
