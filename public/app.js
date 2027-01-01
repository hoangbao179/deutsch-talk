'use strict';
const ids = [...extraIds,'engine','engineField','previewVoice','soundToggle','shell','openingLine','menu','collapse','shade','feed','welcome','badge','heading','scenarios','rate','rateLabel','defaultRate','model','stop','language','level','mic','permission','voice','voiceStatus','reloadVoices','autoplay','hideAiText','micProcessing','chat','micHint','status','connection','waveform','talk','cancel','settingsToggle','settingsClose','settingsPanel','textToggle','textComposer','transcript','send','reset','metrics','debug','debugPanel','debugData','micStatus'];
const el = Object.fromEntries(ids.map(id => [id,document.getElementById(id)]));
const measure = globalThis.TalkAudio.signalMetrics;
const synth = window.speechSynthesis;
const turns = [], replies = [];
let capture = null, opening = false, finalizing = false, ticket = 0, conversation = 0, operation = 0;
let pending = null, speech = null, state = 'IDLE', voices = [], diagnostics = {};
let speechEpoch = 0;
const {languages,levels,scenarios,opener} = globalThis.Lingua;
const key = 'lingua.preferences';
const prefsVersion=1, defaultDelay=2500, delays=[0,1500,2500,4000,5000];
function preferences() {
  let p;
  try { p = JSON.parse(localStorage.getItem(key)); } catch {}
  // V2.2.3 and V2.2.4 had no schema version. Preserve the named preset:
  // unversioned 1500 is Normal, while version 1 uses 1500 for Fast.
  if(p && typeof p==='object' && !Array.isArray(p) && p.schemaVersion==null){
    const legacy=new Map([[800,1500],[1500,2500],[2000,4000],[3000,5000],[2800,1500],[3500,2500]]);
    p.delay=legacy.get(p.delay)??(delays.includes(p.delay)?p.delay:defaultDelay);
    p.schemaVersion=prefsVersion;
    try { localStorage.setItem(key,JSON.stringify(p)); } catch {}
  }
  const language = typeof p?.language === 'string' && Object.hasOwn(languages,p.language) ? p.language : 'en';
  return {
    schemaVersion:prefsVersion,
    selection: p?.selection==='auto' || bands(language).some(([id])=>id===p?.selection) ? p.selection :
      available(language).includes(p?.level)?'fixed':'auto',
    onboardingCompleted:p?.onboardingCompleted===true,
    mic:typeof p?.mic==='string' && p.mic.length<=512?p.mic:'',
    review:p?.review===true, duration:[30,60,120].includes(p?.duration)?p.duration:60,
    waitSeconds:[30,60,120].includes(p?.waitSeconds)?p.waitSeconds:60,
    // Preserve stored choices, including the previous default.
    sensitivity:p?.sensitivity==null?'auto':
      ['auto','high','balanced','noise'].includes(p.sensitivity)?p.sensitivity:'balanced',
    delay:delays.includes(p?.delay)?p.delay:defaultDelay,
    voiceMode:p?.voiceMode==='manual'?'manual':'smart',
    engine: p?.engine==='browser' ? 'browser' : 'kokoro',
    kokoro: typeof p?.kokoro==='string' && /^[ab][fm]_[a-z]+$/.test(p.kokoro) ? p.kokoro : 'af_bella',
    language, level: levels.includes(p?.level) && opener(scenarios[0],language,p.level) ? p.level : levels[0],
    scenario: scenarios.find(s => s.id === p?.scenario && s[language])?.id ?? scenarios[0].id,
    rate: typeof p?.rate === 'number' && p.rate >= .5 && p.rate <= 1.5 ? p.rate : null,
    autoplay: typeof p?.autoplay === 'boolean' ? p.autoplay : true,
    hideAiText: p?.hideAiText === true,
    collapsed: p?.collapsed === true,
    voices: Object.fromEntries(Object.keys(languages).map(lang => [lang,typeof p?.voices?.[lang] === 'string' ? p.voices[lang] : '']))
  };
}
const prefs = preferences();
function save() { try { localStorage.setItem(key,JSON.stringify(prefs)); } catch {} }
const speed = (level,language=prefs.language) => prefs.rate ?? (language === 'en' ? 1 : level === 'A1' ? .85 : .95);
function showRate() {
  el.rate.value = speed(prefs.level);
  el.rateLabel.textContent = el.rate.value+'×';
}
let history = [], greeting, nearVoice;
function snapshot() {
  const extra = prefs.scenario === 'teacher-mode' && typeof currentPersona === 'function' ? {studentPersona:currentPersona()} : {};
  return {language:prefs.language,level:plan.currentLevel,scenario:prefs.scenario,topic:topicPrompt,history,conversationId:sessionId,...plan,...extra};
}
function scrollEnd() { el.feed.scrollTop = el.feed.scrollHeight; }
function begin() {
  if(typeof clearLabHistory==='function')clearLabHistory();
  if(typeof clearSessionNotes==='function')clearSessionNotes();
  closeTurnMenu();stopListening();pauseAudio();
  history = [];nearVoice=retryPhrase=undefined;
  showLearning();topics();
  const {language,scenario} = prefs, level=plan.currentLevel;
  const item = scenarios.find(s => s.id === scenario);
  el.heading.textContent = item.name;

  el.transcript.placeholder = language === 'en' ? 'I am learning English…' : 'Ich lerne Deutsch…';
  el.scenarios.replaceChildren();
  for (const s of scenarios.filter(s => s[language]).sort((a,b)=>Number(a.id==='teacher-mode')-Number(b.id==='teacher-mode'))) {
    const button = document.createElement('button');
    button.className = 'choice '+s.id;
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    const use = document.createElementNS(svg.namespaceURI,'use');
    use.setAttribute('href','#icon'+scenarios.indexOf(s));
    svg.append(use);
    button.append(svg,s.name);
    button.title = s.description;
    button.setAttribute('aria-pressed',String(s === item));
    button.onclick = () => {
      if (button.disabled) return;
      if (s !== item) { prefs.scenario = s.id; begin(); save(); }
      drawer(false);
    };
    el.scenarios.append(button);
  }
  const intro = document.createElement('div');
  intro.className = 'intro';
  const roles = document.createElement('p');
  roles.textContent = item.user === item.ai ? item.description : item.description+' Bạn là '+item.user.toLowerCase()+' · AI là '+item.ai.toLowerCase();
  const title = document.createElement('h2');
  title.textContent = opener(item,language,level);
  const maskNote = document.createElement('button');
  maskNote.type = 'button';
  maskNote.className = 'listenMask';
  maskNote.append(icon('eye'),'Đã ẩn chữ để luyện nghe · Nhấn để hiện');
  const introActions = document.createElement('div');
  introActions.className = 'introActions';
  const replay = document.createElement('button'), ttsError = document.createElement('p');
  replay.textContent = 'Nghe câu mở đầu';
  const listenToggle = document.createElement('button');
  listenToggle.type = 'button';
  listenToggle.className = 'listenToggle';
  listenToggle.onclick = () => setHideAiText(!prefs.hideAiText,true);
  const reveal = document.createElement('button');
  reveal.type = 'button';
  reveal.className = 'listenReveal';
  ttsError.className = 'turn-error';
  ttsError.hidden = true;
  const compactIntro = !!el.chat.children.length;
  const line = {text:title.textContent,language,level,replay,ttsError,conversation,textEl:title,maskNote,reveal,listenToggle,isIntro:true,compactIntro};
  maskNote.onclick = () => applyReplyMask(line,false);
  reveal.onclick = () => toggleReplyText(line);
  currentGreeting=line;
  replay.onclick = () => playAI(line,operation);
  introActions.append(replay,compactIntro?reveal:listenToggle);
  if (!compactIntro) introActions.append(reveal);
  intro.append(title,maskNote,roles,introActions,ttsError);
  if (!compactIntro) { el.openingLine.replaceChildren(intro); greeting = line; }
  else {
    intro.className += ' compact';
    roles.textContent = item.name+' · '+el.badge.textContent+' · '+roles.textContent;
    el.chat.append(intro);
    replies.push(line);
  }
  syncHideAiText();
  status(''); showRate(); controls(); scrollEnd();
}
function drawer(open) {
  el.shell.setAttribute('data-open',String(open));
  el.menu.setAttribute('aria-expanded',String(open));
}
function sidebar() {
  el.shell.setAttribute('data-collapsed',String(prefs.collapsed));
}
function init() {
  for (const [lang,name] of Object.entries(languages)) el.language.add(new Option(name,lang));
  el.language.value=prefs.language;
  el.autoplay.checked=prefs.autoplay;
  el.hideAiText.checked=prefs.hideAiText;
  el.hideAiText.onchange = () => setHideAiText(el.hideAiText.checked,true);
  initExperience();
  el.menu.onclick = () => {
    if (window.matchMedia('(max-width: 760px)').matches) drawer(true);
    else { prefs.collapsed = false; sidebar(); save(); }
  };
  el.collapse.onclick = () => {
    drawer(false);
    if (!window.matchMedia('(max-width: 760px)').matches) { prefs.collapsed = true; sidebar(); save(); }
  };
  el.shade.onclick = () => drawer(false);
  document.addEventListener('keydown',e => { if (e.key === 'Escape' && !e.target.closest?.('.studio')) { drawer(false); settings(false); } });
  el.engine.onchange = () => { prefs.engine = el.engine.value; save(); refreshVoices(); };
  el.voice.onchange = () => {
    if (useKokoro(prefs.language)) prefs.kokoro = el.voice.value;
    else prefs.voices[prefs.language] = el.voice.value;
    save();
  };
  el.previewVoice.onclick = () => {
    const {language,level} = prefs;
    return playAI({language,level,conversation,ttsError:el.voiceStatus,
      text:language==='en'?'What would you like to talk about today?':'Worüber möchtest du heute sprechen?'},operation);
  };
  el.rate.oninput = () => { prefs.rate = Number(el.rate.value); save(); showRate(); };
  el.defaultRate.onclick = () => { prefs.rate = null; save(); showRate(); };
  function syncSound() {
    el.soundToggle.setAttribute('aria-pressed',String(el.autoplay.checked));
    el.soundToggle.title = el.autoplay.checked ? 'Tắt tự phát giọng AI' : 'Bật tự phát giọng AI';
  }
  el.autoplay.onchange = () => { prefs.autoplay = el.autoplay.checked; syncSound(); save(); };
  el.soundToggle.onclick = () => { el.autoplay.checked = !el.autoplay.checked; el.autoplay.onchange(); };
  syncSound();
  el.stop.onclick = () => stopConversation();
  sidebar(); begin();
}
let timing = {};
function report() {
  const lines = [];
  for (const [label,data] of [['STT',timing.stt],['LLM',timing.llm]]) {
    if (!data) continue;
    for (const [name,value,unit] of [['client',data.wallMs,'ms'],['server',data.ms,'ms'],['queue',data.queueMs,'ms'],['inference',data.inferenceMs,'ms'],['output',data.tokens,'tokens'],['tốc độ',data.tps,'tokens/s']]) {
      if (Number.isFinite(value)) lines.push(label+' '+name+' '+value+' '+unit);
    }
  }
  if(Number.isInteger(timing.llm?.historyTurns))lines.push('Lịch sử đã gửi · '+timing.llm.historyTurns+' cặp hỏi đáp');
  if (Number.isFinite(timing.synthesis)) lines.push('Kokoro client '+timing.synthesis+' ms');
  if (Number.isFinite(timing.toSpeech)) lines.push('Dừng thu → TTS '+timing.toSpeech+' ms');
  for(const [label,value] of [['Mic → nhận giọng',timing.detect],['Chờ im lặng',timing.quiet],['Xem lại',timing.review],['Cuối giọng → phát',timing.fromVoice],['Yêu cầu đọc → phát',timing.tts],['Gửi → phản hồi',timing.response]]){
    if(Number.isFinite(value))lines.push(label+' '+Math.round(value)+' ms');
  }
  lines.push('Đã hủy '+counts.cancelled+' · Không nhận diện '+counts.missed);
  el.metrics.textContent = lines.join('\n') || 'Chưa có số liệu';
}
const working = () => !!pending || ['TRANSCRIBING','THINKING'].includes(state);
function status(text) { el.status.textContent = text; }
function setState(next, message) { if(next==='ERROR')pauseHands(); state = next; if (message !== undefined) status(message); controls(); }
function controls() {
  const locked = opening || !!capture || finalizing || working();
  for (const name of ['engine','voice','rate','defaultRate','previewVoice','language','level','mic','permission','micProcessing','reset']) el[name].disabled = locked || state === 'SPEAKING';
  for (const button of el.scenarios.children) button.disabled = locked || state === 'SPEAKING';
  el.stop.hidden = !locked && state !== 'SPEAKING';
  el.soundToggle.hidden = !el.stop.hidden;
  el.waveform.hidden = !capture;
  el.micHint.textContent = capture ? 'Nhấn lại để dừng nói' : opening ? 'Đang mở mic · nhấn lại để hủy' : finalizing || working() ? 'Đang xử lý bản thu…' : 'Nhấn mic để bắt đầu nói';
  el.talk.disabled = finalizing || working();
  el.talk.className = 'talk-button'+(capture || opening ? ' active' : '');
  el.talk.setAttribute('aria-label',capture ? 'Kết thúc thu âm' : opening ? 'Hủy mở microphone' : 'Bắt đầu thu âm');
  el.send.disabled = locked; el.transcript.disabled = locked;
  for (const turn of turns) turn.retry.disabled = locked;
  for (const reply of [...replies,greeting]) reply.replay.disabled = locked;
  experienceControls(locked);
  if(typeof syncSessionTools==='function')syncSessionTools(locked);
  for(const reply of replies)if(reply.slow)reply.slow.disabled=reply.replay.disabled;
  updateMenus();renderDebug();
}
function renderDebug() { if (el.debug.checked) el.debugData.textContent = JSON.stringify(diagnostics,null,2); }
function settings(show = el.settingsPanel.hidden) {
  if(!show && !step){
    if(capture?.test){capture.discard=true;void finishCapture(capture,false);}
    clearSample();
  }
  el.settingsPanel.hidden = !show; el.settingsToggle.setAttribute('aria-expanded',String(show)); }
