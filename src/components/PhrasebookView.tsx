import {
  AlertTriangle,
  Bookmark,
  Check,
  ClipboardPaste,
  Copy,
  Loader2,
  Send,
  Volume2,
} from "lucide-react";
import { useState } from "react";
import {
  LanguageOption,
  PHRASE_CATEGORIES,
  QUICK_PHRASES,
  QuickPhrase,
  TranslationTurn,
} from "../types/translator";
import { speakTranslatedText } from "../utils/speakText";

interface PhrasebookViewProps {
  targetLanguage: LanguageOption;
  onOpenTargetPicker: () => void;
  onSaveTurn: (turn: Omit<TranslationTurn, "id" | "timestamp">) => void;
}

interface TextTranslationResult {
  sourceText: string;
  translatedText: string;
  literalExplanation: string;
  toneWarning: string;
  pronunciation: string;
  detectedLanguage: string;
  targetCode: string;
  targetArabicName: string;
  targetBcp47: string;
  targetDir: "rtl" | "ltr";
}

export function PhrasebookView({
  targetLanguage,
  onOpenTargetPicker,
  onSaveTurn,
}: PhrasebookViewProps) {
  const [selectedCategory, setSelectedCategory] =
    useState<QuickPhrase["category"]>("travel");
  const [customText, setCustomText] = useState("");
  const [isTranslating, setIsTranslating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TextTranslationResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);

  const visiblePhrases = QUICK_PHRASES.filter(
    (p) => p.category === selectedCategory
  );

  const runTextTranslation = async (textToTranslate: string) => {
    const trimmed = textToTranslate.trim();
    if (!trimmed) return;
    const reqTarget = targetLanguage;

    setIsTranslating(true);
    setError(null);
    setSavedFlag(false);
    setResult(null);

    try {
      const response = await fetch("/api/translate-text", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: trimmed,
          targetLanguageCode: reqTarget.code,
          targetLanguageName: reqTarget.nativeName,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "تعذر ترجمة النص حالياً.");
      }
      setResult({
        sourceText: trimmed,
        translatedText: data.translatedText || "",
        literalExplanation: data.literalExplanation || "",
        toneWarning: data.toneWarning || "عادي",
        pronunciation: data.pronunciation || "",
        detectedLanguage: data.detectedLanguage || "كشف تلقائي",
        targetCode: reqTarget.code,
        targetArabicName: reqTarget.arabicName,
        targetBcp47: reqTarget.bcp47,
        targetDir: reqTarget.dir,
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "حدث خطأ غير متوقع.");
    } finally {
      setIsTranslating(false);
    }
  };

  const handlePasteAndTranslate = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip && clip.trim()) {
        setCustomText(clip.trim());
        runTextTranslation(clip.trim());
      }
    } catch {
      setError("تعذر قراءة الحافظة. الصق الكلمة يدوياً ثم اضغط ترجمة.");
    }
  };

  const handleSpeakResult = () => {
    if (!result?.translatedText) return;
    void speakTranslatedText(result.translatedText, result.targetBcp47);
  };

  const handleCopy = async () => {
    if (!result?.translatedText) return;
    try {
      await navigator.clipboard.writeText(result.translatedText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleSave = () => {
    if (!result) return;
    onSaveTurn({
      inputText: result.sourceText,
      outputText: result.translatedText,
      sourceLabel: result.detectedLanguage || "كشف تلقائي",
      targetCode: result.targetCode,
      targetName: result.targetArabicName,
      isFavorite: true,
      mode: "text",
      pronunciation: result.pronunciation,
    });
    setSavedFlag(true);
  };

  const isHarshTone = Boolean(
    result?.toneWarning &&
      (result.toneWarning.includes("شتيمة") ||
        result.toneWarning.includes("قاس") ||
        result.toneWarning.includes("تنبيه"))
  );

  return (
    <div className="space-y-5">
      {/* Custom Text Input Card */}
      <div className="bg-white dark:bg-[#181E26] rounded-3xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            ترجمة حرفية فورية للكلمات والعبارات
          </h2>
          <button
            type="button"
            onClick={onOpenTargetPicker}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#222B36] text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
          >
            إلى: {targetLanguage.arabicName}
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runTextTranslation(customText);
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <input
            type="text"
            value={customText}
            onChange={(e) => setCustomText(e.target.value)}
            placeholder="اكتب أي كلمة، شتيمة، أو تعبير عامي للترجمة الحرفية..."
            className="flex-1 min-h-[48px] px-4 rounded-2xl bg-slate-50 dark:bg-[#222B36] border border-slate-200/80 dark:border-slate-700/70 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/40"
          />
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePasteAndTranslate}
              className="min-h-[48px] px-3.5 py-2.5 rounded-2xl bg-slate-100 dark:bg-[#222B36] hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 whitespace-nowrap"
            >
              <ClipboardPaste className="w-4 h-4" />
              <span>لصق وترجمة</span>
            </button>
            <button
              type="submit"
              disabled={isTranslating || !customText.trim()}
              className="min-h-[48px] px-5 py-2.5 rounded-2xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 text-white dark:text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {isTranslating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span>ترجمة</span>
            </button>
          </div>
        </form>

        {error && (
          <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        {result && (
          <div className="p-4 rounded-2xl bg-[#EBF1F8] dark:bg-[#222B36] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>
                {result.detectedLanguage} · {result.targetArabicName}
              </span>
              <span
                className={`inline-flex items-center gap-1 font-semibold ${
                  isHarshTone
                    ? "text-rose-700 dark:text-rose-300"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                {isHarshTone && <AlertTriangle className="w-3.5 h-3.5" />}
                <span>{result.toneWarning}</span>
              </span>
            </div>

            <p
              dir={result.targetDir}
              className="text-lg font-semibold text-slate-900 dark:text-slate-100 leading-relaxed"
            >
              {result.translatedText}
            </p>

            {result.literalExplanation && (
              <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                المعنى الدقيق: {result.literalExplanation}
              </p>
            )}

            {result.pronunciation && (
              <p className="text-xs text-slate-600 dark:text-slate-300">
                النطق التقريبي: {result.pronunciation}
              </p>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleSpeakResult}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-[#181E26] text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Volume2 className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <span>نطق</span>
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-[#181E26] text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                {copied ? (
                  <Check className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                <span>{copied ? "تم النسخ" : "نسخ"}</span>
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-[#181E26] text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Bookmark
                  className={`w-4 h-4 ${
                    savedFlag
                      ? "fill-teal-600 text-teal-600 dark:fill-teal-400 dark:text-teal-400"
                      : ""
                  }`}
                />
                <span>{savedFlag ? "محفوظة" : "حفظ"}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Category Filter Tabs (Interactive Buttons) */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {PHRASE_CATEGORIES.map((cat) => {
          const active = cat.id === selectedCategory;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`min-h-[44px] px-4 py-2 rounded-2xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? "bg-slate-900 text-white dark:bg-teal-500 dark:text-slate-950"
                  : "bg-white dark:bg-[#181E26] text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-[#222B36]"
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* Quick Phrase Tap Rows */}
      <div className="bg-white dark:bg-[#181E26] rounded-3xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
        {visiblePhrases.map((phrase) => (
          <button
            key={phrase.id}
            type="button"
            onClick={() => {
              setCustomText(phrase.arabic);
              runTextTranslation(phrase.arabic);
            }}
            className="w-full min-h-[60px] px-5 py-3.5 flex items-center justify-between gap-4 text-right hover:bg-slate-50 dark:hover:bg-[#222B36]/60 transition-colors"
          >
            <span className="text-sm font-medium text-slate-800 dark:text-slate-100">
              {phrase.arabic}
            </span>
            <span className="text-xs font-semibold text-teal-700 dark:text-teal-400 whitespace-nowrap shrink-0">
              ترجمة الآن
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
