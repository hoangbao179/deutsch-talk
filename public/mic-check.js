'use strict';
(() => {
  const ids = ['labPermission','labDevice','labProcessing','labActual','labWave','labLevel','labRecord','labStop','labTimer','labStatus','labClip','labAudio','labPlay','labResult','labDebug'];
  const el = Object.fromEntries(ids.map(id => [id, document.getElementById(id)]));
  const measure = globalThis.TalkAudio.signalMetrics;
  let generation = 0, current = null, busy = false, url = null;
  let info = {secureContext:window.isSecureContext,protocol:window.location.protocol,host:window.location.host};
  const status = message => { el.labStatus.textContent = message; };
  function controls() {
    el.labPermission.disabled = busy; el.labDevice.disabled = busy; el.labProcessing.disabled = busy;
    el.labRecord.disabled = busy || !el.labDevice.value;
    el.labStop.disabled = !busy;
    el.labPlay.disabled = busy || !url; el.labAudio.hidden = busy || !url;
  }
  function debug() { el.labDebug.textContent = JSON.stringify(info,null,2); }
  function clearPreview() {
    el.labAudio.pause(); el.labAudio.removeAttribute('src'); el.labAudio.load();
    if (url) URL.revokeObjectURL(url);
    url = null; controls();
  }
  async function release(session) {
    if (!session || session.closed) return;
    session.closed = true; clearTimeout(session.timer); clearTimeout(session.clock); cancelAnimationFrame(session.frame);
    if (session.recorder) {
      session.recorder.ondataavailable = session.recorder.onstop = session.recorder.onerror = null;
      if (session.recorder.state !== 'inactive') { try { session.recorder.stop(); } catch {} }
    }
    for (const track of session.stream.getTracks()) { track.onended = track.onmute = track.onunmute = null; track.stop(); }
    session.source?.disconnect(); session.analyser?.disconnect();
    if (session.context && session.context.state !== 'closed') { try { await session.context.close(); } catch {} }
    if (current === session) current = null;
    el.labLevel.value = 0;
  }
  async function cancel(message = 'Đã dừng và tắt microphone.') {
    ++generation; await release(current); busy = false; controls(); status(message);
  }
  function trackInfo(track) {
    return {label:track.label,id:track.id,enabled:track.enabled,muted:track.muted,readyState:track.readyState,settings:track.getSettings?.() || {}};
  }
  async function devices() {
    const selected = el.labDevice.value;
    const found = await navigator.mediaDevices.enumerateDevices();
    el.labDevice.replaceChildren(new Option('Chọn microphone cụ thể…',''));
    for (const device of found.filter(d => d.kind === 'audioinput' && d.deviceId && !['default','communications'].includes(d.deviceId))) el.labDevice.add(new Option(device.label || 'Microphone '+el.labDevice.length,device.deviceId));
    if ([...el.labDevice.options].some(option => option.value === selected)) el.labDevice.value = selected;
    else el.labDevice.value = '';
    controls();
  }
  async function permission() {
    if (busy) return;
    const token = ++generation; busy = true; controls();
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Cần HTTPS hoặc localhost để dùng mic.');
      const stream = await navigator.mediaDevices.getUserMedia({audio:true,video:false});
      try { if (token === generation) await devices(); } finally { stream.getTracks().forEach(track => track.stop()); }
      if (token === generation) status('Đã cấp quyền. Chọn đúng microphone, rồi nhấn Thu thử 5 giây.');
    } catch (error) { if (token === generation) status('Không mở được mic: '+error.message); }
    finally { if (token === generation) { busy = false; controls(); } }
  }
  function meter(session) {
    if (session.closed || session !== current) return;
    const samples = new Float32Array(session.analyser.fftSize); session.analyser.getFloatTimeDomainData(samples);
    const values = measure(samples); session.meterPeak = Math.max(session.meterPeak,values.peak);
    info.live = {...values,maximumObservedPeak:session.meterPeak,contextState:session.context.state,track:trackInfo(session.stream.getAudioTracks()[0])};
    el.labLevel.value = Math.max(0,Math.min(1,((values.dbfs ?? -100)+80)/80));
    el.labActual.textContent = 'Đang thu: '+session.stream.getAudioTracks()[0].label+' · '+(values.dbfs == null ? '−∞' : values.dbfs.toFixed(1))+' dBFS';
    const canvas = el.labWave, ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0,0,canvas.width,canvas.height); ctx.beginPath(); ctx.strokeStyle = '#17644f'; ctx.lineWidth = 2;
      samples.forEach((sample,index) => { const x=index/(samples.length-1)*canvas.width,y=(1-Math.max(-1,Math.min(1,sample*8)))*canvas.height/2; if (!index) ctx.moveTo(x,y); else ctx.lineTo(x,y); }); ctx.stroke();
    }
    debug(); session.frame = requestAnimationFrame(() => meter(session));
  }
  function clock(session) {
    if (session.closed || current !== session) return;
    el.labTimer.textContent = ((performance.now()-session.started)/1000).toFixed(1)+'s';
    session.clock = setTimeout(() => clock(session),100);
  }
  async function attachMeter(session) {
    let timeout;
    try {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) throw new Error('Web Audio API không khả dụng');
      session.context = new Context();
      await Promise.race([session.context.resume(),new Promise((_,reject) => { timeout = setTimeout(() => reject(new Error('AudioContext vẫn suspended')),1500); })]);
      if (session.closed || current !== session) return;
      session.source = session.context.createMediaStreamSource(session.stream);
      session.analyser = session.context.createAnalyser(); session.analyser.fftSize = 2048;
      session.source.connect(session.analyser); // Meter only: never connect microphone to speakers.
      meter(session);
    } catch (error) {
      if (!session.closed && current === session) { info.meterError = error.message; debug(); status('Đang thu bằng MediaRecorder; meter không khả dụng. Sẽ đo PCM sau khi thu.'); }
    } finally { clearTimeout(timeout); }
  }
  async function analyze(blob, token, meterPeak) {
    try {
      const Context = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      if (!Context) throw new Error('Không có OfflineAudioContext');
      const decoded = await new Context(1,1,48000).decodeAudioData(await blob.arrayBuffer());
      if (token !== generation) return;
      const channels = Array.from({length:decoded.numberOfChannels},(_,index) => measure(decoded.getChannelData(index)));
      info.decoded = {sampleRate:decoded.sampleRate,channels:decoded.numberOfChannels,samplesPerChannel:decoded.length,durationMs:Math.round(decoded.duration*1000),channelLevels:channels};
      const peak = Math.max(...channels.map(channel => channel.peak));
      if (peak === 0) el.labResult.textContent = 'PCM giải mã hoàn toàn bằng 0: bản thu chứa im lặng, chưa có tín hiệu giọng nói. Kiểm tra mic đã chọn / nút mute / input level của thiết bị.';
      else if (Math.max(...channels.map(channel => channel.rms)) < .0001) el.labResult.textContent = 'PCM khác 0 nhưng mức tín hiệu rất thấp (RMS dưới −80 dBFS). Chưa xác nhận được giọng nói; kiểm tra đúng mic / mute / input level và nghe lại.';
      else if (meterPeak === 0) el.labResult.textContent = 'File có tín hiệu PCM nhưng meter chưa thấy tín hiệu. Hãy nghe lại để xác nhận đó là giọng nói; chưa thể kết luận mic đạt chỉ từ số đo.';
      else el.labResult.textContent = 'File có tín hiệu PCM. Nhấn Nghe lại và xác nhận có nghe rõ giọng của bạn; tín hiệu cũng có thể chỉ là tiếng ồn.';
    } catch (error) {
      if (token === generation) { info.decodeError = error.message; el.labResult.textContent = 'Trình duyệt chưa giải mã được PCM để đo. Bạn vẫn có thể nghe bản thu; chưa có kết luận về tín hiệu.'; }
    }
    if (token === generation) debug();
  }
  async function record() {
    if (busy || !el.labDevice.value) return;
    const token = ++generation; busy = true; clearPreview(); controls();
    info = {secureContext:window.isSecureContext,protocol:window.location.protocol,host:window.location.host};
    el.labResult.textContent = 'Chưa có kết luận. Đang thu đúng 5 giây…'; status('Đang mở microphone…');
    let session;
    try {
      if (!window.MediaRecorder) throw new Error('Trình duyệt không hỗ trợ MediaRecorder');
      const processed = el.labProcessing.checked;
      const audio = {deviceId:{exact:el.labDevice.value},echoCancellation:processed,noiseSuppression:processed,autoGainControl:processed};
      info.requested = audio;
      const stream = await navigator.mediaDevices.getUserMedia({audio,video:false});
      if (token !== generation) { stream.getTracks().forEach(track => track.stop()); return; }
      session = {stream,token,closed:false,started:performance.now(),meterPeak:0}; current = session;
      const track = stream.getAudioTracks()[0]; info.trackAtStart = trackInfo(track);
      if (!track.enabled || track.readyState !== 'live') throw new Error('Audio track không sẵn sàng');
      track.onended = () => void cancel('Microphone bị ngắt kết nối. Chọn lại thiết bị.');
      track.onmute = () => { info.trackMuted = true; status('Track đang muted. Kiểm tra nút mute / input level.'); debug(); };
      track.onunmute = () => { info.trackMuted = false; debug(); };
      const mime = ['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(type => MediaRecorder.isTypeSupported(type));
      const recorder = mime ? new MediaRecorder(stream,{mimeType:mime}) : new MediaRecorder(stream); session.recorder = recorder;
      info.sameRecorderStream = recorder.stream === stream;
      if (!info.sameRecorderStream) throw new Error('MediaRecorder không sử dụng đúng MediaStream');
      const chunks = [];
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => void cancel('MediaRecorder lỗi. Chưa có bản thu hợp lệ.');
      recorder.onstop = async () => {
        if (token !== generation || session.closed || current !== session) return;
        const blob = new Blob(chunks,{type:recorder.mimeType || chunks[0]?.type || 'audio/webm'});
        info.clip = {bytes:blob.size,mime:blob.type,elapsedMs:Math.round(performance.now()-session.started)};
        info.trackAtStop = trackInfo(track); info.recorderStateAtStop = recorder.state;
        await release(session);
        if (token !== generation) return;
        info.trackAfterRelease = trackInfo(track);
        if (!blob.size) { busy = false; controls(); status('Bản thu 0 byte, chưa có audio.'); return; }
        url = URL.createObjectURL(blob); el.labAudio.src = url;
        el.labAudio.muted = false; el.labAudio.defaultMuted = false; el.labAudio.volume = 1;
        el.labClip.textContent = (info.clip.elapsedMs/1000).toFixed(2)+' giây · '+(blob.size/1024).toFixed(1)+' KiB · '+blob.type;
        busy = false; controls();
        status('Đã thu xong và tắt mic. Bạn có thể nghe lại ngay; đang đo PCM trong trình duyệt…'); debug();
        await analyze(blob,token,session.meterPeak);
        if (token === generation) { controls(); status('Nhấn Nghe lại. Blob có dung lượng không đồng nghĩa có giọng nói.'); }
      };
      recorder.start(); info.recorderStateAtStart = recorder.state;
      session.timer = setTimeout(() => { if (!session.closed && recorder.state === 'recording') recorder.stop(); },5000);
      el.labActual.textContent = 'Đang thu: '+track.label; status('Hãy nói một câu bình thường trong 5 giây.'); debug();
      clock(session);
      void attachMeter(session); // A suspended meter must not block or alter the raw recording.
    } catch (error) {
      if (token === generation) { await release(session); busy = false; controls(); status('Không thu được: '+error.message); }
    }
  }
  el.labPermission.onclick = permission;
  el.labDevice.onchange = controls;
  el.labRecord.onclick = record;
  el.labStop.onclick = () => cancel();
  el.labPlay.onclick = async () => {
    if (!url || busy) return;
    el.labAudio.muted = false; el.labAudio.defaultMuted = false; el.labAudio.volume = 1; el.labAudio.playbackRate = 1;
    try { await el.labAudio.play(); info.playback = {muted:el.labAudio.muted,volume:el.labAudio.volume}; debug(); }
    catch (error) { status('Không phát được bản thu: '+error.message); }
  };
  function changed() { void devices().catch(() => status('Không cập nhật được danh sách mic.')); }
  navigator.mediaDevices?.addEventListener('devicechange',changed);
  window.addEventListener('pagehide',() => { void cancel(); clearPreview(); navigator.mediaDevices?.removeEventListener('devicechange',changed); });
  window.addEventListener('pageshow',() => navigator.mediaDevices?.addEventListener('devicechange',changed));
  document.addEventListener('visibilitychange',() => { if (document.hidden && current) void cancel('Đã tắt mic khi tab bị ẩn.'); });
  controls(); debug();
})();
