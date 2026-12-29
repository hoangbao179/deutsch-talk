'use strict';
// Decoded samples are used once. Only the peaks and compressed recording survive.
function audioPeaks(buffer,count=84){
  const samples=buffer.getChannelData(0), peaks=new Float32Array(count);
  for(let i=0;i<samples.length;i++){
    const j=Math.floor(i*count/samples.length);
    peaks[j]=Math.max(peaks[j],Math.abs(samples[i]));
  }
  const max=Math.max(...peaks);
  return max?peaks.map(x=>Math.sqrt(x/max)):peaks;
}
const glyphs={
  play:'M7 4L20 12 7 20Z', pause:'M8 5v14M16 5v14',
  sound:'M3 9h4l5-4v14l-5-4H3ZM16 8q4 4 0 8M19 5q7 7 0 14',
  compare:'M3 10v4M7 5v14M11 8v8M15 4v16M19 7v10M22 11v2',
  slow:'M12 3a9 9 0 1 1-9 9M12 7v5l4 2M3 5v4h4',
  copy:'M8 8h12v13H8ZM4 16V3h11',
  more:'M5 12h.1M12 12h.1M19 12h.1',
  edit:'M4 16L16 4l4 4L8 20H4ZM14 6l4 4',
  eye:'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  eyeOff:'M3 3l18 18M10.6 10.6a2.5 2.5 0 0 0 3.5 3.5M9.9 5.2A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a18 18 0 0 1-3.2 4.3M6.6 6.6A18.2 18.2 0 0 0 2 12s3.5 7 10 7a10.6 10.6 0 0 0 5.4-1.5'
};
function icon(name){
  const make=tag=>document.createElementNS('http://www.w3.org/2000/svg',tag);
  const svg=make('svg'),path=make('path');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  path.setAttribute('d',glyphs[name]);path.setAttribute('stroke','currentColor');
  path.setAttribute('stroke-width',name==='more'||name==='pause'?3.5:1.8);
  path.setAttribute('stroke-linecap','round');path.setAttribute('stroke-linejoin','round');
  path.setAttribute('fill',name==='play'?'currentColor':'none');svg.append(path);
  return svg;
}
function part(tag,cls,text){
  const node=document.createElement(tag);node.className=cls;
  if(text)node.textContent=text;
  return node;
}
function action(parent,label,name,fn){
  const button=choiceButton(parent,'',fn);
  button.setAttribute('aria-label',label);
  button.append(icon(name),label);
  return button;
}
async function copyWords(text){
  try{await navigator.clipboard.writeText(text);status('Đã sao chép.');}
  catch{status('Không sao chép được. Hãy chọn nội dung để sao chép.');}
}
async function decodePeaks(turn){
  try{
    const bytes=await turn.blob.arrayBuffer();
    if(turn.deleted)return;
    const offline=new OfflineAudioContext(1,1,16000);
    const data=await offline.decodeAudioData(bytes);
    if(turn.deleted)return;
    turn.peaks=audioPeaks(data);
    turn.decodedSeconds=data.duration;
    turn.paint();
  }catch{/* The seek slider remains usable for codecs without a decoder. */}
}
function voicePlayer(turn){
  const a=turn.audio, row=part('div','voiceRow'), wave=part('div','voiceWave');
  const bars=part('div','voiceBars'), seek=part('input','voiceSeek'), time=part('span','voiceTime');
  const play=choiceButton(row,'',()=>a.paused||a.ended?playOriginal(turn):stopListening());
  play.className='voicePlay';seek.type='range';seek.min=0;seek.max=1000;seek.step=1;
  seek.setAttribute('aria-label','Tua bản thu');seek.value=0;
  wave.append(bars,seek);row.append(wave,time);
  let previous;
  turn.paint=()=>{
    const length=Number.isFinite(a.duration)&&a.duration>0?a.duration:turn.decodedSeconds||Math.max(.01,turn.metadata.durationMs/1000);
    const position=a.currentTime||0, playing=!a.paused&&!a.ended;
    if(previous!==playing){
      play.replaceChildren(icon(playing?'pause':'play'));
      play.setAttribute('aria-label',playing?'Tạm dừng bản thu':'Phát bản thu');
      row.setAttribute('data-playing',String(playing));previous=playing;
    }
    seek.value=Math.round(Math.min(1,position/length)*1000);
    time.textContent=timeLabel(Math.floor(position&&!a.ended?position:Math.ceil(length)));
    seek.setAttribute('aria-valuetext',timeLabel(Math.floor(position))+' / '+timeLabel(Math.ceil(length)));
    if(turn.peaks && !bars.children.length){
      for(const peak of turn.peaks){
        const bar=part('i','');bar.style.height=Math.round(3+peak*25)+'px';bars.append(bar);
      }
      wave.setAttribute('data-peaks','true');
    }
    for(let i=0;i<bars.children.length;i++)bars.children[i].className=i<seek.value*bars.children.length/1000?'heard':'';
    seek.oninput=()=>{a.currentTime=Number(seek.value)*length/1000;turn.paint();};
  };
  a.onloadedmetadata=a.ondurationchange=a.ontimeupdate=a.onseeked=turn.paint;
  a.onplay=()=>{
    if(listening?.turn!==turn){a.pause();return;}
    a.volume=1;a.muted=false;turn.paint();
  };
  a.onpause=()=>{turn.paint();if(a.paused && !a.ended && listening?.turn===turn && listening.phase==='mine')stopListening();};
  a.onended=()=>{turn.paint();originalEnded(turn);};
  a.onerror=()=>{if(listening?.turn===turn){stopListening();status('Không phát được bản thu này.');}};
  turn.play=play;turn.seek=seek;turn.paint();
  a.controls=false;a.hidden=true;
  Promise.resolve().then(()=>decodePeaks(turn));
  return row;
}