function stopSpeech(owner) {
  if(listening && listening!==owner)cancelListening();
  ++speechEpoch;
  if (speech) { const old = speech; speech = null; clearTimeout(old.timer); clearTimeout(old.endTimer); old.resolve(false); }
  synth?.cancel();
}
function pauseAudio(except = null) { for (const turn of turns) if (turn.audio !== except) turn.audio.pause(); }
function trackInfo(track) { return {label:track.label,enabled:track.enabled,muted:track.muted,readyState:track.readyState,settings:track.getSettings?.() || {}}; }
function errorFor(turn, message) {
  if (turn?.error) { turn.error.textContent = message; turn.error.hidden = !message; turn.retry.hidden = false; }
  status(message);
}
function appendBubble(who, label, text = '') {
  const box = document.createElement('div'); box.className = 'bubble '+who;
  const title = document.createElement('strong'); title.textContent = label; box.append(title);
  if (text) { const paragraph = document.createElement('p'); paragraph.textContent = text; box.append(paragraph); }
  el.chat.append(box); el.welcome.className = 'compact'; scrollEnd();
  return box;
}
function createTurn(blob, session) {
  const box = appendBubble('user','Bạn');
  const audio = document.createElement('audio'); audio.preload = 'metadata';
  const url = URL.createObjectURL(blob); audio.src = url; audio.muted = false; audio.defaultMuted = false; audio.volume = 1;
  const transcript = document.createElement('p'); transcript.className = 'turn-transcript'; transcript.textContent = 'Đang chờ nhận diện…';
  const error = document.createElement('p'); error.className = 'turn-error'; error.hidden = true;
  const retry = document.createElement('button'); retry.type = 'button'; retry.className = 'turn-retry'; retry.textContent = 'Nhận diện lại'; retry.disabled = true;
  retry.hidden=true;
  const turn = {blob,url,audio,transcript,error,retry,...session.practice,ended:session.ended,conversation,number:turns.length+1,text:'',metadata:{durationMs:Math.round(performance.now()-session.started),bytes:blob.size,mime:blob.type,track:session.trackAtStart,observedPeak:session.observedPeak}};
  turn.wait=session.userSent?null:session.wait;turn.review=session.review;
  if(session.handsFree)turn.metadata.durationMs=Math.round(session.used/16);
  turn.vad=session.gate;
  turn.captureStarted=session.started;
  if(session.trim){
    turn.metadata.trim=session.trim;
    turn.metadata.durationMs=session.trim.afterMs;
  }
  if(session.expired){
    const notice=document.createElement('small');notice.textContent='Đã đủ '+session.limit/1000+' giây. Bản thu đã kết thúc.';box.append(notice);
  }
  box.append(audio,voicePlayer(turn),transcript,error,retry);
  turns.push(turn);registerTurn(turn,box);
  retry.onclick = () => runTurn(turn,turn.retryAI);
  diagnostics.latestRecording = turn.metadata; renderDebug();
  scrollEnd(); return turn;
}
function cleanupCapture(session) {
  if (!session || session.closed) return;
  session.closed = true; clearTimeout(session.timer); clearTimeout(session.clock); cancelAnimationFrame(session.frame);
  session.analyze=null;session.pushPcm=null;session.pre=session.pcm=null;
  if (session.worklet) {
    try { session.worklet.port.postMessage('stop'); } catch {}
    session.worklet.port.onmessage = null; session.worklet.port.close?.(); session.worklet.disconnect(); session.worklet = null;
  }
  session.source?.disconnect(); session.analyser?.disconnect();
  for (const track of session.stream.getTracks()) { track.onended = track.onmute = track.onunmute = null; if(track.readyState!=='ended')track.stop(); }
  if (session.context && session.context.state !== 'closed') void session.context.close().catch(() => {});
  session.recorder.ondataavailable = session.recorder.onstop = session.recorder.onerror = null;
  if (capture === session) capture = null;
  el.micStatus.textContent = 'Microphone đã tắt'; el.signal.value=0;
}
async function finalizeCapture(session) {
  if (session.finalized) return;
  session.finalized = true;
  let blob;
  if(session.handsFree){
    if(session.pcm && !session.discard){
      let cut=session.used;
      try{
        cut=TalkAudio.trailingCut(session,session.used,16000);
        blob=TalkAudio.encodeWav(session.pcm.subarray(0,cut),16000);
      }catch{
        cut=session.used;
        blob=TalkAudio.encodeWav(session.pcm.subarray(0,session.used),16000);
      }
      if(cut<session.used)session.trim={beforeMs:Math.round(session.used/16),beforeBytes:44+session.used*2,afterMs:Math.round(cut/16)};
    }
  }else{
    blob=new Blob(session.chunks,{type:session.recorder.mimeType || session.chunks[0]?.type || 'audio/webm'});
    if(session.autoEnded && session.process && !session.discard && session.gate?.lastVoiceSample){
      // onstop has delivered every chunk. Release the microphone before decoding.
      for(const track of session.stream.getTracks()){track.onended=null;track.stop();}
      blob=await TalkAudio.trimContainer(blob,session);
    }
  }
  const valid = session.conversation === conversation;
  if(session.handsFree && !session.pcm){
    session.discard=true;
    if(session.recordingError)session.notice=session.recordingError;
  }
  if(session.smart && session.gate?.detected==null && session.process){
    session.discard=true; session.notice='Chưa nhận được lời nói đủ dài. Hãy thử lại.';pauseHands();
  }
  const turn = valid && !session.discard && !session.test && blob.size ? createTurn(blob,session) : null;
  session.chunks = [];
  cleanupCapture(session); finalizing = false;
  session.resolve(turn);
  if (!valid) return;
  if(session.discard || session.test){
    if(typeof session.test==='function')session.test(session.discard||session.recordingError?null:blob);
    else if(session.test && !session.discard)showSample(blob);
    if(!session.test){
      if(session.notice)counts.missed++;else counts.cancelled++;
      report();
    }
    setState(session.recordingError?'ERROR':hands==='paused'?'PAUSED':'IDLE',session.notice || (session.test?'':'Đã hủy bản thu.'));
    return;
  }
  if (!turn) { setState('ERROR','Bản thu 0 byte. Kiểm tra mic đã chọn và thử lại.'); return; }
  if (session.recordingError || !session.process) {
    turn.transcript.textContent = 'Chưa nhận diện.';
    pauseHands();
    if(session.recordingError)errorFor(turn,session.recordingError);
    else compactDraft(turn);
    setState(hands==='paused'?'PAUSED':'IDLE');
  } else {
    setState('IDLE'); void runTurn(turn);
  }
}
function finishCapture(session = capture, process = true) {
  if (!session) return Promise.resolve(null);
  if (!process) session.process = false;
  if (!session.finishing) {
    session.ended = performance.now(); session.finishing = true; finalizing = true;
    setState('FINALIZING','Đang hoàn tất bản thu…');
    if(session.handsFree)finalizeCapture(session);
    else if (session.recorder.state !== 'inactive') {
      try { session.recorder.stop(); }
      catch (error) { session.recordingError = 'Không kết thúc được recorder: '+error.message; session.process = false; finalizeCapture(session); }
    }
  }
  return session.done;
}
async function stopConversation(message = 'Đã dừng. Các bản thu trong hội thoại vẫn được giữ.') {
  pauseHands();
  ++ticket; const op = ++operation; opening = false; stopSpeech();
  pauseAudio();closeTurnMenu();
  const request = pending;
  if (request) { pending = null; counts.cancelled++; report();
    if(request.turn?.audio && !request.turn.sent)compactDraft(request.turn);
    else if(request.turn?.error){
      request.turn.error.className='hint';request.turn.error.hidden=false;
      request.turn.error.textContent='Đã dừng. Bản thu vẫn được giữ.';
    }
    request.controller.abort(); }
  if (capture) await finishCapture(capture,false);
  if (op === operation) setState(draft?'REVIEWING':hands==='paused'?'PAUSED':'IDLE',message);
}
function clock(session) {
  if (session.closed || session.finalized) return;
  diagnostics.recordingMs = Math.round(performance.now()-session.started);
  if(!session.analyser)drawClock(session,performance.now());
  if(!session.finishing && !session.analyser)session.clock = setTimeout(() => clock(session),200);
}
const meterIntervalMs = 42;
function meter(session) {
  if (session.closed || session !== capture || !session.analyser) return;
  if(session.finishing)return;
  const now=performance.now();
  diagnostics.recordingMs=Math.round(now-session.started);
  const pollAnalyser=!session.useWorklet && !!session.analyze;
  if(pollAnalyser){
    session.analyser.getFloatTimeDomainData(session.samples);
    try { session.analyze(session.samples); } catch { fallback(session); }
    if(session.closed)return;
  }
  drawClock(session,now);
  if(session.closed)return;
  if(session.lastPaint==null || now-session.lastPaint>=meterIntervalMs){
    session.lastPaint=now;
    if(!pollAnalyser)session.analyser.getFloatTimeDomainData(session.samples);
    const samples=session.samples.subarray(-2048);
    const values = measure(samples); session.observedPeak = Math.max(session.observedPeak,values.peak);
    diagnostics.input = {...trackInfo(session.stream.getAudioTracks()[0]),...values,observedPeak:session.observedPeak,contextState:session.context.state,contextSampleRate:session.context.sampleRate,recorderState:session.recorder.state};
    el.micStatus.textContent = (session.stream.getAudioTracks()[0].label || 'Microphone')+' · '+(values.dbfs == null ? '−∞' : values.dbfs.toFixed(1))+' dBFS';
    if(session.test)el.signal.value=Math.min(1,values.rms*6);
    if(!el.waveform.hidden && !el.recordInfo.hidden){
      const canvas = el.waveform, ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0,0,canvas.width,canvas.height); ctx.beginPath(); ctx.strokeStyle = '#6050db'; ctx.lineWidth = 2;
        const step=4, span=Math.max(1,samples.length-1);
        for(let index=0;index<samples.length;index+=step){
          const x=index/span*canvas.width,y=(1-Math.max(-1,Math.min(1,samples[index]*8)))*canvas.height/2;
          if (!index) ctx.moveTo(x,y); else ctx.lineTo(x,y);
        }
        ctx.stroke();
      }
    }
  }
  renderDebug(); session.frame = requestAnimationFrame(() => meter(session));
}
async function attachMeter(session) {
  let timer;
  try {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) throw new Error('Web Audio API không khả dụng');
    try { session.context = session.smart ? new Context({sampleRate:16000}) : new Context(); }
    catch { fallback(session); if(session.closed)return; session.context=new Context(); }
    await Promise.race([session.context.resume(),new Promise((_,reject) => { timer = setTimeout(() => reject(new Error('AudioContext suspended')),1500); })]);
    if (session.closed || capture !== session) return;
    session.source = session.context.createMediaStreamSource(session.stream);
    const canWorklet = session.smart && !!session.context.audioWorklet?.addModule && !!window.AudioWorkletNode;
    session.analyser = session.context.createAnalyser(); session.analyser.fftSize = session.handsFree && !canWorklet ? 8192 : 2048;
    session.source.connect(session.analyser); // Never route microphone to speakers.
    session.samples=new Float32Array(session.analyser.fftSize);
    if(session.smart){
      try { attachDetector(session); } catch { fallback(session); }
      if(session.smart && canWorklet)void attachWorklet(session);
    }
    meter(session);
  } catch (error) {
    if (!session.closed) { fallback(session);diagnostics.meterError = error.message; renderDebug(); }
  } finally { clearTimeout(timer); }
}
async function startRecording(test=false,previous=null,guardUntil=0) {
  if ((draft && typeof test!=='function') || document.hidden || opening || capture || finalizing || working()) return;
  cancelRecovery();el.missAudio.pause();
  const practice = snapshot();
  const token = ++ticket; ++operation; stopSpeech(); pauseAudio(); el.sampleAudio.pause();opening = true;
  setState('OPENING','Đang mở microphone…');
  let session, openedStream;
  try {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error('Cần HTTPS/localhost và trình duyệt hỗ trợ MediaRecorder.');
    const processed = el.micProcessing.checked;
    const audio = {echoCancellation:processed,noiseSuppression:processed,autoGainControl:processed};
    if (el.mic.value) audio.deviceId = {exact:el.mic.value};
    const stream = await navigator.mediaDevices.getUserMedia({audio,video:false}); openedStream = stream;
    if (token !== ticket || document.hidden) {
      stream.getTracks().forEach(track => track.stop());
      if(token===ticket)await stopConversation('Đã dừng khi tab bị ẩn.');
      return;
    }
    const track = stream.getAudioTracks()[0];
    if (!track) throw new Error('Không có audio track từ microphone.');
    const mime = ['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(type => MediaRecorder.isTypeSupported(type));
    const recorder = mime ? new MediaRecorder(stream,{mimeType:mime,audioBitsPerSecond:128000}) : new MediaRecorder(stream);
    session = {handsFree:!test && hands==='active',guardUntil,stream,recorder,practice,conversation,test,review:prefs.review,smart:!test && smart(),limit:typeof test==='function'?19500:test?5000:prefs.duration*1000,started:performance.now(),chunks:[],observedPeak:0,trackAtStart:trackInfo(track),process:true,closed:false};
    session.done = new Promise(resolve => { session.resolve = resolve; }); capture = session;
    diagnostics = {constraints:audio,track:session.trackAtStart,sameRecorderStream:recorder.stream === stream};
    if (!track.enabled || track.readyState !== 'live' || recorder.stream !== stream) throw new Error('Microphone/MediaStream không sẵn sàng. Kiểm tra thiết bị đã chọn.');
    track.onended = () => { session.recordingError = 'Microphone bị ngắt kết nối. Bản thu đã có vẫn được giữ.'; void finishCapture(session,false); };
    track.onmute = () => status('Microphone đang muted. Nhấn mic lần nữa để giữ bản thu và kiểm tra.');
    track.onunmute = () => status('Đang thu âm. Nhấn mic lần nữa để kết thúc.');
    recorder.ondataavailable = event => { if (!session.finalized && event.data.size) session.chunks.push(event.data); };
    recorder.onstop = () => finalizeCapture(session);
    recorder.onerror = () => { session.recordingError = 'MediaRecorder gặp lỗi; audio đã thu được vẫn được giữ.'; void finishCapture(session,false); };
    if(session.handsFree){
      armWait(session,previous);
      diagnostics.lastMiss=previous?.error;
    }else{
      recorder.start();armLimit(session);
    }
    opening=false;
    setState(session.smart?'WAITING_FOR_SPEECH':'RECORDING',session.handsFree?(previous?'Chưa nghe rõ, bạn có thể nói tiếp.':'Đến lượt bạn'):session.smart?'Mời bạn nói…':'Đang thu âm. Nhấn mic lần nữa để kết thúc.');
    clock(session);void attachMeter(session);
  } catch (error) {
    if (session) { cleanupCapture(session); session.resolve(null); }
    else openedStream?.getTracks().forEach(track => track.stop());
    if (token === ticket) { opening = false; finalizing = false; setState('ERROR',error.message); }
  }
}
async function request(path, body, type, op, turn) {
  const controller = new AbortController(), started = performance.now();
  const current = {controller,turn,op}; pending = current;
  const timer = setTimeout(() => controller.abort(),path.startsWith('/api/transcribe')?130000:70000);
  try {
    const response = await fetch(path,{method:'POST',headers:{'Content-Type':type,'X-Demo-Request':'1'},body,signal:controller.signal});
    const data = await response.json();
    if (op !== operation) throw new DOMException('Cancelled','AbortError');
    if (turn && path.startsWith('/api/transcribe')) {
      turn.metadata.whisper = data.diagnostics; diagnostics.latestRecording = turn.metadata; renderDebug();
    }
    if (!response.ok) throw Object.assign(new Error(data.error || 'Lỗi HTTP '+response.status),
      {status:response.status,code:data.code,diagnostics:data.diagnostics});
    return {...data,wallMs:Math.round(performance.now()-started)};
  } catch (error) {
    if (op === operation && controller.signal.aborted) throw new Error('Hết thời gian chờ. Audio vẫn được giữ để nghe và thử lại.');
    throw error;
  } finally { clearTimeout(timer); if (pending === current) { pending = null; controls(); } }
}
async function runTurn(turn, aiOnly = false, reviewed=false) {
  if (draft || turn.deleted || opening || capture || finalizing || working() || turn.conversation !== conversation) return;
  turn.quick?.remove();turn.quick=null;turn.transcript.hidden=false;turn.retry.hidden=true;
  if(!aiOnly && turn.panel){turn.panel.remove();turn.panel=null;turn.compare.setAttribute('aria-expanded','false');turn.sampleText=undefined;turn.corrected=null;}
  const op = ++operation; stopSpeech();pauseAudio();
  if(!reviewed)timing={};
  if(!turn.attempted && turn.vad?.detected!=null){
    timing.lastVoice=turn.vad.lastVoice;
    timing.detect=turn.wait?turn.vad.detected-turn.wait.since:turn.vad.detected-turn.captureStarted;
    if(turn.vad.deadline!=null)timing.quiet=turn.ended-(turn.vad.deadline-turn.vad.delay);
  }
  if(turn.attempted && !reviewed)turn.ended=undefined;
  turn.attempted=true;
  report();turn.error.hidden=true;turn.error.className='turn-error';
  try {
    if (!aiOnly || !turn.text) {
      turn.retryAI = false; turn.retry.textContent = 'Nhận diện lại';
      if (!turn.text) turn.transcript.textContent = 'Đang nhận diện…';
      setState('TRANSCRIBING','Đang nhận diện giọng nói…');
      if (turn.blob.size > maxBytes) throw new Error('Bản thu vượt 6 MiB. Audio vẫn nghe được; hãy thu lượt ngắn hơn để nhận diện.');
      const data = await request('/api/transcribe?language='+turn.language,turn.blob,turn.blob.type,op,turn);
      if (op !== operation) return;
      if (!data.text?.trim()) throw new Error('Whisper chưa nhận diện được chữ. Hãy nghe lại bản thu và thử lại.');
      turn.wait=null;
      if(turn.sent && data.text.length>1000){
        turn.transcript.textContent=data.text;
        throw Error('Bản nhận diện dài hơn 1.000 ký tự. Hãy sao chép và rút gọn trước khi gửi lại.');
      }
      if(!turn.sent){
        turn.repeated=!!retryPhrase && retryPhrase.trim().toLowerCase()===data.text.trim().toLowerCase();
        retryPhrase=undefined;
        if(turn.vad?.level)nearVoice={device:turn.vad.device,level:turn.vad.level,at:performance.now()};
      }
      turn.original=turn.text=data.text;turn.transcript.textContent=data.text;turn.metadata.edited=false;
      diagnostics.sttMs = data.wallMs; timing.stt = data; report();
      if(!turn.sent && (turn.review || data.requiresReview || turn.text.length>1000))return showDraft(turn);
    }
    turn.retryAI = true; turn.retry.textContent = 'Thử lại AI';
    await sendToAI(turn.text,turn,op,turn);
    if (op === operation) { turn.retryAI = false; turn.retry.textContent = 'Nhận diện lại'; }
  } catch (error) {
    if(op===operation && !turn.retryAI && recoverSpeech(turn,error,op))return;
    if (op === operation) { if(!turn.retryAI){counts.missed++;report();} if (!turn.text) turn.transcript.textContent = 'Chưa có transcript.'; errorFor(turn,(turn.retryAI ? 'Lỗi AI trả lời: ' : 'Lỗi nhận diện: ')+error.message); setState('ERROR'); }
  } finally { if (op === operation) controls(); }
}
const voiceLanguage = voice => voice.lang.toLowerCase().replaceAll('_','-');
function matchingVoices(language) {
  const rank = voice => (voice.localService ? 0 : 2) + (['de-de','en-us','en-gb'].includes(voiceLanguage(voice)) ? 0 : 1);
  return synth?.getVoices().filter(voice => voiceLanguage(voice).split('-')[0] === language).sort((a,b) => rank(a)-rank(b)) || [];
}
function voiceProblem(language) {
  const all = synth?.getVoices() || [], name = language === 'en' ? 'tiếng Anh' : 'tiếng Đức';
  if (!synth) return 'Trình duyệt không hỗ trợ giọng đọc SpeechSynthesis.';
  if (!all.length) return 'Trình duyệt chưa cung cấp giọng đọc nào. Nhấn Làm mới giọng đọc; nếu vẫn trống, kiểm tra giọng đọc của hệ điều hành/trình duyệt hoặc dùng Firefox đang đọc được.';
  return 'Có '+all.length+' giọng nhưng chưa có '+name+'. Hãy kiểm tra giọng '+name+' trong hệ điều hành/trình duyệt rồi làm mới.';
}
let kokoroVoices = [];
const useKokoro = language => language === 'en' && prefs.engine !== 'browser' && kokoroVoices.length > 0;
function syncHideAiText() {
  const hidden = !!prefs.hideAiText;
  el.hideAiText.checked = hidden;
  const entries = greeting ? [greeting,...replies] : [...replies];
  for (const entry of entries) {
    if (entry.listenToggle) {
      const label = hidden ? 'Đang ẩn chữ · Luyện nghe' : 'Ẩn chữ luyện nghe';
      entry.listenToggle.replaceChildren(icon(hidden?'eye':'eyeOff'),label);
      entry.listenToggle.setAttribute('aria-pressed',String(hidden));
      entry.listenToggle.title = hidden ? 'Tắt ẩn chữ luyện nghe' : 'Bật ẩn chữ để tập nghe trước';
    }
    if (entry.textEl) applyReplyMask(entry,hidden);
  }
}
function setHideAiText(hidden, announce = false) {
  prefs.hideAiText = !!hidden;
  save();
  syncHideAiText();
  if (announce && !opening && !capture && !working()) {
    status(prefs.hideAiText ? 'Đã bật ẩn chữ luyện nghe. Nhấn Hiện chữ trên từng câu khi cần.' : 'Đã tắt ẩn chữ luyện nghe.');
  }
}
const localVoice = () => kokoroVoices.includes(prefs.kokoro) ? prefs.kokoro : kokoroVoices.includes('af_bella') ? 'af_bella' : kokoroVoices[0];

async function discoverVoices() {
  try {
    const response = await fetch('/api/tts/voices',{signal:AbortSignal.timeout(3000)});
    const data = await response.json();
    kokoroVoices = Array.isArray(data.voices) ? data.voices.filter(v=>typeof v==='string' && /^[ab][fm]_[a-z]+$/.test(v)) : [];
  } catch { kokoroVoices = []; }
  refreshVoices();
}

function playLocal(reply,current,ended) {
  const controller = new AbortController();
  return new Promise(resolve=>{
    let player, url, playing = false;
    const task = {resolve:()=>finish(false)};
    speech = task;
    function finish(ok) {
      if (task.done) return;
      task.done = true;
      clearTimeout(task.timer);
      controller.abort();
      if (player) {
        player.onplaying = player.onended = player.onerror = null;
        player.pause();
        player.removeAttribute('src');
        player.load();
      }
      if (url) URL.revokeObjectURL(url);
      if (speech === task) speech = null;
      resolve(ok ? true : playing ? 'interrupted' : false);
    }
    task.timer = setTimeout(()=>finish(false),15000);
    const started = performance.now();
    ttsBlob({voice:reply.previewVoice||localVoice(),speed:reply.rate??speed(reply.level,'en'),text:reply.text},controller,!!reply.job||!!reply.practiceSample)
      .then(blob=>{
        if (task.done || !current()) return finish(false);
        timing.synthesis = Math.round(performance.now()-started);
        report();
        url = URL.createObjectURL(blob);
        player = new Audio(url);
        player.onplaying = ()=>{
          if (!current()) return finish(false);
          playing = true;
          if(reply.job)highlight(reply.job,'model','Đang phát giọng AI');
          clearTimeout(task.timer);
          task.timer = setTimeout(()=>finish(false),180000);
          markPlayback(ended);
          setState('SPEAKING','AI đang nói…');
        };
        player.onended = ()=>finish(true);
        player.onerror = ()=>finish(false);
        return player.play();
      }).catch(()=>finish(false));
  });
}
function refreshVoices() {
  renderRuntime();
  el.engineField.hidden = prefs.language !== 'en';
  el.engine.value = prefs.language === 'en' ? prefs.engine : 'browser';
  el.voiceStatus.hidden = false;
  if (useKokoro(prefs.language)) {
    el.voice.replaceChildren();
    for (const id of kokoroVoices) {
      const name = id.slice(3);
      el.voice.add(new Option(name[0].toUpperCase()+name.slice(1)+' · '+(id[0]==='a'?'US':'UK')+' · '+(id[1]==='f'?'Nữ':'Nam'),id));
    }
    el.voice.value = localVoice();
    el.voiceStatus.textContent = 'Kokoro Local · CPU';
    return;
  }
  const selected = prefs.voices[el.language.value];
  voices = matchingVoices(el.language.value);
  diagnostics.tts = {supported:!!synth,language:el.language.value,available:synth?.getVoices().map(voice => ({name:voice.name,lang:voice.lang,local:voice.localService})) || []}; renderDebug();
  el.voice.replaceChildren();
  el.voiceStatus.textContent = voices.length ? 'Có '+voices.length+' giọng phù hợp.' : voiceProblem(el.language.value);
  if (prefs.language==='en' && prefs.engine==='kokoro') el.voiceStatus.textContent = 'Kokoro chưa sẵn sàng. Dùng Browser Voice. '+el.voiceStatus.textContent;
  if (!voices.length) { el.voice.add(new Option('Chưa có giọng phù hợp','')); return; }
  for (const voice of voices) el.voice.add(new Option(voice.name+' ('+voice.lang+')'+(voice.localService?' · local':''),voice.voiceURI));
  el.voice.value = voices.some(voice => voice.voiceURI === selected) ? selected : (voices.find(voice => voice.localService) || voices[0]).voiceURI;
}
function loadVoices(language = el.language.value, current = () => true) {
  refreshVoices();
  if (!synth || matchingVoices(language).length) return Promise.resolve();
  return new Promise(resolve => {
    const started = performance.now();
    const poll = () => {
      if (!current()) { resolve(); return; }
      refreshVoices();
      if (matchingVoices(language).length || performance.now()-started >= 2000) { resolve(); return; }
      setTimeout(poll,100);
    };
    setTimeout(poll,100);
  });
}
async function sendToAI(text, practice, op, turn = null) {
  const {language,level,scenario} = practice;
  closeCoach();
  setState('THINKING','AI đang suy nghĩ…');
  const started=performance.now();
  const {levelMode,minLevel,maxLevel,currentLevel,studentPersona}=practice;
  const data = await request('/api/chat',JSON.stringify({language,level,scenario,text,topic:practice.topic,history:practice.history,levelMode,minLevel,maxLevel,currentLevel,studentPersona}),'application/json',op,turn);
  if (op !== operation || turn.deleted) return;
  const current = history === practice.history;
  const label = current ? 'Lingua Talk' : 'Thử lại · '+scenarios.find(s => s.id === scenario).name+' · '+languages[language]+' '+level;
  const box = appendBubble('ai',label);
  const textEl = document.createElement('p');
  textEl.textContent = data.reply;
  const maskNote = document.createElement('button');
  maskNote.type = 'button';
  maskNote.className = 'listenMask';
  maskNote.append(icon('eye'),'Đã ẩn chữ để luyện nghe · Nhấn để hiện');
  box.append(textEl,maskNote);
  turn.corrected=null;turn.feedbackNote='';turn.hasPolish=false;
  const hasCorrection=scenario !== 'teacher-mode' && data.corrected?.trim() && data.corrected.trim() !== text.trim();
  const hasPolish=!hasCorrection && scenario !== 'teacher-mode' && ['B2','C1','C2'].includes(level) &&
    data.feedback?.trim() && data.feedback !== 'AI không đề xuất sửa ngữ pháp cho câu này.';
  if (hasCorrection || hasPolish) {
    turn.feedbackNote=data.feedback.trim();
    turn.hasPolish=hasPolish;
    const correction = document.createElement('details'), summary = document.createElement('summary');
    correction.open = false; summary.textContent = hasCorrection ? 'Gợi ý ngữ pháp' : 'Gợi ý diễn đạt · '+level;
    correction.append(summary);
    if (hasCorrection) {
      const fixed = document.createElement('p');
      turn.corrected=data.corrected; fixed.textContent = data.corrected;
      correction.append(fixed);
    }
    const note = document.createElement('p'); note.textContent = data.feedback;
    correction.append(note); box.append(correction);
  }
  const replay = document.createElement('button'); replay.type = 'button'; replay.textContent = 'Nghe lại AI';
  const ttsError = document.createElement('p'); ttsError.className = 'turn-error'; ttsError.hidden = true;

  const reply = {text:data.reply,language,level,replay,ttsError,conversation,box,turnId:turn.turnId,textEl,maskNote};
  maskNote.onclick = () => applyReplyMask(reply,false);
  box.setAttribute('data-turn',String(turn.turnId));
  box.setAttribute('data-conversation',String(turn.conversationId));replies.push(reply);
  replyActions(reply);
  replay.onclick = () => playAI(reply,operation);
  // Array identity separates retries, even after returning to the same configuration.
  turn.sent=true;
  if (current) {
    topicPrompt=undefined;
    completed.push({turn,plan,evidence});
    history=[...history,{user:text,ai:data.reply}].slice(-globalThis.Practice.historyLimit);
    const next=adapt(plan,evidence,text,data.difficulty);
    plan={...plan,currentLevel:next.level};evidence=next.evidence;updateDifficulty();
  }
  timing.response=performance.now()-started;
  diagnostics.llmMs = data.wallMs; timing.llm = data; report(); scrollEnd();
  setState('IDLE','');
  if (el.autoplay.checked || hands==='active'){
    timing.playRequested=performance.now();
    const played=await playAI(reply,op,turn.ended);
    await listenAfter(played,op);
  }
}
async function playAI(reply, op, ended) {
  if (opening || capture || finalizing || working() || reply.conversation !== conversation) return false;
  if(ended==null)timing.playRequested=performance.now();
  stopSpeech(reply.job);pauseAudio();el.sampleAudio.pause();el.missAudio.pause();
  const epoch = speechEpoch, current = () => epoch === speechEpoch && op === operation && reply.conversation === conversation;
  if (reply.previewVoice || useKokoro(reply.language)) {
    if (!reply.practiceSample && reply.ttsError !== el.voiceStatus) reply.ttsError.hidden = true;
    setState('SPEAKING','Đang tạo giọng đọc…');
    const ok = await playLocal(reply,current,ended);
    if (!current()) return false;
    if (ok) { setState('IDLE',''); return ok===true; }
    if(reply.previewVoice){setState('IDLE','');reply.ttsError.textContent='Không phát được giọng này.';return false;}
    status('Kokoro không khả dụng, đang thử giọng trình duyệt.');
  }
  if (!matchingVoices(reply.language).length) {
    setState('SPEAKING','Đang tải giọng đọc…');
    await loadVoices(reply.language,current);
    if (!current()) return false;
  }
  const available = matchingVoices(reply.language);
  const voice = available.find(voice => voice.voiceURI === prefs.voices[reply.language]) || available.find(voice => voice.localService) || available[0];
  if (!voice) { reply.ttsError.hidden = false; reply.ttsError.textContent = voiceProblem(reply.language); setState('IDLE','Chưa có voice phù hợp. Xem Cài đặt → Giọng đọc.'); return false; }
  if (!reply.practiceSample && reply.ttsError !== el.voiceStatus) reply.ttsError.hidden = true; setState('SPEAKING','AI đang nói…');
  return new Promise(resolve => {
    const utterance = new SpeechSynthesisUtterance(reply.text), current = {resolve,utterance}, started = performance.now(); speech = current;
    const finish = (ok,message) => {
      if (speech !== current) return;
      speech = null; clearTimeout(current.timer); clearTimeout(current.endTimer);
      if (!ok) { synth.cancel(); reply.ttsError.textContent = message; reply.ttsError.hidden = false; }
      if (op === operation) setState('IDLE','');
      resolve(ok);
    };
    utterance.voice = voice; utterance.lang = voice.lang; utterance.rate = reply.rate??speed(reply.level,reply.language);
    current.timer = setTimeout(() => finish(false,'TTS chưa phát. Nhấn Nghe lại AI để thử lại.'),5000);
    utterance.onstart = () => { if (speech === current) { if(reply.job)highlight(reply.job,'model','Đang phát giọng AI');clearTimeout(current.timer); markPlayback(ended); diagnostics.ttsStartMs = Math.round(performance.now()-started); renderDebug(); current.endTimer = setTimeout(() => finish(false,'TTS chưa báo kết thúc.'),60000); } };
    utterance.onend = () => finish(true);
    utterance.onerror = event => {
      if (speech !== current) return;
      const code = event?.error || 'unknown';
      diagnostics.ttsError = code; renderDebug();
      finish(false,'TTS không phát được ('+code+'). '+(code === 'not-allowed' ? 'Nhấn Nghe lại AI để cho phép phát từ thao tác của bạn.' : 'Thử giọng khác trong Cài đặt hoặc nhấn Nghe lại AI.'));
    };
    try { synth.speak(utterance); } catch { finish(false,'Không phát được TTS.'); }
  });
}
async function sendText() {
  if (draft || opening || capture || finalizing || working()) return;
  const text = el.transcript.value.trim(); if (!text) return;
  const op = ++operation; stopSpeech(); pauseAudio();timing = {}; report();
  const turn={...snapshot(),text};
  registerTurn(turn,appendBubble('user','Bạn',text));
  try { await sendToAI(text,turn,op,turn); if (op === operation) el.transcript.value = ''; }
  catch (error) { if (op === operation) setState('ERROR',error.message); }
}
async function listMics() {
  const selected = el.mic.value || prefs.mic, devices = await navigator.mediaDevices.enumerateDevices();
  el.mic.replaceChildren(new Option('Thiết bị mặc định',''));
  for (const device of devices.filter(device => device.kind === 'audioinput' && device.deviceId && device.deviceId !== 'default')) el.mic.add(new Option(device.label || 'Microphone',device.deviceId));
  el.mic.value = [...el.mic.options].some(option => option.value === selected) ? selected : '';
}
async function reset() {
  resetSamples();clearMiss();hands='off';await stopConversation(); ++conversation;
  clearSample();draft=null;completed.length=0;userTurns.length=0;counts.cancelled=counts.missed=0;
  for (const turn of turns) { turn.audio.pause(); turn.audio.removeAttribute('src'); turn.audio.load(); URL.revokeObjectURL(turn.url); }
  for(const turn of turns)turn.deleted=true;
  turns.length = 0; replies.length = 0; el.chat.replaceChildren(); el.welcome.className = ''; timing = {}; begin(); settings(false);
  el.transcript.value = ''; diagnostics = {}; el.metrics.textContent = 'Chưa có số liệu';
  status(''); setState('IDLE');
}
el.talk.onclick = () => {
  if(recoveryTimer!=null || (capture?.handsFree && !capture.pcm))return stopConversation('Đã tạm dừng. Tiếp tục khi bạn sẵn sàng.');
  if (capture) {capture.userSent=true;return finishCapture();}
  if (opening) return stopConversation();
  return startRecording();
};
el.cancel.onclick = () => stopConversation();
el.reset.onclick = reset;
el.settingsToggle.onclick = () => settings(); el.settingsClose.onclick = () => settings(false);
el.textToggle.onclick = async () => {
  const show = el.textComposer.hidden;
  if (show && (capture || opening || working() || speech)) await stopConversation();
  el.textComposer.hidden = !show; controls();scrollEnd(); el.textToggle.setAttribute('aria-expanded',String(show)); if (show) el.transcript.focus();
};
el.send.onclick = event => { event?.preventDefault(); return sendText(); };
el.textComposer.onsubmit = event => { event.preventDefault(); void sendText(); };
el.permission.onclick = async () => {
  if (opening || capture || working() || draft || hands!=='off') return;
  const token = ++ticket; opening = true; controls();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({audio:true,video:false});
    try { if (token === ticket) await listMics(); } finally { stream.getTracks().forEach(track => track.stop()); }
    if (token === ticket) el.sampleStatus.textContent='Đã cấp quyền. Hãy chọn microphone và thu thử.';
    if (token === ticket) setState('IDLE','Đã cấp quyền. Chọn microphone trong Cài đặt.');
  } catch (error) { if (token === ticket) setState('ERROR',error.message); }
  finally { if (token === ticket) { opening = false; controls(); } }
};
el.debug.onchange = () => { el.debugPanel.hidden = !el.debug.checked; renderDebug(); };
el.reloadVoices.onclick = async () => { el.reloadVoices.disabled = true; try { await discoverVoices(); if (!useKokoro(prefs.language)) await loadVoices(); } finally { el.reloadVoices.disabled = false; } };
function devicesChanged() { void listMics().catch(() => {}); }
navigator.mediaDevices?.addEventListener('devicechange',devicesChanged);
synth?.addEventListener('voiceschanged',refreshVoices);
document.addEventListener('visibilitychange',() => { if(document.hidden){closeTurnMenu();stopListening();pauseAudio();el.sampleAudio.pause();el.missAudio.pause();} if (document.hidden && (capture || opening || hands==='active' || state==='SPEAKING')) void stopConversation('Đã dừng và giữ bản thu khi tab bị ẩn.'); });
window.addEventListener('pagehide',event => {
  closeTurnMenu();pauseAudio();el.sampleAudio.pause();el.missAudio.pause();
  if (event.persisted) { void stopConversation(); return; }
  resetSamples();cancelRecovery();clearMiss();clearSample();++conversation; ++ticket; ++operation; stopSpeech(); pending?.controller.abort();
  if (capture) { if (capture.recorder.state !== 'inactive') { try { capture.recorder.stop(); } catch {} } cleanupCapture(capture); }
  for (const turn of turns) URL.revokeObjectURL(turn.url);
  navigator.mediaDevices?.removeEventListener('devicechange',devicesChanged); synth?.removeEventListener('voiceschanged',refreshVoices);
});
let runtime;
function renderRuntime(){
  if(!runtime?.modelName)return;
  const engine=runtime.ttsEngine==='kokoro' && useKokoro(prefs.language)?'Kokoro':'Browser Voice';
  el.model.textContent=['Profile · '+runtime.profile,'Provider · '+runtime.provider,
    'Model · '+runtime.modelName+(runtime.loaded===false?' (chưa nạp)':''),
    'Context · '+runtime.context+' tokens','TTS · '+engine,'Whisper · '+(runtime.whisperModel||'—')+' '+(runtime.whisperDevice||'')].join('\n');
}
async function health() {
  try {
    const response = await fetch('/api/health',{signal:AbortSignal.timeout(5000)});
    runtime=await response.json();renderRuntime();
    el.connection.setAttribute('data-ready',String(!!runtime.ok));
    el.connection.textContent=runtime.ok?'AI sẵn sàng':'AI chưa sẵn sàng';
    el.connection.title=el.connection.textContent;
  }
  catch { el.connection.setAttribute('data-ready','false'); el.connection.textContent = 'Mất kết nối AI'; el.connection.title = 'Không kết nối được AI Local'; }
}
init(); void discoverVoices(); void loadVoices(); status(''); setState('IDLE');
void health(); setInterval(health,30000);
