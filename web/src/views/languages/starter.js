// First words and phrases of the languages that are still being made. One line per meaning, the same order everywhere.
// [word, reading in Latin letters (only for other scripts)]
export const MEANINGS = ['Привет', 'Спасибо', 'Пожалуйста (просьба)', 'Да', 'Нет', 'Извините', 'До свидания', 'Доброе утро',
  'вода', 'хлеб', 'дом', 'книга', 'друг', 'день', 'один', 'два', 'три', 'четыре', 'пять',
  'Я не понимаю', 'Сколько это стоит?', 'Как тебя зовут?', 'Где туалет?'];

const plain = (text) => text.split('|').map((w) => [w, '']);
const read = (text) => text.split('|').map((x) => x.split('~'));

const WORDS = {
  fr: plain("Salut|Merci|S'il vous plaît|Oui|Non|Excusez-moi|Au revoir|Bonjour|l'eau|le pain|la maison|le livre|l'ami|le jour|un|deux|trois|quatre|cinq|Je ne comprends pas|Combien ça coûte ?|Comment tu t'appelles ?|Où sont les toilettes ?"),
  it: plain("Ciao|Grazie|Per favore|Sì|No|Mi scusi|Arrivederci|Buongiorno|l'acqua|il pane|la casa|il libro|l'amico|il giorno|uno|due|tre|quattro|cinque|Non capisco|Quanto costa?|Come ti chiami?|Dov'è il bagno?"),
  es: plain('Hola|Gracias|Por favor|Sí|No|Perdone|Adiós|Buenos días|el agua|el pan|la casa|el libro|el amigo|el día|uno|dos|tres|cuatro|cinco|No entiendo|¿Cuánto cuesta?|¿Cómo te llamas?|¿Dónde está el baño?'),
  pl: plain('Cześć|Dziękuję|Proszę|Tak|Nie|Przepraszam|Do widzenia|Dzień dobry|woda|chleb|dom|książka|przyjaciel|dzień|jeden|dwa|trzy|cztery|pięć|Nie rozumiem|Ile to kosztuje?|Jak masz na imię?|Gdzie jest toaleta?'),
  pt: plain('Olá|Obrigado / Obrigada|Por favor|Sim|Não|Desculpe|Adeus|Bom dia|a água|o pão|a casa|o livro|o amigo|o dia|um|dois|três|quatro|cinco|Não compreendo|Quanto custa?|Como te chamas?|Onde fica a casa de banho?'),
  tr: plain('Merhaba|Teşekkür ederim|Lütfen|Evet|Hayır|Affedersiniz|Hoşça kalın|Günaydın|su|ekmek|ev|kitap|arkadaş|gün|bir|iki|üç|dört|beş|Anlamıyorum|Bu ne kadar?|Adın ne?|Tuvalet nerede?'),
  zh: read('你好~nǐ hǎo|谢谢~xièxie|请~qǐng|是~shì|不~bù|对不起~duìbuqǐ|再见~zàijiàn|早上好~zǎoshang hǎo|水~shuǐ|面包~miànbāo|房子~fángzi|书~shū|朋友~péngyou|天~tiān|一~yī|二~èr|三~sān|四~sì|五~wǔ|我不懂~wǒ bù dǒng|多少钱？~duōshao qián?|你叫什么名字？~nǐ jiào shénme míngzi?|洗手间在哪里？~xǐshǒujiān zài nǎlǐ?'),
  ja: read('こんにちは~konnichiwa|ありがとうございます~arigatō gozaimasu|お願いします~onegai shimasu|はい~hai|いいえ~iie|すみません~sumimasen|さようなら~sayōnara|おはようございます~ohayō gozaimasu|水~mizu|パン~pan|家~ie|本~hon|友達~tomodachi|日~hi|一~ichi|二~ni|三~san|四~yon|五~go|わかりません~wakarimasen|いくらですか。~ikura desu ka|お名前は何ですか。~onamae wa nan desu ka|トイレはどこですか。~toire wa doko desu ka'),
  ko: read('안녕하세요~annyeonghaseyo|감사합니다~gamsahamnida|부탁합니다~butakamnida|네~ne|아니요~aniyo|죄송합니다~joesonghamnida|안녕히 가세요~annyeonghi gaseyo|좋은 아침이에요~joeun achimieyo|물~mul|빵~ppang|집~jip|책~chaek|친구~chingu|날~nal|하나~hana|둘~dul|셋~set|넷~net|다섯~daseot|이해하지 못해요~ihaehaji mothaeyo|얼마예요?~eolmayeyo?|이름이 뭐예요?~ireumi mwoyeyo?|화장실이 어디예요?~hwajangsiri eodiyeyo?'),
  he: read('שלום~shalom|תודה~toda|בבקשה~bevakasha|כן~ken|לא~lo|סליחה~slicha|להתראות~lehitraot|בוקר טוב~boker tov|מים~mayim|לחם~lechem|בית~bayit|ספר~sefer|חבר~chaver|יום~yom|אחת~achat|שתיים~shtayim|שלוש~shalosh|ארבע~arba|חמש~chamesh|אני לא מבין / מבינה~ani lo mevin / mevina|כמה זה עולה?~kama ze ole?|מה השם שלך?~ma hashem shelcha / shelach?|איפה השירותים?~eifo hasherutim?'),
  ar: read('مرحبا~marhaban|شكرا~shukran|من فضلك~min fadlik|نعم~naam|لا~la|عفوا~afwan|مع السلامة~maa as-salama|صباح الخير~sabah al-khayr|ماء~maa|خبز~khubz|بيت~bayt|كتاب~kitab|صديق~sadiq|يوم~yawm|واحد~wahid|اثنان~ithnan|ثلاثة~thalatha|أربعة~arbaa|خمسة~khamsa|لا أفهم~la afham|بكم هذا؟~bikam hadha?|ما اسمك؟~ma ismuk?|أين الحمام؟~ayna al-hammam?'),
};

