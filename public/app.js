'use strict';
const $ = id => document.getElementById(id);
const ids = ['language','level','mode','mic','permission','voice','autoplay','autosend','previewFirst','reset','chat','metrics','status','record','stop','cancel','autoStart','replay','mute','transcript','send','connection','waveform','inputLevel','micStatus','speechStatus','timer','clipInfo','preview','audioPreview','transcribe','threshold','silence','calibrate','debug','debugPanel','debugData','confirmedSpeech','retryNoVad','state','talk','settingsToggle','settingsClose','settingsPanel','textToggle','textComposer','micProcessing'];
const el = Object.fromEntries(ids.map(id => [id, $(id)]));
const {signalMetrics, SpeechGate, PreRoll, encodeWav} = globalThis.TalkAudio;
const synth = window.speechSynthesis;
const greetings = {de:{A1:'Hallo! Wie heißt du?',A2:'Hallo! Was hast du heute gemacht?',B1:'Hallo! Warum lernst du Deutsch?'},en:{A1:'Hello! What is your name?',A2:'Hello! What did you do today?',B1:'Hello! Why are you learning English?'}};
const micErrors = {NotAllowedError:'Quyền microphone bị từ chối. Kiểm tra quyền của trang này trong trình duyệt.',NotFoundError:'Không tìm thấy microphone.',NotReadableError:'Không mở được microphone; kiểm tra mic có bị ứng dụng khác chiếm không.',OverconstrainedError:'Microphone đã chọn không còn khả dụng. Chọn lại thiết bị.'};
let state = 'IDLE', epoch = 0, opening = false, autoActive = false, capture = null;
let autoContext = null, requestController = null, lastClip = null, clipURL = null;
let history = [], originalTranscript = '', lastAI = '', voices = [], speech = null, resumeTimer = null;
let timing = {}, diagnostics = {}, unloading = false;
const processing = () => ['TRANSCRIBING','THINKING'].includes(state);
const languageName = () => el.language.value === 'en' ? 'tiếng Anh' : 'tiếng Đức';

