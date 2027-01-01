'use strict';
const {available,resolve:levelPlan,adapt,Endpoint,detector,maxBytes}=globalThis.Practice;
const extraIds = ('coach coachItems coachPanel dismissCoach ideas words switchTopic learning precise difficulty easier harder newChat starters testMic recordInfo elapsed remaining countdown waiting silence discard redo hands pause resume endHands modeChoice sessionControls voiceMode delay sensitivity duration waitSeconds lastMiss missAudio review setupAgain audioHome audioOptions sample sampleAudio signal sampleStatus wizard languages bands soundStep stepTitle stepNumber back skip next').split(' ');
let plan, evidence=[], currentGreeting, sessionId=0, serial=0, draft=null;
const completed=[], userTurns=[];
let hands='off', vadModule, sampleURL, step=0;
const counts={cancelled:0,missed:0};
const ranges=[
  ['Mới bắt đầu','Làm quen với giao tiếp cơ bản.'],
  ['Cơ bản','Trao đổi các chủ đề quen thuộc.'],
  ['Trung cấp','Trình bày ý kiến và giao tiếp độc lập.'],
  ['Nâng cao','Thảo luận sâu và mở rộng vốn từ.'],
  ['Thành thạo','Giao tiếp tự nhiên, phản biện và diễn đạt tinh tế.']
];
function choiceButton(parent,label,action,description) {
  const button=document.createElement('button');
  button.textContent=label;
  button.type='button';
  if(description){
    const small=document.createElement('small');
    small.textContent=description;
    button.append(small);
  }
  button.onclick=action;
  parent.append(button);
  return button;
}
function bands(lang){
  const allowed=available(lang);
  return allowed.slice(1).map((max,i)=>[allowed[i]+'–'+max,...ranges[i]]);
}
function buildPlan(language,selection,level){
  const allowed=available(language);
  if(selection==='auto')return {levelMode:'auto',minLevel:'A1',maxLevel:allowed.at(-1),currentLevel:'A1'};
  if(bands(language).some(([value])=>value===selection)){
    const [minLevel,maxLevel]=selection.split('–');
    return {levelMode:'range',minLevel,maxLevel,currentLevel:minLevel};
  }
  const fixed=allowed.includes(level)?level:allowed.at(-1);
  return {levelMode:'fixed',minLevel:fixed,maxLevel:fixed,currentLevel:fixed};
}
function updateDifficulty(){
  const label=plan.levelMode==='fixed'?plan.currentLevel:plan.levelMode==='auto'?'Tự động':prefs.selection;
  el.badge.textContent=languages[prefs.language]+' · '+label;
  el.difficulty.textContent='Độ khó hiện tại · '+plan.currentLevel;
  el.learning.value=prefs.selection;
  if(prefs.selection==='fixed'){
    const option=[...el.learning.options].find(o=>o.value==='fixed');
    if(option)option.text='Cố định · '+plan.currentLevel;
  }
  el.level.value=plan.currentLevel;
}
function moveDifficulty(delta){
  const next=levels[levels.indexOf(plan.currentLevel)+delta];
  const trial=plan.levelMode==='fixed'?buildPlan(prefs.language,'fixed',next):{...plan,currentLevel:next};
  if(!available(prefs.language).includes(next)||!levelPlan({...trial,language:prefs.language})){
    status('Đã đến giới hạn. Bạn có thể chọn khoảng khác trong thanh bên.');
    return;
  }
  plan=trial; evidence=[]; updateDifficulty(); status('Độ khó hiện tại · '+next);
}
function showLearning(){
  plan=buildPlan(prefs.language,prefs.selection,prefs.level);
  evidence=[]; sessionId++;
  el.learning.replaceChildren(new Option('Tự động','auto'));
  for(const [id,name] of bands(prefs.language))el.learning.add(new Option(id+' · '+name,id));
  el.learning.add(new Option('Cố định · '+prefs.level,'fixed'));
  el.level.replaceChildren();
  for(const level of available(prefs.language))el.level.add(new Option(level,level));
  updateDifficulty();
}
function choose(language,selection,level){
  const config=buildPlan(language,selection,level);
  prefs.selection=config.levelMode==='fixed'?'fixed':selection;
  prefs.language=language; prefs.level=config.currentLevel;
  el.language.value=language;
  if(!scenarios.find(s=>s.id===prefs.scenario)[language])prefs.scenario='free-talk';
  begin(); refreshVoices();
}
let coachRequest, topicPrompt, topicIndex=0;
const conversationTopics=[
  ['You have a free train ticket. Where would you go, and who would you take?', 'Du hast eine kostenlose Fahrkarte. Wohin fährst du und wen nimmst du mit?'],
  ['We have ten minutes to cook dinner. What can we make?', 'Wir haben zehn Minuten zum Kochen. Was machen wir zum Abendessen?'],
  ['Imagine a weekend without your phone. What would you do first?', 'Ein Wochenende ohne Handy! Was machst du zuerst?'],
  ['You can learn one skill overnight. What would you choose?', 'Du kannst über Nacht etwas Neues lernen. Was wäre das?'],
  ['I want to visit your town. Where should we meet?', 'Ich möchte deine Stadt besuchen. Wo treffen wir uns?'],
  ['We could go camping or stay in a hotel. Which sounds better?', 'Zelten oder im Hotel schlafen? Was gefällt dir besser?'],
  ['You have a new café. What is its name and what do you sell?', 'Du hast ein neues Café. Wie heißt es und was verkaufst du?'],
  ['It is raining and our trip is cancelled. What is our plan B?', 'Es regnet und unsere Reise fällt aus. Was machen wir jetzt?']
];
function closeCoach(){
  coachRequest?.abort();coachRequest=null;el.coachPanel.hidden=true;
}
function showCoach(label,lines){
  el.coachItems.replaceChildren(part('strong','',label),...lines.map(line=>part('p','',line)));
  el.coachPanel.hidden=false;scrollEnd();
}
async function coach(kind){
  closeCoach();
  if(kind==='topic'){
    topicPrompt=conversationTopics[topicIndex++%conversationTopics.length][prefs.language==='en'?0:1];
    showCoach('Chủ đề mới · Hãy nói câu trả lời của bạn',[topicPrompt]);
    return;
  }
  const controller=coachRequest=new AbortController();
  showCoach('Đang tìm gợi ý…',[]);
  const timer=setTimeout(()=>controller.abort(),30000);
  try{
    const practice=snapshot();
    const text=topicPrompt || history.at(-1)?.ai || currentGreeting.text;
    const response=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json','X-Demo-Request':'1'},
      signal:controller.signal,body:JSON.stringify({...practice,history:history.slice(-3),text,assist:kind})});
    const data=await response.json();
    if(coachRequest!==controller)return;
    if(!response.ok || !Array.isArray(data.items))throw Error();
    if(typeof recordCoachNotes==='function')recordCoachNotes(kind,data.items);
    showCoach(kind==='ideas'?'Thử nói theo một trong các cách sau':'Cụm từ bạn có thể dùng',topicPrompt?[topicPrompt,...data.items]:data.items);
  }catch{
    if(coachRequest===controller)showCoach('Chưa lấy được gợi ý. Hãy thử lại.',[]);
  }finally{
    clearTimeout(timer);if(coachRequest===controller)coachRequest=null;
  }
}
function topics(){
  closeCoach();topicPrompt=undefined;
  el.ideas.onclick=()=>coach('ideas');el.words.onclick=()=>coach('words');
  el.switchTopic.onclick=()=>coach('topic');
  el.dismissCoach.onclick=()=>{closeCoach();topicPrompt=undefined;};
  el.starters.replaceChildren();
  const options=prefs.language==='en'?['My day','Travel','Hobbies']:['Mein Tag','Reisen','Hobbys'];
  for(const text of options)choiceButton(el.starters,text,()=>{
    el.textComposer.hidden=false;
    el.textToggle.setAttribute('aria-expanded','true');
    el.transcript.value=(prefs.language==='en'?'Let’s talk about ':'Sprechen wir über ')+text+'.';
    el.transcript.focus();
  });
}
function clearSample(){
  if(sampleURL){
    el.sampleAudio.pause(); el.sampleAudio.removeAttribute('src'); el.sampleAudio.load();
    URL.revokeObjectURL(sampleURL); sampleURL=null;
  }
  el.sampleAudio.hidden=true; el.signal.value=0;
}
function showSample(blob){
  clearSample();
  if(blob.size){
    sampleURL=URL.createObjectURL(blob);
    el.sampleAudio.src=sampleURL; el.sampleAudio.hidden=false;
  }
  el.sampleStatus.textContent=blob.size?'Đã tắt mic. Nhấn phát để nghe thử.':'Chưa thu được âm thanh.';
}
let setupLanguage,setupSelection;
function wizardStep(value){
  step=value;
  el.stepNumber.textContent='Bước '+step+' / 3';
  el.stepTitle.textContent=['Bạn muốn luyện ngôn ngữ nào?','Bạn đang ở trình độ nào?','Kiểm tra âm thanh'][step-1];
  el.back.hidden=step===1;
  el.skip.hidden=step!==3;
  el.next.textContent=step===3?'Bắt đầu trò chuyện':'Tiếp theo';
  el.languages.replaceChildren(); el.bands.replaceChildren();
  if(step===1){
    for(const lang of ['en','de']){
      const button=choiceButton(el.languages,languages[lang],()=>{
        if(lang!==setupLanguage)setupSelection='auto';
        setupLanguage=lang; wizardStep(1);
      },lang==='en'?'Tiếng Anh':'Tiếng Đức');
      button.setAttribute('aria-pressed',String(setupLanguage===lang));
    }
  }
  if(step===2){
    const options=[['auto','Tôi chưa biết trình độ của mình','Đề xuất · AI bắt đầu bằng câu hỏi đơn giản và tự điều chỉnh.'],...bands(setupLanguage)];
    for(const [id,name,description] of options){
      const button=choiceButton(el.bands,(id==='auto'?'Tự động':id)+' · '+name,()=>{
        setupSelection=id;wizardStep(2);
      },description);
      button.setAttribute('aria-pressed',String(setupSelection===id));
    }
    if(setupSelection==='fixed'){
      const note=document.createElement('small');
      note.textContent='Giữ trình độ hiện tại '+prefs.level+' nếu bạn không chọn lại.';
      el.bands.append(note);
    }
  }
  if(step===3){
    if(setupLanguage!==prefs.language || setupSelection!==prefs.selection)choose(setupLanguage,setupSelection,prefs.level);
    el.audioOptions.querySelector?.("details")?.setAttribute("open","");
    el.soundStep.append(el.audioOptions);
    el.sampleStatus.textContent='Chỉ nghe thử trên máy. Bạn cũng có thể nhập text.';
  }else el.audioHome.append(el.audioOptions);
  el.wizard.scrollTop=0;
}
function openSetup(start=1){
  if(capture||opening||working()||draft)return;
  stopSpeech();pauseAudio();settings(false);drawer(false);
  setupLanguage=prefs.language; setupSelection=prefs.selection;
  el.wizard.showModal();wizardStep(start);
}
async function exitSample(){
  if(capture?.test)capture.discard=true;
  await stopConversation('');
  clearSample();
}
async function closeSetup(textOnly){
  await exitSample();
  prefs.onboardingCompleted=true;save();
  el.audioOptions.querySelector?.("details")?.removeAttribute("open");
  el.audioHome.append(el.audioOptions);el.wizard.close();step=0;
  if(textOnly){
    el.textComposer.hidden=false;controls();el.textToggle.setAttribute('aria-expanded','true');el.transcript.focus();
  }
}
function initExperience(){
  el.easier.onclick=()=>moveDifficulty(-1);
  el.harder.onclick=()=>moveDifficulty(1);
  el.learning.onchange=()=>{
    choose(prefs.language,el.learning.value,plan.currentLevel);save();
    el.precise.open=prefs.selection==='fixed';
  };
  el.language.onchange=()=>{choose(el.language.value,prefs.selection,prefs.level);save();};
  el.level.onchange=()=>{choose(prefs.language,'fixed',el.level.value);save();};
  el.newChat.onclick=()=>{if(window.confirm('Xóa hội thoại và các bản thu để bắt đầu lại?'))void reset();};
  el.setupAgain.onclick=()=>openSetup();
  el.testMic.onclick=()=>openSetup(3);
  el.next.onclick=()=>step===3?closeSetup(false):wizardStep(step+1);
  el.back.onclick=async()=>{await exitSample();wizardStep(step-1);};
  el.skip.onclick=()=>closeSetup(true);
  el.wizard.oncancel=e=>{e.preventDefault();void closeSetup(false);};
  el.mic.onchange=()=>{prefs.mic=el.mic.value;save();};
  el.sample.onclick=()=>{
    if(capture?.test)return finishCapture();
    clearSample(); el.sampleStatus.textContent='Đang mở mic…';return startRecording(true);
  };
  el.sampleAudio.onplay=()=>{
    if(capture || hands==='active'){el.sampleAudio.pause();return;}
    stopSpeech();pauseAudio();el.missAudio.pause();
    if(state==='SPEAKING')setState('IDLE','');
  };
  el.waitSeconds.value=String(prefs.waitSeconds);
  el.waitSeconds.onchange=()=>{
    const value=Number(el.waitSeconds.value);
    if([30,60,120].includes(value)){prefs.waitSeconds=value;save();}
  };
  el.missAudio.onplay=()=>{
    if(hands==='active' || capture || state==='SPEAKING'){el.missAudio.pause();return;}
    stopListening();pauseAudio();el.sampleAudio.pause();
  };
  el.duration.value=String(prefs.duration);
  el.review.checked=prefs.review;
  el.delay.value=String(prefs.voiceMode==='manual'?0:prefs.delay);
  el.duration.onchange=()=>{prefs.duration=Number(el.duration.value);save();};
  el.review.onchange=()=>{prefs.review=el.review.checked;save();};
  el.sensitivity.value=prefs.sensitivity;
  el.sensitivity.onchange=()=>{
    if(['auto','high','balanced','noise'].includes(el.sensitivity.value)){
      prefs.sensitivity=el.sensitivity.value;save();
    }
  };
  el.delay.onchange=()=>{
    const value=Number(el.delay.value);
    prefs.delay=delays.includes(value)?value:defaultDelay;
    prefs.voiceMode=prefs.delay?'smart':'manual';save();controls();
  };
  el.voiceMode.onchange=()=>{
    const mode=el.voiceMode.value;
    if(mode==='manual')prefs.delay=0;
    if(mode==='hands'){settings(false);return startHands();}
    prefs.voiceMode=mode;
    if(mode==='smart' && !prefs.delay)prefs.delay=defaultDelay;
    el.delay.value=String(prefs.voiceMode==='manual'?0:prefs.delay);save();controls();
  };
  el.modeChoice.onclick=()=>{settings(true);el.voiceMode.focus();};
  el.hands.onclick=startHands;
  el.pause.onclick=()=>stopConversation('Đã tạm dừng. Nhấn Tiếp tục để bật mic.');
  el.resume.onclick=()=>{hands='active';return startRecording();};
  el.endHands.onclick=()=>{hands='off';return stopConversation('Đã kết thúc rảnh tay.');};
  el.discard.onclick=()=>discardCapture(false);
  el.redo.onclick=()=>discardCapture(true);
  if(!prefs.onboardingCompleted && el.wizard.showModal)openSetup();
  if(prefs.mic)void listMics().catch(()=>{});
  if(window.WebAssembly?.compileStreaming && window.AudioContext){
    WebAssembly.compileStreaming(fetch('/libfvad-2.0.7.wasm')).then(module=>{
      vadModule=module; controls();
    }).catch(()=>{diagnostics.vad='Không hỗ trợ. Dùng chế độ thủ công.';controls();});
  }
}
function smart(){return !!vadModule && (hands==='active'||(prefs.voiceMode==='smart' && prefs.delay>0));}
function experienceControls(locked){
  const busy=locked || state==='SPEAKING' || !!draft;
  el.coach.hidden=prefs.scenario==='teacher-mode' || !!draft || !!capture || opening || hands==='active';
  el.switchTopic.hidden=prefs.scenario!=='free-talk';
  for(const button of [el.ideas,el.words,el.switchTopic])button.disabled=busy;
  for(const key of ['learning','easier','harder','setupAgain','testMic','voiceMode','delay','sensitivity','waitSeconds','duration','review','sample','newChat'])
    el[key].disabled=busy || hands!=='off';
  if(capture?.test)el.sample.disabled=finalizing;
  el.stop.setAttribute('aria-label',state==='SPEAKING'?'Dừng AI đang nói':'Dừng xử lý, giữ bản thu');
  el.stop.title=state==='SPEAKING'?'Dừng AI đang nói':'Dừng xử lý, giữ bản thu';
  el.sample.textContent=capture?.test?'Dừng thu thử':'Thu thử 5 giây';
  const thinking=capture?.handsFree && !capture.pcm;
  el.recordInfo.hidden=!capture || !!capture.test || thinking;
  el.discard.hidden=el.redo.hidden=!capture || !!capture.test;
  el.discard.disabled=el.redo.disabled=finalizing;
  el.textToggle.hidden=!!capture || hands!=='off' || !!draft;
  el.stop.hidden=!!capture || (!locked && state!=='SPEAKING');
  el.soundToggle.hidden=!!capture || !el.stop.hidden || hands!=='off';
  el.talk.hidden=!!draft || hands==='paused';
  el.micHint.hidden=el.talk.hidden;
  el.soundToggle.hidden ||= el.talk.hidden;
  if(capture && !capture.test){
    el.textComposer.hidden=true;
    el.textToggle.setAttribute('aria-expanded','false');
  }
  if(capture){
    el.talk.setAttribute('aria-label',capture.review?'Kết thúc và xem lại':'Kết thúc và gửi');
    el.talk.setAttribute('data-label',capture.review?'Xong':'Gửi');
  }
  if(thinking){
    el.redo.hidden=el.discard.hidden=true;
    el.talk.className='talk-button listening';
    el.talk.setAttribute('aria-label','Tạm dừng');
    el.talk.setAttribute('data-label','');
    el.micHint.textContent='';
  }
  if(hands==='active' && state==='SPEAKING'){
    el.talk.setAttribute('aria-label','Ngắt lời và bắt đầu nói');
    el.micHint.textContent='Nhấn mic để ngắt lời và nói';
  }
  el.sessionControls.hidden=(!!draft && hands==='off') || (hands==='off' && (busy || !el.textComposer.hidden));
  el.modeChoice.hidden=hands!=='off';
  el.modeChoice.textContent=smart()?'Smart Voice':'Thủ công';
  el.voiceMode.value=hands!=='off'?'hands':smart()?'smart':'manual';
  el.delay.disabled=busy || hands!=='off' || !vadModule;
  if(!vadModule)el.delay.value='0';
  else el.delay.value=String(hands!=='off'?(prefs.delay||defaultDelay):smart()?prefs.delay:0);
  el.hands.hidden=!vadModule||hands!=='off';
  for(const option of el.voiceMode.options)option.disabled=option.value!=='manual'&&!vadModule;
  for(const topic of el.starters.children)topic.disabled=busy || hands!=='off';
  el.pause.hidden=hands!=='active'||!!draft;
  el.resume.hidden=hands!=='paused'||!!draft;
  el.endHands.hidden=hands==='off';
  if(draft||hands!=='off'){
    for(const id of ['language','level','send','transcript','mic','permission','micProcessing','previewVoice'])el[id].disabled=true;
    for(const button of el.scenarios.children)button.disabled=true;
    for(const turn of turns)turn.retry.disabled=true;
    for(const r of [...replies,greeting])r.replay.disabled=true;
  }
  if(!capture)el.countdown.hidden=true;
  if(step===3 && (state==='ERROR'||opening))el.sampleStatus.textContent=el.status.textContent;
}
function pauseHands(){
  cancelRecovery();
  if(hands==='active')hands='paused';
}
async function startHands(){
  if(!vadModule || document.hidden || draft || state==='SPEAKING' || working() || capture || opening || hands!=='off')return;
  hands='active';el.textComposer.hidden=true;
  const op=++operation;
  const ok=await playAI(currentGreeting,op);
  await listenAfter(ok,op);
}
async function listenAfter(ok,op){
  if(op!==operation || hands!=='active')return;
  if(!ok || document.hidden){pauseHands();setState('PAUSED','Đã tạm dừng. Kiểm tra giọng đọc rồi tiếp tục.');return;}
  await startRecording(false,null,performance.now()+360);
}
async function discardCapture(restart){
  const s=capture;
  if(!s || s.finishing)return;
  s.discard=true;
  const op=++operation;
  if(!restart)pauseHands();
  await finishCapture(s,false);
  if(op===operation && restart && !document.hidden)await startRecording();
}
function timeLabel(seconds){
  return String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
}
const waitExpired='Đã tạm dừng. Tiếp tục khi bạn sẵn sàng.';
let recoveryTimer,missURL;
function cancelRecovery(){
  clearTimeout(recoveryTimer);
  recoveryTimer=null;
}
function clearMiss(){
  if(!missURL)return;
  el.missAudio.pause();el.missAudio.removeAttribute('src');el.missAudio.load();
  URL.revokeObjectURL(missURL);missURL=null;el.lastMiss.hidden=true;
}
function recoverSpeech(turn,error,op){
  const wait=turn.wait;
  if(!wait || hands!=='active' || document.hidden || turn.text || error.status!==422 ||
    !['SILENT_AUDIO','EMPTY_TRANSCRIPT','NO_SPEECH_AFTER_VAD'].includes(error.code))return false;
  if(error.code!=='SILENT_AUDIO' && error.diagnostics?.rms!==0){
    clearMiss();
    missURL=URL.createObjectURL(turn.blob);
    el.missAudio.src=missURL;el.lastMiss.hidden=false;
  }
  disposeTurn(turn);counts.missed++;report();
  const now=performance.now();
  wait.error={status:error.status,code:error.code,diagnostics:error.diagnostics};
  if(++wait.failures>=3 || now>=wait.until){
    pauseHands();setState('PAUSED',wait.failures>=3?'Đã tạm dừng. Hãy kiểm tra microphone rồi nhấn Tiếp tục.':waitExpired);
    return true;
  }
  wait.noticeUntil=now+2400;
  setState('WAITING_FOR_SPEECH','Chưa nghe rõ, bạn có thể nói tiếp.');
  recoveryTimer=setTimeout(()=>{
    recoveryTimer=null;
    if(op!==operation || hands!=='active' || document.hidden)return;
    if(performance.now()>=wait.until){pauseHands();setState('PAUSED',waitExpired);return;}
    void startRecording(false,wait);
  },Math.min(400,wait.until-now));
  return true;
}
function armLimit(s){
  s.timer=setTimeout(()=>{
    if(!s.closed && !s.finishing){s.expired=true;void finishCapture(s);}
  },s.limit);
}
function armWait(s,previous){
  const since=s.started;
  s.wait=previous || {since,until:since+prefs.waitSeconds*1000,failures:0};
  // Allow 400 ms before the 200–300 ms onset confirmation window.
  s.pre=new TalkAudio.PreRoll(16000,400+globalThis.Practice.profileFor(prefs.sensitivity).start*20);
  s.timer=setTimeout(()=>{
    if(s.closed || s.finishing || s.pcm)return;
    s.discard=true;s.notice=waitExpired;pauseHands();void finishCapture(s,false);
  },Math.max(0,s.wait.until-since));
}
function appendSpeech(s,samples){
  const chunk=samples.subarray(0,s.pcm.length-s.used);
  s.pcm.set(chunk,s.used);s.used+=chunk.length;
}
function beginSpeaking(s){
  clearTimeout(s.timer);
  s.started=performance.now();
  s.pcm=new Float32Array(16000*(s.limit/1000+.8));
  s.used=0;appendSpeech(s,s.pre.snapshot());s.pre=null;
  // The snapshot includes the entire analyser batch, even the partial VAD frame.
  s.pcmOrigin=s.analyzedSamples-s.used;
  armLimit(s);
  setState('RECORDING','Đang nghe bạn nói…');
}
function drawClock(s,now){
  if(s.handsFree && !s.pcm){
    if(s.finishing)return;
    if(el.debug.checked && s.gate)diagnostics.vad=s.gate.debug(now);
    if(s.gate?.detected==null){
      const waited=now-s.wait.since;
      const hint=now<s.wait.noticeUntil?'Chưa nghe rõ, bạn có thể nói tiếp.':
        waited<5000?'Đến lượt bạn':waited<20000?'Bạn cứ từ từ suy nghĩ nhé':'Tôi vẫn đang lắng nghe...';
      if(el.status.textContent!==hint)status(hint);
      return;
    }
    beginSpeaking(s);
  }
  const elapsed=now-s.started;
  const left=Math.max(0,s.limit-elapsed);
  if(typeof s.test==='function')return;
  if(s.test){
    el.sampleStatus.textContent='Đang thu thử · '+Math.ceil(left/1000)+' giây';
    return;
  }
  el.elapsed.textContent=timeLabel(Math.floor(elapsed/1000))+' / '+timeLabel(s.limit/1000)+
    (left<=5000?' · Sắp hết giờ':left<=10000?' · Còn '+Math.ceil(left/1000)+' giây':'');
  el.remaining.value=left/s.limit;
  el.remaining.setAttribute('data-tone',left<=5000?'end':left<=10000?'soon':'normal');
  const gate=s.gate;
  if(!gate || s.finishing)return;
  if(el.debug.checked)diagnostics.vad=gate.debug(now);
  const ms=gate.remaining(now);
  el.countdown.hidden=ms==null;
  if(ms!=null){
    el.silence.value=ms/gate.delay;
    el.waiting.textContent='Đang chờ bạn nói tiếp · '+(ms/1000).toFixed(1)+'s';
    if(gate.ready(now)){
      s.autoEnded=true;
      void finishCapture(s);
    }
  }
  if(!s.handsFree && gate.detected==null && elapsed>=15000){
    s.discard=true; s.notice='Chưa nghe thấy giọng nói. Nhấn mic hoặc Tiếp tục khi sẵn sàng.';
    pauseHands();void finishCapture(s,false);
  }
}
function fallback(s){
  if(s!==capture || s.finishing || !s.smart)return;
  if(s.handsFree){
    s.recordingError='Không thể nhận giọng rảnh tay. Hãy kiểm tra microphone.';
    void finishCapture(s,false);return;
  }
  s.smart=false; s.analyze=null; s.pushPcm=null; s.useWorklet=false; s.gate=null; vadModule=null;
  if(s.worklet){
    try{s.worklet.port.postMessage('stop');}catch{}
    s.worklet.port.onmessage=null; s.worklet.port.close?.(); s.worklet.disconnect(); s.worklet=null;
  }
  el.countdown.hidden=true;
  if(hands==='active'){hands='off';}
  setState('RECORDING','Không thể tự nhận giọng. Nhấn mic để kết thúc.');
}
function feedVoice(s,gate,voice,now,rms,strict){
  // Buffer immediately after playback. Echo alone cannot confirm an onset
  // unless speech continues beyond the guard.
  if(now<s.guardUntil && s.handsFree){
    if(!voice || rms===0)gate.clearCandidate();
    else if(gate.frames<gate.profile.start-1)gate.frame(voice,now,rms,strict);
    return;
  }
  if(s.guardUntil && now>=s.guardUntil){
    if(!voice || rms===0)gate.clearCandidate();
    s.guardUntil=0;
  }
  gate.frame(voice,now,rms,strict);
}
function attachDetector(s){
  const ctx=s.context;
  if(s.closed || s!==capture || s.finishing)return;
  if(s.handsFree && ctx.sampleRate!==16000)throw Error('Expected 16 kHz PCM');
  const gate=new Endpoint(prefs.delay||defaultDelay,prefs.sensitivity);
  gate.device=s.trackAtStart.settings.deviceId || el.mic.value || 'default';
  if(gate.ambient && nearVoice?.device===gate.device && performance.now()-nearVoice.at<90000)
    gate.reference=nearVoice.level;
  s.analyzedSamples=0;
  gate.sampleEnd=0;
  const consume=detector(vadModule,ctx.sampleRate,(voice,rms,strict)=>{
    // Several 20 ms frames may share one performance.now() timestamp.
    gate.sampleEnd+=ctx.sampleRate/50;
    const now=performance.now();
    feedVoice(s,gate,voice,now,rms,strict);
    if(gate.detected==null)return;
    if(s.handsFree && !s.pcm)beginSpeaking(s);
    const next=gate.deadline==null?'RECORDING':'SILENCE_COUNTDOWN';
    if(state!==next)setState(next,next==='RECORDING'?'Đang nghe bạn nói…':'Nói tiếp hoặc chờ để gửi');
  },gate.profile.mode,gate.profile.verify);
  const push=fresh=>{
    s.analyzedSamples+=fresh.length;
    if(s.handsFree){
      if(s.pcm)appendSpeech(s,fresh);
      else s.pre.push(fresh);
    }
    consume(fresh);
  };
  // Fallback when AudioWorklet is unavailable: consume only new samples from the analyser.
  let cursor=Math.round(ctx.currentTime*ctx.sampleRate);
  s.gate=gate;
  s.pushPcm=chunk=>{
    if(s.closed || s!==capture || s.finishing || !(chunk?.length>0))return;
    try{
      push(chunk);
      if(!s.closed)drawClock(s,performance.now());
    }catch{fallback(s);}
  };
  s.analyze=samples=>{
    if(s.useWorklet)return;
    const position=Math.round(ctx.currentTime*ctx.sampleRate);
    if(position-cursor>samples.length || position<cursor){
      // Do not trust a tail spanning a gap or a frame split across it.
      s.unreliableThrough=s.analyzedSamples+ctx.sampleRate/50;
    }
    const size=Math.min(samples.length,position-cursor);
    cursor=position;
    if(!(size>0))return;
    push(samples.subarray(samples.length-size));
  };
}
async function attachWorklet(s){
  const ctx=s.context, WorkletNode=window.AudioWorkletNode;
  if(!ctx?.audioWorklet?.addModule || !WorkletNode)return;
  s.useWorklet=true;
  try{
    await ctx.audioWorklet.addModule('/pcm-worklet.js');
    if(s.closed || s!==capture || s.finishing)return;
    const worklet=new WorkletNode(ctx,'pcm-capture',{numberOfInputs:1,numberOfOutputs:0,channelCount:1});
    worklet.port.onmessage=event=>s.pushPcm?.(event.data);
    s.source.connect(worklet);
    s.worklet=worklet;
    diagnostics.captureMode='worklet';
  }catch{
    if(s.closed || s!==capture || s.finishing)return;
    s.useWorklet=false;
    if(s.handsFree && s.analyser && s.analyser.fftSize<8192){
      s.analyser.fftSize=8192;
      s.samples=new Float32Array(8192);
    }
    diagnostics.captureMode='analyser';
  }
}
function markPlayback(ended){
  const now=performance.now();
  if(timing.playRequested!=null)timing.tts=now-timing.playRequested;
  if(ended==null){report();return;}
  timing.toSpeech=Math.round(now-ended);
  if(timing.lastVoice!=null)timing.fromVoice=Math.round(now-timing.lastVoice);
  report();
}
function registerTurn(turn,box){
  turn.turnId=++serial;turn.box=box;
  box.setAttribute('data-turn',String(turn.turnId));
  box.setAttribute('data-conversation',String(turn.conversationId));
  userTurns.push(turn);
  buildMenu(turn);
  updateMenus();
}
function updateMenus(){
  for(const turn of userTurns){
    syncPlayer(turn);
    const last=completed.at(-1)?.turn===turn && turn.conversationId===sessionId;
    if(turn.shortcuts){
      turn.shortcuts.hidden=!last || !!draft || listeningBlocked();
      turn.hint.hidden=turn.shortcuts.hidden || !turn.repeated;
    }
    turn.remove.hidden=!!turn.sent;
    turn.undo.hidden=turn.again.hidden=!last;
    turn.undo.disabled=turn.again.disabled=!!draft || !!capture || opening || finalizing || working();
    turn.remove.disabled=!!capture || opening || finalizing || (working() && pending?.turn!==turn);
    turn.remove.hidden ||= turn.remove.disabled;
    turn.undo.hidden=turn.again.hidden=!last || turn.undo.disabled;
    turn.more.hidden=[...turn.bar.children].every(button=>button.hidden);
  }
}
function forget(list,entry){
  const index=list.indexOf(entry);
  if(index>=0)list.splice(index,1);
}
function disposeTurn(turn){
  closeTurnMenu();if(listening?.turn===turn)stopListening();
  turn.deleted=true;
  if(turn.audio){
    turn.audio.pause();turn.audio.removeAttribute('src');turn.audio.load();
    URL.revokeObjectURL(turn.url);forget(turns,turn);
  }
  if(draft===turn)draft=null;
  forget(userTurns,turn);turn.box.remove();
  if(!userTurns.length && !el.chat.children.length)el.welcome.className='';
}
async function removeUnsent(turn){
  if(turn.sent || turn.deleted || capture || opening || finalizing || (working() && pending?.turn!==turn))return;
  await stopConversation('');
  if(!turn.deleted && !turn.sent)disposeTurn(turn);
  setState('IDLE','Đã xóa bản nháp.');
}
async function revise(turn,record){
  if(completed.at(-1)?.turn!==turn || turn.conversationId!==sessionId || draft || listeningBlocked())return;
  await stopConversation('');
  if(turn.deleted || completed.at(-1)?.turn!==turn || draft || listeningBlocked())return;
  if(record)return undo(turn,true);
  showDraft(turn,true);
  turn.editor.focus();
  turn.editor.scrollIntoView?.({block:'center'});
}
function rollback(turn,pair){
  completed.pop();history=turn.history;topicPrompt=turn.topic;
  plan={...pair.plan};evidence=pair.evidence;updateDifficulty();
  for(const reply of [...replies])if(reply.turnId===turn.turnId){
    reply.box.remove();forget(replies,reply);
  }
}
async function undo(turn,again){
  const pair=completed.at(-1);
  if(pair?.turn!==turn || turn.conversationId!==sessionId || capture || draft || opening || finalizing || working())return;
  hands='off';
  await stopConversation('');
  if(completed.at(-1)!==pair)return;
  rollback(turn,pair);
  if(again && turn.audio)retryPhrase=turn.original;
  disposeTurn(turn);setState('IDLE','Đã hoàn tác lượt vừa rồi.');
  if(again && !document.hidden)await startRecording();
}
let retryPhrase;
function showDraft(turn,editing=false){
  draft=turn;
  turn.reviewAt=performance.now();
  const panel=document.createElement('div');panel.className='draft';
  const label=document.createElement('label');
  label.textContent=turn.text.length>1000?'Bản ghi dài. Chỉnh còn tối đa 1.000 ký tự trước khi gửi.':'Bản nháp · Chỉnh nội dung trước khi gửi';
  const editor=document.createElement('textarea');editor.value=turn.text;editor.rows=4;
  if(editing)label.textContent='Bạn muốn nói gì? Gửi lại sẽ thay câu trả lời gần nhất.';
  turn.editor=editor;label.append(editor);panel.append(label);
  const counter=document.createElement('small');panel.append(counter);
  const bar=document.createElement('div');bar.className='turnTools';panel.append(bar);
  if(editing){
    turn.cancelEdit=choiceButton(bar,'Hủy',()=>{
      if(draft!==turn)return;
      panel.remove();draft=null;turn.transcript.hidden=false;setState('IDLE','');
    });
  }else{
    choiceButton(bar,'Xóa',()=>removeUnsent(turn));
    choiceButton(bar,'Thu lại',async()=>{
      if(draft!==turn)return;
      const running=hands==='active';
      await removeUnsent(turn);
      if(!document.hidden){if(running)hands='active';await startRecording();}
    });
  }
  const send=choiceButton(bar,editing?'Gửi lại':'Gửi cho AI',()=>{
    if(draft!==turn || send.disabled || opening || capture || working())return;
    if(editing){
      const pair=completed.at(-1);
      if(pair?.turn!==turn || turn.conversationId!==sessionId)return;
      rollback(turn,pair);
      turn.sent=false;turn.repeated=false;turn.sampleText=undefined;
      turn.panel?.remove();turn.panel=null;turn.compare.setAttribute('aria-expanded','false');
    }
    timing.review=Math.round(performance.now()-turn.reviewAt);
    turn.text=editor.value.trim();
    turn.metadata.edited=turn.text!==turn.original;
    turn.transcript.textContent=turn.text;turn.transcript.hidden=false;
    panel.remove();draft=null;turn.retry.hidden=false;
    return runTurn(turn,true,true);
  });
  send.className='accept';
  editor.oninput=()=>{
    counter.textContent=editor.value.length+' / 1.000';
    send.disabled=!editor.value.trim() || editor.value.length>1000;
  };
  editor.onfocus=()=>{if(window.requestAnimationFrame)requestAnimationFrame(scrollEnd);};
  editor.oninput();
  turn.transcript.hidden=true;turn.retry.hidden=true;
  turn.box.append(panel);
  turn.submit=send;
  setState('REVIEWING','Kiểm tra bản nháp trước khi gửi.');scrollEnd();
}
