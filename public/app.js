'use strict';
const $=id=>document.getElementById(id);
const el=Object.fromEntries(['level','mic','permission','voice','autoplay','autosend','reset','chat','metrics','status','record','stop','replay','mute','transcript','send'].map(k=>[k,$(k)]));
let recorder=null,stream=null,timer=null,chunks=[],busy=false,recording=false,history=[],lastAI='',voices=[],sttMs=null;
const synth=window.speechSynthesis;
const greetings={A1:'Hallo! Wie heißt du?',A2:'Hallo! Was hast du heute gemacht?',B1:'Hallo! Warum lernst du Deutsch?'};
function status(s){el.status.textContent=s;}
function controls(){el.record.disabled=busy||recording;el.stop.disabled=!recording;el.send.disabled=busy||recording;el.permission.disabled=busy||recording;el.mic.disabled=busy||recording;el.level.disabled=busy||recording;el.reset.disabled=busy||recording;el.replay.disabled=recording||!lastAI;}
function bubble(who,label,text,read=false){const box=document.createElement('div');box.className='bubble '+who;const title=document.createElement('strong');title.textContent=label;const p=document.createElement('p');p.textContent=text;box.append(title,p);if(read){const b=document.createElement('button');b.type='button';b.textContent='Nghe câu này';b.onclick=()=>{if(!recording)speak(text);};box.append(b);}el.chat.append(box);el.chat.scrollTop=el.chat.scrollHeight;}
function refreshVoices(){if(!synth)return;const current=el.voice.value;voices=synth.getVoices().filter(v=>/^de(?:[-_]|$)/i.test(v.lang));el.voice.replaceChildren();if(!voices.length){el.voice.add(new Option('Chưa có giọng tiếng Đức',''));return;}for(const v of voices)el.voice.add(new Option(v.name+' ('+v.lang+')'+(v.localService?' · local':''),v.voiceURI));if(voices.some(v=>v.voiceURI===current))el.voice.value=current;}
function speak(text){if(!synth||recording)return;refreshVoices();const voice=voices.find(v=>v.voiceURI===el.voice.value);if(!voice){status('Không có giọng Đức. Cài giọng de-DE trên thiết bị hoặc đọc nội dung text.');return;}synth.cancel();const u=new SpeechSynthesisUtterance(text);u.lang='de-DE';u.voice=voice;u.rate=el.level.value==='A1'?0.85:0.95;u.onerror=e=>{if(!['canceled','interrupted'].includes(e.error))status('Không phát được giọng AI. Nhấn Nghe lại AI.');};synth.speak(u);}
if(synth){synth.addEventListener('voiceschanged',refreshVoices);refreshVoices();}
function release(){if(stream){stream.getTracks().forEach(t=>t.stop());stream=null;}clearTimeout(timer);timer=null;}
async function permission(){if(!navigator.mediaDevices?.getUserMedia)throw new Error('Cần HTTPS hoặc localhost để cấp quyền microphone.');const s=await navigator.mediaDevices.getUserMedia({audio:true});try{const selected=el.mic.value;const devices=await navigator.mediaDevices.enumerateDevices();el.mic.replaceChildren(new Option('Thiết bị mặc định',''));for(const d of devices.filter(d=>d.kind==='audioinput'&&d.deviceId&&d.deviceId!=='default'))el.mic.add(new Option(d.label||'Microphone '+el.mic.length,d.deviceId));if([...el.mic.options].some(o=>o.value===selected))el.mic.value=selected;status('Đã cấp quyền microphone. Chọn thiết bị và bắt đầu nói.');}finally{s.getTracks().forEach(t=>t.stop());}}
el.permission.onclick=async()=>{busy=true;controls();try{await permission();}catch(e){status('Không cấp được quyền mic: '+e.message);}finally{busy=false;controls();}};
async function api(path,body,type){const r=await fetch(path,{method:'POST',headers:{'Content-Type':type,'X-Demo-Request':'1'},body,signal:AbortSignal.timeout(70000)});const data=await r.json();if(!r.ok)throw new Error(data.error||'Lỗi '+r.status);return data;}
async function send(){
 if(busy||recording)return;const text=el.transcript.value.trim();if(!text){status('Chưa có câu trả lời.');return;}
 busy=true;controls();status('AI đang suy nghĩ…');synth?.cancel();
 try{const data=await api('/api/chat',JSON.stringify({level:el.level.value,text,history}),'application/json');bubble('user','Bạn · văn bản gửi AI',text);bubble('feedback','AI nhận xét','Câu sửa: '+data.corrected+'\n'+data.feedback);bubble('ai','AI · câu trả lời tiếng Đức',data.reply,true);history.push({user:text,ai:data.reply});history=history.slice(-6);lastAI=data.reply;el.transcript.value='';el.metrics.textContent=(sttMs!==null?'STT '+(sttMs/1000).toFixed(2)+'s · ':'')+'LLM '+(data.ms/1000).toFixed(2)+'s'+(data.tps!==null?' · '+data.tps+' token/s':'');sttMs=null;status('Đến lượt bạn nói.');if(el.autoplay.checked)speak(lastAI);}
 catch(e){status(e.message+' Câu trả lời vẫn còn, có thể gửi lại.');}
 finally{busy=false;controls();}
}
el.send.onclick=send;
el.record.onclick=async()=>{
 if(busy||recording)return;if(!window.MediaRecorder){status('Trình duyệt không hỗ trợ thu âm. Dùng Chrome/Edge hoặc nhập text.');return;}
 busy=true;controls();synth?.cancel();status('Đang mở microphone…');
 try{if(!navigator.mediaDevices?.getUserMedia)throw new Error('Cần HTTPS hoặc localhost.');
 const audio={echoCancellation:true,noiseSuppression:true};if(el.mic.value)audio.deviceId={exact:el.mic.value};
 stream=await navigator.mediaDevices.getUserMedia({audio});chunks=[];
 const mime=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(x=>MediaRecorder.isTypeSupported(x));
 recorder=mime?new MediaRecorder(stream,{mimeType:mime}):new MediaRecorder(stream);
 recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
 recorder.onerror=()=>{release();recording=false;busy=false;controls();status('Lỗi thu âm. Thử lại.');};
 recorder.onstop=async()=>{recording=false;busy=true;controls();const blob=new Blob(chunks,{type:recorder.mimeType||chunks[0]?.type||'audio/webm'});release();status('Whisper đang nhận diện tiếng Đức…');let ok=false;try{const data=await api('/api/transcribe',blob,blob.type);el.transcript.value=data.text;sttMs=data.ms;status('AI nghe thấy: '+data.text);ok=true;}catch(e){status(e.message+' Bạn có thể nhập text.');}finally{busy=false;controls();}if(ok&&el.autosend.checked)await send();};
 recorder.start();recording=true;status('Đang nghe… tối đa 25 giây.');timer=setTimeout(()=>{if(recorder?.state==='recording')recorder.stop();},25000);
 }catch(e){release();status('Không mở được mic: '+e.message);}finally{busy=false;controls();}
};
el.stop.onclick=()=>{if(recorder?.state==='recording'){el.stop.disabled=true;recorder.stop();}};
el.replay.onclick=()=>speak(lastAI);
el.mute.onclick=()=>synth?.cancel();
function reset(){synth?.cancel();history=[];sttMs=null;el.chat.replaceChildren();el.transcript.value='';el.metrics.textContent='Chưa có số liệu';lastAI=greetings[el.level.value];bubble('ai','AI · câu hỏi mở đầu',lastAI,true);history.push({user:'',ai:lastAI});status('Nhấn nghe câu hỏi rồi bắt đầu nói.');controls();}
el.reset.onclick=reset;el.level.onchange=reset;window.addEventListener('pagehide',()=>{release();synth?.cancel();});reset();
