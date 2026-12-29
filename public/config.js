export const languages = {
  de: {name:'Deutsch', target:'German', locales:['de-DE'], rate:0.85},
  en: {name:'English', target:'English', locales:['en-US','en-GB'], rate:0.95}
};

export const levels = {
  A1:'Use basic words and one or two very short present-tense sentences.',
  A2:'Use everyday words and short linked sentences.',
  B1:'Use familiar vocabulary and connected sentences with reasons.',
  B2:'Use precise vocabulary, varied clauses and nuanced opinions.'
};

export const scenarios = {
  free: {
    title:'Trò chuyện tự do', role:'Be a friendly conversation partner. Follow the topic the user chooses.',
    de:'Hallo! Worüber möchtest du heute sprechen?', en:'Hi! What would you like to talk about today?'
  },
  introduction: {
    title:'Giới thiệu bản thân', role:'Meet the user for the first time. Exchange names, interests and backgrounds.',
    de:'Hallo, ich bin Alex. Wie heißt du?', en:'Hi, I’m Alex. What’s your name?'
  },
  daily: {
    title:'Cuộc sống hằng ngày', role:'Be a friend chatting about routines, plans and everyday events.',
    de:'Hallo! Wie beginnt dein Tag?', en:'Hi! How do you start your day?'
  },
  restaurant: {
    title:'Nhà hàng', role:'Be a waiter. Help the guest choose dishes, order and pay.',
    de:'Guten Abend! Was möchten Sie trinken?', en:'Good evening! What would you like to drink?'
  },
  shopping: {
    title:'Mua sắm', role:'Be a shop assistant. Help the customer compare items, prices and sizes.',
    de:'Guten Tag! Was suchen Sie?', en:'Welcome! What are you looking for?'
  },
  travel: {
    title:'Du lịch', role:'Be a travel agent helping a traveler plan a trip and book transport.',
    de:'Hallo! Wohin möchten Sie reisen?', en:'Hello! Where would you like to go?'
  },
  interview: {
    title:'Phỏng vấn xin việc', role:'Be a hiring manager interviewing a candidate. Explore experience and skills one at a time.',
    de:'Willkommen! Warum möchten Sie hier arbeiten?', en:'Welcome! Why would you like to work here?'
  },
  teacher: {
    title:'Chế độ giáo viên', role:'You are the student. The user is your teacher. Answer their questions and exercises directly. Do not routinely ask questions back.',
    de:'Guten Morgen! Ich bin bereit für den Unterricht.', en:'Good morning! I’m ready for class.'
  }
};
