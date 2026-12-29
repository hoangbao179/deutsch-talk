'use strict';
// Both dialogs participate in the conversation player's cancellation lifecycle.
function stopStudio(){
  stopListening();stopSpeech();pauseAudio();el.sampleAudio.pause();el.missAudio.pause();
  if(state==='SPEAKING')setState(hands==='paused'?'PAUSED':'IDLE','');
}
async function studio(title){
  if(listeningBlocked()){status('Hãy hoàn tất lượt nói trước.');return;}
  if(hands==='active')await stopConversation('Đã tạm dừng để luyện nghe và nói.');
  if(capture||listeningBlocked()||document.hidden||document.querySelector('.studio'))return;
  stopStudio();
  const dialog=part('dialog','studio');
  dialog.setAttribute('aria-label',title);
  const top=part('div','studioTop');
  top.append(part('h2','',title));
  choiceButton(top,'Đóng',()=>dialog.close());
  dialog.append(top);
  document.body.append(dialog);
  dialog.addEventListener('close',()=>{stopStudio();dialog.remove();});
  dialog.showModal();
  return dialog;
}

function studioVoice(text,rate,ttsError,previewVoice){
  return playAI({text,rate,language:'en',level:prefs.level,conversation,ttsError,
    practiceSample:true,previewVoice},operation);
}

function voiceFavorites(ids){
  try {
    const values=JSON.parse(localStorage.getItem('lingua.favoriteVoices'));
    if(Array.isArray(values))return new Set(values.filter(v=>ids.includes(v)));
  }catch{}
  return new Set();
}

document.getElementById('library').onclick=async()=>{
  const d=await studio('Thư viện giọng đọc');
  if(!d)return;
  const ids=[...new Set(kokoroVoices)];
  if(!ids.length){d.append(part('p','','Kokoro chưa sẵn sàng. Hãy làm mới giọng đọc.'));return;}
  const favorites=voiceFavorites(ids);
  const sentence=part('select','');
  sentence.setAttribute('aria-label','Câu nghe thử');
  for(const text of ['What would you like to talk about today?','Wait, you actually did that?',
    "That's absolutely amazing!","I see your point, but I'm not entirely convinced."])sentence.add(new Option(text,text));
  const filters=part('div','studioRow'),list=part('div','voiceList'),note=part('small','studioNote');
  d.append(part('p','studioNote','English · '+ids.length+' giọng Kokoro'),sentence,filters,note,list);
  const options=['Tất cả','American English','British English','Nữ','Nam','Yêu thích'];
  let filter=0;
  sentence.onchange=stopStudio;
  function render(){
    stopStudio();list.replaceChildren();note.textContent='';
    [...filters.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(i===filter)));
    for(const id of ids){
      const us=id[0]==='a',female=id[1]==='f';
      if(![true,us,!us,female,!female,favorites.has(id)][filter])continue;
      const row=part('div','voiceEntry');
      const name=id[3].toUpperCase()+id.slice(4);
      const info=part('strong','',name);
      info.append(part('small','',(us?'US':'UK')+' · '+(female?'Nữ':'Nam')));
      row.append(info);
      const fav=choiceButton(row,favorites.has(id)?'★':'☆',()=>{
        if(favorites.has(id))favorites.delete(id);else favorites.add(id);
        try{localStorage.setItem('lingua.favoriteVoices',JSON.stringify([...favorites]));}catch{}
        render();
      });
      fav.setAttribute('aria-label','Yêu thích '+name);
      fav.setAttribute('aria-pressed',String(favorites.has(id)));
      const preview=choiceButton(row,'Nghe thử',async()=>{
        if(preview.textContent==='Dừng'){stopStudio();return;}
        note.textContent='';preview.textContent='Dừng';
        await studioVoice(sentence.value,1,note,id);
        preview.textContent='Nghe thử';
      });
      const selected=prefs.engine==='kokoro'&&localVoice()===id;
      const choose=choiceButton(row,selected?'Đã chọn':'Chọn',()=>{
        prefs.engine='kokoro';prefs.kokoro=id;
        if(prefs.language==='en')el.engine.value='kokoro';
        save();refreshVoices();render();
      });
      if(selected)row.classList.add('selectedVoice');
      choose.setAttribute('aria-pressed',String(selected));
      list.append(row);
    }
    if(!list.children.length)note.textContent='Nhấn ☆ để lưu giọng bạn thích.';
  }
  options.forEach((label,i)=>choiceButton(filters,label,()=>{filter=i;render();}));
  render();
};
