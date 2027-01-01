'use strict';
// Session-only learning recap (RAM-only) and Teacher Mode student personas.
const personaStorageKey = 'lingua.studentPersona';
const personas = globalThis.Lingua.studentPersonas || [];
const coachNotes = {words:[], ideas:[]};

function loadSavedPersona() {
  try {
    const saved = localStorage.getItem(personaStorageKey);
    if (personas.some(p => p.id === saved)) return saved;
  } catch {}
  return personas[0]?.id || 'cooperative';
}

let activePersona = loadSavedPersona();

function currentPersona() {
  return personas.some(p => p.id === activePersona) ? activePersona : 'cooperative';
}

function clearSessionNotes() {
  coachNotes.words.length = 0;
  coachNotes.ideas.length = 0;
}

function recordCoachNotes(kind, items) {
  if (!['words','ideas'].includes(kind) || !Array.isArray(items)) return;
  const list = coachNotes[kind];
  for (const raw of items) {
    const value = typeof raw === 'string' ? raw.trim() : '';
    if (!value || list.includes(value)) continue;
    list.push(value);
    if (list.length > 24) list.shift();
  }
}

const teacherBarEl = document.getElementById('teacherBar');
const personaChoicesEl = document.getElementById('personaChoices');
const personaHintEl = document.getElementById('personaHint');
const openRecapEl = document.getElementById('openRecap');

function renderPersonas() {
  if (!personaChoicesEl || !personas.length) return;
  personaChoicesEl.replaceChildren();
  const selected = currentPersona();
  for (const item of personas) {
    const button = choiceButton(personaChoicesEl, item.name, () => {
      if (button.disabled || activePersona === item.id) return;
      activePersona = item.id;
      try { localStorage.setItem(personaStorageKey, activePersona); } catch {}
      renderPersonas();
      status('Kiểu học sinh · ' + item.name);
    });
    button.setAttribute('aria-pressed', String(item.id === selected));
    button.title = item.description;
  }
  const active = personas.find(p => p.id === selected) || personas[0];
  if (personaHintEl && active) personaHintEl.textContent = active.description;
}

function syncSessionTools(locked) {
  const busy = locked || state === 'SPEAKING' || !!draft;
  if (teacherBarEl) {
    teacherBarEl.hidden = prefs.scenario !== 'teacher-mode' || !!draft || !!capture || opening || hands === 'active';
  }
  if (personaChoicesEl) {
    for (const button of personaChoicesEl.children) button.disabled = busy || hands !== 'off';
  }
  if (openRecapEl) openRecapEl.disabled = busy || hands !== 'off';
}

function buildRecapData() {
  const scenarioItem = scenarios.find(s => s.id === prefs.scenario) || scenarios[0];
  const personaItem = prefs.scenario === 'teacher-mode'
    ? personas.find(p => p.id === currentPersona())
    : null;
  const exchanges = completed
    .filter(entry => entry?.turn && !entry.turn.deleted && entry.turn.conversationId === sessionId)
    .map(entry => {
      const t = entry.turn;
      const aiReply = replies.find(r => r.turnId === t.turnId)?.text || '';
      const hasGrammar = !!(t.corrected && t.corrected.trim() && t.corrected.trim() !== t.text.trim());
      const hasPolish = !hasGrammar && !!t.hasPolish && !!t.feedbackNote;
      return {
        userText: t.text,
        aiText: aiReply,
        corrected: hasGrammar ? t.corrected.trim() : '',
        feedback: (hasGrammar || hasPolish) ? (t.feedbackNote || '') : '',
        hasGrammar,
        hasPolish
      };
    });
  const grammarItems = exchanges.filter(x => x.hasGrammar);
  const polishItems = exchanges.filter(x => x.hasPolish);
  const words = [...coachNotes.words];
  const ideas = [...coachNotes.ideas];
  const pronunciationItems = [];
  if (typeof labHistory !== 'undefined' && labHistory instanceof Map) {
    for (const [sentence, attempts] of labHistory.entries()) {
      if (!Array.isArray(attempts) || !attempts.length) continue;
      const scores = attempts.map(a => a?.scores?.overall).filter(Number.isFinite);
      const flagged = new Map();
      for (const attempt of attempts) {
        for (const w of attempt?.words || []) {
          if (w?.attention && w.word && !flagged.has(w.word.toLowerCase())) {
            flagged.set(w.word.toLowerCase(), {
              word: w.word,
              expected: Array.isArray(w.expected) ? w.expected.join(' ') : '',
              detected: Array.isArray(w.detected) ? w.detected.join(' ') : ''
            });
          }
        }
      }
      pronunciationItems.push({sentence, scores, attentionWords: [...flagged.values()]});
    }
  }
  const isEmpty = !exchanges.length && !words.length && !ideas.length && !pronunciationItems.length;
  return {
    languageName: languages[prefs.language] || prefs.language,
    level: plan.currentLevel,
    scenarioName: scenarioItem.name,
    personaName: personaItem?.name || '',
    exchanges,
    grammarItems,
    polishItems,
    words,
    ideas,
    pronunciationItems,
    isEmpty
  };
}

