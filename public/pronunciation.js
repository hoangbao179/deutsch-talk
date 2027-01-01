'use strict';
const labCache=new WeakMap(), labHistory=new Map();
function clearLabHistory(){labHistory.clear();}
const labReasons={
  length:'Hãy rút ngắn câu sau khi viết số bằng chữ.',too_short:'Bản thu quá ngắn.',silent:'Chưa nghe thấy giọng nói.',too_quiet:'Âm lượng quá nhỏ.',
  noisy:'Có thể có nhiều tiếng nền.',clipped:'Âm thanh bị vỡ. Hãy lùi xa mic.',
  single:'Luyện từ riêng bằng cách nghe đối chiếu. Cần cả câu để chấm điểm.',
  insufficient:'Chưa đủ dữ liệu.', 'speech that is not in the sentence':'Có thể bạn đã nói thêm nội dung.',
  'the recording does not match the sentence':'Hãy kiểm tra lại câu và ngôn ngữ đã đọc.'
};
function labReason(r){
  return r.startsWith('not said: ')?'Có thể bạn bỏ sót '+r.slice(10)+'.':labReasons[r]||'Chưa thể đối chiếu rõ với câu mẫu.';
}
function contentView(parent,result,text){
  const match=result.contentMatch;
  if(!match)return;
  const changes=match.changes;
  const box=part('div','labEvidence');
  const status=result.assessmentStatus;
  const matched=status==='assessed'&&match.transcript&&!changes.length;
  box.dataset.state=status==='content_mismatch'?'different':matched?'match':
    status==='needs_review'?'review':'unknown';
  box.append(part('b','',matched?'Nội dung phù hợp':status==='content_mismatch'?'Hãy đối chiếu lại câu':
    status==='needs_review'?'Có từ cần nghe lại':'Đối chiếu nội dung'));
  box.append(part('small','','Câu mẫu'),part('div','',text));
  if(match.transcript)box.append(part('small','','AI nghe được'),part('div','',match.transcript));
  else if(result.reliable)box.append(part('small','','Chưa có bản chép lời để đối chiếu độc lập.'));
  const missing=new Set(result.missingWords);
  for(const c of changes){
    if(c.kind==='missing')missing.add(c.expected);
    if(c.kind!=='substitution')continue;
    const [a,b]=[c.expectedPhones,c.heardPhones];
    const contrast=a.length&&b.length&&a[0]!==b[0]?' Chú ý âm đầu /'+a[0]+'/ và /'+b[0]+'/.':'';
    box.append(part('p','','Hãy nghe lại “'+c.expected+'”. Có thể bạn đã đọc “'+c.heard+'”.'+contrast));
  }
  if(missing.size)box.append(part('p','','Có thể bỏ sót · '+[...missing].join(', ')));
  const extra=changes.filter(c=>c.kind==='extra').map(c=>c.heard);
  if(extra.length)box.append(part('p','','Có thể đọc thêm · '+extra.join(', ')));
  else if(result.extraSpeech?.length)box.append(part('p','','Có thể có tiếng nói ngoài câu mẫu.'));
  parent.append(box);
}
function scoreView(parent,result,text){
  parent.replaceChildren();
  contentView(parent,result,text);
  const value=result.scores?.overall;
  if(!result.reliable){
    const single=result.reasons.includes('single');
    const reasons=result.reasons.filter(r=>!r.startsWith('not said:')&&!['single','content'].includes(r));
    parent.append(part('strong','',single?'Luyện từ riêng · Không tính điểm':'Chưa đủ dữ liệu để chấm'),
      part('p','studioNote',single?labReasons.single:reasons.map(labReason).join(' ')+' Hãy nghe lại và thử thu lại.'));
    return;
  }
  parent.append(part('strong','','Điểm tham khảo từ AI'));
  const row=part('div','scoreRow');
  if(Number.isFinite(value)){
    const ring=part('div','scoreRing',String(value));
    ring.style.setProperty('--score',value+'%');
    row.append(ring);
    const attempts=labHistory.get(text)||[];
    if(!attempts.includes(result))attempts.push(result);
    labHistory.set(text,attempts.slice(-5));
    if(labHistory.size>30)labHistory.delete(labHistory.keys().next().value);
  }
  for(const [key,label] of [['accuracy','Độ chính xác'],['fluency','Độ trôi chảy'],['prosody','Ngữ điệu']]){
    const item=part('div','',label);
    item.append(part('strong','',String(result.scores?.[key]??'—')));
    row.append(item);
  }
  parent.append(row);
  const prev=labHistory.get(text);
  if(prev?.length>1)parent.append(part('small','studioNote','Các lần gần đây · '+prev.map(r=>r.scores.overall).join(' → ')));
}

