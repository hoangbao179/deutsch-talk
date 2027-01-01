// Openings follow CEFR order. Only display material belongs here.
{
  const languages = {de:'Deutsch',en:'English'};
  const levels = ['A1','A2','B1','B2','C1','C2'];
  const scenarios = [
    ['free-talk','Trò chuyện tự do','Chọn chủ đề bạn thích.','Bạn đồng hành','Bạn đồng hành',
      ['Hallo! Wie geht es dir?', 'Wie war dein Tag?', 'Was hat dich heute überrascht?', 'Welches Thema beschäftigt dich zurzeit besonders?'],
      ['Hi! How are you?', 'How was your day?', 'What surprised you today?', 'What’s been on your mind lately, and why?']],
    ['introduction','Làm quen','Giới thiệu bản thân.','Người mới gặp','Người mới gặp',
      ['Hallo! Wie heißt du?', 'Woher kommst du?', 'Was machst du gern in deiner Freizeit?', 'Welche Erfahrung hat dich besonders geprägt?'],
      ['Hi! What’s your name?', 'Where are you from?', 'How do you spend your free time?', 'What experience has shaped who you are today?']],
    ['daily-life','Đời sống hằng ngày','Kể chuyện gia đình và công việc.','Bạn bè','Bạn bè',
      ['Was machst du heute?', 'Was machst du nach der Arbeit?', 'Wie sieht ein typischer Tag bei dir aus?', 'Wie bringst du Arbeit und Privatleben in Einklang?'],
      ['What are you doing today?', 'What do you do after work?', 'What does a typical day look like for you?', 'How do you balance work and your personal life?']],
    ['restaurant','Nhà hàng','Gọi món và thanh toán.','Thực khách','Nhân viên phục vụ',
      ['Was möchten Sie trinken?', 'Haben Sie einen Tisch reserviert?', 'Darf ich Ihnen unsere Tagesgerichte empfehlen?', 'Welche besonderen Wünsche darf ich an die Küche weitergeben?'],
      ['What would you like to drink?', 'Do you have a reservation?', 'Would you like to hear about our specials?', 'Are there any dietary requirements I should mention to the chef?']],
    ['shopping','Mua sắm','Hỏi giá và chọn sản phẩm.','Khách mua hàng','Người bán hàng',
      ['Was suchen Sie?', 'Welche Größe brauchen Sie?', 'Für welchen Anlass suchen Sie etwas?', 'Welche Eigenschaften sind Ihnen beim Kauf besonders wichtig?'],
      ['Can I help you?', 'What size do you need?', 'What occasion are you shopping for?', 'Which features matter most to you when comparing products?']],
    ['travel','Du lịch','Lên lịch trình và hỏi đường.','Du khách','Hướng dẫn viên',
      ['Wohin möchten Sie?', 'Was möchten Sie heute sehen?', 'Wie lange bleiben Sie und was interessiert Sie?', 'Wie stellen Sie sich Ihre Reise abseits der üblichen Routen vor?'],
      ['Where do you want to go?', 'What do you want to see today?', 'How long are you staying and what interests you?', 'What would your ideal trip off the beaten track look like?']],
    ['job-interview','Phỏng vấn xin việc','Trình bày kỹ năng và kinh nghiệm.','Ứng viên','Nhà tuyển dụng',
      ['Guten Tag! Wie heißen Sie?', 'Wo arbeiten Sie jetzt?', 'Warum möchten Sie bei uns arbeiten?', 'Wie haben Sie einen Konflikt im Team gelöst?'],
      ['Hello! What’s your name?', 'Where do you work now?', 'Why would you like to join our team?', 'Could you describe how you resolved a conflict at work?']],
    ['teacher-mode','Thực hành giảng dạy','Giao bài và hướng dẫn học sinh AI.','Giáo viên','Học sinh',
      ['Hallo! Was lernen wir?', 'Was üben wir heute?', 'Können wir heute ein Gespräch üben?', 'Könnten Sie mir erklären, wie ich überzeugender argumentieren kann?'],
      ['Hello! What are we learning?', 'What are we going to practice today?', 'Can we practice a conversation today?', 'Could you show me how to make my arguments more convincing?']],
    ['ausbildung-interview','Phỏng vấn Ausbildung','Chuẩn bị phỏng vấn du học nghề Đức.','Ứng viên','Nhà tuyển dụng',
      ['Welchen Beruf mögen Sie?', 'Wo möchten Sie Ihre Ausbildung machen?', 'Warum haben Sie diesen Ausbildungsberuf gewählt?', 'Wie wollen Sie die Anforderungen von Berufsschule und Betrieb miteinander vereinbaren?']]
  ].map(([id,name,description,user,ai,de,en]) => ({id,name,description,user,ai,de,en}));
  const advanced = [
    ['How has your perspective on success evolved?', 'Which widely held assumption deserves closer scrutiny, and why?'],
    ['What aspect of your work do people often misunderstand?', 'Which experience has most profoundly reshaped your sense of identity?'],
    ['How do your routines reflect your priorities?', 'To what extent do expectations about productivity shape your daily life?'],
    ['Would you prefer a tasting menu tailored to your preferences?', 'How adventurous would you like us to be with the wine pairings?'],
    ['How would you weigh durability against price?', 'Which compromises would you entertain for a more sustainable alternative?'],
    ['What kind of cultural immersion appeals to you?', 'How might we reconcile your itinerary with the needs of local communities?'],
    ['How have you handled conflicting stakeholder priorities?', 'When have you challenged an established practice despite considerable resistance?'],
    ['Could we practise subtle differences in register?', 'How can I convey reservations without sounding dismissive?']
  ];
  scenarios.forEach((s,i)=>s.en?.push(...advanced[i]));
  const studentPersonas = [
    ['cooperative','Học sinh hợp tác','Làm bài theo hướng dẫn, hỏi ngắn khi chưa rõ.'],
    ['common-errors','Hay mắc lỗi điển hình','Tự nhiên mắc 1–2 lỗi ngữ pháp/dùng từ để giáo viên tập gợi mở sửa lỗi.'],
    ['curious','Hay hỏi sâu sắc thái','Thường hỏi thêm vì sao hoặc so sánh cách diễn đạt để giáo viên giải thích.'],
    ['hesitant','Rụt rè, cần gợi mở','Trả lời ngắn, thiếu tự tin, cần giáo viên chia nhỏ câu hỏi dẫn dắt.']
  ].map(([id,name,description]) => ({id,name,description}));
  globalThis.Lingua = {languages,levels,scenarios,studentPersonas,
    opener: (scenario,language,level) => scenario[language][levels.indexOf(level)]};
}
