import { ApiTransportError, fetchApiJson } from "./apiClient";

export interface InstantTranslationResult {
  translatedText: string;
  literalExplanation: string;
  toneWarning: string;
  pronunciation: string;
  detectedLanguage: string;
}

interface LangTranslation {
  text: string;
  pronunciation: string;
  explanation?: string;
}

interface OfflineEntry {
  keys: string[];
  sourceLang: string;
  toneWarning: string;
  ar: LangTranslation & { explanation: string };
  en: LangTranslation & { explanation: string };
  tr?: LangTranslation;
  fr?: LangTranslation;
  es?: LangTranslation;
  de?: LangTranslation;
}

const OFFLINE_LEXICON: OfflineEntry[] = [
  {
    keys: ["pussy", "pussies", "كس", "كـس", "كسم", "kos", "kuss", "kus"],
    sourceLang: "English / Arabic Slang",
    toneWarning: "تنبيه: شتيمة / كلام قاسٍ",
    ar: {
      text: "كس",
      pronunciation: "Kuss",
      explanation:
        "لفظ عامي بذيء يشير إلى العضو التناسلي الأنثوي، ويُستخدم أحياناً كشتيمة مهينة أو لوصف شخص بالجبن (مقابلها بالإنجليزية: pussy).",
    },
    en: {
      text: "pussy",
      pronunciation: "pʊsi / بوسي",
      explanation:
        "ترجمة كلمة «كس» بالإنجليزية هي «pussy» — لفظ عامي بذيء يشير إلى العضو التناسلي الأنثوي أو يُستخدم كشتيمة مهينة.",
    },
    tr: { text: "am / amcık", pronunciation: "am" },
    fr: { text: "chatte", pronunciation: "shat" },
    es: { text: "coño", pronunciation: "konyo" },
    de: { text: "Fotze / Muschi", pronunciation: "mushi" },
  },
  {
    keys: ["كسمك", "كس امك", "كس أمك", "kosomak", "kos omak", "kus omak"],
    sourceLang: "العربية العامية",
    toneWarning: "تنبيه: شتيمة / كلام قاسٍ",
    ar: {
      text: "كسمك (شتيمة قاسية جداً)",
      pronunciation: "Kos omak",
      explanation: "شتيمة عربية عامية قاسية جداً تمسّ الأم.",
    },
    en: {
      text: "fuck your mother / your mother's pussy",
      pronunciation: "فَك يور ماذر",
      explanation: "شتيمة عامية شديدة القسوة تمسّ الأم وتُقال في الغضب الشديد.",
    },
    tr: { text: "ananın amı", pronunciation: "ananın amı" },
    fr: { text: "nique ta mère", pronunciation: "nik ta mer" },
    es: { text: "la concha de tu madre", pronunciation: "la koncha" },
    de: { text: "fick deine Mutter", pronunciation: "fik daine mutter" },
  },
  {
    keys: ["motherfucker", "mother fucker", "mofo", "ينعل امك", "يلعن امك"],
    sourceLang: "English Slang",
    toneWarning: "تنبيه: شتيمة / كلام قاسٍ",
    ar: {
      text: "يا ابن العاهرة / شتيمة قاسية للأم",
      pronunciation: "Ma-ther-fa-ker",
      explanation: "من أقسى الشتائم في اللغة الإنجليزية وتُستخدم للإهانة الشديدة أو الغضب.",
    },
    en: {
      text: "motherfucker",
      pronunciation: "ماذرفكر",
      explanation: "شتيمة إنجليزية شديدة القسوة والبذاءة.",
    },
    tr: { text: "orospu çocuğu", pronunciation: "orospu choju" },
    fr: { text: "fils de pute / enculé", pronunciation: "fis de put" },
    es: { text: "hijo de puta", pronunciation: "ikho de puta" },
    de: { text: "Hurensohn / Wichser", pronunciation: "hurenzon" },
  },
  {
    keys: ["fuck you", "fuck off", "f u", "f*ck you", "تبا لك", "اللعنة عليك", "يلعنك"],
    sourceLang: "English / Arabic Slang",
    toneWarning: "تنبيه: شتيمة / كلام قاسٍ",
    ar: {
      text: "اللعنة عليك / انقلع (شتيمة قاسية)",
      pronunciation: "فَك يو",
      explanation: "شتيمة إنجليزية قاسية جداً تُستخدم للسب أو طرد الشخص بغضب.",
    },
    en: {
      text: "fuck you",
      pronunciation: "فَك يو",
      explanation: "شتيمة إنجليزية مباشرة شديدة القسوة.",
    },
    tr: { text: "siktir git", pronunciation: "siktir git" },
    fr: { text: "va te faire foutre", pronunciation: "va te fer futr" },
    es: { text: "vete a la mierda / jódete", pronunciation: "khodete" },
    de: { text: "fick dich", pronunciation: "fik dikh" },
  },
  {
    keys: ["fuck", "fucking", "fucked", "نيك", "تبا", "اللعنة", "يلعن", "منيك", "متناك"],
    sourceLang: "English / Arabic Slang",
    toneWarning: "تنبيه: شتيمة / كلام قاسٍ",
    ar: {
      text: "اللعنة / نيك",
      pronunciation: "فَك",
      explanation: "لفظ إنجليزي بذيء يُستخدم للشتم أو التعجب الغاضب.",
    },
    en: {
      text: "fuck",
      pronunciation: "فَك",
      explanation: "لفظ عامي بذيء وشتيمة إنجليزية شائعة.",
    },
    tr: { text: "sik / siktir", pronunciation: "siktir" },
    fr: { text: "putain / foutre", pronunciation: "putan" },
    es: { text: "joder", pronunciation: "khoder" },
    de: { text: "ficken / scheiße", pronunciation: "fiken" },
  },
  {
    keys: ["bitch", "bitches", "شرموطة", "شرموطه", "عاهرة", "قحبة", "كلبة"],
    sourceLang: "English / Arabic Slang",
    toneWarning: "تنبيه: شتيمة / كلام قاسٍ",
    ar: {
      text: "عاهرة / شرموطة / كلبة",
      pronunciation: "بيتش",
      explanation: "لفظ مسيء جداً وشتيمة مباشرة تُستخدم لإهانة الشخص.",
    },
    en: {
      text: "bitch",
      pronunciation: "بيتش",
      explanation: "شتيمة إنجليزية بذيئة ومباشرة.",
    },
    tr: { text: "orospu / kaltak", pronunciation: "orospu" },
    fr: { text: "salope / chienne", pronunciation: "salop" },
    es: { text: "perra / puta", pronunciation: "puta" },
    de: { text: "Schlampe", pronunciation: "shlampe" },
  },
  {
    keys: ["whore", "slut", "hoe", "مومس", "فاجرة"],
    sourceLang: "English / Arabic Slang",
    toneWarning: "تنبيه: شتيمة / كلام قاسٍ",
    ar: {
      text: "عاهرة / شرموطة",
      pronunciation: "هور / سلات",
      explanation: "شتيمة أخلاقية قاسية ومهينة جداً.",
    },
    en: {
      text: "whore / slut",
      pronunciation: "هور",
      explanation: "شتيمة إنجليزية قاسية وتعني عاهرة.",
    },
    tr: { text: "fahişe / orospu", pronunciation: "orospu" },
    fr: { text: "pute", pronunciation: "put" },
    es: { text: "puta / zorra", pronunciation: "puta" },
    de: { text: "Hure", pronunciation: "hure" },
  },
  {
    keys: ["asshole", "ass hole", "a-hole", "عرص", "سافل", "حقير", "وقح", "نذل"],
    sourceLang: "English / Arabic Slang",
    toneWarning: "تنبيه: شتيمة / كلام قاسٍ",
    ar: {
      text: "حقير / سافل / عرص",
      pronunciation: "آسهول",
      explanation: "شتيمة مباشرة تُقال لوصف شخص بأنه سيء الأخلاق أو مؤذٍ.",
    },
    en: {
      text: "asshole",
      pronunciation: "آسهول",
      explanation: "شتيمة إنجليزية تعني شخص حقير أو وقح.",
    },
    tr: { text: "götveren / şerefsiz", pronunciation: "sherefsiz" },
    fr: { text: "connard", pronunciation: "konar" },
    es: { text: "imbécil / cabrón", pronunciation: "kabron" },
    de: { text: "Arschloch", pronunciation: "arshlokh" },
  },
  {
    keys: ["bastard", "son of a bitch", "sob", "ابن حرام", "ابن الحرام", "ابن الكلب", "ابن كلب", "ابن شرموطة"],
    sourceLang: "English / Arabic Slang",
    toneWarning: "تنبيه: شتيمة / كلام قاسٍ",
    ar: {
      text: "ابن حرام / نذل / ابن الكلب",
      pronunciation: "باسترد / صن أوف أ بيتش",
      explanation: "شتيمة قاسية تُستخدم للإهانة المباشرة.",
    },
    en: {
      text: "bastard / son of a bitch",
      pronunciation: "باسترد",
      explanation: "شتيمة قاسية بمعنى نذل أو ابن حرام.",
    },
    tr: { text: "piç / orospu çocuğu", pronunciation: "pich" },
    fr: { text: "bâtard / fils de pute", pronunciation: "batar" },
    es: { text: "bastardo / hijo de puta", pronunciation: "bastardo" },
    de: { text: "Bastard", pronunciation: "bastard" },
  },
  {
    keys: ["dick", "cock", "prick", "زبي", "زب", "ايري", "أيري", "عير", "طيز", "مؤخرة", "ass"],
    sourceLang: "English / Arabic Slang",
    toneWarning: "تنبيه: شتيمة / كلام قاسٍ",
    ar: {
      text: "زب / أير / طيز (شتيمة بذيئة)",
      pronunciation: "ديك / كوك",
      explanation: "لفظ عامي بذيء يشير إلى الأعضاء الحساسة ويُستخدم في الشتائم.",
    },
    en: {
      text: "dick / cock / ass",
      pronunciation: "ديك",
      explanation: "لفظ إنجليزي بذيء يُستخدم للشتم أو الإهانة.",
    },
    tr: { text: "yarak / sik / göt", pronunciation: "yarak" },
    fr: { text: "bite / cul", pronunciation: "bit" },
    es: { text: "polla / culo", pronunciation: "poya" },
    de: { text: "Schwanz / Arsch", pronunciation: "shvantz" },
  },
  {
    keys: ["suck my dick", "suck it", "kiss my ass", "مص زبي", "مص ايري", "الحس طيزي"],
    sourceLang: "English Slang",
    toneWarning: "تنبيه: شتيمة / كلام قاسٍ",
    ar: {
      text: "مص زبي / اذهب للجحيم (شتيمة بذيئة جداً)",
      pronunciation: "ساك ماي ديك",
      explanation: "عبارة سب إنجليزية بذيئة جداً تُستخدم للإهانة والاستفزاز.",
    },
    en: {
      text: "suck my dick",
      pronunciation: "ساك ماي ديك",
      explanation: "عبارة سب إنجليزية بذيئة ومهينة.",
    },
  },
  {
    keys: ["shit", "bullshit", "piece of shit", "خرا", "زق", "زبالة", "تفه", "قرف"],
    sourceLang: "English / Arabic Slang",
    toneWarning: "تنبيه: كلام قاسٍ",
    ar: {
      text: "خرا / هراء / حثالة",
      pronunciation: "شيت / بولشيت",
      explanation: "كلمة بذيئة تُقال للتعبير عن القرف أو الإهانة أو التكذيب.",
    },
    en: {
      text: "shit / piece of shit",
      pronunciation: "شيت",
      explanation: "لفظ بذيء يعني خرا أو هراء أو حثالة.",
    },
    tr: { text: "bok / saçmalık", pronunciation: "bok" },
    fr: { text: "merde", pronunciation: "merd" },
    es: { text: "mierda", pronunciation: "mierda" },
    de: { text: "Scheiße", pronunciation: "shaise" },
  },
  {
    keys: ["faggot", "fag", "gay", "خول", "لوطي", "مخنث", "شاذ"],
    sourceLang: "English / Arabic Slang",
    toneWarning: "تنبيه: شتيمة / كلام قاسٍ",
    ar: {
      text: "شاذ / خول (تُستخدم كشتيمة مهينة)",
      pronunciation: "فاغوت",
      explanation: "كلمة قد تُستخدم في الشوارع كشتيمة أو إهانة مباشرة.",
    },
    en: {
      text: "faggot / gay",
      pronunciation: "فاغوت",
      explanation: "كلمة عامية تُستخدم أحياناً كإهانة.",
    },
  },
  {
    keys: ["idiot", "stupid", "moron", "dumb", "retard", "fool", "loser", "غبي", "أحمق", "احمق", "تافه", "حمار", "بليد", "فاشل", "متخلف"],
    sourceLang: "English / Arabic",
    toneWarning: "تنبيه: شتيمة / كلام قاسٍ",
    ar: {
      text: "غبي / أحمق / متخلف / فاشل",
      pronunciation: "إيديوت / ستيوبيد",
      explanation: "كلمة مهينة تُقال لتقليل شأن الشخص أو وصفه بالغباء.",
    },
    en: {
      text: "idiot / stupid / loser",
      pronunciation: "إيديوت",
      explanation: "كلمة مهينة تعني غبي أو أحمق أو فاشل.",
    },
    tr: { text: "aptal / salak", pronunciation: "aptal" },
    fr: { text: "idiot / stupide", pronunciation: "idyo" },
    es: { text: "idiota / estúpido", pronunciation: "idyota" },
    de: { text: "Idiot / dumm", pronunciation: "idyot" },
  },
  {
    keys: ["coward", "pussycat", "chicken", "جبان", "خائف", "رعديد"],
    sourceLang: "English / Arabic",
    toneWarning: "تنبيه: كلام قاسٍ",
    ar: {
      text: "جبان",
      pronunciation: "كاوورد",
      explanation: "وصف مهين يعني أن الشخص جبان أو خائف.",
    },
    en: {
      text: "coward",
      pronunciation: "كاوورد",
      explanation: "تعني جبان.",
    },
  },
  {
    keys: ["shut up", "stfu", "shut the fuck up", "اسكت", "اخرس", "انطم", "سد فمك", "اكل خرا"],
    sourceLang: "English / Arabic",
    toneWarning: "تنبيه: كلام قاسٍ",
    ar: {
      text: "اخرس / سد فمك",
      pronunciation: "شات أب",
      explanation: "أمر غاضب وقاسٍ يعني اصمت فوراً.",
    },
    en: {
      text: "shut up / shut the fuck up",
      pronunciation: "شات أب",
      explanation: "عبارة غاضبة تعني اخرس.",
    },
    tr: { text: "kapa çeneni / sus", pronunciation: "sus" },
    fr: { text: "ta gueule / tais-toi", pronunciation: "ta gol" },
    es: { text: "cállate", pronunciation: "kayate" },
    de: { text: "halt die Klappe", pronunciation: "halt di klape" },
  },
  {
    keys: ["go to hell", "damn you", "damn", "اذهب للجحيم", "الى الجحيم", "إلى الجحيم", "ينعل", "جهنم"],
    sourceLang: "English / Arabic",
    toneWarning: "تنبيه: كلام قاسٍ",
    ar: {
      text: "اذهب إلى الجحيم / تباً لك",
      pronunciation: "غو تو هيل",
      explanation: "عبارة غضب ودعاء بالسوء على الشخص.",
    },
    en: {
      text: "go to hell / damn you",
      pronunciation: "غو تو هيل",
      explanation: "عبارة غاضبة تعني اذهب إلى الجحيم.",
    },
  },
  {
    keys: ["dog", "pig", "donkey", "animal", "كلب", "خنزير", "حيوان", "بهيمة"],
    sourceLang: "English / Arabic",
    toneWarning: "تنبيه: قد يُستخدم كإهانة",
    ar: {
      text: "كلب / خنزير / حيوان",
      pronunciation: "دوغ / بيغ",
      explanation: "أسماء حيوانات تُستخدم كثيراً في الشتائم المباشرة.",
    },
    en: {
      text: "dog / pig / animal",
      pronunciation: "دوغ / بيغ",
      explanation: "قد تُستخدم حرفياً أو كإهانة قاسية للشخص.",
    },
  },
  {
    keys: ["liar", "cheater", "scumbag", "jerk", "trash", "كذاب", "خائن", "منافق", "زباله"],
    sourceLang: "English / Arabic",
    toneWarning: "تنبيه: كلام قاسٍ",
    ar: {
      text: "كذاب / خائن / حقير / حثالة",
      pronunciation: "لاير / جيرك",
      explanation: "اتهام مباشر بالكذب أو الخيانة أو دناءة الأخلاق.",
    },
    en: {
      text: "liar / scumbag / trash",
      pronunciation: "لاير",
      explanation: "اتهام بالكذب أو الإهانة.",
    },
  },
  {
    keys: ["kill", "i will kill you", "kill you", "die", "اقتل", "سأقتلك", "موت", "مت"],
    sourceLang: "English / Arabic",
    toneWarning: "تنبيه: تهديد / كلام قاسٍ",
    ar: {
      text: "يقتل / سأقتلك / موت",
      pronunciation: "كيل يو",
      explanation: "تهديد مباشر أو تعبير عن غضب شديد.",
    },
    en: {
      text: "kill / I will kill you",
      pronunciation: "كيل يو",
      explanation: "لفظ يحمل تهديداً أو غضباً.",
    },
  },
  {
    keys: ["hate", "i hate you", "أكرهك", "اكرهك", "بكرهك"],
    sourceLang: "English / Arabic",
    toneWarning: "كلام غاضب",
    ar: {
      text: "أكره / أنا أكرهك",
      pronunciation: "آي هيت يو",
      explanation: "تعبير صريح عن الكره والنفور.",
    },
    en: {
      text: "hate / I hate you",
      pronunciation: "هيت",
      explanation: "تعني أكرهك.",
    },
  },
  {
    keys: ["you", "u", "أنت", "انت", "انتي", "أنتِ"],
    sourceLang: "English / Arabic",
    toneWarning: "عادي",
    ar: {
      text: "أنت",
      pronunciation: "يو",
      explanation: "ضمير المخاطب المفرد أو الجمع.",
    },
    en: {
      text: "you",
      pronunciation: "يو",
      explanation: "ضمير المخاطب.",
    },
  },
  {
    keys: ["are", "is", "am", "be"],
    sourceLang: "English",
    toneWarning: "عادي",
    ar: {
      text: "تكون / يكون / هو",
      pronunciation: "آر / إز",
      explanation: "فعل كينونة في الإنجليزية.",
    },
    en: {
      text: "are / is",
      pronunciation: "آر",
      explanation: "فعل كينونة.",
    },
  },
  {
    keys: ["me", "i", "أنا", "انا"],
    sourceLang: "English / Arabic",
    toneWarning: "عادي",
    ar: {
      text: "أنا",
      pronunciation: "آي / مي",
      explanation: "ضمير المتكلم.",
    },
    en: {
      text: "I / me",
      pronunciation: "آي",
      explanation: "ضمير المتكلم.",
    },
  },
  {
    keys: ["he", "him", "هو"],
    sourceLang: "English / Arabic",
    toneWarning: "عادي",
    ar: { text: "هو", pronunciation: "هي", explanation: "ضمير الغائب المذكر." },
    en: { text: "he", pronunciation: "هي", explanation: "ضمير الغائب المذكر." },
  },
  {
    keys: ["she", "her", "هي"],
    sourceLang: "English / Arabic",
    toneWarning: "عادي",
    ar: { text: "هي", pronunciation: "شي", explanation: "ضمير الغائب المؤنث." },
    en: { text: "she", pronunciation: "شي", explanation: "ضمير الغائب المؤنث." },
  },
  {
    keys: ["your", "my", "his", "her"],
    sourceLang: "English",
    toneWarning: "عادي",
    ar: { text: "خاصتك / لي", pronunciation: "يور / ماي", explanation: "ضمير ملكية." },
    en: { text: "your / my", pronunciation: "يور", explanation: "ضمير ملكية." },
  },
  {
    keys: ["a", "an", "the"],
    sourceLang: "English",
    toneWarning: "عادي",
    ar: { text: "", pronunciation: "", explanation: "أداة تعريف/تنكير." },
    en: { text: "the", pronunciation: "ذا", explanation: "أداة تعريف." },
  },
  {
    keys: ["حبيب", "حبيبي", "حبيبتي", "habib", "habibi", "love", "darling", "baby"],
    sourceLang: "العربية / الإنجليزية",
    toneWarning: "عادي",
    ar: {
      text: "حبيب / حبيبي",
      pronunciation: "Habib / Habibi",
      explanation: "كلمة محبة ومودة تعني الشخص المحبوب أو العزيز.",
    },
    en: {
      text: "beloved / darling / my love",
      pronunciation: "دارلينغ / ماي لوف",
      explanation: "تعني باللغة الإنجليزية: حبيب، عزيز، أو محبوب.",
    },
    tr: { text: "sevgilim / canım", pronunciation: "sevgilim" },
    fr: { text: "mon amour / chéri", pronunciation: "mon amur" },
    es: { text: "querido / amor", pronunciation: "kerido" },
    de: { text: "Liebling / Schatz", pronunciation: "shatz" },
  },
  {
    keys: ["مرحبا", "اهلا", "أهلا", "السلام عليكم", "hello", "hi", "hey"],
    sourceLang: "العربية / الإنجليزية",
    toneWarning: "عادي",
    ar: {
      text: "مرحباً / أهلاً بك",
      pronunciation: "Marhaban",
      explanation: "تحية ترحيبية شائعة.",
    },
    en: {
      text: "Hello / Welcome",
      pronunciation: "هيلو",
      explanation: "تحية ترحيبية تعني مرحباً.",
    },
    tr: { text: "Merhaba", pronunciation: "merhaba" },
    fr: { text: "Bonjour", pronunciation: "bonjur" },
    es: { text: "Hola", pronunciation: "ola" },
    de: { text: "Hallo", pronunciation: "halo" },
  },
  {
    keys: ["شكرا", "شكراً", "يسلمو", "thanks", "thank you"],
    sourceLang: "العربية / الإنجليزية",
    toneWarning: "عادي",
    ar: {
      text: "شكراً لك",
      pronunciation: "Shukran lak",
      explanation: "عبارة شكر وتقدير.",
    },
    en: {
      text: "Thank you",
      pronunciation: "ثانك يو",
      explanation: "عبارة شكر تعني شكراً لك.",
    },
    tr: { text: "Teşekkürler", pronunciation: "teshekkurler" },
    fr: { text: "Merci", pronunciation: "mersi" },
    es: { text: "Gracias", pronunciation: "grasyas" },
    de: { text: "Danke", pronunciation: "danke" },
  },
  {
    keys: ["how are you", "كيف حالك", "شلونك", "كيفك"],
    sourceLang: "العربية / الإنجليزية",
    toneWarning: "عادي",
    ar: { text: "كيف حالك؟", pronunciation: "هاو آر يو؟", explanation: "سؤال عن الحال." },
    en: { text: "How are you?", pronunciation: "هاو آر يو", explanation: "سؤال عن الحال." },
  },
  {
    keys: ["yes", "yeah", "نعم", "ايه", "اي"],
    sourceLang: "العربية / الإنجليزية",
    toneWarning: "عادي",
    ar: { text: "نعم", pronunciation: "يس", explanation: "للموافقة." },
    en: { text: "Yes", pronunciation: "يس", explanation: "للموافقة." },
  },
  {
    keys: ["no", "nope", "لا", "كلا"],
    sourceLang: "العربية / الإنجليزية",
    toneWarning: "عادي",
    ar: { text: "لا", pronunciation: "نو", explanation: "للرفض." },
    en: { text: "No", pronunciation: "نو", explanation: "للرفض." },
  },
  {
    keys: ["what", "ماذا", "شو", "ايش"],
    sourceLang: "العربية / الإنجليزية",
    toneWarning: "عادي",
    ar: { text: "ماذا / شو؟", pronunciation: "وات", explanation: "أداة استفهام." },
    en: { text: "What?", pronunciation: "وات", explanation: "أداة استفهام." },
  },
  {
    keys: ["why", "لماذا", "ليش"],
    sourceLang: "العربية / الإنجليزية",
    toneWarning: "عادي",
    ar: { text: "لماذا / ليش؟", pronunciation: "واي", explanation: "أداة استفهام عن السبب." },
    en: { text: "Why?", pronunciation: "واي", explanation: "أداة استفهام." },
  },
  {
    keys: ["who", "من", "مين"],
    sourceLang: "العربية / الإنجليزية",
    toneWarning: "عادي",
    ar: { text: "من؟", pronunciation: "هو", explanation: "أداة استفهام عن الشخص." },
    en: { text: "Who?", pronunciation: "هو", explanation: "أداة استفهام." },
  },
  {
    keys: ["where", "أين", "وين"],
    sourceLang: "العربية / الإنجليزية",
    toneWarning: "عادي",
    ar: { text: "أين؟", pronunciation: "وير", explanation: "أداة استفهام عن المكان." },
    en: { text: "Where?", pronunciation: "وير", explanation: "أداة استفهام." },
  },
  {
    keys: ["أين بوابة الصعود إلى الطائرة من فضلك؟"],
    sourceLang: "العربية",
    toneWarning: "عادي",
    ar: {
      text: "أين بوابة الصعود إلى الطائرة من فضلك؟",
      pronunciation: "Ayna bawwabat as-su'ud?",
      explanation: "سؤال للسفر والمطارات.",
    },
    en: {
      text: "Where is the boarding gate, please?",
      pronunciation: "وير إز ذا بوردينغ غيت بليز؟",
      explanation: "سؤال عن بوابة الصعود إلى الطائرة.",
    },
  },
  {
    keys: ["كم تستغرق الرحلة إلى وسط المدينة؟"],
    sourceLang: "العربية",
    toneWarning: "عادي",
    ar: {
      text: "كم تستغرق الرحلة إلى وسط المدينة؟",
      pronunciation: "Kam tastaghriq ar-rihla?",
      explanation: "سؤال عن مدة الطريق.",
    },
    en: {
      text: "How long does the trip to downtown take?",
      pronunciation: "هاو لونغ دَز ذا تريب تو داونتاون تيك؟",
      explanation: "سؤال عن مدة الوصول إلى وسط المدينة.",
    },
  },
  {
    keys: ["هل يمكنك إرشادي إلى أقرب محطة قطار؟"],
    sourceLang: "العربية",
    toneWarning: "عادي",
    ar: {
      text: "هل يمكنك إرشادي إلى أقرب محطة قطار؟",
      pronunciation: "Hal yumkinuka irshadi?",
      explanation: "طلب إرشاد لأقرب محطة قطار.",
    },
    en: {
      text: "Can you direct me to the nearest train station?",
      pronunciation: "كان يو دايركت مي تو ذا نيرست ترين ستيشن؟",
      explanation: "سؤال عن أقرب محطة قطار.",
    },
  },
  {
    keys: ["لدي حجز باسمي، أود تسجيل الدخول."],
    sourceLang: "العربية",
    toneWarning: "عادي",
    ar: {
      text: "لدي حجز باسمي، أود تسجيل الدخول.",
      pronunciation: "Ladayya hajz bismi",
      explanation: "عبارة لتسجيل الوصول في الفندق.",
    },
    en: {
      text: "I have a reservation under my name, I would like to check in.",
      pronunciation: "آي هاف أ ريزرفيشن أندر ماي نيم",
      explanation: "عبارة تسجيل الدخول في الفندق.",
    },
  },
  {
    keys: ["أحتاج إلى طبيب أو أقرب صيدلية بشكل عاجل."],
    sourceLang: "العربية",
    toneWarning: "عادي",
    ar: {
      text: "أحتاج إلى طبيب أو أقرب صيدلية بشكل عاجل.",
      pronunciation: "Ahtaj ila tabib",
      explanation: "عبارة طوارئ طبية.",
    },
    en: {
      text: "I urgently need a doctor or the nearest pharmacy.",
      pronunciation: "آي أرجنتلي نيد أ دكتور",
      explanation: "طلب طبيب أو صيدلية بشكل عاجل.",
    },
  },
];

