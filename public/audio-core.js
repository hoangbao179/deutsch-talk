'use strict';
(() => {

// Signal math and turn detection are independent of DOM/audio hardware for testing.
function signalMetrics(samples) {
  let sum = 0, peak = 0;
  for (const sample of samples) {
    sum += sample * sample;
    peak = Math.max(peak, Math.abs(sample));
  }
  const rms = samples.length ? Math.sqrt(sum / samples.length) : 0;
  return {rms, peak, dbfs: rms ? 20 * Math.log10(rms) : null};
}

class SpeechGate {
  constructor({thresholdDb = -42, silenceMs = 1800, minSpeechMs = 400, maxMs = 25000} = {}) {
    Object.assign(this, {thresholdDb, silenceMs, minSpeechMs, maxMs});
    this.reset();
  }
  reset() {
    this.started = false;
    this.elapsedMs = 0;
    this.voicedMs = 0;
    this.quietMs = 0;
  }
  update(rms, durationMs) {
    const above = rms >= Math.pow(10, this.thresholdDb / 20);
    if (!this.started) {
      if (!above) return 'listening';
      this.started = true;
      this.elapsedMs = this.voicedMs = durationMs;
      this.quietMs = 0;
      return 'start';
    }
    this.elapsedMs += durationMs;
    if (above) { this.voicedMs += durationMs; this.quietMs = 0; }
    else this.quietMs += durationMs;
    if (this.elapsedMs >= this.maxMs || this.quietMs >= this.silenceMs) {
      const result = this.voicedMs >= this.minSpeechMs ? 'end' : 'discard';
      this.reset();
      return result;
    }
    return 'recording';
  }
}

class PreRoll {
  constructor(sampleRate, ms = 400) {
    this.limit = Math.round(sampleRate * ms / 1000);
    this.samples = new Float32Array(this.limit);
    this.offset = this.length = 0;
  }
  push(samples) {
    for (const sample of samples) {
      this.samples[this.offset] = sample;
      this.offset = (this.offset + 1) % this.limit;
      this.length = Math.min(this.length + 1, this.limit);
    }
  }
  snapshot() {
    const result = new Float32Array(this.length);
    const start = (this.offset - this.length + this.limit) % this.limit;
    for (let i = 0; i < this.length; i++) result[i] = this.samples[(start + i) % this.limit];
    return result;
  }
}

function encodeWav(samples, sampleRate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const text = (offset, value) => { for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i)); };
  text(0, 'RIFF'); view.setUint32(4, buffer.byteLength - 8, true);
  text(8, 'WAVE'); text(12, 'fmt '); view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  text(36, 'data'); view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const value = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, Math.round(value * (value < 0 ? 32768 : 32767)), true);
  }
  return new Blob([buffer], {type: 'audio/wav'});
}

// The VAD clock counts samples from analyser attachment, not recorder.start().
// For a container, align the last analysed sample with the decoded end. This
// retains the leading audio recorded while Web Audio was starting up.
function trailingCut(s,length,rate){
  const g=s.gate;
  if(!s.autoEnded || !s.smart || !s.process || s.userSent || s.expired ||
     s.recordingError || s.discard || g?.detected==null || !Number.isFinite(g.lastVoice) ||
     !Number.isInteger(g.lastVoiceSample) || g.lastVoiceSample<=(s.unreliableThrough??0) ||
     !Number.isInteger(s.analyzedSamples) || !g.ready(s.ended))return length;
  const sourceRate=s.context?.sampleRate;
  if(!sourceRate || !Number.isFinite(s.ended))return length;
  const tail=s.analyzedSamples-g.lastVoiceSample;
  // A stalled analyser, lost frames or a truncated PCM buffer invalidates the mapping.
  if(tail<0 || Math.abs(tail*1000/sourceRate-(s.ended-g.lastVoice))>150)return length;
  if(s.handsFree && (length+s.pcmOrigin!==s.analyzedSamples || rate!==sourceRate))return length;
  const voiceEnd=s.handsFree?g.lastVoiceSample-s.pcmOrigin:length-Math.round(tail*rate/sourceRate);
  const cut=voiceEnd+Math.round(rate*.4);
  return voiceEnd>0 && cut<length?cut:length;
}

async function trimContainer(blob,s){
  const rate=16000;
  try{
    const ctx=new OfflineAudioContext(1,1,rate);
    const decoded=await ctx.decodeAudioData(await blob.arrayBuffer());
    if(decoded.sampleRate!==rate || decoded.numberOfChannels!==1 ||
       Math.abs(decoded.duration*1000-(s.ended-s.started))>150)return blob;
    const cut=trailingCut(s,decoded.length,rate);
    if(cut===decoded.length)return blob;
    const wav=encodeWav(decoded.getChannelData(0).subarray(0,cut),rate);
    s.trim={beforeMs:Math.round(decoded.duration*1000),beforeBytes:blob.size,afterMs:Math.round(cut*1000/rate)};
    return wav;
  }catch{return blob;}
}
globalThis.TalkAudio = {signalMetrics, SpeechGate, PreRoll, encodeWav,trailingCut,trimContainer};

})();
