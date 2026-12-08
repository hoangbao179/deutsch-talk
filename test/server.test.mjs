import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../server.mjs';
const password='demo-test-password';
const auth='Basic '+Buffer.from('demo:'+password).toString('base64');
test('auth, UI, input validation, mocked Ollama and STT',async t=>{
 const calls=[];
 const server=createApp({password,fetcher:async(url,opts)=>{calls.push(url);if(url.includes('11434')){const body=JSON.parse(opts.body);assert.equal(body.think,false);assert.equal(body.messages[0].role,'system');return Response.json({message:{content:JSON.stringify({reply:'Wie geht es dir?',corrected:'Ich lerne Deutsch.',feedback:'Đúng.'})},eval_count:20,eval_duration:1000000000});}return Response.json({text:'Ich lerne Deutsch.'});}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 const base='http://127.0.0.1:'+server.address().port;
 assert.equal((await fetch(base)).status,401);
 assert.equal((await fetch(base,{headers:{Authorization:auth}})).status,200);
 const headers={Authorization:auth,'Content-Type':'application/json','X-Demo-Request':'1'};
 const post=input=>fetch(base+'/api/chat',{method:'POST',headers,body:JSON.stringify(input)});
 assert.equal((await post({level:'C2',text:'hi'})).status,400);
 assert.equal((await fetch(base+'/api/chat',{method:'POST',headers:{Authorization:auth},body:'x'})).status,403);
 const r=await post({level:'A1',text:'Ich lerne Deutsch.'});assert.equal(r.status,200);assert.equal((await r.json()).tps,20);
 const stt=await fetch(base+'/api/transcribe',{method:'POST',headers:{...headers,'Content-Type':'audio/webm'},body:Buffer.from('fake audio')});assert.equal(stt.status,200);assert.equal((await stt.json()).text,'Ich lerne Deutsch.');
 assert.equal(calls.length,2);
});
test('reject insecure default password',()=>assert.throws(()=>createApp({password:'change-this-to-a-long-random-password'})));

async function fixture(t, options={}) {
 const server=createApp({password,...options});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const base='http://127.0.0.1:'+server.address().port;
 const headers={Authorization:auth,'Content-Type':'application/json','X-Demo-Request':'1'};
 return {base,headers,post:(input={level:'A1',text:'Ich bin Student.'})=>fetch(base+'/api/chat',{method:'POST',headers,body:JSON.stringify(input)})};
}
const good=()=>Response.json({message:{content:JSON.stringify({reply:'Was lernst du?',corrected:'Ich bin Student.',feedback:'Câu đúng.'})}});
test('validation, oversize, wrong credentials and safe DOM delivery',async t=>{
 const {base,headers,post}=await fixture(t,{fetcher:async()=>good()});
 assert.equal((await fetch(base,{headers:{Authorization:'Basic wrong'}})).status,401);
 for(const input of [null,{}, {level:'A1',text:''},{level:'B1',text:'x'.repeat(1001)}]) assert.equal((await post(input)).status,400);
 assert.equal((await fetch(base+'/api/chat',{method:'POST',headers,body:'{'})).status,400);
 assert.equal((await fetch(base+'/api/chat',{method:'POST',headers,body:'x'.repeat(25000)})).status,413);
 assert.equal((await fetch(base+'/api/transcribe',{method:'POST',headers:{...headers,'Content-Type':'text/plain'},body:'bad'})).status,415);
 assert.equal((await fetch(base+'/api/transcribe',{method:'POST',headers:{...headers,'Content-Type':'audio/wav'},body:Buffer.alloc(3*1024*1024+1)})).status,413);
 assert.equal((await fetch(base+'/api/transcribe',{method:'POST',headers:{...headers,'Content-Type':'audio/wav'},body:''})).status,400);
 const ui=await fetch(base,{headers});assert.match(ui.headers.get('content-security-policy'),/frame-ancestors 'none'/);
});
test('malformed model output, invalid schema, upstream offline and STT invalid audio',async t=>{
 for(const output of ['not json','{}','null','{"reply":123,"corrected":"","feedback":""}']) {
  const {post}=await fixture(t,{fetcher:async()=>Response.json({message:{content:output}})});assert.equal((await post()).status,502);
 }
 for(const fetcher of [async()=>{throw new Error('offline');},async()=>new Response('',{status:500})]){
  const {post,base,headers}=await fixture(t,{fetcher});assert.equal((await post()).status,503);
  assert.equal((await fetch(base+'/api/transcribe',{method:'POST',headers:{...headers,'Content-Type':'audio/wav'},body:'bad'})).status,503);
 }
 const {base,headers}=await fixture(t,{fetcher:async()=>Response.json({error:'bad audio'},{status:400})});
 assert.equal((await fetch(base+'/api/transcribe',{method:'POST',headers:{...headers,'Content-Type':'audio/wav'},body:'bad'})).status,400);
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
 assert.ok(seen[0].history.length<=6);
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
 const large=await new Promise((resolve,reject)=>{const req=http.request(base+'/api/chat',{method:'POST',headers},res=>{res.resume();res.on('end',()=>resolve(res.statusCode));});req.on('error',reject);req.write('x'.repeat(25000));req.end();});assert.equal(large,413);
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

test('short demo password requires explicit owner opt-in',()=>{
 assert.throws(()=>createApp({password:'123456',allowWeakPassword:false}));
 const server=createApp({password:'123456',allowWeakPassword:true});server.close();
 assert.throws(()=>createApp({password:'12345',allowWeakPassword:true}));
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