function status(text) { el.status.textContent = text; }
function setState(next, message) {
  state = next; el.state.textContent = next;
  if (message) status(message);
  diagnostics.state = next;
  controls(); renderDebug();
}
function controls() {
  const locked = opening || !!capture || processing() || state === 'SPEAKING' || autoActive;
  for (const name of ['language','level','mode','mic','permission','reset','micProcessing']) el[name].disabled = locked;
  el.record.disabled = opening || !!capture || processing() || autoActive;
  el.stop.disabled = !capture || state !== 'RECORDING';
  el.autoStart.disabled = locked || el.mode.value !== 'auto';
  el.send.disabled = locked; el.transcript.disabled = locked;
  el.replay.disabled = opening || !!capture || processing() || !lastAI;
  el.preview.disabled = locked || !lastClip;
  el.transcribe.disabled = locked || !lastClip;
  el.retryNoVad.disabled = locked || !lastClip?.listened || !el.confirmedSpeech.checked || !el.debug.checked;
  el.calibrate.disabled = !autoActive || state !== 'LISTENING' || !!capture?.calibration;
  el.audioPreview.hidden = !lastClip || locked;
  el.talk.className = 'talk-button'+(locked ? ' active' : '');
  el.talk.setAttribute('aria-label',locked ? 'Dừng microphone hoặc hội thoại' : 'Bắt đầu nói chuyện');
}
function renderDebug() {
  if (el.debug.checked) el.debugData.textContent = JSON.stringify(diagnostics, null, 2);
}
function metrics() {
  const parts = [];
  if (timing.stt != null) parts.push('STT '+(timing.stt/1000).toFixed(2)+'s');
  if (timing.llm != null) parts.push('LLM '+(timing.llm/1000).toFixed(2)+'s');
  if (timing.tts != null) parts.push('TTS bắt đầu (event) '+Math.round(timing.tts)+'ms');
  if (timing.stt != null || timing.llm != null) parts.push('Tổng xử lý '+(((timing.stt||0)+(timing.llm||0)+(timing.tts||0))/1000).toFixed(2)+'s');
  if (timing.tokens != null) parts.push(timing.tokens+' tokens');
  if (timing.tps != null) parts.push(timing.tps+' token/s');
  if (timing.queue != null) parts.push('Queue '+timing.queue+'ms');
  el.metrics.textContent = parts.join(' · ') || 'Chưa có số liệu';
}
function bubble(who, label, text, read = false) {
  const box = document.createElement('div'); box.className = 'bubble '+who;
  const title = document.createElement('strong'); title.textContent = label;
  const p = document.createElement('p'); p.textContent = text; box.append(title,p);
  if (read) {
    const button = document.createElement('button'); button.type = 'button'; button.textContent = 'Nghe câu này';
    button.onclick = () => { if (!capture && !opening && !processing()) void playAI(text, epoch); };
    box.append(button);
  }
  el.chat.append(box); el.chat.scrollTop = el.chat.scrollHeight;
  return box;
}
function refreshVoices() {
  const selected = el.voice.value;
  voices = synth ? synth.getVoices().filter(v => new RegExp('^'+el.language.value+'(?:[-_]|$)','i').test(v.lang)) : [];
  el.voice.replaceChildren();
  if (!voices.length) { el.voice.add(new Option('Chưa có giọng '+languageName(),'')); return; }
  for (const voice of voices) el.voice.add(new Option(voice.name+' ('+voice.lang+')'+(voice.localService?' · local':' · online'),voice.voiceURI));
  el.voice.value = voices.some(v => v.voiceURI === selected) ? selected : (voices.find(v => v.localService && v.lang === (el.language.value === 'en' ? 'en-US' : 'de-DE')) || voices.find(v => v.localService) || voices[0]).voiceURI;
}
function stopSpeech() {
  clearTimeout(resumeTimer); resumeTimer = null;
  if (speech) { const old = speech; speech = null; clearTimeout(old.watch); clearTimeout(old.endWatch); old.resolve(false); }
  synth?.cancel();
}
function clearClip() {
  el.audioPreview.pause(); el.audioPreview.removeAttribute('src'); el.audioPreview.load();
  if (clipURL) URL.revokeObjectURL(clipURL);
  clipURL = null; lastClip = null; el.confirmedSpeech.checked = false;
  el.clipInfo.textContent = 'Chưa có bản thu.';
}
function saveClip(blob, meta) {
  clearClip();
  lastClip = {blob, ...meta, listened:false}; clipURL = URL.createObjectURL(blob);
  el.audioPreview.src = clipURL;
  el.audioPreview.muted = false; el.audioPreview.defaultMuted = false; el.audioPreview.volume = 1;
  diagnostics.clip = {...meta, bytes:blob.size, mime:blob.type};
  el.clipInfo.textContent = 'Bản thu '+(meta.durationMs/1000).toFixed(2)+'s · '+(blob.size/1024).toFixed(1)+' KiB · '+blob.type;
  controls(); renderDebug();
}
async function closeCapture(current = capture) {
  if (!current || current.closed) return;
  current.closed = true;
  if (capture === current) capture = null;
  clearTimeout(current.timer); cancelAnimationFrame(current.raf);
  if (current.recorder) {
    current.recorder.ondataavailable = null; current.recorder.onstop = null; current.recorder.onerror = null;
    if (current.recorder.state !== 'inactive') { try { current.recorder.stop(); } catch {} }
  }
  if (current.worklet) {
    current.worklet.onprocessorerror = null; current.worklet.port.onmessage = null;
    current.worklet.port.postMessage('stop'); current.worklet.port.close(); current.worklet.disconnect();
  }
  current.source?.disconnect(); current.analyser?.disconnect();
  for (const track of current.stream.getTracks()) {
    track.onended = track.onmute = track.onunmute = null; track.stop();
  }
  if (current.context && current.context.state !== 'closed') {
    try {
      if (current.context === autoContext && autoActive && current.token === epoch) await current.context.suspend();
      else { await current.context.close(); if (autoContext === current.context) autoContext = null; }
    } catch {}
  }
  el.micStatus.textContent = 'Microphone đã tắt';
  el.inputLevel.value = 0; el.speechStatus.textContent = 'Không thu âm';
  controls();
}
async function cancel(message = 'Đã dừng hội thoại và tắt microphone.') {
  ++epoch; autoActive = false; opening = false;
  requestController?.abort(); requestController = null; stopSpeech();
  await closeCapture();
  if (autoContext) { try { await autoContext.close(); } catch {} autoContext = null; }
  setState('CANCELLED',message);
}
async function failure(error, token = epoch) {
  if (token !== epoch) return;
  autoActive = false; opening = false; stopSpeech(); await closeCapture();
  if (token !== epoch) return;
  if (autoContext) { try { await autoContext.close(); } catch {} autoContext = null; }
  setState('ERROR',(micErrors[error.name] || error.message || 'Có lỗi xảy ra.')+' Có thể thử lại, nghe bản thu hoặc nhập text.');
}
async function listMics() {
  if (!navigator.mediaDevices?.enumerateDevices) return;
  const selected = el.mic.value;
  const devices = await navigator.mediaDevices.enumerateDevices();
  el.mic.replaceChildren(new Option('Thiết bị mặc định',''));
  for (const d of devices.filter(d => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default')) el.mic.add(new Option(d.label || 'Microphone '+el.mic.length,d.deviceId));
  if ([...el.mic.options].some(o => o.value === selected)) el.mic.value = selected;
  else if (selected) status('Microphone đã chọn không còn kết nối. Chọn lại thiết bị.');
}
function newContext() {
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) throw new Error('Trình duyệt không có Web Audio API. Dùng Chrome/Firefox mới hoặc nhập text.');
  return new Context({latencyHint:'interactive'}); // Keep the device rate; resample completed Auto audio offline.
}
async function resumeContext(context) {
  let timeout;
  try { await Promise.race([context.resume(),new Promise((_,reject) => { timeout = setTimeout(() => reject(new Error('AudioContext bị chặn. Nhấn bắt đầu lại để cho phép âm thanh.')),4000); })]); }
  finally { clearTimeout(timeout); }
}
function vadSettings() {
  const threshold = Number(el.threshold.value), silence = Number(el.silence.value);
  return {thresholdDb:Number.isFinite(threshold) && threshold >= -65 && threshold <= -15 ? threshold : -42,silenceMs:Number.isFinite(silence) && silence >= 1000 && silence <= 4000 ? silence : 1800};
}
function trackInfo(track) {
  const settings = track.getSettings?.() || {};
  return {label:track.label || 'Microphone',enabled:track.enabled,muted:track.muted,readyState:track.readyState,settings};
}
function meter(current) {
  if (current.closed || capture !== current) return;
  if (current.worklet && performance.now()-current.lastPcmAt > 3000) { void failure(new Error('AudioWorklet không gửi PCM. Chuyển Manual hoặc thử lại trình duyệt.'),current.token); return; }
  const samples = new Float32Array(current.analyser.fftSize);
  current.analyser.getFloatTimeDomainData(samples);
  const measured = signalMetrics(samples);
  current.observedPeak = Math.max(current.observedPeak,measured.peak);
  const track = current.stream.getAudioTracks()[0];
  el.inputLevel.value = Math.max(0,Math.min(1,((measured.dbfs ?? -100)+80)/80));
  const db = measured.dbfs == null ? '−∞' : measured.dbfs.toFixed(1);
  el.micStatus.textContent = (track.label || 'Microphone')+' · '+(track.enabled && !track.muted && track.readyState === 'live' ? 'đang hoạt động' : 'muted / không sẵn sàng')+' · '+db+' dBFS';
  if (current.observedPeak === 0 && performance.now()-current.started > 2000) {
    el.micStatus.textContent += ' · Chưa thấy tín hiệu: kiểm tra mic / mute.';
    if (!current.noSignalHint) { current.noSignalHint = true; status('Chưa thấy tín hiệu mic. Mở Settings → Test microphone để kiểm tra.'); }
  }
  el.timer.textContent = ((performance.now()-(current.recordStarted || current.started))/1000).toFixed(1)+'s';
  el.speechStatus.textContent = measured.dbfs != null && measured.dbfs >= vadSettings().thresholdDb ? 'Tín hiệu vượt ngưỡng nói' : 'Dưới ngưỡng nói';
  const ctx = el.waveform.getContext('2d');
  if (ctx) {
    const width = el.waveform.width, height = el.waveform.height;
    ctx.clearRect(0,0,width,height); ctx.beginPath(); ctx.strokeStyle = '#17644f'; ctx.lineWidth = 2;
    for (let i=0;i<samples.length;i++) {
      const x=i/(samples.length-1)*width, y=(1-Math.max(-1,Math.min(1,samples[i]*8)))*height/2;
      if (!i) ctx.moveTo(x,y); else ctx.lineTo(x,y);
    }
    ctx.stroke();
  }
  if (!current.lastDebug || performance.now()-current.lastDebug >= 200) {
    diagnostics.input = {selectedDeviceId:el.mic.value || 'default',...trackInfo(track),contextSampleRate:current.context.sampleRate,rms:measured.rms,peak:measured.peak,dbfs:measured.dbfs,observedPeak:current.observedPeak,recorderState:current.recorder?.state || 'PCM worklet',elapsedMs:Math.round(performance.now()-current.started)};
    renderDebug(); current.lastDebug = performance.now();
  }
  current.raf = requestAnimationFrame(() => meter(current));
}
async function openMic(mode, token) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Microphone cần HTTPS hoặc localhost.');
  opening = true; controls(); stopSpeech(); el.audioPreview.pause();
  const processed = el.micProcessing.checked;
  const constraints = {echoCancellation:processed,noiseSuppression:processed,autoGainControl:processed,channelCount:{ideal:1}};
  if (el.mic.value) constraints.deviceId = {exact:el.mic.value};
  diagnostics.constraints = constraints;
  const stream = await navigator.mediaDevices.getUserMedia({audio:constraints});
  if (token !== epoch || unloading) { stream.getTracks().forEach(t => t.stop()); return null; }
  const current = {stream,mode,token,started:performance.now(),closed:false,observedPeak:0};
  capture = current;
  const track = stream.getAudioTracks()[0];
  if (!track || !track.enabled || track.readyState !== 'live') throw new Error('Audio track không sẵn sàng. Kiểm tra microphone.');
  track.onended = () => void failure(new Error('Microphone đã bị ngắt kết nối.'),token);
  track.onmute = () => { status('Microphone đang bị mute. Kiểm tra nút mute hoặc chọn lại mic.'); };
  track.onunmute = () => { status('Microphone có thể nhận tín hiệu trở lại.'); };
  current.context = mode === 'auto' && autoContext ? autoContext : newContext();
  if (mode === 'auto') autoContext = current.context;
  await resumeContext(current.context);
  if (token !== epoch || current.closed) { await closeCapture(current); return null; }
  current.source = current.context.createMediaStreamSource(stream);
  current.analyser = current.context.createAnalyser(); current.analyser.fftSize = 2048;
  current.source.connect(current.analyser); // No microphone connection to speakers.
  if (mode === 'auto') {
    if (!current.context.audioWorklet || !window.AudioWorkletNode) throw new Error('Auto cần AudioWorklet. Dùng Manual trên trình duyệt này.');
    await current.context.audioWorklet.addModule('/pcm-worklet.js',{credentials:'same-origin'});
    if (token !== epoch || current.closed) { await closeCapture(current); return null; }
    current.gate = new SpeechGate(vadSettings());
    current.ring = new PreRoll(current.context.sampleRate,400); current.chunks = [];
    current.lastPcmAt = performance.now();
    current.worklet = new window.AudioWorkletNode(current.context,'pcm-capture',{numberOfInputs:1,numberOfOutputs:0,channelCount:1,channelCountMode:'explicit'});
    current.worklet.port.onmessage = event => acceptPcm(current,event.data);
    current.worklet.onprocessorerror = () => void failure(new Error('AudioWorklet gặp lỗi. Chuyển Manual hoặc thử lại.'),token);
    current.source.connect(current.worklet);
  }
  opening = false; meter(current); controls();
  return current;
}
function acceptPcm(current, samples) {
  if (capture !== current || current.closed || current.finishing || current.token !== epoch || !autoActive) return;
  current.lastPcmAt = performance.now();
  const {rms,dbfs} = signalMetrics(samples);
  const duration = samples.length/current.context.sampleRate*1000;
  if (current.calibration) {
    current.calibration.values.push(dbfs == null ? -100 : dbfs);
    current.calibration.ms += duration;
    current.ring.push(samples);
    if (current.calibration.ms >= 1500) {
      const values = current.calibration.values.sort((a,b) => a-b);
      el.threshold.value = Math.round(Math.max(-65,Math.min(-15,values[Math.floor((values.length-1)*.95)]+10)));
      diagnostics.calibration = {noiseDbfs:values[Math.floor((values.length-1)*.95)],thresholdDbfs:Number(el.threshold.value)};
      current.calibration = null; status('Đã hiệu chuẩn. Bây giờ bạn có thể nói.'); controls(); renderDebug();
    }
    return;
  }
  Object.assign(current.gate,vadSettings());
  const event = current.gate.update(rms,duration);
  if (event === 'start') {
    current.chunks = [current.ring.snapshot(),samples]; current.recordStarted = performance.now();
    setState('RECORDING','Đang nói… kết thúc sau khoảng lặng đã chọn.');
  } else if (event === 'recording') current.chunks.push(samples);
  else if (event === 'discard') {
    current.chunks = []; current.recordStarted = null;
    setState('LISTENING','Âm thanh quá ngắn, chưa gửi. Đang nghe tiếp…');
  } else if (event === 'end') {
    current.chunks.push(samples); current.finishing = true;
    void finishAuto(current).catch(error => failure(error,current.token));
  }
  current.ring.push(samples);
}
async function wavAt16k(samples, rate) {
  if (rate === 16000) return encodeWav(samples,16000);
  const Context = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!Context) throw new Error('Không đổi được sample rate. Dùng Manual để gửi định dạng gốc.');
  const context = new Context(1,Math.ceil(samples.length*16000/rate),16000);
  const buffer = context.createBuffer(1,samples.length,rate); buffer.copyToChannel(samples,0);
  const source = context.createBufferSource(); source.buffer = buffer; source.connect(context.destination); source.start();
  const rendered = await context.startRendering(); return encodeWav(rendered.getChannelData(0),16000);
}
async function finishAuto(current) {
  const token = current.token, rate = current.context.sampleRate;
  const size = current.chunks.reduce((n,part) => n+part.length,0), samples = new Float32Array(size);
  let offset = 0; for (const part of current.chunks) { samples.set(part,offset); offset += part.length; }
  current.chunks = [];
  setState('TRANSCRIBING','Đã kết thúc lượt. Đang chuẩn bị audio…');
  await closeCapture(current);
  const blob = await wavAt16k(samples,rate);
  if (token !== epoch) return;
  saveClip(blob,{language:el.language.value,durationMs:Math.round(size/rate*1000),source:'AudioWorklet PCM; WAV mono 16 kHz',...signalMetrics(samples)});
  await transcribeClip(token);
}
async function startManual() {
  if (opening || capture || processing()) return;
  const token = ++epoch; autoActive = false; stopSpeech(); timing = {}; metrics();
  el.clipInfo.textContent = 'Đang thu: kích thước file sẽ có sau khi kết thúc lượt.';
  setState('LISTENING','Đang mở microphone…');
  try {
    if (!window.MediaRecorder) throw new Error('Trình duyệt không có MediaRecorder. Có thể nhập text.');
    const current = await openMic('manual',token); if (!current || current.closed || token !== epoch) return;
    const chunks = [];
    const mime = ['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(type => MediaRecorder.isTypeSupported(type));
    const recorder = mime ? new MediaRecorder(current.stream,{mimeType:mime}) : new MediaRecorder(current.stream);
    current.recorder = recorder;
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    recorder.onerror = () => void failure(new Error('MediaRecorder không thu được audio. Thử thiết bị khác.'),token);
    recorder.onstop = async () => {
      if (current.closed || current !== capture || token !== epoch) return;
      const blob = new Blob(chunks,{type:recorder.mimeType || chunks[0]?.type || 'audio/webm'});
      const meta = {language:el.language.value,durationMs:Math.round(performance.now()-current.recordStarted),source:'MediaRecorder',observedPeak:current.observedPeak};
      await closeCapture(current);
      if (token !== epoch) return;
      if (!blob.size) return failure(new Error('Bản thu rỗng (0 byte). Kiểm tra microphone và định dạng.'),token);
      saveClip(blob,meta); setState('IDLE','Đã thu xong. Nhấn Nghe lại bản thu rồi Gửi bản thu đến Whisper.');
      if (!el.previewFirst.checked) await transcribeClip(token);
      else toggleSettings(true);
    };
    recorder.start(); current.recordStarted = performance.now();
    current.timer = setTimeout(() => { if (!current.closed && recorder.state === 'recording') recorder.stop(); },25000);
    setState('RECORDING','Đang nghe / thu âm… tối đa 25 giây.');
  } catch (error) { await failure(error,token); }
}
async function armAuto(token) {
  if (token !== epoch || !autoActive || unloading) return;
  setState('LISTENING','Đang nghe… nói tự nhiên, im lặng để kết thúc lượt.');
  try { await openMic('auto',token); } catch (error) { await failure(error,token); }
}
function scheduleAuto(token) {
  if (!autoActive || token !== epoch) return;
  clearTimeout(resumeTimer);
  resumeTimer = setTimeout(() => { resumeTimer = null; void armAuto(token); },350);
}
async function startAuto() {
  if (opening || capture || processing() || autoActive) return;
  const token = ++epoch; autoActive = true; stopSpeech(); timing = {}; metrics();
  opening = true; controls();
  try {
    autoContext = newContext(); await resumeContext(autoContext);
    if (token !== epoch || !autoActive) return;
    opening = false;
    await armAuto(token); // The main mic button starts listening immediately.
  } catch (error) { await failure(error,token); }
}
async function api(path, body, type, token) {
  const controller = new AbortController(); requestController = controller;
  const deadline = setTimeout(() => controller.abort(),70000), started = performance.now();
  try {
    const response = await fetch(path,{method:'POST',headers:{'Content-Type':type,'X-Demo-Request':'1'},body,signal:controller.signal});
    const data = await response.json();
    if (token !== epoch) throw new DOMException('Cancelled','AbortError');
    diagnostics.request = {path,status:response.status,wallMs:Math.round(performance.now()-started)};
    if (path.startsWith('/api/transcribe')) {
      diagnostics.whisper = data.diagnostics || null;
      diagnostics.sttCode = data.code || (response.ok ? 'OK' : 'ERROR');
      timing.stt = performance.now()-started; timing.queue = data.queueMs || 0; metrics();
    }
    renderDebug();
    if (!response.ok) throw new Error(data.error || 'Lỗi HTTP '+response.status);
    return {...data,wallMs:performance.now()-started};
  } catch (error) {
    if (controller.signal.aborted && token === epoch) throw new Error('API hết thời gian chờ. Bản thu / nội dung vẫn còn để thử lại.');
    throw error;
  } finally {
    clearTimeout(deadline); if (requestController === controller) requestController = null;
  }
}
async function transcribeClip(token = epoch, noVad = false) {
  if (!lastClip || processing() && state !== 'TRANSCRIBING' || capture || requestController) return;
  if (noVad && (!el.debug.checked || !lastClip.listened || !el.confirmedSpeech.checked)) return;
  const clip = lastClip;
  if (clip.blob.size > 3*1024*1024) return failure(new Error('Bản thu vượt giới hạn 3 MiB. Thu câu ngắn hơn.'),token);
  timing = {}; metrics();
  setState('TRANSCRIBING','Whisper đang nhận diện '+(clip.language === 'en'?'tiếng Anh':'tiếng Đức')+'…');
  try {
    const query = new URLSearchParams({language:clip.language});
    if (noVad) { query.set('debug','1'); query.set('vad','off'); }
    const data = await api('/api/transcribe?'+query,clip.blob,clip.blob.type,token);
    if (token !== epoch) return;
    timing = {stt:data.wallMs,queue:data.queueMs || 0}; metrics();
    originalTranscript = data.text;
    bubble('user','Bạn',data.text); el.transcript.value = data.text;
    setState('IDLE','Đã nhận diện. Có thể chỉnh sửa nội dung trước khi gửi AI.');
    if (autoActive || el.autosend.checked) await send(token,true);
  } catch (error) { await failure(error,token); }
}
async function send(token = epoch, fromStt = false) {
  if (processing() || capture || opening || requestController || token !== epoch) return;
  const text = el.transcript.value.trim();
  if (!text) { status('Chưa có câu trả lời.'); return; }
  stopSpeech(); if (!fromStt) timing = {};
  setState('THINKING','AI đang suy nghĩ…');
  try {
    const data = await api('/api/chat',JSON.stringify({language:el.language.value,level:el.level.value,text,history}),'application/json',token);
    if (token !== epoch) return;
    if (!fromStt || text !== originalTranscript) bubble('user','Bạn',text);
    const reply = bubble('ai','AI',data.reply);
    if (data.corrected?.trim() && data.corrected.trim().replace(/\s+/g,' ') !== text.trim().replace(/\s+/g,' ')) {
      const correction = document.createElement('div'); correction.className = 'correction';
      correction.textContent = 'Gợi ý: '+data.corrected+' — '+data.feedback; reply.append(correction);
    }
    history.push({user:text,ai:data.reply}); history = history.slice(-6);
    lastAI = data.reply; el.transcript.value = '';
    Object.assign(timing,{llm:data.wallMs,queue:(timing.queue || 0)+(data.queueMs || 0),tokens:data.tokens,tps:data.tps}); metrics();
    setState('IDLE','Đến lượt bạn nói.');
    if (el.autoplay.checked) { if (await playAI(lastAI,token)) scheduleAuto(token); }
    else scheduleAuto(token);
  } catch (error) { await failure(error,token); }
}
async function playAI(text, token) {
  if (capture || opening || processing() || token !== epoch) return false;
  stopSpeech(); refreshVoices(); el.audioPreview.pause();
  const voice = voices.find(v => v.voiceURI === el.voice.value);
  if (!synth || !voice) {
    await failure(new Error('Không có giọng '+languageName()+'. Cài giọng phù hợp hoặc tắt Tự phát giọng AI và bắt đầu lại.'),token);
    return false;
  }
  setState('SPEAKING','AI đang phát giọng… microphone đã tắt.');
  return new Promise(resolve => {
    const utterance = new SpeechSynthesisUtterance(text), requested = performance.now();
    const current = {utterance,resolve}; speech = current;
    const finish = (ok, message) => {
      if (speech !== current) return;
      speech = null; clearTimeout(current.watch); clearTimeout(current.endWatch);
      if (token === epoch) {
        if (ok) setState('IDLE','Đến lượt bạn nói.');
        else { autoActive = false; synth.cancel(); if (autoContext) { const context = autoContext; autoContext = null; void context.close().catch(() => {}); } setState('ERROR',message+' Nhấn Nghe lại AI, hoặc tắt Tự phát và bắt đầu lại.'); }
      }
      resolve(ok);
    };
    utterance.voice = voice; utterance.lang = voice.lang; utterance.rate = el.level.value === 'A1' ? .85 : .95;
    current.watch = setTimeout(() => finish(false,'TTS chưa bắt đầu; trình duyệt có thể chặn autoplay.'),5000);
    utterance.onstart = () => {
      if (speech !== current || token !== epoch) return;
      clearTimeout(current.watch); timing.tts = performance.now()-requested; metrics();
      current.endWatch = setTimeout(() => finish(false,'TTS không báo kết thúc.'),60000);
    };
    utterance.onend = () => finish(true);
    utterance.onerror = () => finish(false,'Không phát được giọng AI.');
    try { synth.speak(utterance); } catch { finish(false,'Không phát được giọng AI.'); }
  });
}
async function reset() {
  await cancel('Sẵn sàng. Cấp quyền microphone, chọn thiết bị hoặc nhập text.');
  clearClip(); history = []; originalTranscript = ''; timing = {}; diagnostics = {}; metrics();
  el.chat.replaceChildren(); el.transcript.value = '';
  el.transcript.placeholder = el.language.value === 'en' ? 'I am learning English…' : 'Ich lerne Deutsch…';
  lastAI = greetings[el.language.value][el.level.value];
  bubble('ai','AI',lastAI); history.push({user:'',ai:lastAI});
  el.textComposer.hidden = true; el.textToggle.setAttribute('aria-expanded','false');
  refreshVoices(); setState('IDLE','Nhấn microphone để bắt đầu nói chuyện.');
}
function toggleSettings(show = el.settingsPanel.hidden) {
  el.settingsPanel.hidden = !show; el.settingsToggle.setAttribute('aria-expanded',String(show));
}
el.settingsToggle.onclick = () => toggleSettings();
el.settingsClose.onclick = () => toggleSettings(false);
el.textToggle.onclick = async () => {
  const show = el.textComposer.hidden;
  if (show && (opening || capture || processing() || autoActive || speech)) await cancel('Đã dừng mic. Bạn có thể nhập câu trả lời.');
  el.textComposer.hidden = !show; el.textToggle.setAttribute('aria-expanded',String(show));
  if (show) el.transcript.focus();
};
el.textComposer.onsubmit = event => { event.preventDefault(); void send(); };
el.talk.onclick = () => {
  if (capture?.mode === 'manual' && state === 'RECORDING') { el.stop.onclick(); return; }
  if (opening || capture || processing() || autoActive || speech) return cancel();
  toggleSettings(false);
  return el.mode.value === 'manual' ? startManual() : startAuto();
};
el.permission.onclick = async () => {
  const token = ++epoch; opening = true; controls();
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Cần HTTPS hoặc localhost để dùng microphone.');
    const stream = await navigator.mediaDevices.getUserMedia({audio:true});
    try { diagnostics.permissionTrack = trackInfo(stream.getAudioTracks()[0]); await listMics(); }
    finally { stream.getTracks().forEach(t => t.stop()); }
    if (token === epoch) setState('IDLE','Đã cấp quyền. Chọn đúng microphone, rồi bắt đầu thu để xem mức tín hiệu.');
  } catch (error) { await failure(error,token); }
  finally { if (token === epoch) { opening = false; controls(); renderDebug(); } }
};
el.record.onclick = startManual;
el.autoStart.onclick = startAuto;
el.stop.onclick = () => {
  const current = capture; if (!current) return;
  if (current.mode === 'manual' && current.recorder?.state === 'recording') { el.stop.disabled = true; current.recorder.stop(); }
  else if (current.mode === 'auto' && !current.finishing && current.gate.voicedMs >= 400) { current.finishing = true; void finishAuto(current).catch(error => failure(error,current.token)); }
};
el.cancel.onclick = () => cancel();
el.send.onclick = event => { event?.preventDefault(); return send(); };
el.transcribe.onclick = () => transcribeClip();
el.retryNoVad.onclick = () => transcribeClip(epoch,true);
el.preview.onclick = async () => {
  if (!lastClip || capture || opening || processing() || autoActive) return;
  stopSpeech();
  el.audioPreview.muted = false; el.audioPreview.defaultMuted = false; el.audioPreview.volume = 1; el.audioPreview.playbackRate = 1;
  try { await el.audioPreview.play(); lastClip.listened = true; controls(); status('Đang nghe bản thu của bạn. Kiểm tra có nghe rõ lời nói không.'); }
  catch { status('Không phát được bản thu. Thử nút play của trình duyệt hoặc thu lại định dạng khác.'); }
};
el.audioPreview.onplay = () => { if (lastClip) { lastClip.listened = true; controls(); } };
el.replay.onclick = async () => { if (await playAI(lastAI,epoch)) scheduleAuto(epoch); };
el.mute.onclick = () => cancel('Đã dừng giọng AI và chế độ tự động.');
el.reset.onclick = () => reset(); el.language.onchange = el.level.onchange = () => reset();
el.mode.onchange = () => cancel('Đã chọn chế độ '+(el.mode.value === 'auto'?'Auto Conversation. Nhấn Bắt đầu Auto.':'Manual. Nhấn Bắt đầu nói.'));
el.calibrate.onclick = () => {
  if (!capture || state !== 'LISTENING') return;
  capture.calibration = {values:[],ms:0}; capture.gate.reset(); capture.chunks = [];
  status('Giữ im lặng 1,5 giây để đo tiếng ồn nền.'); controls();
};
el.debug.onchange = () => { el.debugPanel.hidden = !el.debug.checked; renderDebug(); controls(); };
el.confirmedSpeech.onchange = controls;
el.threshold.onchange = el.silence.onchange = () => { const options = vadSettings(); el.threshold.value = options.thresholdDb; el.silence.value = options.silenceMs; };
function handleDeviceChange() { void listMics().catch(() => status('Không cập nhật được danh sách mic.')); }
navigator.mediaDevices?.addEventListener('devicechange',handleDeviceChange);
synth?.addEventListener('voiceschanged',refreshVoices);
window.addEventListener('pagehide',() => { unloading = true; navigator.mediaDevices?.removeEventListener('devicechange',handleDeviceChange); synth?.removeEventListener('voiceschanged',refreshVoices); void cancel(); clearClip(); });
window.addEventListener('pageshow',() => { unloading = false; navigator.mediaDevices?.addEventListener('devicechange',handleDeviceChange); synth?.addEventListener('voiceschanged',refreshVoices); });
document.addEventListener('visibilitychange',() => { if (document.hidden && (autoActive || capture || opening)) void cancel('Đã tắt mic khi tab bị ẩn. Bấm bắt đầu để tiếp tục.'); });
async function health() {
  try {
    const response = await fetch('/api/health',{signal:AbortSignal.timeout(5000)}), data = await response.json();
    el.connection.textContent = data.ok ? 'AI local sẵn sàng' : 'AI chưa sẵn sàng · Ollama '+(data.ollama?'OK':'offline')+' · model '+(data.model?'OK':'thiếu')+' · Whisper '+(data.stt?'OK':'offline');
  } catch { el.connection.textContent = 'Không kết nối được backend'; }
}
void reset(); void health(); setInterval(health,30000);
