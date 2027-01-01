'use strict';
const labCache=new WeakMap(), labHistory=new Map();
function clearLabHistory(){labHistory.clear();}
const labReasons={
  too_short:'Bản thu quá ngắn.',silent:'Chưa nghe thấy giọng nói.',too_quiet:'Âm lượng quá nhỏ.',
  noisy:'Có thể có nhiều tiếng nền.',clipped:'Âm thanh bị vỡ. Hãy lùi xa mic.',
  single:'Luyện từ riêng bằng cách nghe đối chiếu. Cần cả câu để chấm điểm.',
  insufficient:'Chưa đủ dữ liệu.', 'speech that is not in the sentence':'Có thể bạn đã nói thêm nội dung.',
  'the recording does not match the sentence':'Hãy kiểm tra lại câu và ngôn ngữ đã đọc.'
};
function labReason(r){
  return r.startsWith('not said: ')?'Có thể bạn bỏ sót '+r.slice(10)+'.':labReasons[r]||'Chưa thể đối chiếu rõ với câu mẫu.';
}
function scoreView(parent,result,text){
  parent.replaceChildren();
  const value=result.scores?.overall;
  if(!result.reliable){
    parent.append(part('strong','','Chưa đủ dữ liệu để chấm'),part('p','studioNote',result.reasons.map(labReason).join(' ')+' Hãy thử thu lại.'));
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
  let source=turn,owned,cap,busy=false,recording=false,segmentTimer;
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
  function sync(){
    field.disabled=busy||recording;
    for(const b of tools.children)b.disabled=recording||busy;
    mine.disabled=recording||busy||!source;
    record.disabled=busy;
    record.textContent=recording?'Dừng thu':source?'Luyện lại':'Thu âm';
    submit.disabled=busy||recording||!source||!cap?.enabled||!field.value.trim();
    submit.textContent=busy?'Đang chấm…':source===turn&&turn?'Xác nhận và chấm':'Chấm phát âm';
  }
  function reset(){
    stop();out.replaceChildren();detail.replaceChildren();
    note.textContent=cap?.enabled?'':cap?.error||'Dịch vụ phát âm chưa sẵn sàng.';
    sync();
  }
  field.oninput=reset;
  function received(blob){
    recording=false;
    if(!d.open)return;
    if(!blob?.size){note.textContent='Chưa thu được âm thanh.';sync();return;}
    dispose();
    const url=URL.createObjectURL(blob);
    owned=source={url,blob,audio:new Audio(url),text:field.value,language:'en'};
    const sample=owned;
    sample.audio.onended=()=>originalEnded(sample);
    sample.audio.onerror=()=>{if(source===sample)note.textContent='Không phát được bản thu này.';};
    reset();
  }
  async function captureLab(){
    if(recording){if(capture?.test===received)await finishCapture(capture,false);return;}
    reset();recording=true;sync();record.disabled=true;note.textContent='Đang mở mic…';
    await startRecording(received);
    if(capture?.test!==received){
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
    const key=JSON.stringify([cap.version,'en',mode,text]);
    const cache=labCache.get(source.blob)||new Map();
    try{
      let result=cache.get(key);
      if(!result){
        const res=await fetch('/api/pronunciation/assess',{method:'POST',body:source.blob,signal:abort.signal,
          headers:{...headers(),'X-Demo-Request':'1','X-Language':'en','X-Mode':mode,'X-Reference':encodeURIComponent(text)}});
        result=await res.json();
        if(!res.ok)throw Error(result.error||'Dịch vụ chưa sẵn sàng.');
        if(cache.size>=8)cache.delete(cache.keys().next().value);
        cache.set(key,result);labCache.set(source.blob,cache);
      }
      note.textContent='';scoreView(out,result,text);
      out.classList.toggle('uncertain',!result.reliable);
      if(result.reliable&&result.words?.length){
        const row=part('div','studioRow');
        out.append(part('p','studioNote','Chọn từ để luyện · Màu vàng gợi ý từ cần chú ý.'),row);
        for(const w of result.words){
          const b=choiceButton(row,w.word,()=>wordDetail(w));
          if(w.attention)b.className='attention';
        }
      }
    }catch(e){if(!abort.signal.aborted)note.textContent=e.message;}
    finally{busy=false;sync();}
  }
  d.oncancel=e=>{if(recording)e.preventDefault();};
  d.querySelector('.studioTop button').onclick=()=>{if(recording)captureLab();else d.close();};
  d.onclose=()=>{abort.abort();stop();dispose();};
  window.addEventListener('pagehide',()=>{abort.abort();stop();dispose();},{once:true,signal:abort.signal});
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
    if(!recording)reset();
  }
  access.oninput=()=>{cap=null;sync();};
  access.onchange=capabilities;
  access.onkeydown=e=>{if(e.key==='Enter')access.blur();};
  await capabilities();
  if(!recording){sync();note.textContent=cap?.enabled?'':cap?.error||'Dịch vụ phát âm chưa sẵn sàng.';}
}
document.getElementById('openLab').onclick=()=>openLab();
