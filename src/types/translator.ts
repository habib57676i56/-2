export type AppTab = "live" | "video" | "conversation" | "phrasebook" | "saved";

export interface VideoSubtitleSegment {
  startSeconds: number;
  endSeconds: number;
  originalText: string;
  translatedText: string;
  toneTag?: string;
  speakerGender?: "male" | "female" | string;
}

export interface VideoTranslationResult {
  detectedLanguage: string;
  summary: string;
  segments: VideoSubtitleSegment[];
}

export type ConnectionState =
  | "idle"
  | "connecting"
  | "listening"
  | "reconfiguring"
  | "error";

export type VoiceName = "Auto" | "Zephyr" | "Kore" | "Puck" | "Charon" | "Fenrir";

export interface LanguageOption {
  code: string;
  bcp47: string;
  arabicName: string;
  nativeName: string;
  dir: "rtl" | "ltr";
}

export interface VoiceOption {
  id: VoiceName;
  arabicName: string;
  description: string;
}

export interface TranslationTurn {
  id: string;
  inputText: string;
  outputText: string;
  sourceLabel: string;
  targetCode: string;
  targetName: string;
  timestamp: string;
  isFavorite: boolean;
  mode: "live" | "conversation" | "text" | "video";
  pronunciation?: string;
}

export interface QuickPhrase {
  id: string;
  category: "travel" | "hotel" | "dining" | "health" | "business" | "slang";
  arabic: string;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: "ar", bcp47: "ar-SA", arabicName: "العربية", nativeName: "العربية", dir: "rtl" },
  { code: "en", bcp47: "en-US", arabicName: "الإنجليزية", nativeName: "English", dir: "ltr" },
  { code: "fr", bcp47: "fr-FR", arabicName: "الفرنسية", nativeName: "Français", dir: "ltr" },
  { code: "es", bcp47: "es-ES", arabicName: "الإسبانية", nativeName: "Español", dir: "ltr" },
  { code: "de", bcp47: "de-DE", arabicName: "الألمانية", nativeName: "Deutsch", dir: "ltr" },
  { code: "tr", bcp47: "tr-TR", arabicName: "التركية", nativeName: "Türkçe", dir: "ltr" },
  { code: "it", bcp47: "it-IT", arabicName: "الإيطالية", nativeName: "Italiano", dir: "ltr" },
  { code: "pt", bcp47: "pt-PT", arabicName: "البرتغالية", nativeName: "Português", dir: "ltr" },
  { code: "ru", bcp47: "ru-RU", arabicName: "الروسية", nativeName: "Русский", dir: "ltr" },
  { code: "ja", bcp47: "ja-JP", arabicName: "اليابانية", nativeName: "日本語", dir: "ltr" },
  { code: "ko", bcp47: "ko-KR", arabicName: "الكورية", nativeName: "한국어", dir: "ltr" },
  { code: "zh", bcp47: "zh-CN", arabicName: "الصينية", nativeName: "中文", dir: "ltr" },
  { code: "hi", bcp47: "hi-IN", arabicName: "الهندية", nativeName: "हिन्दी", dir: "ltr" },
  { code: "id", bcp47: "id-ID", arabicName: "الإندونيسية", nativeName: "Bahasa Indonesia", dir: "ltr" },
  { code: "ur", bcp47: "ur-PK", arabicName: "الأردية", nativeName: "اردو", dir: "rtl" },
  { code: "fa", bcp47: "fa-IR", arabicName: "الفارسية", nativeName: "فارسی", dir: "rtl" },
  { code: "nl", bcp47: "nl-NL", arabicName: "الهولندية", nativeName: "Nederlands", dir: "ltr" },
  { code: "pl", bcp47: "pl-PL", arabicName: "البولندية", nativeName: "Polski", dir: "ltr" },
  { code: "sv", bcp47: "sv-SE", arabicName: "السويدية", nativeName: "Svenska", dir: "ltr" },
  { code: "el", bcp47: "el-GR", arabicName: "اليونانية", nativeName: "Ελληνικά", dir: "ltr" },
  { code: "th", bcp47: "th-TH", arabicName: "التايلاندية", nativeName: "ไทย", dir: "ltr" },
  { code: "vi", bcp47: "vi-VN", arabicName: "الفيتنامية", nativeName: "Tiếng Việt", dir: "ltr" },
  { code: "bn", bcp47: "bn-BD", arabicName: "البنغالية", nativeName: "বাংলা", dir: "ltr" },
  { code: "sw", bcp47: "sw-KE", arabicName: "السواحلية", nativeName: "Kiswahili", dir: "ltr" },
];

