import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';

const run = promisify(execFile);
const state = new URL('./.runtime/lm-owner.json',import.meta.url);
const gguf = 'lmstudio-community/Qwen3-8B-GGUF/Qwen3-8B-Q4_K_M.gguf';

export function localURL(value, fallback) {
  const url = new URL(value || fallback);
  if (url.protocol !== 'http:' || !['127.0.0.1','localhost','[::1]'].includes(url.hostname) ||
      url.username || url.password) throw Error('AI services must use loopback HTTP');
  return url.origin;
}

export function configuration(env = process.env) {
  if (env.AI_PROFILE==='BALANCED') env={...env,LLM_PROVIDER:'lmstudio',LMSTUDIO_MODEL:'qwen3-8b',AI_MAX_CONTEXT:8192,AI_IDLE_TTL_SECONDS:300};
  else if (env.AI_PROFILE==='ECO') env={...env,LLM_PROVIDER:'ollama',OLLAMA_MODEL:'qwen3:4b',AI_MAX_CONTEXT:2048,AI_IDLE_TTL_SECONDS:60};
  else if (env.AI_PROFILE) throw Error('Invalid AI_PROFILE');
  const name = env.LLM_PROVIDER || 'ollama';
  if (!['ollama','lmstudio'].includes(name)) throw Error('Invalid LLM_PROVIDER');
  const lm = name === 'lmstudio';
  const url = lm ? localURL(env.LMSTUDIO_URL,'http://127.0.0.1:1234') : localURL(env.OLLAMA_URL,'http://127.0.0.1:11434');
  const model = lm ? env.LMSTUDIO_MODEL || 'qwen3-8b' : env.OLLAMA_MODEL || 'qwen3:4b';
  const ttl = Number(env.AI_IDLE_TTL_SECONDS || (lm ? 300 : 60));
  const context = Number(env.AI_MAX_CONTEXT || (lm ? 3072 : 2048));
  const output = Number(env.AI_MAX_OUTPUT_TOKENS || 256);
  if (![ttl,context,output].every(Number.isInteger) || ttl<1 || ttl>86400 || context<1024 ||
      context>(lm?32768:4096) || output<64 || output>1024) throw Error('Invalid AI limits');
  return {name,lm,model,url,ttl,context,output,profile:env.AI_PROFILE||'CUSTOM',managed:lm && env.LINGUA_MANAGED === '1'};
}

async function owner() {
  try {
    const saved = JSON.parse(await readFile(state,'utf8'));
    if (/^lingua-[a-f0-9-]{36}$/.test(saved.id)) return saved;
  } catch (e) { if (e.code !== 'ENOENT') throw e; }
}

async function instances(url,signal) {
  const r = await fetch(url+'/api/v1/models',{signal,redirect:'error'});
  if (!r.ok) throw Error('LM Studio inventory unavailable');
  return (await r.json()).models.filter(m=>m.type==='llm').flatMap(m=>m.loaded_instances.map(i=>i.id));
}

// Only the Windows launcher enables managed loads. A random alias survives web restarts and idle eviction.
export async function releaseLM() {
  const saved = await owner();
  if (!saved) return;
  const url = localURL(saved.url);
  const signal = AbortSignal.timeout(10000);
  if (!(await instances(url,signal)).includes(saved.id)) return;
  const r = await fetch(url+'/api/v1/models/unload',{method:'POST',redirect:'error',signal,
    headers:{'Content-Type':'application/json'},body:JSON.stringify({instance_id:saved.id})});
  if (!r.ok) throw Error('LM Studio release failed');
}

async function ensureLM(config,signal) {
  const {model,url,context,ttl} = config;
  if (model !== 'qwen3-8b') throw Error('Managed LM Studio requires qwen3-8b');
  const loaded = await instances(url,signal);
  const saved = await owner();
  if (saved?.url === url && loaded.includes(saved.id)) return saved.id;
  if (loaded.length) throw Error('Another LM Studio LLM is in use');
  const inventory = await run(process.env.LINGUA_LMS || 'lms',['ls','--json'],{windowsHide:true,signal});
  const candidates = JSON.parse(inventory.stdout).filter(m=>m.modelKey===model);
  if (candidates.length!==1 || candidates[0].path!==gguf) throw Error('Expected unique '+gguf);
  const id = 'lingua-'+randomUUID();
  await mkdir(new URL('.',state),{recursive:true});
  await writeFile(state,JSON.stringify({id,url}));
  await run(process.env.LINGUA_LMS || 'lms',['load',model,'--identifier',id,'--context-length',String(context),
    '--parallel','1','--gpu','max','--ttl',String(ttl),'-y'],{windowsHide:true,signal,timeout:90000});
  if (!(await instances(url,signal)).includes(id)) throw Error('LM Studio instance unavailable');
  return id;
}

export async function complete(config,fetcher,messages,schema,temperature,signal) {
  const {lm,url,ttl,context,output} = config;
  const model = config.managed ? await ensureLM(config,signal) : config.model;
  const common = {model,messages,stream:false};
  const payload = lm ? {...common,temperature,max_tokens:output,reasoning_effort:'none',
    response_format:{type:'json_schema',json_schema:{name:'conversation',strict:true,schema}}}
    : {...common,think:false,format:schema,keep_alive:ttl+'s',options:{num_ctx:context,num_predict:output,temperature}};
  const response = await fetcher(url+(lm?'/v1/chat/completions':'/api/chat'),{
    method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal});
  if (!response.ok) throw Object.assign(Error(config.name+' HTTP '+response.status),{upstreamStatus:response.status});
  const raw = await response.json();
  const message = lm ? raw?.choices?.[0]?.message : raw?.message;
  const tokens = lm ? raw?.usage?.completion_tokens : raw?.eval_count;
  const duration = lm ? null : raw?.eval_duration;
  const inferenceMs = Number.isFinite(duration) ? Math.round(duration/1e6) : null;
  const tps = Number.isFinite(tokens) && duration>0 ? Math.round(tokens*1e9/duration) : null;
  return {content:message?.content,tokens:tokens??null,inferenceMs,tps};
}