async function openLab(turn){
  const d=await studio('Luyện phát âm');
  if(!d)return;
  const field=part('textarea','labText');
  field.rows=3;field.maxLength=240;field.lang='en';
  field.value=turn?turn.text:'I would like to improve my English pronunciation.';
  const label=part('label','',turn?'Xác nhận hoặc sửa câu bạn định nói':'Câu mẫu tiếng Anh');
  label.append(field);
  const tools=part('div','studioRow'),controls=part('div','studioRow');
  const note=part('p','studioNote'),out=part('section','labResult'),detail=part('div','wordDetail');
  note.setAttribute('role','status');
  d.append(part('p','studioNote',turn?'Bản chép lời chỉ là gợi ý. Hội thoại gốc được giữ nguyên.':'Đọc thành tiếng · English · Tối đa 20 giây'),label,tools,controls,note,out,detail);
  const abort=new AbortController();
  const access=part('input','labText');
  access.type='password';access.autocomplete='off';access.maxLength=128;
  access.placeholder='Mã truy cập luyện phát âm';
  access.setAttribute('aria-label',access.placeholder);
  access.hidden=true;
  tools.before(access);
  const headers=()=>access.value?{Authorization:'Bearer '+access.value}:{};
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();},{signal:abort.signal});
  let attempt=0,receiver,previous,source=turn,owned,cap,busy=false,recording=false,segmentTimer;
  function stop(){
    clearInterval(segmentTimer);
    stopStudio();
    owned?.audio.pause();
  }
  function dispose(){
    if(owned){owned.audio.removeAttribute('src');owned.audio.load();URL.revokeObjectURL(owned.url);owned=null;}
  }
  function model(text,rate){
    stop();
    if(text.trim())return studioVoice(text.trim(),rate,note);
  }
  async function replay(word){
    stop();
    if(!source)return;
    const a=source.audio;
    await listen(source,'mine');
    if(word&&!a.paused && listening?.turn===source && d.open){
      a.currentTime=word.startMs/1000;
      segmentTimer=setInterval(()=>{if(a.paused||a.currentTime>=word.endMs/1000)stop();},25);
    }
  }
  choiceButton(tools,'Nghe mẫu AI',()=>model(field.value,1));
  choiceButton(tools,'Nghe chậm',()=>model(field.value,.75));
  const mine=choiceButton(tools,'Nghe bản thu',()=>replay());
  choiceButton(tools,'Dừng',stop);
  const selection=part('small','studioNote');
  controls.after(selection);
  const restore=choiceButton(controls,'Dùng lại bản thu trước',()=>{
    if(recording||busy||!previous)return;
    source=previous;previous=null;selection.textContent='Đang sử dụng bản thu trước';reset();
  });
  function inputError(){
    const text=field.value.trim();
    if(!text)return '';
    if(text.length>240||(text.match(/[a-z0-9]+(?:['’][a-z0-9]+)*/gi)||[]).length>40)
      return 'Câu mẫu tối đa 240 ký tự và 40 từ.';
    if(!/^[a-z0-9 .,?!'’\-]+$/i.test(text)||!/[a-z0-9]/i.test(text)||/\d[.,:\-]\d|[a-z]\d|\d[a-z]/i.test(text))
      return 'Nhập câu tiếng Anh. Hãy viết ngày, giờ và số thập phân bằng chữ.';
    return '';
  }
  function sync(){
    restore.hidden=!previous||recording;
    access.disabled=busy||recording;
    field.disabled=busy||recording;
    for(const b of tools.children)b.disabled=recording||busy;
    mine.disabled=recording||busy||!source;
    record.disabled=busy;
    record.textContent=recording?'Dừng thu':source?'Luyện lại':'Thu âm';
    submit.disabled=busy||recording||!source?.blob?.size||!cap?.enabled||!field.value.trim()||!!inputError();
    submit.textContent=busy?'Đang chấm…':source===turn&&turn?'Xác nhận và chấm':'Chấm phát âm';
  }
  function reset(){
    stop();out.replaceChildren();detail.replaceChildren();
    note.textContent=cap?.enabled?inputError():cap?.error||'Dịch vụ phát âm chưa sẵn sàng.';
    sync();
  }
  field.oninput=reset;
  function received(id,blob){
    if(id!==attempt||!recording)return;
    receiver=null;
    recording=false;
    if(!d.open)return;
    if(!blob?.size){note.textContent='Chưa thu được âm thanh.';sync();return;}
    previous=null;selection.textContent='Bản thu mới · Lần '+id;
    dispose();
    const url=URL.createObjectURL(blob);
    owned=source={url,blob,audio:new Audio(url),text:field.value,language:'en'};
    const sample=owned;
    sample.audio.onended=()=>originalEnded(sample);
    sample.audio.onerror=()=>{if(source===sample)note.textContent='Không phát được bản thu này.';};
    reset();
  }
  async function captureLab(){
    if(recording){if(receiver&&capture?.test===receiver)await finishCapture(capture,false);return;}
    const id=++attempt;
    previous=source||previous;source=null;selection.textContent='';
    receiver=blob=>received(id,blob);
    reset();recording=true;sync();record.disabled=true;note.textContent='Đang mở mic…';
    await startRecording(receiver);
    if(id!==attempt||!recording||!d.open)return;
    if(!receiver||capture?.test!==receiver){
      recording=false;sync();note.textContent='Chưa mở được mic. Kiểm tra quyền truy cập.';return;
    }
    sync();note.textContent='Đang thu âm… Nhấn Dừng thu khi đọc xong.';
  }
  const record=choiceButton(controls,'Thu âm',captureLab);
  const submit=choiceButton(controls,'Chấm phát âm',assess);
  submit.className='studioPrimary';
  function wordDetail(word){
    stop();detail.replaceChildren(part('h3','',word.word));
    detail.append(part('p','','Âm vị mẫu · '+word.expected.join(' ')),
      part('p','','AI nghe được · '+(word.detected.join(' ')||'Chưa rõ')),
      part('small','studioNote','Khác biệt US/UK có thể là biến thể hợp lệ.'));
    const row=part('div','studioRow');
    if(word.endMs>word.startMs)choiceButton(row,'Đoạn của tôi',()=>replay(word));
    choiceButton(row,'Nghe mẫu',()=>model(word.word,1));
    choiceButton(row,'Nghe chậm',()=>model(word.word,.75));
    choiceButton(row,'Thu lại từ',()=>{field.value=word.word;captureLab();});
    detail.append(row);detail.scrollIntoView({block:'nearest'});
  }
  async function assess(){
    if(submit.disabled)return;
    reset();busy=true;sync();note.textContent='Đang phân tích âm thanh. Lần đầu có thể mất hơn 30 giây.';
    const text=field.value.trim(),mode=source===turn?'free-speech':'read-aloud';
    const original=source===turn&&typeof turn.original==='string'?turn.original:'';
    const key=JSON.stringify([cap.version,cap.policy,'en',mode,text,original]);
    const cache=labCache.get(source.blob)||new Map();
    try{
      let result=cache.get(key);
      if(!result){
        const res=await fetch('/api/pronunciation/assess',{method:'POST',body:source.blob,signal:abort.signal,
          headers:{...headers(),'X-Demo-Request':'1','X-Language':'en','X-Mode':mode,'X-Original':original.length<=1000?encodeURIComponent(original):'','X-Reference':encodeURIComponent(text)}});
        result=await res.json();
        if(!res.ok)throw Error(result.error||'Dịch vụ chưa sẵn sàng.');
        if(cache.size>=8)cache.delete(cache.keys().next().value);
        if(result.contentMatch?.source!=='unavailable'||result.reasons?.includes('single'))cache.set(key,result);
        labCache.set(source.blob,cache);
      }
      if(!d.open||abort.signal.aborted)return;
      diagnostics.pronunciation={status:result.assessmentStatus,audio:result.audioQuality,
        alignment:result.alignment,crossCheck:result.contentMatch?.source,policy:result.policy};
      renderDebug();
      note.textContent='';scoreView(out,result,text);
      out.classList.toggle('uncertain',!result.reliable);
      if(result.words?.length){
        const row=part('div','studioRow');
        out.append(part('p','studioNote','Chọn từ để luyện · Màu vàng gợi ý từ cần chú ý.'),row);
        for(const w of result.words){
          const b=choiceButton(row,w.word,()=>wordDetail(w));
          if(w.attention||result.contentMatch?.changes.some(c=>c.kind==='substitution'&&c.position===w.position))b.className='attention';
        }
      }
    }catch(e){if(!abort.signal.aborted)note.textContent=e.message;}
    finally{busy=false;sync();}
  }
  d.oncancel=e=>{if(recording)e.preventDefault();};
  d.querySelector('.studioTop button').onclick=()=>{if(recording)captureLab();else d.close();};
  function cleanup(){
    ++attempt;abort.abort();stop();dispose();access.value='';
  }
  d.onclose=cleanup;
  window.addEventListener('pagehide',cleanup,{once:true,signal:abort.signal});
  sync();note.textContent='Đang kiểm tra dịch vụ…';
  async function capabilities(){
    const value=access.value;
    try{
      const response=await fetch('/api/pronunciation/capabilities',{headers:headers(),signal:abort.signal});
      const info=await response.json();
      if(value!==access.value)return;
      cap=info;
      access.hidden=!cap.requiresToken && !access.value;
    }catch{cap=null;}
    if(!recording&&d.open)reset();
  }
  access.oninput=()=>{cap=null;sync();};
  access.onchange=capabilities;
  access.onkeydown=e=>{if(e.key==='Enter')access.blur();};
  await capabilities();

}
document.getElementById('openLab').onclick=()=>openLab();
