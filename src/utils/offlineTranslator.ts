import { ApiTransportError, fetchApiJson } from "./apiClient";

export interface InstantTranslationResult {
  translatedText: string;
  literalExplanation: string;
  toneWarning: string;
  pronunciation: string;
  detectedLanguage: string;
}

interface OfflineEntry {
  keys: string[];
  sourceLang: string;
  toneWarning: string;
  ar: { text: string; pronunciation: string; explanation: string };
  en: { text: string; pronunciation: string; explanation: string };
  tr?: { text: string; pronunciation: string };
  fr?: { text: string; pronunciation: string };
  es?: { text: string; pronunciation: string };
  de?: { text: string; pronunciation: string };
}

const OFFLINE_LEXICON: OfflineEntry[] = [
  {
    keys: ["pussy", "كس", "كـس", "كسم", "kos", "kuss", "kus"],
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
    keys: ["fuck", "fuck you", "fucking", "نيك", "تبا", "اللعنة", "يلعن"],
    sourceLang: "English / Arabic Slang",
    toneWarning: "تنبيه: شتيمة / كلام قاسٍ",
    ar: {
      text: "اللعنة عليك / نيك",
      pronunciation: "Al-la'na alayk",
      explanation: "شتيمة إنجليزية قاسية جداً تُستخدم للسب أو الغضب الشديد.",
    },
    en: {
      text: "fuck / fuck you",
      pronunciation: "فَك يو",
      explanation: "شتيمة إنجليزية شديدة القسوة تعبر عن الإهانة أو الغضب.",
    },
    tr: { text: "siktir git", pronunciation: "siktir git" },
    fr: { text: "va te faire foutre", pronunciation: "va te fer futr" },
    es: { text: "jódete", pronunciation: "khodete" },
    de: { text: "fick dich", pronunciation: "fik dikh" },
  },
  {
    keys: ["bitch", "شرموطة", "عاهرة", "قحبة", "كلبة"],
    sourceLang: "English / Arabic Slang",
    toneWarning: "تنبيه: شتيمة / كلام قاسٍ",
    ar: {
      text: "عاهرة / كلبة / شرموطة",
      pronunciation: "Ahira / Kalba",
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
    keys: ["asshole", "عرص", "سافل", "حقير"],
    sourceLang: "English / Arabic Slang",
    toneWarning: "تنبيه: شتيمة / كلام قاسٍ",
    ar: {
      text: "حقير / سافل / عرص",
      pronunciation: "Haqeer / Safil",
      explanation: "شتيمة مباشرة تُقال لوصف شخص بأنه سيء الأخلاق أو مؤذٍ.",
    },
    en: {
      text: "asshole",
      pronunciation: "آسهول",
      explanation: "شتيمة إنجليزية تعني شخص حقير أو وقح.",
    },
  },
  {
    keys: ["bastard", "ابن حرام", "نذل", "ابن الكلب", "son of a bitch"],
    sourceLang: "English / Arabic Slang",
    toneWarning: "تنبيه: شتيمة / كلام قاسٍ",
    ar: {
      text: "ابن حرام / نذل / ابن الكلب",
      pronunciation: "Ibn haram / Nadhl",
      explanation: "شتيمة قاسية تُستخدم للإهانة المباشرة.",
    },
    en: {
      text: "bastard / son of a bitch",
      pronunciation: "باسترد",
      explanation: "شتيمة قاسية بمعنى نذل أو ابن حرام.",
    },
  },
  {
    keys: ["dick", "cock", "زبي", "زب", "ايري", "أيري"],
    sourceLang: "English / Arabic Slang",
    toneWarning: "تنبيه: شتيمة / كلام قاسٍ",
    ar: {
      text: "زب / أير (العضو الذكري)",
      pronunciation: "Zibb",
      explanation: "لفظ عامي بذيء يشير إلى العضو التناسلي الذكري ويُستخدم في الشتائم.",
    },
    en: {
      text: "dick / cock",
      pronunciation: "ديك",
      explanation: "لفظ إنجليزي بذيء يشير إلى العضو التناسلي الذكري أو شخص وقح.",
    },
  },
  {
    keys: ["whore", "slut", "شرموطه", "مومس"],
    sourceLang: "English / Arabic Slang",
    toneWarning: "تنبيه: شتيمة / كلام قاسٍ",
    ar: {
      text: "عاهرة / شرموطة",
      pronunciation: "Ahira / Sharmuta",
      explanation: "شتيمة أخلاقية قاسية ومهينة جداً.",
    },
    en: {
      text: "whore / slut",
      pronunciation: "هور",
      explanation: "شتيمة إنجليزية قاسية وتعني عاهرة.",
    },
  },
  {
    keys: ["idiot", "stupid", "moron", "غبي", "أحمق", "احمق", "تافه"],
    sourceLang: "English / Arabic",
    toneWarning: "تنبيه: شتيمة / كلام قاسٍ",
    ar: {
      text: "غبي / أحمق",
      pronunciation: "Ghabi / Ahmaq",
      explanation: "كلمة مهينة تُقال لتقليل شأن الشخص أو وصفه بالغباء.",
    },
    en: {
      text: "idiot / stupid",
      pronunciation: "إيديوت",
      explanation: "كلمة مهينة تعني غبي أو أحمق.",
    },
  },
  {
    keys: ["حبيب", "حبيبي", "habib", "habibi", "love", "darling"],
    sourceLang: "العربية",
    toneWarning: "عادي",
    ar: {
      text: "حبيب / حبيبي",
      pronunciation: "Habib / Habibi",
      explanation: "كلمة محبة ومودة تعني الشخص المحبوب أو العزيز.",
    },
    en: {
      text: "beloved / darling / my dear",
      pronunciation: "بيلوفد / دارلينغ",
      explanation: "تعني باللغة الإنجليزية: حبيب، عزيز، أو محبوب.",
    },
    tr: { text: "sevgilim / canım", pronunciation: "sevgilim" },
    fr: { text: "mon amour / chéri", pronunciation: "mon amur" },
    es: { text: "querido / amor", pronunciation: "kerido" },
    de: { text: "Liebling / Schatz", pronunciation: "shatz" },
  },
  {
    keys: ["مرحبا", "اهلا", "أهلا", "السلام عليكم", "hello", "hi"],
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
  },
  {
    keys: ["شكرا", "شكراً", "thanks", "thank you"],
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
    .replace(/\s+/g, " ");
}

export function lookupOfflineLexicon(
  rawText: string,
  targetCode: string
): InstantTranslationResult | null {
  const key = normalizeKey(rawText);
  if (!key) return null;

  const entry = OFFLINE_LEXICON.find((item) =>
    item.keys.some((k) => normalizeKey(k) === key)
  );
  if (!entry) return null;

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
        "القاموس الفوري ترجم الكلمات الأساسية، ولترجمة أي جملة جديدة داخل تطبيق أندرويد اربط رابط الخادم من «الإعدادات»."
      );
    }
    throw err;
  }
}
