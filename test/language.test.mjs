import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../server.mjs';
import {buildPrompt,recentHistory} from '../prompt.js';
import {languages,levels,scenarios} from '../public/config.js';

async function client(t,fetcher){
  const password='test-only-secret';
  const server=createApp({password,fetcher});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const headers={Authorization:'Basic '+Buffer.from('demo:'+password).toString('base64'),'X-Demo-Request':'1'};
  const post=(path,body,extra)=>fetch('http://127.0.0.1:'+server.address().port+'/api/'+path,
    {method:'POST',body,headers:{...headers,...extra}});
  return {
    chat:input=>post('chat',JSON.stringify({text:'Hello',level:'B2',...input}),{'Content-Type':'application/json'}),
    audio:language=>post('transcribe','audio',{'Content-Type':'audio/webm',...language===undefined?{}:{'X-Language':language}})
  };
}
test('localized roles and CEFR instructions',()=>{
  assert.equal(Object.keys(scenarios).length,8);
  for(const [lang,config] of Object.entries(languages))
    for(const [id,item] of Object.entries(scenarios))
      for(const level of Object.keys(levels)){
        assert.ok(item[lang]);
        const prompt=buildPrompt(lang,level,id);
        for(const value of [config.target,item.role,level,levels[level],'Vietnamese']) assert.ok(prompt.includes(value));
      }
  assert.match(buildPrompt('en','B2','teacher'),/You are the student/);
  assert.match(buildPrompt('de','A1','restaurant'),/waiter/);
});
test('bounds recent history without splitting pairs',()=>{
  const turns=Array.from({length:9},(_,i)=>({user:String(i),ai:'x'}));
  assert.deepEqual(recentHistory(turns,''),turns.slice(-6));
  const long={user:'x'.repeat(1000),ai:'x'.repeat(600)};
  assert.deepEqual(recentHistory([long,long],long.user),[long]);
});
test('legacy defaults, explicit languages, scenario and raw audio forwarding',async t=>{
  const prompts=[],heard=[];
  const {chat,audio}=await client(t,async(url,opts)=>{
    if(url.endsWith('transcribe')){
      heard.push([opts.headers['X-Language'],opts.body.toString()]);
      return Response.json({text:'OK'});
    }
    prompts.push(JSON.parse(opts.body).messages[0].content);
    return Response.json({message:{content:JSON.stringify({reply:'OK',corrected:'Hello',feedback:''})}});
  });
  for(const language of [undefined,'de','en']){
    assert.equal((await audio(language)).status,200);
    const r=await chat({language,scenario:language?'teacher':undefined});
    assert.equal(r.status,200);
    const data=await r.json();
    assert.equal(data.tps,null);
    assert.ok(data.model);
  }
  assert.deepEqual(heard,[['de','audio'],['de','audio'],['en','audio']]);
  assert.deepEqual(prompts,[buildPrompt('de','B2','free'),buildPrompt('de','B2','teacher'),buildPrompt('en','B2','teacher')]);
  for(const language of ['fr','constructor','',null,['de']]){
    assert.equal((await chat({language})).status,400);
    assert.equal((await chat({scenario:language})).status,400);
    if(typeof language==='string') assert.equal((await audio(language)).status,400);
  }
});
test('offline services release lock, malformed model response',async t=>{
  let offline=true;
  const {chat,audio}=await client(t,async()=>{
    if(offline) throw new Error('offline');
    return Response.json({message:{content:'invalid'}});
  });
  assert.equal((await chat()).status,503);
  assert.equal((await audio()).status,503);
  offline=false;
  assert.equal((await chat()).status,502);
});
test('one inference at a time',async t=>{
  const started=Promise.withResolvers(),release=Promise.withResolvers();
  const {chat,audio}=await client(t,async()=>{started.resolve();return release.promise;});
  const first=audio();
  await started.promise;
  try{assert.equal((await chat()).status,429);}
  finally{release.resolve(Response.json({text:'OK'}));}
  assert.equal((await first).status,200);
});
