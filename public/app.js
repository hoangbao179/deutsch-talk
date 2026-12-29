import {languages, levels, scenarios} from './config.js';

const el = Object.fromEntries([...document.querySelectorAll('[id]')].map(node => [node.id,node]));
const synth = window.speechSynthesis;
const idle = 'Nhấn mic để nói hoặc nhập câu trả lời';
let busy=false, recording=false, recorder, stream, timer, voices=[], utterance;
let history=[], measurement={}, capture;
function read(key) {
  try { return localStorage.getItem('lab.'+key); } catch { return null; }
}
function save(key,value) {
  try { localStorage.setItem('lab.'+key,value); } catch { /* Private browsing */ }
}
const selection = {};
function segments(key, options, fallback) {
  const saved=read(key);
  selection[key]=Object.hasOwn(options,saved) ? saved : fallback;
  for (const [id,item] of Object.entries(options)) {
    const button=document.createElement('button');
    button.textContent=item.name || id;
    if(key==='language') button.dataset.lang=id;
    button.value=id;
    button.onclick=()=>{
      if(busy || recording || selection[key]===id) return;
      selection[key]=id;
      save(key,id);
      reset();
    };
    el[key].append(button);
  }
}
segments('language',languages,'de');
segments('level',levels,'A1');
for(const [id,item] of Object.entries(scenarios)) el.scenario.add(new Option(item.title,id));
el.toggle.onclick=()=>el.toggle.setAttribute('aria-expanded',el.settings.classList.toggle('open'));
function status(message){el.status.textContent=message;}
function controls(){
  for(const control of document.querySelectorAll('#settings button,#settings select,#reset,#send,#transcript,.listen'))
    control.disabled=busy || recording;
  el.record.disabled=busy;
  el.record.classList.toggle('active',recording);
  el.record.setAttribute('aria-label',recording?'Dừng ghi âm':'Bắt đầu nói');
}
function metrics(){
  const {model,ms,tps,stt,total}=measurement;
  const time=value=>value==null?'—':Math.round(value)+' ms';
  el.metrics.textContent=['Model · '+(model??'—'),'STT · '+time(stt),'LLM · '+time(ms),
    'Token/s · '+(tps??'—'),'Dừng mic → phát · '+time(total)].join('\n');
}
function stopSpeech(){
  utterance=null;
  el.mute.hidden=true;
  synth?.cancel();
}
function refreshVoices(){
  const key=selection.language;
  const locales=languages[key].locales;
  const rank=v=>{
    const index=locales.findIndex(l=>l.toLowerCase()===v.lang.replace('_','-').toLowerCase());
    return (v.localService?0:100)+(index<0?locales.length:index);
  };
  voices=(synth?.getVoices()??[]).filter(v=>v.lang.toLowerCase().split(/[-_]/)[0]===key)
    .sort((a,b)=>rank(a)-rank(b));
  el.voice.replaceChildren();
  for(const v of voices) el.voice.add(new Option(v.name+' ('+v.lang+')'+(v.localService?' · local':''),v.voiceURI));
  const saved=read('voice.'+key);
  if(voices.some(v=>v.voiceURI===saved)) el.voice.value=saved;
  if(!voices.length) el.voice.add(new Option('Chưa có giọng đọc',''));
  el.warning.textContent=voices.length?'':'Thiếu giọng '+locales.join(' hoặc ')+'. Bạn vẫn có thể dùng văn bản.';
}
el.voice.onchange=()=>save('voice.'+selection.language,el.voice.value);
el.rate.oninput=()=>{
  el.speed.value=el.rate.value+'×';
  save('rate.'+selection.language,el.rate.value);
};
synth?.addEventListener('voiceschanged',refreshVoices);
function speak(text,turn){
  if(recording || busy) return;
  stopSpeech();
  refreshVoices();
  const voice=voices.find(v=>v.voiceURI===el.voice.value);
  if(!voice) return status(el.warning.textContent);
  const u=utterance=new SpeechSynthesisUtterance(text);
  u.voice=voice;
  u.lang=voice.lang;
  u.rate=Number(el.rate.value);
  el.mute.hidden=false;
  status('Đang chuẩn bị giọng đọc…');
  u.onstart=()=>{
    if(u!==utterance) return;
    status('Speaking · AI đang nói');
    if(turn?.end!=null && turn===measurement){
      turn.total=performance.now()-turn.end;
      metrics();
    }
  };
  u.onend=u.onerror=e=>{
    if(u!==utterance) return;
    utterance=null;
    el.mute.hidden=true;
    status(e.error?'Không phát được. Hãy thử Nghe lại hoặc đổi giọng.':idle);
  };
  synth.speak(u);
}
el.mute.onclick=()=>{stopSpeech();status(idle);};
function bubble(who,text){
  const box=document.createElement('article');
  box.className=who;
  const p=document.createElement('p');
  p.lang=selection.language;
  p.textContent=text;
  box.append(p);
  if(who==='ai'){
    const avatar=new Image();
    avatar.src='/robot.svg';
    avatar.alt='AI';
    box.prepend(avatar);
    const b=document.createElement('button');
    b.className='listen';
    b.innerHTML='<svg><use href="#sound"/></svg>Nghe lại';
    b.onclick=()=>speak(text);
    box.append(b);
  }
  el.chat.append(box);
  requestAnimationFrame(()=>{el.chat.scrollTop=el.chat.scrollHeight;});
  return box;
}
function reset(){
  stopSpeech();
  capture=null;
  measurement={};
  metrics();
  const {language,level}=selection;
  const scenario=scenarios[el.scenario.value];
  for(const key of Object.keys(selection))
    for(const b of el[key].children) b.setAttribute('aria-pressed',b.value===selection[key]);
  el.topic.textContent=scenario.title;
  el.subtitle.dataset.lang=language;
  el.subtitle.textContent=languages[language].name+' · '+level;
  el.rate.value=read('rate.'+language)??languages[language].rate;
  el.speed.value=el.rate.value+'×';
  refreshVoices();
  el.transcript.value='';
  el.chat.replaceChildren();
  bubble('ai',scenario[language]);
  history=[{user:'',ai:scenario[language]}];
  status(idle);
  controls();
}
el.scenario.onchange=el.reset.onclick=reset;
function release(){
  stream?.getTracks().forEach(track=>track.stop());
  stream=null;
  clearTimeout(timer);
}
el.permission.onclick=async()=>{
  stopSpeech();
  busy=true;
  controls();
  let sample;
  try{
    if(!navigator.mediaDevices?.getUserMedia) throw new Error('Cần HTTPS hoặc localhost.');
    sample=await navigator.mediaDevices.getUserMedia({audio:true});
    const selected=el.mic.value;
    const devices=await navigator.mediaDevices.enumerateDevices();
    el.mic.replaceChildren(new Option('Thiết bị mặc định',''));
    for(const d of devices){
      if(d.kind==='audioinput' && d.deviceId && d.deviceId!=='default')
        el.mic.add(new Option(d.label||'Microphone '+el.mic.length,d.deviceId));
    }
    if([...el.mic.options].some(o=>o.value===selected)) el.mic.value=selected;
    status('Đã cấp quyền microphone. Chọn thiết bị và bắt đầu nói.');
  }catch(e){status('Không cấp được quyền mic. '+e.message);}
  finally{
    sample?.getTracks().forEach(track=>track.stop());
    busy=false;
    controls();
  }
};
async function api(path,body,type){
  const response=await fetch(path,{
    method:'POST', body, signal:AbortSignal.timeout(70000),
    headers:{'Content-Type':type,'X-Demo-Request':'1','X-Language':selection.language}
  });
  const data=await response.json();
  if(!response.ok) throw new Error(data.error||'Lỗi '+response.status);
  return data;
}
async function send(){
  const text=el.transcript.value.trim();
  if(busy || recording || !text) return;
  busy=true;
  stopSpeech();
  const box=bubble('user',text);
  controls();
  status('Thinking · AI đang suy nghĩ…');
  let data;
  try{
    data=await api('/api/chat',JSON.stringify({...selection,scenario:el.scenario.value,text,history}),'application/json');
    const changed=data.corrected.trim() && data.corrected.trim()!==text;
    if(changed || data.feedback.trim()){
      const details=document.createElement('details');
      const summary=document.createElement('summary');
      summary.textContent=changed?'Sửa ngữ pháp':'Nhận xét';
      details.append(summary,[changed?data.corrected:'',data.feedback].filter(Boolean).join('\n'));
      details.open=Boolean(changed);
      box.append(details);
    }
    history=[...history,{user:text,ai:data.reply}].slice(-6);
    el.transcript.value='';
    bubble('ai',data.reply);
    measurement={...capture,model:data.model,ms:data.ms,tps:data.tps};
    capture=null;
    metrics();
    status(idle);
  }catch(e){
    box.remove();
    status(e.message+' Bạn có thể gửi lại.');
  }finally{
    busy=false;
    controls();
  }
  if(data && el.autoplay.checked) speak(data.reply,measurement);
}
document.querySelector('form').onsubmit=e=>{e.preventDefault();send();};
el.transcript.onkeydown=e=>{
  if(e.key==='Enter' && !e.shiftKey && !e.isComposing){e.preventDefault();send();}
};
el.transcript.oninput=()=>{if(!el.transcript.value) capture=null;};
function stopRecording(){
  if(recorder?.state==='recording'){
    recorder.endTime=performance.now();
    recorder.stop();
  }
}
el.record.onclick=async()=>{
  if(busy) return;
  if(recording) return stopRecording();
  stopSpeech();
  busy=true;
  controls();
  status('Đang mở microphone…');
  try{
    if(!window.MediaRecorder || !navigator.mediaDevices?.getUserMedia)
      throw new Error('Dùng Chrome hoặc Edge trên localhost.');
    const audio={echoCancellation:true,noiseSuppression:true};
    if(el.mic.value) audio.deviceId={exact:el.mic.value};
    stream=await navigator.mediaDevices.getUserMedia({audio});
    const mime=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(x=>MediaRecorder.isTypeSupported(x));
    const r=recorder=new MediaRecorder(stream,mime?{mimeType:mime}:{});
    const chunks=[];
    r.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
    r.onerror=()=>{
      r.onstop=null;
      release();
      recording=false;
      controls();
      status('Lỗi thu âm. Thử lại.');
    };
    r.onstop=async()=>{
      const end=r.endTime??performance.now();
      recording=false;
      busy=true;
      release();
      controls();
      status('Transcribing · Đang chuyển lời nói thành chữ…');
      let ok=false;
      try{
        const blob=new Blob(chunks,{type:r.mimeType||chunks[0]?.type||'audio/webm'});
        const data=await api('/api/transcribe',blob,blob.type);
        el.transcript.value=data.text;
        capture={end,stt:data.ms};
        measurement={...capture};
        metrics();
        status('Kiểm tra câu vừa nói trước khi gửi.');
        ok=true;
      }catch(e){status(e.message+' Bạn có thể nhập văn bản.');}
      finally{busy=false;controls();}
      if(ok && el.autosend.checked) send();
      else if(ok) el.transcript.focus();
    };
    r.start();
    recording=true;
    status('Listening · Đang nghe, nhấn để dừng (tối đa 25 giây)');
    timer=setTimeout(stopRecording,25000);
  }catch(e){release();status('Không mở được mic. '+e.message);}
  finally{busy=false;controls();}
};
window.addEventListener('pagehide',()=>{
  if(recorder) recorder.onstop=null;
  release();
  stopSpeech();
});
reset();
