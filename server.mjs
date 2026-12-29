import {languages, levels, scenarios} from './public/config.js';
import {buildPrompt, recentHistory} from './prompt.js';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { timingSafeEqual, createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const files = {'/robot.svg':['robot.svg','image/svg+xml'],'/config.js':['config.js','text/javascript; charset=utf-8'],'/':['index.html','text/html; charset=utf-8'],'/app.js':['app.js','text/javascript; charset=utf-8'],'/style.css':['style.css','text/css; charset=utf-8']};
const schema = {type:'object', properties:{reply:{type:'string'}, corrected:{type:'string'}, feedback:{type:'string'}},required:['reply','corrected','feedback'],additionalProperties:false};
const digest = s => createHash('sha256').update(s).digest();
const fail = (status,message) => Object.assign(new Error(message),{status});
function validateKey(options, value) {
  if(typeof value !== 'string' || !Object.hasOwn(options,value))
    throw fail(400,'Ngôn ngữ, trình độ hoặc tình huống không hợp lệ.');
  return value;
}
function json(res,status,data){ if(!res.destroyed){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));} }
async function body(req,max){
  const size=Number(req.headers['content-length']);
  if(size>max){req.resume();throw fail(413,'Dữ liệu quá lớn.');}
  let n=0;const chunks=[];
  // Keep reading an oversized request without retaining further bytes.
  for await(const chunk of req){n+=chunk.length;if(n<=max)chunks.push(chunk);}
  if(n>max)throw fail(413,'Dữ liệu quá lớn.');
  return Buffer.concat(chunks);
}
export function createApp({password=process.env.DEMO_PASSWORD,model=process.env.OLLAMA_MODEL||'qwen3:4b',fetcher=fetch}={}){
  if(!password||password.length<12||password.startsWith('change-this'))throw new Error('Đặt DEMO_PASSWORD riêng, ít nhất 12 ký tự, trong .env');
  const expected=digest('Basic '+Buffer.from('demo:'+password).toString('base64'));
  let active=false;let windowStart=Date.now(),count=0;
  return http.createServer({requestTimeout:35000,headersTimeout:10000},async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Permissions-Policy','microphone=(self), camera=(), geolocation=()');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    if(!timingSafeEqual(digest(req.headers.authorization||''),expected)){
      res.setHeader('WWW-Authenticate','Basic realm="Deutsch Talk", charset="UTF-8"');
      return json(res,401,{error:'Cần đăng nhập.'});
    }
    const path=req.url?.split('?')[0];
    if(req.method==='GET'&&Object.hasOwn(files,path)){
      try{const [name,type]=files[path];const data=await readFile(new URL('./public/'+name,import.meta.url));res.writeHead(200,{'Content-Type':type});res.end(data);}
      catch{json(res,500,{error:'Không đọc được giao diện.'});}return;
    }
    if(req.method!=='POST'||!['/api/chat','/api/transcribe'].includes(path))return json(res,404,{error:'Not found'});
    // Custom header prevents cross-site form requests; no CORS is enabled.
    if(req.headers['x-demo-request']!=='1')return json(res,403,{error:'Request không hợp lệ.'});
    if(Date.now()-windowStart>=60000){windowStart=Date.now();count=0;}
    if(active||count>=30)return json(res,429,{error:'AI đang bận hoặc vượt giới hạn demo. Thử lại sau.'});
    active=true;count++;
    const start=performance.now();
    try{
      if(path==='/api/transcribe'){
        const language=validateKey(languages,req.headers['x-language']??'de');
        const type=(req.headers['content-type']||'').split(';')[0].toLowerCase();
        if(!['audio/webm','audio/ogg','audio/mp4','audio/wav','video/webm','video/mp4'].includes(type))throw fail(415,'Định dạng thu âm không hỗ trợ.');
        const audio=await body(req,3*1024*1024);
        if(!audio.length)throw fail(400,'Không có âm thanh.');
        const r=await fetcher('http://127.0.0.1:8001/transcribe',{method:'POST',headers:{'Content-Type':type,'X-Language':language},body:audio,signal:AbortSignal.timeout(60000)});
        const data=await r.json();
        if(!r.ok){if(r.status===400||r.status===413)throw fail(r.status,'Âm thanh không hợp lệ hoặc quá dài.');throw fail(503,'STT đang bận hoặc không sẵn sàng.');}
        if(typeof data.text!=='string'||!data.text.trim())throw fail(422,'Không nhận diện được lời nói. Thử lại.');
        return json(res,200,{text:data.text.slice(0,1000),ms:Math.round(performance.now()-start)});
      }
      if(!(req.headers['content-type']||'').startsWith('application/json'))throw fail(415,'Cần JSON.');
      let input;try{input=JSON.parse((await body(req,24*1024)).toString('utf8'));}catch(e){if(e.status)throw e;throw fail(400,'JSON không hợp lệ.');}
      if(!input||typeof input.text!=='string'||!input.text.trim()||input.text.length>1000)throw fail(400,'Câu trả lời hoặc trình độ không hợp lệ.');
      const {language='de', scenario='free', level}=input;
      validateKey(languages,language);
      validateKey(levels,level);
      validateKey(scenarios,scenario);
      const history=recentHistory(input.history,input.text);
      const system=buildPrompt(language,level,scenario);
      const r=await fetcher('http://127.0.0.1:11434/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model,stream:false,think:false,format:schema,keep_alive:'15m',options:{num_ctx:2048,num_predict:256,temperature:0.3},messages:[{role:'system',content:system},{role:'user',content:JSON.stringify({history,utterance:input.text.trim()})}]}),signal:AbortSignal.timeout(60000)});
      if(!r.ok)throw fail(503,'Ollama chưa sẵn sàng. Kiểm tra model.');
      const data=await r.json();let out;try{out=JSON.parse(data.message?.content);}catch{throw fail(502,'AI trả dữ liệu không hợp lệ. Thử lại.');}
      if(!out||!['reply','corrected','feedback'].every(k=>typeof out[k]==='string')||!out.reply.trim())throw fail(502,'AI trả dữ liệu không hợp lệ.');
      return json(res,200,{model:data.model||model,reply:out.reply.slice(0,600),corrected:out.corrected.slice(0,1000),feedback:out.feedback.slice(0,1200),ms:Math.round(performance.now()-start),tokens:data.eval_count??null,tps:Number.isFinite(data.eval_count)&&data.eval_duration>0?Math.round(data.eval_count*1e9/data.eval_duration):null});
    }catch(e){json(res,e.status||503,{error:e.status?e.message:'Không kết nối được hoặc quá thời gian chờ. Kiểm tra '+(path==='/api/chat'?'Ollama.':'Whisper.')});}
    finally{active=false;}
  });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const port=Number(process.env.PORT||3000);
  createApp().listen(port,'127.0.0.1',()=>console.log('AI Language Lab: http://localhost:'+port));
}
