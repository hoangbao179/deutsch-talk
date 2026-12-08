import {writeFile} from 'node:fs/promises';
const base='http://127.0.0.1:'+(process.env.PORT||31789);
const headers={Authorization:'Basic '+Buffer.from('demo:'+process.env.DEMO_PASSWORD).toString('base64'),'X-Demo-Request':'1','Content-Type':'application/json'};
const results=[];
for(const concurrency of [1,2,5,10]){
 const start=performance.now();
 const requests=await Promise.all(Array.from({length:concurrency},async()=>{
  const t=performance.now();try{const r=await fetch(base+'/api/chat',{method:'POST',headers,body:JSON.stringify({level:'A1',text:'Ich lerne Deutsch.'}),signal:AbortSignal.timeout(70000)});const d=await r.json();return {status:r.status,ms:Math.round(performance.now()-t),queueMs:d.queueMs??null,tokens:d.tokens??null,tps:d.tps??null};}catch(e){return {status:0,ms:Math.round(performance.now()-t),error:e.name};}
 }));
 const seconds=(performance.now()-start)/1000;const sorted=requests.map(r=>r.ms).sort((a,b)=>a-b);const successes=requests.filter(r=>r.status===200).length;
 const row={concurrency,requests:requests.length,successes,successRate:successes/requests.length,p50:sorted[Math.ceil(sorted.length*.5)-1],p95:sorted[Math.ceil(sorted.length*.95)-1],throughput:successes/seconds,rejected:requests.filter(r=>r.status===429).length,seconds,details:requests};results.push(row);console.log(JSON.stringify(row));
}
await writeFile('benchmark-results.json',JSON.stringify({at:new Date().toISOString(),kind:'real HTTP application queue benchmark; serial AI execution',results},null,2));
if(results.some(r=>r.successes!==r.requests))process.exitCode=1;
