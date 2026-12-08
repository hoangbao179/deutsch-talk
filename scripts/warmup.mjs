import {schema} from '../server.mjs';
const url=new URL(process.env.OLLAMA_URL||'http://127.0.0.1:11434');
if(url.protocol!=='http:'||!['127.0.0.1','localhost','[::1]'].includes(url.hostname))throw new Error('Ollama must use loopback HTTP');
const start=performance.now();
const r=await fetch(url.origin+'/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:process.env.OLLAMA_MODEL||'qwen3:4b',stream:false,think:false,format:schema,keep_alive:'15m',messages:[{role:'user',content:'Return JSON with corrected="Hallo!", feedback="Xin chào.", reply="Hallo! Wie geht es dir?". /no_think'}],options:{num_ctx:Number(process.env.AI_MAX_CONTEXT||2048),num_predict:64}}),signal:AbortSignal.timeout(180000)});
if(!r.ok)throw new Error('Ollama warmup failed: '+r.status);
const result=await r.json();
console.log('Ollama warmup OK: '+Math.round(performance.now()-start)+'ms; output tokens '+(result.eval_count??'unknown'));
