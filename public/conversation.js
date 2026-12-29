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

  // Each call corresponds to one 20 ms PCM frame. The UI reads the same deadline.
  class Endpoint {
    constructor(delay) {
      this.delay=delay;
      this.run=0;
      this.gap=0;
      this.deadline=null;
    }
    frame(voice,now){
      if(voice){
        this.gap=0;
        this.lastVoice=now;
        if(++this.run>=12 && this.detected==null)this.detected=now;
        if(this.detected!=null)this.deadline=null;
      } else {
        if(++this.gap>=3)this.run=0;
        if(this.detected!=null && this.deadline==null)this.deadline=now+this.delay;
      }
    }
    remaining(now){return this.deadline==null?null:Math.max(0,this.deadline-now);}
  }

  // One WASM instance per recording. Reuse the same PCM memory across frames.
  function detector(module,rate,onFrame) {
    if(![8000,16000,32000,48000].includes(rate))throw Error('Unsupported VAD sample rate');
    const lib=new WebAssembly.Instance(module).exports;
    const handle=lib.fvad_new(), ptr=lib.malloc(rate/25);
    if(!handle || !ptr || lib.fvad_set_mode(handle,2)<0 || lib.fvad_set_sample_rate(handle,rate)<0)
      throw Error('VAD initialization failed');
    const pcm=new Int16Array(lib.memory.buffer,ptr,rate/50);
    let pos=0;
    return samples=>{
      for(const sample of samples){
        pcm[pos++]=Math.max(-32768,Math.min(32767,sample*32768));
        if(pos===pcm.length){
          pos=0;
          const flag=lib.fvad_process(handle,ptr,pcm.length);
          if(flag<0)throw Error('VAD frame failed');
          onFrame(flag===1);
        }
      }
    };
  }
  globalThis.Practice={resolve,available,adapt,Endpoint,detector,maxBytes:6*1024*1024};
})();