// Cache Blobs rather than URLs. Each playback owns and revokes its own URL.
const sampleCache=new Map(),inflight=new Map();
let sampleBytes=0;
function resetSamples(){
  sampleCache.clear();sampleBytes=0;
  for(const job of inflight.values())job.controller.abort();
  inflight.clear();
}
async function ttsBlob(payload,controller,cache){
  const key=JSON.stringify(['kokoro','en',payload.voice,payload.speed,payload.text]);
  if(cache && sampleCache.has(key)){
    const blob=sampleCache.get(key);sampleCache.delete(key);sampleCache.set(key,blob);return blob;
  }
  const existing=inflight.get(key);
  if(cache && existing && !existing.controller.signal.aborted)return existing.promise;
  const promise=fetch('/api/tts',{method:'POST',headers:{'X-Demo-Request':'1','Content-Type':'application/json'},
    body:JSON.stringify(payload),signal:controller.signal}).then(async response=>{
    if(!response.ok)throw Error('TTS HTTP '+response.status);
    const blob=await response.blob();
    if(!blob.size)throw Error('Empty TTS');
    if(cache && !controller.signal.aborted){
      sampleCache.set(key,blob);sampleBytes+=blob.size;
      while(sampleBytes>24*1024*1024){
        const first=sampleCache.keys().next().value;
        sampleBytes-=sampleCache.get(first).size;sampleCache.delete(first);
      }
    }
    return blob;
  });
  if(cache)inflight.set(key,{controller,promise});
  try{return await promise;}
  finally{if(inflight.get(key)?.promise===promise)inflight.delete(key);}
}
function splitSample(text){
  const chunks=[];
  while(text.length>600){
    const head=text.slice(0,600);
    const cut=head.match(/^([\s\S]*[.!?。！？])\s/)?.[1].length || head.lastIndexOf(' ') || 600;
    let n=cut>0?cut:600;
    if(/[\uD800-\uDBFF]/.test(text[n-1]))n--;
    chunks.push(text.slice(0,n));text=text.slice(n).trimStart();
  }
  if(text)chunks.push(text);
  return chunks;
}
let listening=null;
function highlight(job,phase,message){
  job.phase=phase;
  const t=job.turn;
  if(!t.panel)return;
  t.mine.setAttribute('aria-pressed',String(phase==='mine'));
  t.model.setAttribute('aria-pressed',String(phase==='model'));
  t.stopSample.hidden=!phase;t.sampleState.textContent=message;
  if(phase && !t.panel.hidden)t.panel.scrollIntoView?.({block:'nearest'});
}
function cancelListening(){
  const job=listening;if(!job)return;
  listening=null;clearTimeout(job.timer);
  job.turn.audio.pause();highlight(job,'','');
}
function stopListening(){
  if(!listening)return;
  stopSpeech();
  if(state==='SPEAKING')setState(hands==='paused'?'PAUSED':'IDLE','');
}
function listeningBlocked(){
  return opening||finalizing||working()||!!(capture && !(capture.handsFree && !capture.pcm));
}
async function listen(turn,kind,restart=true){
  if(turn.deleted || listeningBlocked() || document.hidden)return;
  const text=(turn.sampleText??turn.text).trim();
  if(kind!=='mine' && (!text||text.length>1000))return;
  if(listening?.turn===turn && listening.kind===kind && kind!=='mine')return;
  if(hands==='active'){
    const stopping=stopConversation('Đã tạm dừng để nghe lại.');
    const token=operation;await stopping;
    if(token!==operation||document.hidden||turn.deleted)return;
  }
  stopListening();stopSpeech();pauseAudio();el.sampleAudio.pause();el.missAudio.pause();
  if(state==='SPEAKING')setState('IDLE','');
  const job={turn,kind,text,rate:Number(turn.sampleSpeed?.value)||1};
  listening=job;
  if(kind==='model')return readSample(job);
  const a=turn.audio;
  if(restart || a.ended)a.currentTime=0;
  a.playbackRate=1;
  highlight(job,'mine','Đang phát giọng của bạn');
  try{await a.play();}
  catch{if(listening===job){stopListening();status('Không phát được bản thu.');}}
}
function playOriginal(turn){return listen(turn,'mine',false);}
function originalEnded(turn){
  const job=listening;
  if(job?.turn!==turn || job.phase!=='mine')return;
  if(job.kind!=='both')return cancelListening();
  highlight(job,'gap','Chuẩn bị giọng AI…');
  job.timer=setTimeout(()=>readSample(job),500);
}
async function readSample(job){
  if(listening!==job)return;
  const t=job.turn;
  highlight(job,'model','Đang chuẩn bị giọng AI…');
  for(const text of splitSample(job.text)){
    const ok=await playAI({text,language:t.language,level:t.level,conversation,rate:job.rate,
      ttsError:t.sampleError,job},operation);
    if(listening!==job)return;
    if(!ok)break;
  }
  cancelListening();
}