function normalizeKey(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[\u0640\u064B-\u065F]/g, "")
    .replace(/[؟?!.,،;:"'()[\]{}]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function getEntryForTarget(entry: OfflineEntry, targetCode: string): InstantTranslationResult {
  if (targetCode === "en") {
    return {
      translatedText: entry.en.text,
      literalExplanation: entry.en.explanation,
      toneWarning: entry.toneWarning,
      pronunciation: entry.en.pronunciation,
      detectedLanguage: entry.sourceLang,
    };
  }
  if (targetCode === "ar") {
    return {
      translatedText: entry.ar.text,
      literalExplanation: entry.ar.explanation,
      toneWarning: entry.toneWarning,
      pronunciation: entry.ar.pronunciation,
      detectedLanguage: entry.sourceLang,
    };
  }

  const other =
    targetCode === "tr"
      ? entry.tr
      : targetCode === "fr"
        ? entry.fr
        : targetCode === "es"
          ? entry.es
          : targetCode === "de"
            ? entry.de
            : undefined;

  if (other) {
    return {
      translatedText: other.text,
      literalExplanation: entry.ar.explanation,
      toneWarning: entry.toneWarning,
      pronunciation: other.pronunciation,
      detectedLanguage: entry.sourceLang,
    };
  }

  return {
    translatedText: entry.en.text,
    literalExplanation: entry.ar.explanation,
    toneWarning: entry.toneWarning,
    pronunciation: entry.en.pronunciation,
    detectedLanguage: entry.sourceLang,
  };
}

export function lookupOfflineLexicon(
  rawText: string,
  targetCode: string
): InstantTranslationResult | null {
  const key = normalizeKey(rawText);
  if (!key) return null;

  const exactEntry = OFFLINE_LEXICON.find((item) =>
    item.keys.some((k) => normalizeKey(k) === key)
  );
  if (exactEntry) {
    return getEntryForTarget(exactEntry, targetCode);
  }

  // Multi-word / sentence offline matching (3-gram, 2-gram, 1-gram)
  const words = key.split(" ").filter(Boolean);
  if (words.length <= 1) return null;

  const translatedParts: string[] = [];
  const explanations: string[] = [];
  let matchedCount = 0;
  let harshWarning = "";
  let detectedSource = "كشف تلقائي";

  let i = 0;
  while (i < words.length) {
    let matchedSpan = 0;
    let matchedEntry: OfflineEntry | undefined;

    for (let span = Math.min(4, words.length - i); span >= 1; span--) {
      const slice = words.slice(i, i + span).join(" ");
      const found = OFFLINE_LEXICON.find((item) =>
        item.keys.some((k) => normalizeKey(k) === slice)
      );
      if (found) {
        matchedSpan = span;
        matchedEntry = found;
        break;
      }
    }

    if (matchedEntry && matchedSpan > 0) {
      matchedCount++;
      const res = getEntryForTarget(matchedEntry, targetCode);
      if (res.translatedText.trim()) {
        translatedParts.push(res.translatedText.split("/")[0].trim());
      }
      if (matchedEntry.toneWarning !== "عادي") {
        harshWarning = matchedEntry.toneWarning;
        explanations.push(res.literalExplanation);
      }
      detectedSource = matchedEntry.sourceLang;
      i += matchedSpan;
    } else {
      translatedParts.push(words[i]);
      i += 1;
    }
  }

  if (matchedCount === 0) return null;

  return {
    translatedText: translatedParts.join(" ").replace(/\s+/g, " ").trim(),
    literalExplanation:
      explanations[0] ||
      "تمت الترجمة الفورية عبر القاموس المدمج في التطبيق.",
    toneWarning: harshWarning || "عادي",
    pronunciation: "",
    detectedLanguage: detectedSource,
  };
}

export async function translateTextWithFallback(
  text: string,
  targetCode: string,
  targetName: string
): Promise<InstantTranslationResult> {
  const cleanKey = normalizeKey(text);

  // Enforce exact requested mapping for كس <-> pussy in all cases
  if (
    (cleanKey === "كس" || cleanKey === "كـس") &&
    targetCode === "en"
  ) {
    return (
      lookupOfflineLexicon(text, "en") ?? {
        translatedText: "pussy",
        literalExplanation:
          "ترجمة كلمة «كس» بالإنجليزية هي «pussy» — لفظ عامي بذيء.",
        toneWarning: "تنبيه: شتيمة / كلام قاسٍ",
        pronunciation: "pʊsi",
        detectedLanguage: "العربية",
      }
    );
  }
  if (cleanKey === "pussy" && targetCode === "ar") {
    return (
      lookupOfflineLexicon(text, "ar") ?? {
        translatedText: "كس",
        literalExplanation:
          "لفظ عامي بذيء يشير إلى العضو التناسلي الأنثوي ويستخدم كشتيمة.",
        toneWarning: "تنبيه: شتيمة / كلام قاسٍ",
        pronunciation: "Kuss",
        detectedLanguage: "English",
      }
    );
  }

  try {
    const data = await fetchApiJson<Partial<InstantTranslationResult>>(
      "/api/translate-text",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: text.trim(),
          targetLanguageCode: targetCode,
          targetLanguageName: targetName,
        }),
      }
    );
    return {
      translatedText: data.translatedText || "",
      literalExplanation: data.literalExplanation || "",
      toneWarning: data.toneWarning || "عادي",
      pronunciation: data.pronunciation || "",
      detectedLanguage: data.detectedLanguage || "كشف تلقائي",
    };
  } catch (err: unknown) {
    const offline = lookupOfflineLexicon(text, targetCode);
    if (offline) {
      return offline;
    }
    if (err instanceof ApiTransportError && err.isOfflineOrUnlinked) {
      throw new Error(
        "خدمة الترجمة السحابية غير متصلة حالياً. تأكد من اتصالك بالإنترنت أو جرّب البحث في القاموس الفوري."
      );
    }
    throw err;
  }
}