function formatRecapMarkdown(recap) {
  const lines = [
    '# Phiếu ôn tập Lingua Talk',
    '',
    `- **Ngôn ngữ:** ${recap.languageName} · **Trình độ:** ${recap.level}`,
    `- **Tình huống:** ${recap.scenarioName}${recap.personaName ? ' (' + recap.personaName + ')' : ''}`,
    `- **Số lượt hội thoại:** ${recap.exchanges.length}`
  ];
  if (recap.grammarItems.length) {
    lines.push('', '## Gợi ý sửa ngữ pháp');
    for (const item of recap.grammarItems) {
      lines.push(`- **Bạn nói:** ${item.userText}`);
      lines.push(`  - **Câu sửa:** ${item.corrected}`);
      if (item.feedback) lines.push(`  - **Giải thích:** ${item.feedback}`);
    }
  }
  if (recap.polishItems.length) {
    lines.push('', `## Gợi ý diễn đạt tự nhiên (${recap.level})`);
    for (const item of recap.polishItems) {
      lines.push(`- **Bạn nói:** ${item.userText}`);
      lines.push(`  - **Gợi ý:** ${item.feedback}`);
    }
  }
  if (recap.words.length || recap.ideas.length) {
    lines.push('', '## Từ vựng & mẫu câu đã tra');
    for (const word of recap.words) lines.push(`- ${word}`);
    for (const idea of recap.ideas) lines.push(`- *Mẫu câu:* ${idea}`);
  }
  if (recap.pronunciationItems.length) {
    lines.push('', '## Luyện phát âm trong phiên');
    for (const p of recap.pronunciationItems) {
      const scoreLabel = p.scores.length ? ` *(Điểm tham khảo: ${p.scores.join(' → ')})*` : '';
      lines.push(`- **Câu mẫu:** ${p.sentence}${scoreLabel}`);
      if (p.attentionWords.length) {
        const detail = p.attentionWords.map(w => w.expected
          ? `${w.word} (mẫu: ${w.expected}${w.detected ? ' · nghe được: ' + w.detected : ''})`
          : w.word).join('; ');
        lines.push(`  - **Từ cần nghe lại:** ${detail}`);
      }
    }
  }
  if (recap.exchanges.length) {
    lines.push('', '## Lịch sử lượt trao đổi');
    recap.exchanges.forEach((item, index) => {
      lines.push(`${index + 1}. **Bạn:** ${item.userText}`);
      if (item.aiText) lines.push(`   **AI:** ${item.aiText}`);
    });
  }
  lines.push('');
  return lines.join('\n');
}