function comparePanel(t){
  if(t.panel)return;
  const panel=t.panel=part('div','comparePanel');
  const text=t.sampleInput=part('textarea','sampleInput');
  text.rows=2;text.maxLength=1000;text.readOnly=true;text.value=t.text;
  text.setAttribute('aria-label','Nội dung giọng AI');
  const tools=part('div','sampleTools');
  const edit=action(tools,'Sửa','edit',()=>{
    text.readOnly=!text.readOnly;
    edit.setAttribute('aria-pressed',String(!text.readOnly));
    if(!text.readOnly)text.focus();
  });
  function select(value){text.value=value;text.oninput();text.readOnly=true;edit.setAttribute('aria-pressed','false');}
  choiceButton(tools,'Câu gốc',()=>select(t.text));
  t.fixed=choiceButton(tools,'Câu đã sửa ngữ pháp',()=>select(t.corrected));
  t.fixed.hidden=!t.corrected;
  const label=part('label','rateSample','Tốc độ đọc mẫu');
  const rate=t.sampleSpeed=part('select','');
  for(const value of [.75,.85,1,1.15])rate.add(new Option((value===1?'1.0':value)+'×',String(value)));
  rate.value='1';rate.onchange=stopListening;label.append(rate);
  const actions=part('div','sampleActions');
  t.mine=choiceButton(actions,'Giọng của tôi',()=>listen(t,'mine'));
  t.model=choiceButton(actions,'Giọng AI',()=>listen(t,'model'));
  t.both=action(actions,'Nghe đối chiếu','compare',()=>listen(t,'both'));
  t.both.className='both';
  t.stopSample=choiceButton(actions,'Dừng',stopListening);t.stopSample.hidden=true;
  t.sampleState=part('small','sampleState');t.sampleState.setAttribute('role','status');
  t.sampleError=part('small','turn-error');t.sampleError.hidden=true;
  text.oninput=()=>{
    stopListening();t.sampleText=text.value;t.sampleError.hidden=true;
    t.sampleState.textContent=!text.value.trim()?'Nhập câu để nghe.':text.value.length>1000?'Tối đa 1.000 ký tự.':'';
    updateMenus();
  };
  panel.append(text,tools,label,actions,t.sampleState,t.sampleError);
  t.box.append(panel);updateMenus();
}
function togglePanel(t,open=!t.panel||t.panel.hidden){
  comparePanel(t);
  if(!open && listening?.turn===t)stopListening();
  t.panel.hidden=!open;t.compare.setAttribute('aria-expanded',String(open));
  if(open)t.panel.scrollIntoView?.({block:'nearest'});
}
function applyReplyMask(entry,hidden){
  entry.masked=!!hidden;
  if(entry.textEl)entry.textEl.hidden=entry.masked;
  if(entry.maskNote)entry.maskNote.hidden=!entry.masked;
  if(entry.reveal){
    const label=entry.masked?'Hiện chữ':'Ẩn chữ';
    entry.reveal.replaceChildren(icon(entry.masked?'eye':'eyeOff'),label);
    entry.reveal.setAttribute('aria-pressed',String(entry.masked));
    entry.reveal.setAttribute('aria-label',label);
    if(entry.isIntro && !entry.compactIntro)entry.reveal.hidden=!prefs.hideAiText || entry.masked;
  }
  if(entry.copy)entry.copy.hidden=entry.masked;
}
function toggleReplyText(entry){
  applyReplyMask(entry,!entry.masked);
}
function replyActions(reply){
  const bar=part('div','replyActions');
  reply.replay.replaceChildren(icon('sound'),'Nghe lại');
  bar.append(reply.replay);
  reply.slow=action(bar,'Đọc chậm','slow',()=>playAI({...reply,rate:Math.max(.5,Math.min(.8,speed(reply.level,reply.language)*.8))},operation));
  reply.reveal=action(bar,'Ẩn chữ','eyeOff',()=>toggleReplyText(reply));
  reply.copy=action(bar,'Sao chép','copy',()=>copyWords(reply.text));
  reply.box.append(bar,reply.ttsError);
  applyReplyMask(reply,!!prefs.hideAiText);
}

