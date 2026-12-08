'use strict';
const ids = ['language','level','mic','permission','voice','voiceStatus','reloadVoices','autoplay','micProcessing','chat','micHint','status','connection','waveform','talk','cancel','settingsToggle','settingsClose','settingsPanel','textToggle','textComposer','transcript','send','reset','metrics','debug','debugPanel','debugData','micStatus'];
const el = Object.fromEntries(ids.map(id => [id,document.getElementById(id)]));
const measure = globalThis.TalkAudio.signalMetrics;
const synth = window.speechSynthesis;
const turns = [], replies = [];
let capture = null, opening = false, finalizing = false, ticket = 0, conversation = 0, operation = 0;
let pending = null, speech = null, state = 'IDLE', voices = [], diagnostics = {};
let speechEpoch = 0;
let history = {de:[],en:[]};
const working = () => !!pending || ['TRANSCRIBING','THINKING'].includes(state);
function status(text) { el.status.textContent = text; }
function setState(next, message) { state = next; if (message) status(message); controls(); }
function controls() {
  const locked = opening || !!capture || finalizing || working();
  for (const name of ['language','level','mic','permission','micProcessing','reset']) el[name].disabled = locked || state === 'SPEAKING';
  el.micHint.textContent = capture ? 'Nhấn lại để dừng nói' : opening ? 'Đang mở mic · nhấn lại để hủy' : finalizing || working() ? 'Đang xử lý bản thu…' : 'Nhấn mic để bắt đầu nói';
  el.talk.disabled = finalizing || working();
  el.talk.className = 'talk-button'+(capture || opening ? ' active' : '');
  el.talk.setAttribute('aria-label',capture ? 'Kết thúc thu âm' : opening ? 'Hủy mở microphone' : 'Bắt đầu thu âm');
  el.send.disabled = locked; el.transcript.disabled = locked;
  for (const turn of turns) turn.retry.disabled = locked;
  for (const reply of replies) reply.replay.disabled = opening || !!capture || finalizing;
  renderDebug();
}
function renderDebug() { if (el.debug.checked) el.debugData.textContent = JSON.stringify(diagnostics,null,2); }
function settings(show = el.settingsPanel.hidden) { el.settingsPanel.hidden = !show; el.settingsToggle.setAttribute('aria-expanded',String(show)); }
function stopSpeech() {
  ++speechEpoch;
  if (speech) { const old = speech; speech = null; clearTimeout(old.timer); clearTimeout(old.endTimer); old.resolve(false); }
  synth?.cancel();
}
function pauseAudio(except = null) { for (const turn of turns) if (turn.audio !== except) turn.audio.pause(); }
function trackInfo(track) { return {label:track.label,enabled:track.enabled,muted:track.muted,readyState:track.readyState,settings:track.getSettings?.() || {}}; }
function errorFor(turn, message) {
  if (turn) { turn.error.textContent = message; turn.error.hidden = !message; turn.retry.hidden = false; }
  status(message);
}
function appendBubble(who, label, text = '') {
  const box = document.createElement('div'); box.className = 'bubble '+who;
  const title = document.createElement('strong'); title.textContent = label; box.append(title);
  if (text) { const paragraph = document.createElement('p'); paragraph.textContent = text; box.append(paragraph); }
  el.chat.append(box); el.chat.scrollTop = el.chat.scrollHeight;
  return box;
}
function createTurn(blob, session) {
  const box = appendBubble('user','Bạn');
  const audio = document.createElement('audio'); audio.controls = true; audio.preload = 'metadata';
  const url = URL.createObjectURL(blob); audio.src = url; audio.muted = false; audio.defaultMuted = false; audio.volume = 1;
  const transcript = document.createElement('p'); transcript.className = 'turn-transcript'; transcript.textContent = 'Đang chờ nhận diện…';
  const error = document.createElement('p'); error.className = 'turn-error'; error.hidden = true;
  const retry = document.createElement('button'); retry.type = 'button'; retry.className = 'turn-retry'; retry.textContent = 'Nhận diện lại'; retry.disabled = true;
  box.append(audio,transcript,error,retry);
  const turn = {blob,url,audio,transcript,error,retry,language:session.language,level:session.level,conversation,number:turns.length+1,text:'',metadata:{durationMs:Math.round(performance.now()-session.started),bytes:blob.size,mime:blob.type,track:session.trackAtStart,observedPeak:session.observedPeak}};
  turns.push(turn);
  retry.onclick = () => runTurn(turn,turn.retryAI);
  audio.onplay = () => {
    audio.muted = false; audio.defaultMuted = false; audio.volume = 1;
    diagnostics.latestRecording = turn.metadata; renderDebug();
    stopSpeech(); pauseAudio(audio);
    if (capture) void stopConversation('Đã giữ bản thu đang thu để bạn nghe lại audio.');
    else if (state === 'SPEAKING') setState('IDLE','Đang nghe lại bản thu của bạn.');
  };
  diagnostics.latestRecording = turn.metadata; renderDebug();
  return turn;
}
function cleanupCapture(session) {
  if (!session || session.closed) return;
  session.closed = true; clearTimeout(session.timer); clearTimeout(session.clock); cancelAnimationFrame(session.frame);
  session.source?.disconnect(); session.analyser?.disconnect();
  for (const track of session.stream.getTracks()) { track.onended = track.onmute = track.onunmute = null; track.stop(); }
  if (session.context && session.context.state !== 'closed') void session.context.close().catch(() => {});
  session.recorder.ondataavailable = session.recorder.onstop = session.recorder.onerror = null;
  if (capture === session) capture = null;
  el.micStatus.textContent = 'Microphone đã tắt';
}
function finalizeCapture(session) {
  if (session.finalized) return;
  session.finalized = true;
  // onstop follows the final dataavailable; publish the complete blob before releasing tracks.
  const blob = new Blob(session.chunks,{type:session.recorder.mimeType || session.chunks[0]?.type || 'audio/webm'});
  const valid = session.conversation === conversation;
  const turn = valid && blob.size ? createTurn(blob,session) : null;
  session.chunks = [];
  cleanupCapture(session); finalizing = false;
  session.resolve(turn);
  if (!valid) return;
  if (!turn) { setState('ERROR','Bản thu 0 byte. Kiểm tra mic đã chọn và thử lại.'); return; }
  if (session.recordingError || !session.process) {
    turn.transcript.textContent = 'Chưa nhận diện.';
    errorFor(turn,session.recordingError || 'Đã dừng. Audio vẫn còn; nhấn Nhận diện lại khi cần.');
    setState('IDLE');
  } else {
    setState('IDLE'); void runTurn(turn);
  }
}
function finishCapture(session = capture, process = true) {
  if (!session) return Promise.resolve(null);
  if (!process) session.process = false;
  if (!session.finishing) {
    session.finishing = true; finalizing = true;
    setState('FINALIZING','Đang hoàn tất bản thu…');
    if (session.recorder.state !== 'inactive') {
      try { session.recorder.stop(); }
      catch (error) { session.recordingError = 'Không kết thúc được recorder: '+error.message; session.process = false; finalizeCapture(session); }
    }
  }
  return session.done;
}
async function stopConversation(message = 'Đã dừng. Các bản thu trong hội thoại vẫn được giữ.') {
  ++ticket; const op = ++operation; opening = false; stopSpeech();
  const request = pending;
  if (request) { pending = null; errorFor(request.turn,'Đã dừng xử lý. Bản thu vẫn còn để nghe hoặc nhận diện lại.'); request.controller.abort(); }
  if (capture) await finishCapture(capture,false);
  if (op === operation) setState('IDLE',message);
}
function clock(session) {
  if (session.closed || session.finalized) return;
  diagnostics.recordingMs = Math.round(performance.now()-session.started);
  session.clock = setTimeout(() => clock(session),200);
}
function meter(session) {
  if (session.closed || session !== capture || !session.analyser) return;
  const samples = new Float32Array(session.analyser.fftSize); session.analyser.getFloatTimeDomainData(samples);
  const values = measure(samples); session.observedPeak = Math.max(session.observedPeak,values.peak);
  diagnostics.input = {...trackInfo(session.stream.getAudioTracks()[0]),...values,observedPeak:session.observedPeak,contextState:session.context.state,contextSampleRate:session.context.sampleRate,recorderState:session.recorder.state};
  el.micStatus.textContent = (session.stream.getAudioTracks()[0].label || 'Microphone')+' · '+(values.dbfs == null ? '−∞' : values.dbfs.toFixed(1))+' dBFS';
  const canvas = el.waveform, ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0,0,canvas.width,canvas.height); ctx.beginPath(); ctx.strokeStyle = '#17644f'; ctx.lineWidth = 2;
    samples.forEach((value,index) => { const x=index/(samples.length-1)*canvas.width,y=(1-Math.max(-1,Math.min(1,value*8)))*canvas.height/2; if (!index) ctx.moveTo(x,y); else ctx.lineTo(x,y); }); ctx.stroke();
  }
  renderDebug(); session.frame = requestAnimationFrame(() => meter(session));
}
async function attachMeter(session) {
  let timer;
  try {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) throw new Error('Web Audio API không khả dụng');
    session.context = new Context();
    await Promise.race([session.context.resume(),new Promise((_,reject) => { timer = setTimeout(() => reject(new Error('AudioContext suspended')),1500); })]);
    if (session.closed || capture !== session) return;
    session.source = session.context.createMediaStreamSource(session.stream);
    session.analyser = session.context.createAnalyser(); session.analyser.fftSize = 2048;
    session.source.connect(session.analyser); // Never route microphone to speakers.
    meter(session);
  } catch (error) {
    if (!session.closed) { diagnostics.meterError = error.message; renderDebug(); }
  } finally { clearTimeout(timer); }
}
async function startRecording() {
  if (opening || capture || finalizing || working()) return;
  const token = ++ticket; ++operation; stopSpeech(); pauseAudio(); opening = true;
  setState('OPENING','Đang mở microphone…');
  let session, openedStream;
  try {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error('Cần HTTPS/localhost và trình duyệt hỗ trợ MediaRecorder.');
    const processed = el.micProcessing.checked;
    const audio = {echoCancellation:processed,noiseSuppression:processed,autoGainControl:processed};
    if (el.mic.value) audio.deviceId = {exact:el.mic.value};
    const stream = await navigator.mediaDevices.getUserMedia({audio,video:false}); openedStream = stream;
    if (token !== ticket) { stream.getTracks().forEach(track => track.stop()); return; }
    const track = stream.getAudioTracks()[0];
    if (!track) throw new Error('Không có audio track từ microphone.');
    const mime = ['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(type => MediaRecorder.isTypeSupported(type));
    const recorder = mime ? new MediaRecorder(stream,{mimeType:mime}) : new MediaRecorder(stream);
    session = {stream,recorder,language:el.language.value,level:el.level.value,conversation,started:performance.now(),chunks:[],observedPeak:0,trackAtStart:trackInfo(track),process:true,closed:false};
    session.done = new Promise(resolve => { session.resolve = resolve; }); capture = session;
    diagnostics = {constraints:audio,track:session.trackAtStart,sameRecorderStream:recorder.stream === stream};
    if (!track.enabled || track.readyState !== 'live' || recorder.stream !== stream) throw new Error('Microphone/MediaStream không sẵn sàng. Kiểm tra thiết bị đã chọn.');
    track.onended = () => { session.recordingError = 'Microphone bị ngắt kết nối. Bản thu đã có vẫn được giữ.'; void finishCapture(session,false); };
    track.onmute = () => status('Microphone đang muted. Nhấn mic lần nữa để giữ bản thu và kiểm tra.');
    track.onunmute = () => status('Đang thu âm. Nhấn mic lần nữa để kết thúc.');
    recorder.ondataavailable = event => { if (!session.finalized && event.data.size) session.chunks.push(event.data); };
    recorder.onstop = () => finalizeCapture(session);
    recorder.onerror = () => { session.recordingError = 'MediaRecorder gặp lỗi; audio đã thu được vẫn được giữ.'; void finishCapture(session,false); };
    recorder.start(); opening = false;
    session.timer = setTimeout(() => { if (!session.closed) void finishCapture(session); },25000);
    clock(session); void attachMeter(session);
    setState('RECORDING','Đang thu âm. Nhấn mic lần nữa để kết thúc.');
  } catch (error) {
    if (session) { cleanupCapture(session); session.resolve(null); }
    else openedStream?.getTracks().forEach(track => track.stop());
    if (token === ticket) { opening = false; finalizing = false; setState('ERROR',error.message); }
  }
}
async function request(path, body, type, op, turn) {
  const controller = new AbortController(), started = performance.now();
  const current = {controller,turn,op}; pending = current;
  const timer = setTimeout(() => controller.abort(),70000);
  try {
    const response = await fetch(path,{method:'POST',headers:{'Content-Type':type,'X-Demo-Request':'1'},body,signal:controller.signal});
    const data = await response.json();
    if (op !== operation) throw new DOMException('Cancelled','AbortError');
    if (turn && path.startsWith('/api/transcribe')) {
      turn.metadata.whisper = data.diagnostics; diagnostics.latestRecording = turn.metadata; renderDebug();
    }
    if (!response.ok) throw new Error(data.error || 'Lỗi HTTP '+response.status);
    return {...data,wallMs:Math.round(performance.now()-started)};
  } catch (error) {
    if (op === operation && controller.signal.aborted) throw new Error('Hết thời gian chờ. Audio vẫn được giữ để nghe và thử lại.');
    throw error;
  } finally { clearTimeout(timer); if (pending === current) { pending = null; controls(); } }
}
async function runTurn(turn, aiOnly = false) {
  if (opening || capture || finalizing || working() || turn.conversation !== conversation) return;
  const op = ++operation; stopSpeech(); turn.error.hidden = true;
  try {
    if (!aiOnly || !turn.text) {
      turn.retryAI = false; turn.retry.textContent = 'Nhận diện lại';
      if (!turn.text) turn.transcript.textContent = 'Đang nhận diện…';
      setState('TRANSCRIBING','Đang nhận diện giọng nói…');
      if (turn.blob.size > 3*1024*1024) throw new Error('Bản thu vượt 3 MiB. Audio vẫn nghe được; hãy thu lượt ngắn hơn để nhận diện.');
      const data = await request('/api/transcribe?language='+turn.language,turn.blob,turn.blob.type,op,turn);
      if (op !== operation) return;
      if (!data.text?.trim()) throw new Error('Whisper chưa nhận diện được chữ. Hãy nghe lại bản thu và thử lại.');
      turn.text = data.text; turn.transcript.textContent = data.text;
      diagnostics.sttMs = data.wallMs; el.metrics.textContent = 'STT '+data.wallMs+'ms';
    }
    turn.retryAI = true; turn.retry.textContent = 'Thử lại AI';
    await sendToAI(turn.text,turn.language,turn.level,turn,op);
    if (op === operation) { turn.retryAI = false; turn.retry.textContent = 'Nhận diện lại'; }
  } catch (error) {
    if (op === operation) { if (!turn.text) turn.transcript.textContent = 'Chưa có transcript.'; errorFor(turn,(turn.retryAI ? 'Lỗi AI trả lời: ' : 'Lỗi nhận diện: ')+error.message); setState('ERROR'); }
  } finally { if (op === operation) controls(); }
}
const voiceLanguage = voice => voice.lang.toLowerCase().replaceAll('_','-');
function matchingVoices(language) { return synth?.getVoices().filter(voice => voiceLanguage(voice).split('-')[0] === language) || []; }
function voiceProblem(language) {
  const all = synth?.getVoices() || [], name = language === 'en' ? 'tiếng Anh' : 'tiếng Đức';
  if (!synth) return 'Trình duyệt không hỗ trợ giọng đọc SpeechSynthesis.';
  if (!all.length) return 'Trình duyệt chưa cung cấp giọng đọc nào. Nhấn Làm mới giọng đọc; nếu vẫn trống, kiểm tra giọng đọc của hệ điều hành/trình duyệt hoặc dùng Firefox đang đọc được.';
  return 'Có '+all.length+' giọng nhưng chưa có '+name+'. Hãy kiểm tra giọng '+name+' trong hệ điều hành/trình duyệt rồi làm mới.';
}
function refreshVoices() {
  const selected = el.voice.value;
  voices = matchingVoices(el.language.value);
  diagnostics.tts = {supported:!!synth,language:el.language.value,available:synth?.getVoices().map(voice => ({name:voice.name,lang:voice.lang,local:voice.localService})) || []}; renderDebug();
  el.voice.replaceChildren();
  el.voiceStatus.textContent = voices.length ? 'Có '+voices.length+' giọng phù hợp.' : voiceProblem(el.language.value);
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
async function sendToAI(text, language, level, turn, op) {
  setState('THINKING','AI đang suy nghĩ…');
  const data = await request('/api/chat',JSON.stringify({language,level,text,history:history[language]}),'application/json',op,turn);
  if (op !== operation) return;
  const box = appendBubble('ai','AI',data.reply);
  if (data.corrected?.trim() && data.corrected.trim() !== text.trim()) {
    const correction = document.createElement('div'); correction.className = 'correction'; correction.textContent = 'Gợi ý: '+data.corrected+' — '+data.feedback; box.append(correction);
  }
  const replay = document.createElement('button'); replay.type = 'button'; replay.textContent = 'Nghe lại AI';
  const ttsError = document.createElement('p'); ttsError.className = 'turn-error'; ttsError.hidden = true;
  box.append(replay,ttsError);
  const reply = {text:data.reply,language,level,replay,ttsError,conversation}; replies.push(reply);
  replay.onclick = () => playAI(reply,operation);
  history[language].push({user:text,ai:data.reply}); history[language] = history[language].slice(-6);
  diagnostics.llmMs = data.wallMs; el.metrics.textContent += ' · LLM '+data.wallMs+'ms';
  setState('IDLE','Nhấn mic để thu lượt tiếp theo.');
  if (el.autoplay.checked) await playAI(reply,op);
}
async function playAI(reply, op) {
  if (opening || capture || finalizing || reply.conversation !== conversation) return false;
  stopSpeech(); pauseAudio();
  const epoch = speechEpoch, current = () => epoch === speechEpoch && op === operation && reply.conversation === conversation;
  if (!matchingVoices(reply.language).length) {
    setState('SPEAKING','Đang tải giọng đọc…');
    await loadVoices(reply.language,current);
    if (!current()) return false;
  }
  const available = matchingVoices(reply.language);
  const voice = available.find(voice => voice.voiceURI === el.voice.value) || available.find(voice => voice.localService) || available[0];
  if (!voice) { reply.ttsError.hidden = false; reply.ttsError.textContent = voiceProblem(reply.language); setState('IDLE','Chưa có voice phù hợp. Xem Settings → Giọng đọc.'); return false; }
  reply.ttsError.hidden = true; setState('SPEAKING','AI đang nói…');
  return new Promise(resolve => {
    const utterance = new SpeechSynthesisUtterance(reply.text), current = {resolve,utterance}, started = performance.now(); speech = current;
    const finish = (ok,message) => {
      if (speech !== current) return;
      speech = null; clearTimeout(current.timer); clearTimeout(current.endTimer);
      if (!ok) { synth.cancel(); reply.ttsError.textContent = message; reply.ttsError.hidden = false; }
      if (op === operation) setState('IDLE','Nhấn mic để thu lượt tiếp theo.');
      resolve(ok);
    };
    utterance.voice = voice; utterance.lang = voice.lang; utterance.rate = reply.level === 'A1' ? .85 : .95;
    current.timer = setTimeout(() => finish(false,'TTS chưa phát. Nhấn Nghe lại AI để thử lại.'),5000);
    utterance.onstart = () => { if (speech === current) { clearTimeout(current.timer); diagnostics.ttsStartMs = Math.round(performance.now()-started); renderDebug(); current.endTimer = setTimeout(() => finish(false,'TTS chưa báo kết thúc.'),60000); } };
    utterance.onend = () => finish(true);
    utterance.onerror = event => {
      if (speech !== current) return;
      const code = event?.error || 'unknown';
      diagnostics.ttsError = code; renderDebug();
      finish(false,'TTS không phát được ('+code+'). '+(code === 'not-allowed' ? 'Nhấn Nghe lại AI để cho phép phát từ thao tác của bạn.' : 'Thử giọng khác trong Settings hoặc nhấn Nghe lại AI.'));
    };
    try { synth.speak(utterance); } catch { finish(false,'Không phát được TTS.'); }
  });
}
async function sendText() {
  if (opening || capture || finalizing || working()) return;
  const text = el.transcript.value.trim(); if (!text) return;
  const op = ++operation; stopSpeech(); appendBubble('user','Bạn',text);
  try { await sendToAI(text,el.language.value,el.level.value,null,op); if (op === operation) el.transcript.value = ''; }
  catch (error) { if (op === operation) setState('ERROR',error.message); }
}
async function listMics() {
  const selected = el.mic.value, devices = await navigator.mediaDevices.enumerateDevices();
  el.mic.replaceChildren(new Option('Thiết bị mặc định',''));
  for (const device of devices.filter(device => device.kind === 'audioinput' && device.deviceId && device.deviceId !== 'default')) el.mic.add(new Option(device.label || 'Microphone',device.deviceId));
  el.mic.value = [...el.mic.options].some(option => option.value === selected) ? selected : '';
}
async function reset() {
  await stopConversation(); ++conversation;
  for (const turn of turns) { turn.audio.pause(); turn.audio.removeAttribute('src'); turn.audio.load(); URL.revokeObjectURL(turn.url); }
  turns.length = 0; replies.length = 0; history = {de:[],en:[]}; el.chat.replaceChildren();
  el.transcript.value = ''; diagnostics = {}; el.metrics.textContent = 'Chưa có số liệu';
  setState('IDLE','Nhấn mic để thu. Nhấn lại để kết thúc và giữ bản thu.');
}
el.talk.onclick = () => {
  if (capture) return finishCapture();
  if (opening) return stopConversation();
  return startRecording();
};
el.cancel.onclick = () => stopConversation();
el.reset.onclick = reset;
el.settingsToggle.onclick = () => settings(); el.settingsClose.onclick = () => settings(false);
el.textToggle.onclick = async () => {
  const show = el.textComposer.hidden;
  if (show && (capture || opening || working() || speech)) await stopConversation();
  el.textComposer.hidden = !show; el.textToggle.setAttribute('aria-expanded',String(show)); if (show) el.transcript.focus();
};
el.send.onclick = event => { event?.preventDefault(); return sendText(); };
el.textComposer.onsubmit = event => { event.preventDefault(); void sendText(); };
el.permission.onclick = async () => {
  if (opening || capture || working()) return;
  const token = ++ticket; opening = true; controls();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({audio:true,video:false});
    try { if (token === ticket) await listMics(); } finally { stream.getTracks().forEach(track => track.stop()); }
    if (token === ticket) setState('IDLE','Đã cấp quyền. Chọn microphone trong Settings.');
  } catch (error) { if (token === ticket) setState('ERROR',error.message); }
  finally { if (token === ticket) { opening = false; controls(); } }
};
el.language.onchange = () => { refreshVoices(); el.transcript.placeholder = el.language.value === 'en' ? 'I am learning English…' : 'Ich lerne Deutsch…'; status('Đã đổi ngôn ngữ. Các bản thu trước vẫn được giữ.'); };
el.debug.onchange = () => { el.debugPanel.hidden = !el.debug.checked; renderDebug(); };
el.reloadVoices.onclick = async () => { el.reloadVoices.disabled = true; try { await loadVoices(); } finally { el.reloadVoices.disabled = false; } };
function devicesChanged() { void listMics().catch(() => {}); }
navigator.mediaDevices?.addEventListener('devicechange',devicesChanged);
synth?.addEventListener('voiceschanged',refreshVoices);
document.addEventListener('visibilitychange',() => { if (document.hidden && (capture || opening)) void stopConversation('Đã dừng và giữ bản thu khi tab bị ẩn.'); });
window.addEventListener('pagehide',event => {
  if (event.persisted) { void stopConversation(); return; }
  ++conversation; ++ticket; ++operation; stopSpeech(); pending?.controller.abort();
  if (capture) { if (capture.recorder.state !== 'inactive') { try { capture.recorder.stop(); } catch {} } cleanupCapture(capture); }
  for (const turn of turns) URL.revokeObjectURL(turn.url);
  navigator.mediaDevices?.removeEventListener('devicechange',devicesChanged); synth?.removeEventListener('voiceschanged',refreshVoices);
});
async function health() {
  try { const response = await fetch('/api/health',{signal:AbortSignal.timeout(5000)}), data = await response.json(); el.connection.textContent = data.ok ? 'AI Local sẵn sàng' : 'AI Local chưa sẵn sàng'; }
  catch { el.connection.textContent = 'Không kết nối được AI Local'; }
}
void loadVoices(); setState('IDLE','Nhấn mic để thu. Nhấn lại để kết thúc và nghe bản thu trong chat.');
void health(); setInterval(health,30000);