async function openRecap() {
  if (typeof drawer === 'function') drawer(false);
  const d = await studio('Phiếu ôn tập phiên');
  if (!d) return;
  const recap = buildRecapData();
  const summaryLine = `${recap.languageName} · ${recap.level} · ${recap.scenarioName}` +
    (recap.personaName ? ` (${recap.personaName})` : '') + ` · ${recap.exchanges.length} lượt`;
  d.append(part('p', 'studioNote', summaryLine));

  const pendingUrls = new Set();
  function releaseUrls() {
    for (const url of pendingUrls) URL.revokeObjectURL(url);
    pendingUrls.clear();
  }
  d.addEventListener('close', releaseUrls, {once:true});

  if (recap.isEmpty) {
    d.append(part('p', '', 'Chưa có dữ liệu trong phiên hiện tại. Hãy trò chuyện, mở gợi ý từ vựng hoặc chấm phát âm để tổng hợp phiếu ôn tập.'));
    d.append(part('small', 'studioNote', 'Dữ liệu chỉ giữ tạm thời trong RAM và không lưu vào trình duyệt hay máy chủ.'));
    return;
  }

  const markdown = formatRecapMarkdown(recap);
  const actions = part('div', 'studioRow');
  const note = part('p', 'studioNote');
  note.setAttribute('role', 'status');

  choiceButton(actions, 'Sao chép Markdown', async () => {
    try {
      await navigator.clipboard.writeText(markdown);
      note.textContent = 'Đã sao chép phiếu ôn tập dạng Markdown.';
    } catch {
      note.textContent = 'Không sao chép tự động được. Hãy dùng nút Tải phiếu (.md).';
    }
  });

  const download = choiceButton(actions, 'Tải phiếu (.md)', () => {
    releaseUrls();
    const blob = new Blob([markdown], {type:'text/markdown;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    pendingUrls.add(url);
    const link = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `lingua-talk-${prefs.language}-${recap.level.toLowerCase()}-${stamp}.md`;
    link.hidden = true;
    d.append(link);
    link.click();
    link.remove();
    setTimeout(() => {
      if (pendingUrls.delete(url)) URL.revokeObjectURL(url);
    }, 250);
    note.textContent = 'Đã tạo file Markdown từ RAM.';
  });
  download.className = 'studioPrimary';
  d.append(actions, note);

  if (recap.grammarItems.length || recap.polishItems.length) {
    const block = part('section', 'recapBlock');
    block.append(part('h3', '', 'Ngữ pháp & Diễn đạt cần nhớ'));
    for (const item of recap.grammarItems) {
      const card = part('div', 'recapItem');
      card.append(part('small', '', 'Sửa ngữ pháp'), part('p', '', 'Bạn nói: ' + item.userText), part('p', '', 'Gợi ý sửa: ' + item.corrected));
      if (item.feedback) card.append(part('p', '', item.feedback));
      block.append(card);
    }
    for (const item of recap.polishItems) {
      const card = part('div', 'recapItem polish');
      card.append(part('small', '', 'Diễn đạt tự nhiên · ' + recap.level), part('p', '', 'Bạn nói: ' + item.userText), part('p', '', item.feedback));
      block.append(card);
    }
    d.append(block);
  } else if (recap.exchanges.length && prefs.scenario !== 'teacher-mode') {
    const block = part('section', 'recapBlock');
    block.append(part('p', 'studioNote', 'Các câu đã gửi chưa ghi nhận lỗi ngữ pháp hay gợi ý chỉnh diễn đạt.'));
    d.append(block);
  }

  if (recap.words.length || recap.ideas.length) {
    const block = part('section', 'recapBlock');
    block.append(part('h3', '', 'Từ vựng & Mẫu câu đã tra'));
    for (const text of [...recap.words, ...recap.ideas]) {
      const card = part('div', 'recapItem polish');
      card.append(part('p', '', text));
      block.append(card);
    }
    d.append(block);
  }

  if (recap.pronunciationItems.length) {
    const block = part('section', 'recapBlock');
    block.append(part('h3', '', 'Luyện phát âm trong phiên'));
    for (const item of recap.pronunciationItems) {
      const card = part('div', 'recapItem');
      const scoreText = item.scores.length ? 'Điểm tham khảo · ' + item.scores.join(' → ') : 'Luyện phát âm';
      card.append(part('small', '', scoreText), part('p', '', item.sentence));
      if (item.attentionWords.length) {
        card.append(part('p', '', 'Từ cần nghe lại · ' + item.attentionWords.map(w => w.word).join(', ')));
      }
      block.append(card);
    }
    d.append(block);
  }

  d.append(part('small', 'studioNote', 'Phiếu chỉ tồn tại trong RAM của tab hiện tại và tự xóa khi đổi tình huống, làm mới hoặc đóng trang.'));
}

renderPersonas();
if (openRecapEl) openRecapEl.onclick = () => openRecap();
syncSessionTools(opening || !!capture || finalizing || working());