let menuOwner;
function closeTurnMenu(focus=false){
  if(!menuOwner)return;
  const t=menuOwner;menuOwner=null;t.bar.remove();t.more.setAttribute('aria-expanded','false');
  if(focus)t.more.focus();
}
document.addEventListener('pointerdown',e=>{
  if(menuOwner && !menuOwner.bar.contains(e.target) && !menuOwner.more.contains(e.target))closeTurnMenu();
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&menuOwner){e.preventDefault();closeTurnMenu(true);}
});
window.addEventListener('resize',()=>closeTurnMenu());
function openTurnMenu(t){
  const same=menuOwner===t;closeTurnMenu();if(same)return;
  menuOwner=t;t.more.setAttribute('aria-expanded','true');
  const bar=t.bar;document.body.append(bar);
  const r=t.more.getBoundingClientRect(),w=bar.offsetWidth,h=bar.offsetHeight;
  bar.style.left=Math.max(8,Math.min(innerWidth-w-8,r.right-w))+'px';
  bar.style.top=Math.max(8,Math.min(innerHeight-h-8,r.bottom+h<innerHeight?r.bottom:r.top-h))+'px';
  bar.querySelector('button:not([hidden]):not(:disabled)')?.focus();
  bar.onkeydown=e=>{
    const buttons=[...bar.querySelectorAll('button:not([hidden]):not(:disabled)')];
    if(e.key==='Tab'){closeTurnMenu(true);return;}
    if(['ArrowDown','ArrowUp'].includes(e.key)){
      e.preventDefault();
      buttons[(buttons.indexOf(e.target)+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus();
    }
  };
}
function buildMenu(t){
  const bar=t.bar=part('div','voiceMenu');
  const more=t.more=choiceButton(t.box,'',()=>openTurnMenu(t));
  more.append(icon('more'));more.className='more';more.setAttribute('aria-label','Thao tác tin nhắn');
  more.setAttribute('aria-expanded','false');
  const item=(label,fn)=>choiceButton(bar,label,()=>{closeTurnMenu(true);return fn();});
  t.copy=item('Sao chép nội dung',()=>copyWords(draft===t?t.editor.value:t.text));
  if(t.audio){
    t.listen=item('Nghe lại bản thu',()=>listen(t,'mine'));
    t.read=item('Nghe AI đọc câu này',()=>{togglePanel(t,true);return listen(t,'model');});
    t.compareItem=item('Nghe đối chiếu',()=>togglePanel(t,true));
    t.recognize=item('Nhận diện lại',()=>runTurn(t));
    t.ask=item('Yêu cầu AI trả lời lại',()=>runTurn(t,true));
    t.hint=part('small','retryHint','Máy vẫn nghe như lần trước. Chọn Sửa câu để nhập ý bạn, rồi nghe mẫu.');
    t.shortcuts=part('div','turnTools voiceFix');
    t.editTurn=choiceButton(t.shortcuts,'Sửa câu',()=>revise(t,false));
    t.retryVoice=choiceButton(t.shortcuts,'Nói lại',()=>revise(t,true));
    t.hearModel=choiceButton(t.shortcuts,'Nghe mẫu',()=>{togglePanel(t,true);return listen(t,'model');});
    t.box.append(t.hint,t.shortcuts);
    t.compare=action(t.box,'Nghe đối chiếu','compare',()=>togglePanel(t));
    if(t.language==='en') t.assess=choiceButton(t.box,'Chấm phát âm',()=>openLab(t));
    if(t.assess)t.assess.className='compareLink';
    t.compare.className='compareLink';t.compare.setAttribute('aria-expanded','false');
  }
  t.again=item('Nói lại',()=>undo(t,true));
  t.undo=item('Hoàn tác lượt gần nhất',()=>undo(t,false));
  t.remove=item('Xóa bản nháp',()=>removeUnsent(t));
}
function syncPlayer(t){
  t.copy.hidden=!t.text;
  if(!t.audio)return;
  const blocked=listeningBlocked(), hasText=!!t.text.trim() && draft!==t;
  t.play.disabled=blocked;t.listen.hidden=blocked;
  if(t.assess)t.assess.disabled=blocked;
  t.compare.hidden=!hasText || !!t.quick;t.compare.disabled=blocked;
  t.read.hidden=t.compareItem.hidden=!hasText||blocked;
  t.recognize.hidden=!!draft||hands!=='off'||blocked||!!t.quick;
  t.ask.hidden=t.recognize.hidden||!hasText;
  if(t.panel){
    t.mine.disabled=blocked;
    const text=(t.sampleText??t.text).trim();
    t.both.disabled=t.model.disabled=blocked||!text||text.length>1000;
    t.fixed.hidden=!t.corrected;
  }
  if(t.quick)for(const b of t.quick.children)b.disabled=!!capture||opening||working()||!!draft||hands==='active';
}
function compactDraft(t){
  if(t.quick)return;
  t.transcript.hidden=t.retry.hidden=true;
  t.error.className='draftTitle';t.error.hidden=false;t.error.textContent='Bản nháp';
  const bar=t.quick=part('div','turnTools quick');
  choiceButton(bar,'Gửi',()=>runTurn(t,!!t.text));
  choiceButton(bar,'Thu lại',async()=>{await removeUnsent(t);if(t.deleted)await startRecording();});
  choiceButton(bar,'Xóa',()=>removeUnsent(t));
  t.box.append(bar);
}