/** [{ w, read, ru }] of a language. */
export const starterWords = (lang) => (WORDS[lang] ?? []).map(([w, reading], i) => ({ w, read: reading ?? '', ru: MEANINGS[i] }));

/** One thing to know first, for the grammar page. */
export const FIRST_NOTE = {
  fr: 'У существительных два рода: мужской (le livre) и женский (la maison). Перед гласной артикль сокращается: l’ami.',
  it: 'У существительных два рода: il libro, la casa. Во множественном числе меняется окончание: libri, case.',
  es: 'У существительных два рода: el libro, la casa. Подлежащее часто пропускают: окончание глагола само показывает, кто действует.',
  pl: 'Есть падежи, как в русском, и три рода в единственном числе. Ударение почти всегда падает на предпоследний слог.',
  pt: 'У существительных два рода: o livro, a casa. Здесь примеры европейского варианта, бразильский отличается словами и произношением.',
  tr: 'Слово растёт окончаниями: ev — дом, evler — дома, evlerde — в домах. Гласные в окончаниях подстраиваются под слово.',
  zh: 'Слова не меняются по падежам и временам, зато важен тон: одинаковый слог с другим тоном — уже другое слово.',
  ja: 'Глагол стоит в конце предложения, а роль слова показывают короткие частицы после него. Пишут тремя видами знаков.',
  ko: 'Алфавит хангыль складывают в слоги-квадратики. Глагол стоит в конце, а его окончание зависит от вежливости.',
  he: 'Пишут справа налево, гласные обычно не обозначают. Многие слова строятся от корня из трёх согласных.',
  ar: 'Пишут справа налево, форма буквы зависит от места в слове. Многие слова строятся от корня из трёх согласных.',
};

/** Exams people take in the language. */
export const LANGUAGE_EXAMS = {
  de: ['ЦТ / ЦЭ по немецкому', 'Goethe-Zertifikat', 'TestDaF', 'telc Deutsch'], fr: ['ЦТ / ЦЭ по французскому', 'DELF', 'DALF', 'TCF'], it: ['CILS', 'CELI', 'PLIDA'],
  es: ['ЦТ / ЦЭ по испанскому', 'DELE', 'SIELE'], pl: ['Państwowy certyfikat z języka polskiego'], pt: ['CAPLE', 'CELPE-Bras'], tr: ['TYS', 'TÖMER'],
  zh: ['ЦТ / ЦЭ по китайскому', 'HSK', 'HSKK'], ja: ['JLPT', 'J.TEST'], ko: ['TOPIK'], he: ['ЯЭЛЬ'], ar: ['ALPT'],
};
