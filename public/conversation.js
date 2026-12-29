'use strict';
(() => {
  const {levels} = globalThis.Lingua;
  const available = lang => levels.slice(0,lang==='en'?6:4);
  function resolve(input) {
    const {language='de',levelMode='fixed',level,currentLevel=level,
      minLevel=levelMode==='fixed'?currentLevel:undefined,
      maxLevel=levelMode==='fixed'?currentLevel:undefined} = input;
    const allowed=available(language);
    if (!['en','de'].includes(language) || !['auto','range','fixed'].includes(levelMode) ||
        (level!==undefined && currentLevel!==level) ||
        ![minLevel,currentLevel,maxLevel].every(l=>allowed.includes(l))) return null;
    const [a,b,c]=[minLevel,currentLevel,maxLevel].map(l=>allowed.indexOf(l));
    if (a>b || b>c || (levelMode==='fixed' && a!==c) ||
        (levelMode==='range' && c-a!==1) ||
        (levelMode==='auto' && (a!==0 || c!==allowed.length-1))) return null;
    return {levelMode,minLevel,maxLevel,currentLevel};
  }
  function adapt(config,evidence,text,signal) {
    if (config.levelMode==='fixed' || !['up','down','hold'].includes(signal) ||
        text.trim().split(/\s+/).length<5) return {level:config.currentLevel,evidence};
    const next=[...evidence,signal].slice(-3);
    if(next.length===3 && signal!=='hold' && next.every(v=>v===signal)){
      const i=levels.indexOf(config.currentLevel)+(signal==='up'?1:-1);
      if(i>=levels.indexOf(config.minLevel) && i<=levels.indexOf(config.maxLevel))
        return {level:levels[i],evidence:[]};
    }
    return {level:config.currentLevel,evidence:next};
  }

  // Frame counts at 20 ms. Allow two missed votes in a speech window.
  const profiles={
    auto:{mode:1,start:12,quiet:8,resume:12,verify:true},
    high:{mode:2,start:11,quiet:9,resume:10},
    balanced:{mode:2,start:12,quiet:8,resume:12},
    noise:{mode:3,start:14,quiet:8,resume:15}
  };
  const profileFor=name=>Object.hasOwn(profiles,name)?profiles[name]:profiles.balanced;

  // Keep both VAD modes fixed for the whole recording. Volume alone
  // never rules out speech, even below the estimated background level.
  class Ambient {
    constructor(){
      this.recent=[];
      this.impacts=[];
      this.background=[];
      this.steady=false;
    }
    accept(raw,strict,rms,canLearn){
      if(rms==null)return raw;
      this.strict=strict;
      this.recent.push(rms);
      if(this.recent.length>8)this.recent.shift();
      const low=Math.min(...this.recent),high=Math.max(...this.recent);
      // Hysteresis: a small fluctuation does not toggle the fan filter.
      if(this.recent.length===8 && high<=low*1.18)this.steady=true;
      else if(high>low*1.35)this.steady=false;
      if(canLearn && !raw && !strict){
        this.background.push(rms);
        if(this.background.length===15){
          const median=this.background.sort((a,b)=>a-b)[7];
          this.background.length=0;
          if(this.floor==null || median>this.floor*1.25 || median<this.floor*.8)this.floor=median;
        }
      }else this.background.length=0;
      // Repeated impacts with a flat background between them are not a
      // continuous utterance, even if VAD hangover bridges adjacent taps.
      this.impacts.push(rms);
      if(this.impacts.length>16)this.impacts.shift();
      if(!raw || rms===0)return false;
      if(this.impacts.length>=8){
        const min=Math.min(...this.impacts);
        if(min>0 && Math.max(...this.impacts)>min*12 &&
            this.impacts.filter(v=>v<min*1.3).length>=this.impacts.length*.625)return false;
      }
      if(!this.steady)return true;
      return strict && (this.floor==null || rms>this.floor*1.2);
    }
  }

  class Endpoint {
    constructor(delay,sensitivity){
      this.delay=delay;
      this.profile=profileFor(sensitivity);
      if(this.profile.verify)this.ambient=new Ambient();
      this.deadline=null;
      this.quietFrames=this.quietVotes=0;
      this.resets=this.rejected=0;
      this.reason=null;
      this.clearCandidate();
    }
    clearCandidate(){
      this.frames=this.votes=this.gap=0;
    }
    frame(raw,now,rms=null,strict=false){
      this.raw=raw;
      // libfvad hangover can mark even digital silence as speech. No positive
      // amplitude threshold: preserve soft voices on low-gain devices.
      const canLearn=!this.frames && (this.detected==null || this.deadline!=null);
      let voice=this.ambient?this.ambient.accept(raw,strict,rms,canLearn):raw && rms!==0;
      if(this.ambient){
        this.floor=this.ambient.floor;
        // Relative to confirmed speech on this mic. Never gate a quieter
        // ending or assume a level for a new speaker's first utterance.
        const ref=this.level || this.reference;
        if(voice && rms!=null && ref && (this.detected==null || this.deadline!=null)){
          const ratio=strict ? .12 : .18;
          if(rms<ref*ratio){voice=false;this.distant=(this.distant||0)+1;}
        }
        if(voice && rms>0 && this.detected!=null && this.deadline==null){
          this.level=this.level==null?rms:this.level+(rms-this.level)*(rms>this.level ? .09 : .018);
        }
      }
      this.rms=rms;
      const {quiet,start,resume}=this.profile;
      if(this.detected!=null && this.deadline==null){
        // A single stray vote must not prevent silence from starting.
        if(voice && (!this.quietFrames || this.quietVotes)){
          this.quietFrames=this.quietVotes=0;
          this.lastVoice=now;this.lastVoiceSample=this.sampleEnd;
          return;
        }
        if(!this.quietFrames)this.quietAt=now;
        if(voice)this.quietVotes++;
        if(++this.quietFrames<quiet)return;
        this.deadline=this.quietAt+this.delay;
        if(!voice)return;
      }

      // Manual profiles keep their original diagnostic-only floor.
      if(!this.ambient && !voice && !this.frames && rms!=null)this.floor=this.floor==null?rms:this.floor+.04*(rms-this.floor);
      const resuming=this.deadline!=null;
      if(resuming && this.ready(now))return;
      if(!voice && !this.frames)return;
      const required=resuming?resume:start;
      this.frames++;
      if(voice){this.votes++;this.gap=0;}
      else this.gap++;
      if(this.gap>=3 || this.frames-this.votes>2){
        this.rejected++;
        this.clearCandidate();
        return;
      }
      if(this.frames<required || !voice)return;
      if(resuming){
        this.resets++;
        this.reason='confirmed resume: '+this.votes+'/'+this.frames+' voiced frames';
      }else{
        this.detected=now;
        if(this.ambient && rms>0)this.level=rms;
      }
      this.lastVoice=now;this.lastVoiceSample=this.sampleEnd;
      this.deadline=null;
      this.quietFrames=this.quietVotes=0;
      this.clearCandidate();
    }
    remaining(now){return this.deadline==null?null:Math.max(0,this.deadline-now);}
    ready(now){
      // Only a candidate already in progress may cross the original deadline.
      return this.remaining(now)===0 && (!this.frames || now>=this.deadline+this.profile.resume*20);
    }
    debug(now){
      return {mode:this.profile.mode,raw:this.raw,auto:!!this.ambient,
        steadyThreshold:this.ambient && this.floor!=null?this.floor*1.2:undefined,
        voiceReference:this.level||this.reference,weakFrames:this.distant||0,strictVoice:this.ambient?.strict,steadyBackground:this.ambient?.steady,confirmed:this.detected!=null && this.deadline==null,
        rms:this.rms,noiseFloor:this.floor??null,candidateMs:this.frames*20,
        silenceMs:this.quietFrames?Math.round(now-this.quietAt):0,
        resets:this.resets,rejected:this.rejected,lastResetReason:this.reason};
    }
  }

  // One WASM instance per recording. Reuse the same PCM memory across frames.
  function detector(module,rate,onFrame,mode=2,verify=false) {
    if(![8000,16000,32000,48000].includes(rate))throw Error('Unsupported VAD sample rate');
    const lib=new WebAssembly.Instance(module).exports;
    const handle=lib.fvad_new(), ptr=lib.malloc(rate/25);
    if(!handle || !ptr || lib.fvad_set_mode(handle,mode)<0 || lib.fvad_set_sample_rate(handle,rate)<0)
      throw Error('VAD initialization failed');
    const verifier=verify?lib.fvad_new():0;
    if(verify && (!verifier || lib.fvad_set_mode(verifier,3)<0 || lib.fvad_set_sample_rate(verifier,rate)<0))
      throw Error('VAD verifier initialization failed');
    const pcm=new Int16Array(lib.memory.buffer,ptr,rate/50);
    let pos=0,energy=0;
    return samples=>{
      for(const sample of samples){
        energy+=sample*sample;
        pcm[pos++]=Math.max(-32768,Math.min(32767,sample*32768));
        if(pos===pcm.length){
          pos=0;
          const strict=verify?lib.fvad_process(verifier,ptr,pcm.length):0;
          // Boost only the sensitive detector's scratch buffer, after the
          // verifier. The original recording and RMS remain unchanged.
          if(verify){
            for(let i=0;i<pcm.length;i++)pcm[i]=Math.max(-32768,Math.min(32767,pcm[i]*4));
          }
          const flag=lib.fvad_process(handle,ptr,pcm.length);
          if(flag<0 || strict<0)throw Error('VAD frame failed');
          onFrame(flag===1,Math.sqrt(energy/pcm.length),strict===1);
          energy=0;
        }
      }
    };
  }
  globalThis.Practice={resolve,available,adapt,Endpoint,detector,profileFor,historyLimit:30,maxBytes:6*1024*1024};
})();
