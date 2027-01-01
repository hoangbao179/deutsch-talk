import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pronunciationGateway} from '../pronunciation.mjs';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

function setup(fetcher,env={PRONUNCIATION_ENABLED:'true'}){
  const route=pronunciationGateway({env,fetcher,body:async()=>Buffer.from('wav'),json:(_,status,data)=>({status,data})});
  return (headers={},method='POST')=>route({socket:{localPort:31789},method,
    headers:{host:'localhost:31789','x-demo-request':'1',...headers}}, {once(){}},
    '/api/pronunciation/'+(method==='POST'?'assess':'capabilities'));
}

test('public tunnel, wrong origin, disabled or external endpoint never forward audio',async()=>{
  let calls=0;
  const spy=()=>calls++;
  for(const headers of [{host:'public.example'},{origin:'https://example.org'},{'x-forwarded-for':'127.0.0.1'},
    {forwarded:'for=client'},{'x-demo-request':''}]){
    assert.equal((await setup(spy)(headers)).status,403);
  }
  for(const env of [{},{PRONUNCIATION_ENABLED:'true',PRONUNCIATION_URL:'https://example.org'}]){
    assert.equal((await setup(spy,env)({},'GET')).data.enabled,false);
  }
  assert.equal(calls,0);
});

test('only explicitly configured ngrok host and matching browser origin can assess',async()=>{
  const host='demo.ngrok-free.app',origin='https://'+host;
  const token='x'.repeat(32),authorization='Bearer '+token;
  const env={PRONUNCIATION_ENABLED:'true',PRONUNCIATION_PUBLIC_ORIGIN:origin,
    PRONUNCIATION_PUBLIC_TOKEN:token,PRONUNCIATION_PUBLIC_LICENSE_CONFIRMED:'true'};
  const call=setup(()=>Response.json({enabled:true}),env);
  for(const override of [{PRONUNCIATION_PUBLIC_TOKEN:''},{PRONUNCIATION_PUBLIC_LICENSE_CONFIRMED:'false'},
    {PRONUNCIATION_PUBLIC_ORIGIN:''},{PRONUNCIATION_PUBLIC_ORIGIN:'http://'+host}]){
    assert.equal((await setup(assert.fail,{...env,...override})({host,origin,authorization})).status,403);
  }
  assert.equal((await call({host,authorization})).status,403);
  assert.equal((await call({host,origin})).status,401);
  assert.equal((await call({host,origin,authorization:authorization+'x'})).status,401);
  assert.equal((await call({host},'GET')).data.requiresToken,true);
  assert.equal((await call({host,authorization},'GET')).data.enabled,true);
  assert.equal((await call()).status,200);
  assert.equal((await call({host,origin,authorization,'x-forwarded-proto':'https'})).status,200);
  assert.equal((await call({host,authorization,origin:'https://another.ngrok-free.app'})).status,403);
  assert.equal((await call({host:'another.ngrok-free.app'})).status,403);
});

test('one inference, separate limit, no implicit scores and unavailable service',async()=>{
  let finish;
  const call=setup(()=>new Promise(resolve=>{finish=()=>resolve(Response.json({reliable:false,scores:{}}));}));
  const first=call();
  assert.equal((await call()).status,429);
  finish();
  assert.deepEqual((await first).data.scores,{});
  const unavailable=setup(()=>{throw Error();});
  assert.equal((await unavailable({},'GET')).data.enabled,false);
  for(let i=0;i<12;i++)assert.equal((await unavailable()).status,503);
  assert.equal((await unavailable()).status,429);
});

test('favorites tolerate corrupted storage and retain valid runtime IDs only',async()=>{
  const src=await readFile(new URL('../public/voice-library.js',import.meta.url),'utf8');
  for(const [raw,expected] of [['{',[]],['{}',[]],['["af_bella","af_bella",null,"am_unknown"]',['af_bella']]]){
    const ctx={document:{getElementById:()=>({})},localStorage:{getItem:()=>raw}};
    vm.runInNewContext(src,ctx);
    assert.deepEqual([...ctx.voiceFavorites(['af_bella'])],expected);
  }
});

test('abort and deadline release the shared gate',async()=>{
  let close;
  const route=pronunciationGateway({env:{PRONUNCIATION_ENABLED:'true'},timeoutMs:20,
    json:(_,code)=>code,body:async()=>Buffer.from('wav'),
    fetcher:(_, {signal})=>new Promise((_,reject)=>{
      const timer=setTimeout(()=>reject(Error('stalled')),500);
      signal.addEventListener('abort',()=>{clearTimeout(timer);reject(signal.reason);});
    })});
  const run=()=>route({socket:{localPort:31789},method:'POST',headers:{host:'localhost:31789','x-demo-request':'1'}},
    {once:(_,fn)=>{close=fn;}},'/api/pronunciation/assess');
  const request=run();
  await new Promise(resolve=>setImmediate(resolve));
  close();
  assert.equal(await request,503);
  assert.equal(await run(),503);
});