export const VOICE_OPTIONS: VoiceOption[] = [
  {
    id: "Auto",
    arabicName: "تلقائي (صوت الرجل / المرأة)",
    description: "يطابق نبرة المتحدث تلقائياً: صوت رجالي للرجل وصوت نسائي للمرأة في نفس المشهد",
  },
  { id: "Zephyr", arabicName: "زفير", description: "صوت متوازن وواضح للمحادثات اليومية" },
  { id: "Kore", arabicName: "كوري (نسائي)", description: "نبرة نسائية دافئة وهادئة للنطق الواضح" },
  { id: "Puck", arabicName: "باك", description: "صوت حيوي وسريع الاستجابة" },
  { id: "Charon", arabicName: "شارون (رجالي)", description: "نبرة رجالية عميقة ورصينة" },
  { id: "Fenrir", arabicName: "فنرير (رجالي)", description: "صوت رجالي حازم وواضح المخارج" },
];

export const PHRASE_CATEGORIES: { id: QuickPhrase["category"]; label: string }[] = [
  { id: "slang", label: "كلمات قاسية وعامية" },
  { id: "travel", label: "المطار والتنقل" },
  { id: "hotel", label: "الفندق والإقامة" },
  { id: "dining", label: "المطاعم" },
  { id: "health", label: "الصحة والطوارئ" },
  { id: "business", label: "الأعمال" },
];

export const QUICK_PHRASES: QuickPhrase[] = [
  { id: "s1", category: "slang", arabic: "pussy" },
  { id: "s2", category: "slang", arabic: "كس" },
  { id: "s3", category: "slang", arabic: "fuck you" },
  { id: "s4", category: "slang", arabic: "bitch" },
  { id: "s5", category: "slang", arabic: "asshole" },
  { id: "p1", category: "travel", arabic: "أين بوابة الصعود إلى الطائرة من فضلك؟" },
  { id: "p2", category: "travel", arabic: "كم تستغرق الرحلة إلى وسط المدينة؟" },
  { id: "p3", category: "travel", arabic: "هل يمكنك إرشادي إلى أقرب محطة قطار؟" },
  { id: "p4", category: "hotel", arabic: "لدي حجز باسمي، أود تسجيل الدخول." },
  { id: "p5", category: "hotel", arabic: "هل يتوفر اتصال إنترنت لاسلكي في الغرفة؟" },
  { id: "p6", category: "dining", arabic: "هل يحتوي هذا الطبق على مكسرات أو لحوم؟" },
  { id: "p7", category: "dining", arabic: "الفاتورة من فضلك، هل تقبلون الدفع بالبطاقة؟" },
  { id: "p8", category: "health", arabic: "أحتاج إلى طبيب أو أقرب صيدلية بشكل عاجل." },
  { id: "p9", category: "health", arabic: "لدي حساسية من هذا الدواء، أرجو المساعدة." },
  { id: "p10", category: "business", arabic: "يسعدني التعاون معكم، متى يناسبكم الاجتماع؟" },
];

export function getLanguageByCode(code: string): LanguageOption {
  return (
    SUPPORTED_LANGUAGES.find((lang) => lang.code === code) ?? SUPPORTED_LANGUAGES[1]
  );
}
