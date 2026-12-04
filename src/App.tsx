import {
  AlertTriangle,
  ArrowLeftRight,
  Bookmark,
  BookOpen,
  Check,
  ChevronDown,
  ClipboardPaste,
  Copy,
  Download,
  ExternalLink,
  Film,
  Languages,
  Link2,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Moon,
  Radio,
  Send,
  Settings,
  Smartphone,
  Square,
  Sun,
  Trash2,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { AndroidInstallModal } from "./components/AndroidInstallModal";
import { AudioWaveform } from "./components/AudioWaveform";
import { LanguageSheet } from "./components/LanguageSheet";
import { PhrasebookView } from "./components/PhrasebookView";
import { VideoTranslatorView } from "./components/VideoTranslatorView";
import { VoiceSettingsModal } from "./components/VoiceSettingsModal";
import { useLiveTranslator } from "./hooks/useLiveTranslator";
import { usePWAInstall } from "./hooks/usePWAInstall";
import { useTabAudioCapture } from "./hooks/useTabAudioCapture";
import {
  AppTab,
  LanguageOption,
  SUPPORTED_LANGUAGES,
  TranslationTurn,
  VOICE_OPTIONS,
  VoiceName,
  getLanguageByCode,
} from "./types/translator";
import { speakTranslatedText } from "./utils/speakText";

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>("live");
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem("turjuman_theme");
      if (saved === "light") return false;
      if (saved === "dark") return true;
    } catch {
      // Ignore storage errors
    }
    return true;
  });

  // Live Interpreter target language (default to Arabic for translating foreign speech/videos/words into Arabic)
  const [targetCode, setTargetCode] = useState<string>("ar");

  // Conversation mode pair
  const [langACode, setLangACode] = useState<string>("ar");
  const [langBCode, setLangBCode] = useState<string>("en");
  const [activeSpeaker, setActiveSpeaker] = useState<"A" | "B">("A");

  // Audio & Voice settings
  const [voiceName, setVoiceName] = useState<VoiceName>("Zephyr");
  const [echoTargetLanguage, setEchoTargetLanguage] = useState<boolean>(false);

  // Modals & sheets
  const [pickerContext, setPickerContext] = useState<
    "liveTarget" | "convA" | "convB" | null
  >(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [isInstallModalOpen, setIsInstallModalOpen] = useState<boolean>(false);

  const pwa = usePWAInstall();
  const tabCapture = useTabAudioCapture();

  // Saved search & copy feedback
  const [savedSearch, setSavedSearch] = useState<string>("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState<boolean>(false);

  // Instant 1-tap word / insult / slang translator on main workspace
  const [quickWord, setQuickWord] = useState<string>("");
  const [isQuickTranslating, setIsQuickTranslating] = useState<boolean>(false);
  const [quickError, setQuickError] = useState<string | null>(null);
  const [quickSaved, setQuickSaved] = useState<boolean>(false);
  const [quickResult, setQuickResult] = useState<{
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
  } | null>(null);

  const feedRef = useRef<HTMLDivElement | null>(null);

  const {
    connectionState,
    errorMessage,
    setErrorMessage,
    isMuted,
    isPlaybackMuted,
    activeInputText,
    activeOutputText,
    elapsedSeconds,
    turns,
    audioLevelRef,
    outputLevelRef,
    startSession,
    reconfigureSession,
    stopSession,
    toggleMute,
    togglePlaybackMute,
    toggleFavoriteTurn,
    addManualTurn,
    deleteTurn,
    clearHistory,
  } = useLiveTranslator();

  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDark);
    try {
      localStorage.setItem("turjuman_theme", isDark ? "dark" : "light");
    } catch {
      // Ignore storage errors
    }
  }, [isDark]);

  const targetLanguage = useMemo(() => getLanguageByCode(targetCode), [targetCode]);
  const langA = useMemo(() => getLanguageByCode(langACode), [langACode]);
  const langB = useMemo(() => getLanguageByCode(langBCode), [langBCode]);

  const isSessionLive =
    connectionState === "listening" ||
    connectionState === "connecting" ||
    connectionState === "reconfiguring";

  const handleTabChange = (nextTab: AppTab) => {
    if (nextTab !== activeTab && isSessionLive && nextTab !== "live" && nextTab !== "conversation") {
      stopSession();
    }
    setActiveTab(nextTab);
  };

  const savedTurns = useMemo(() => {
    const favorites = turns.filter((t) => t.isFavorite);
    const q = savedSearch.trim().toLowerCase();
    if (!q) return favorites;
    return favorites.filter(
      (t) =>
        t.inputText.toLowerCase().includes(q) ||
        t.outputText.toLowerCase().includes(q) ||
        t.targetName.includes(q)
    );
  }, [turns, savedSearch]);

  const handleSelectLanguage = (lang: LanguageOption) => {
    if (pickerContext === "liveTarget") {
      setTargetCode(lang.code);
      if (isSessionLive && activeTab === "live") {
        reconfigureSession({
          targetCode: lang.code,
          voiceName,
          echoTargetLanguage,
          sourceLabel: "كشف تلقائي",
          mode: "live",
        });
      }
    } else if (pickerContext === "convA") {
      setLangACode(lang.code);
      if (isSessionLive && activeTab === "conversation" && activeSpeaker === "B") {
        reconfigureSession({
          targetCode: lang.code,
          voiceName,
          echoTargetLanguage,
          sourceLabel: langB.arabicName,
          mode: "conversation",
        });
      }
    } else if (pickerContext === "convB") {
      setLangBCode(lang.code);
      if (isSessionLive && activeTab === "conversation" && activeSpeaker === "A") {
        reconfigureSession({
          targetCode: lang.code,
          voiceName,
          echoTargetLanguage,
          sourceLabel: langA.arabicName,
          mode: "conversation",
        });
      }
    }
  };

  const handleToggleLiveMic = () => {
    if (isSessionLive) {
      stopSession();
      return;
    }
    startSession({
      targetCode,
      voiceName,
      echoTargetLanguage,
      sourceLabel: "كشف تلقائي",
      mode: "live",
    });
  };

  const handleSpeakAs = (speaker: "A" | "B") => {
    setActiveSpeaker(speaker);
    const desiredTarget = speaker === "A" ? langB : langA;
    const desiredSource = speaker === "A" ? langA : langB;

    if (isSessionLive) {
      reconfigureSession({
        targetCode: desiredTarget.code,
        voiceName,
        echoTargetLanguage,
        sourceLabel: desiredSource.arabicName,
        mode: "conversation",
      });
    } else {
      startSession({
        targetCode: desiredTarget.code,
        voiceName,
        echoTargetLanguage,
        sourceLabel: desiredSource.arabicName,
        mode: "conversation",
      });
    }
  };

  const handleSwapConversationLanguages = () => {
    const prevA = langACode;
    const prevB = langBCode;
    setLangACode(prevB);
    setLangBCode(prevA);

    if (isSessionLive && activeTab === "conversation") {
      const nextTarget = activeSpeaker === "A" ? prevA : prevB;
      const nextSource = activeSpeaker === "A" ? getLanguageByCode(prevB).arabicName : getLanguageByCode(prevA).arabicName;
      reconfigureSession({
        targetCode: nextTarget,
        voiceName,
        echoTargetLanguage,
        sourceLabel: nextSource,
        mode: "conversation",
      });
    }
  };

  const handleChangeVoice = (nextVoice: VoiceName) => {
    setVoiceName(nextVoice);
    if (isSessionLive) {
      const currentTarget =
        activeTab === "conversation"
          ? activeSpeaker === "A"
            ? langB.code
            : langA.code
          : targetCode;
      const currentSource =
        activeTab === "conversation"
          ? activeSpeaker === "A"
            ? langA.arabicName
            : langB.arabicName
          : "كشف تلقائي";
      reconfigureSession({
        targetCode: currentTarget,
        voiceName: nextVoice,
        echoTargetLanguage,
        sourceLabel: currentSource,
        mode: activeTab === "conversation" ? "conversation" : "live",
      });
    }
  };

  const handleToggleEcho = () => {
    const nextEcho = !echoTargetLanguage;
    setEchoTargetLanguage(nextEcho);
    if (isSessionLive) {
      const currentTarget =
        activeTab === "conversation"
          ? activeSpeaker === "A"
            ? langB.code
            : langA.code
          : targetCode;
      const currentSource =
        activeTab === "conversation"
          ? activeSpeaker === "A"
            ? langA.arabicName
            : langB.arabicName
          : "كشف تلقائي";
      reconfigureSession({
        targetCode: currentTarget,
        voiceName,
        echoTargetLanguage: nextEcho,
        sourceLabel: currentSource,
        mode: activeTab === "conversation" ? "conversation" : "live",
      });
    }
  };

  const handleCopyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleCopyAllTranscript = async () => {
    if (turns.length === 0) return;
    const formatted = turns
      .slice()
      .reverse()
      .map(
        (t) =>
          `[${t.timestamp}] (${t.sourceLabel} -> ${t.targetName})\n${t.inputText}\n${t.outputText}`
      )
      .join("\n\n");
    try {
      await navigator.clipboard.writeText(formatted);
      setCopiedAll(true);
      window.setTimeout(() => setCopiedAll(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleSpeakTurn = (turn: TranslationTurn) => {
    const lang = getLanguageByCode(turn.targetCode);
    void speakTranslatedText(turn.outputText, lang.bcp47, voiceName);
  };

  const runQuickWordTranslation = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;
    const reqTarget = targetLanguage;
    setIsQuickTranslating(true);
    setQuickError(null);
    setQuickSaved(false);
    setQuickResult(null);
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
        throw new Error(data.error || "تعذر ترجمة الكلمة حالياً.");
      }
      setQuickResult({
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
      setQuickError(err instanceof Error ? err.message : "حدث خطأ أثناء الترجمة.");
    } finally {
      setIsQuickTranslating(false);
    }
  };

  const handlePasteQuickWord = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip && clip.trim()) {
        const cleaned = clip.trim();
        setQuickWord(cleaned);
        runQuickWordTranslation(cleaned);
      }
    } catch {
      setQuickError("تعذر قراءة الحافظة. اكتب الكلمة يدوياً ثم اضغط ترجمة فورية.");
    }
  };

  const handleSpeakQuickResult = () => {
    if (!quickResult?.translatedText) return;
    void speakTranslatedText(
      quickResult.translatedText,
      quickResult.targetBcp47,
      voiceName
    );
  };

  const activePickerCode =
    pickerContext === "convA"
      ? langACode
      : pickerContext === "convB"
        ? langBCode
        : targetCode;

  const activePickerTitle =
    pickerContext === "convA"
      ? "اختر لغة المتحدث الأول"
      : pickerContext === "convB"
        ? "اختر لغة المتحدث الثاني"
        : "اختر لغة الترجمة الفورية";

  const quickLanguageChips = useMemo(
    () =>
      ["ar", "en", "tr", "fr", "es", "de"].map((code) =>
        getLanguageByCode(code)
      ),
    []
  );

  const renderTurnCard = (turn: TranslationTurn) => {
    const outLang = getLanguageByCode(turn.targetCode);
    return (
      <article
        key={turn.id}
        className="bg-white dark:bg-[#181E26] rounded-3xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 space-y-3 transition-colors"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>{turn.sourceLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{turn.targetName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">{turn.timestamp}</span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => handleSpeakTurn(turn)}
              aria-label="إعادة نطق الترجمة"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-teal-700 dark:text-slate-400 dark:hover:text-teal-400 hover:bg-slate-100 dark:hover:bg-[#222B36] transition-colors"
            >
              <Volume2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleCopyText(turn.id, turn.outputText)}
              aria-label="نسخ الترجمة"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#222B36] transition-colors"
            >
              {copiedId === turn.id ? (
                <Check className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => toggleFavoriteTurn(turn.id)}
              aria-label={turn.isFavorite ? "إزالة من المحفوظات" : "حفظ الترجمة"}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-teal-700 dark:text-slate-400 dark:hover:text-teal-400 hover:bg-slate-100 dark:hover:bg-[#222B36] transition-colors"
            >
              <Bookmark
                className={`w-4 h-4 ${
                  turn.isFavorite
                    ? "fill-teal-600 text-teal-600 dark:fill-teal-400 dark:text-teal-400"
                    : ""
                }`}
              />
            </button>
            <button
              type="button"
              onClick={() => deleteTurn(turn.id)}
              aria-label="حذف السجل"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-[#222B36] transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          {turn.inputText}
        </p>

        <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80">
          <p
            dir={outLang.dir}
            className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100 leading-relaxed"
          >
            {turn.outputText}
          </p>
          {turn.pronunciation && (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
              النطق التقريبي: {turn.pronunciation}
            </p>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="min-h-dvh flex flex-col bg-[#F4F6F9] dark:bg-[#0F1318] text-slate-900 dark:text-slate-100">
      {/* 3-Zone Top Bar (56px height) */}
      <header className="sticky top-0 z-30 h-14 bg-white/90 dark:bg-[#181E26]/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => handleTabChange("live")}
            className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-teal-600 rounded-lg"
          >
            ترجمان لايف
          </button>

          {/* Zone 2: 5 Single-line Nav Links (Desktop) */}
          <nav
            aria-label="التنقل الرئيسي"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            <button
              type="button"
              onClick={() => handleTabChange("live")}
              className={`min-h-[44px] px-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === "live"
                  ? "border-teal-600 dark:border-teal-400 text-teal-700 dark:text-teal-300 font-semibold"
                  : "border-transparent text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100"
              }`}
            >
              المترجم الفوري
            </button>
            <button
              type="button"
              onClick={() => handleTabChange("video")}
              className={`min-h-[44px] px-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === "video"
                  ? "border-teal-600 dark:border-teal-400 text-teal-700 dark:text-teal-300 font-semibold"
                  : "border-transparent text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100"
              }`}
            >
              ترجمة الفيديو
            </button>
            <button
              type="button"
              onClick={() => handleTabChange("conversation")}
              className={`min-h-[44px] px-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === "conversation"
                  ? "border-teal-600 dark:border-teal-400 text-teal-700 dark:text-teal-300 font-semibold"
                  : "border-transparent text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100"
              }`}
            >
              محادثة ثنائية
            </button>
            <button
              type="button"
              onClick={() => handleTabChange("phrasebook")}
              className={`min-h-[44px] px-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === "phrasebook"
                  ? "border-teal-600 dark:border-teal-400 text-teal-700 dark:text-teal-300 font-semibold"
                  : "border-transparent text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100"
              }`}
            >
              العبارات السريعة
            </button>
            <button
              type="button"
              onClick={() => handleTabChange("saved")}
              className={`min-h-[44px] px-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === "saved"
                  ? "border-teal-600 dark:border-teal-400 text-teal-700 dark:text-teal-300 font-semibold"
                  : "border-transparent text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100"
              }`}
            >
              المحفوظات
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              aria-label="إعدادات الصوت والمظهر"
              className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-[#222B36] text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <Settings className="w-4 h-4" />
              <span>الإعدادات</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-4 pb-24 md:pb-8">
        {/* Quick Top Action Strip: Instant Site/Video Capture + Paste Link + Android APK */}
        <div className="mb-4 bg-white dark:bg-[#181E26] rounded-2xl border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                tabCapture.captureState === "idle"
                  ? tabCapture.startTabCapture(targetLanguage.code, voiceName)
                  : tabCapture.stopTabCapture()
              }
              className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                tabCapture.captureState !== "idle"
                  ? "bg-rose-600 hover:bg-rose-700 text-white"
                  : "bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 text-white dark:text-slate-950"
              }`}
            >
              <Radio className="w-4 h-4" />
              <span>
                {tabCapture.captureState === "idle"
                  ? "التقاط صوت أي موقع"
                  : "إيقاف التقاط الموقع"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleTabChange("video")}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#222B36] hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Link2 className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <span>لصق رابط فيديو</span>
            </button>

            {tabCapture.captureState === "capturing" &&
              tabCapture.supportsFloatingPiP && (
                <button
                  type="button"
                  onClick={() =>
                    tabCapture.isPiPOpen
                      ? tabCapture.closePiP()
                      : tabCapture.openFloatingSubtitles(targetLanguage.dir)
                  }
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-teal-50 dark:bg-teal-950/40 text-xs font-semibold text-teal-800 dark:text-teal-200 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>{tabCapture.isPiPOpen ? "إغلاق العائمة" : "نافذة عائمة"}</span>
                </button>
              )}
          </div>

          <button
            type="button"
            onClick={() => setIsInstallModalOpen(true)}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#EBF1F8] dark:bg-[#222B36] hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            {pwa.isInstallable ? (
              <Download className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            ) : (
              <Smartphone className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            )}
            <span>تثبيت أندرويد / APK</span>
          </button>
        </div>

        {/* Tab Capture Error Banner when triggered outside Video tab */}
        {tabCapture.captureError && activeTab !== "video" && (
          <div
            role="alert"
            className="mb-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-2xl p-3.5 flex items-start justify-between gap-3"
          >
            <p className="text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
              {tabCapture.captureError}
            </p>
            <button
              type="button"
              onClick={() => tabCapture.setCaptureError(null)}
              className="text-xs font-semibold text-amber-900 dark:text-amber-100 shrink-0"
            >
              إغلاق
            </button>
          </div>
        )}

        {/* Live Tab Audio Capture Strip (visible across all tabs while capturing) */}
        {tabCapture.captureState === "capturing" && activeTab !== "video" && (
          <div className="mb-4 bg-white dark:bg-[#181E26] rounded-2xl border border-teal-500/40 p-3.5 flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs text-teal-700 dark:text-teal-300 font-semibold">
              <span>بث مباشر لصوت التبويب · إلى {targetLanguage.arabicName}</span>
              <button
                type="button"
                onClick={() => tabCapture.setIsAudioMuted(!tabCapture.isAudioMuted)}
                className="text-slate-700 dark:text-slate-200"
              >
                {tabCapture.isAudioMuted ? "تشغيل الصوت" : "كتم الصوت"}
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tabCapture.liveInput || "جارٍ الاستماع..."}
            </p>
            <p dir={targetLanguage.dir} className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {tabCapture.liveOutput || "ستظهر الترجمة هنا..."}
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Primary Workspace (8 cols on desktop) */}
          <section className="lg:col-span-8 flex flex-col gap-4">
            {/* Error Banner */}
            {errorMessage && (
              <div
                role="alert"
                className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-2xl p-4 flex items-start justify-between gap-3"
              >
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-rose-800 dark:text-rose-200">
                    تعذر إكمال جلسة الترجمة الفورية
                  </p>
                  <p className="text-xs text-rose-700 dark:text-rose-300 leading-relaxed">
                    {errorMessage}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setErrorMessage(null)}
                  className="min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-semibold text-rose-800 dark:text-rose-200 hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors whitespace-nowrap shrink-0"
                >
                  إغلاق
                </button>
              </div>
            )}

            {/* TAB 1: LIVE SPEECH-TO-SPEECH INTERPRETER */}
            {activeTab === "live" && (
              <>
                {/* Language Pair Bar */}
                <div className="bg-white dark:bg-[#181E26] rounded-3xl border border-slate-200/80 dark:border-slate-800 p-3 sm:p-4 flex items-center justify-between gap-3">
                  <div className="flex-1 min-w-0 px-3 py-2 rounded-2xl bg-[#EBF1F8] dark:bg-[#222B36]">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      لغة المتحدث
                    </p>
                    <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                      كشف تلقائي فوري
                    </p>
                  </div>

                  <div className="text-slate-400 dark:text-slate-500 shrink-0 px-1">
                    <ArrowLeftRight className="w-4 h-4" />
                  </div>

                  <button
                    type="button"
                    onClick={() => setPickerContext("liveTarget")}
                    className="flex-1 min-w-0 min-h-[54px] px-3.5 py-2 rounded-2xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200/80 dark:border-teal-800/70 hover:bg-teal-100/70 dark:hover:bg-teal-900/40 flex items-center justify-between gap-2 text-right transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] text-teal-700 dark:text-teal-300">
                        الترجمة الصوتية إلى
                      </p>
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        {targetLanguage.arabicName} · {targetLanguage.nativeName}
                      </p>
                    </div>
                    <ChevronDown className="w-4 h-4 text-teal-700 dark:text-teal-300 shrink-0" />
                  </button>
                </div>

                {/* 1-Tap Instant Word / Insult / Slang Translator Bar */}
                <div className="bg-white dark:bg-[#181E26] rounded-3xl border border-slate-200/80 dark:border-slate-800 p-3.5 sm:p-4 space-y-3">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      runQuickWordTranslation(quickWord);
                    }}
                    className="flex flex-col sm:flex-row gap-2"
                  >
                    <input
                      type="text"
                      value={quickWord}
                      onChange={(e) => setQuickWord(e.target.value)}
                      placeholder="اكتب أي كلمة، شتيمة، أو تعبير عامي واضغط ترجمة فورية..."
                      className="flex-1 min-h-[46px] px-4 rounded-2xl bg-slate-50 dark:bg-[#222B36] border border-slate-200/80 dark:border-slate-700/70 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/40"
                    />
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={handlePasteQuickWord}
                        className="min-h-[46px] px-3.5 rounded-2xl bg-slate-100 dark:bg-[#222B36] hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                      >
                        <ClipboardPaste className="w-4 h-4" />
                        <span>لصق وترجمة</span>
                      </button>
                      <button
                        type="submit"
                        disabled={isQuickTranslating || !quickWord.trim()}
                        className="min-h-[46px] px-4 rounded-2xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 text-white dark:text-slate-950 text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
                      >
                        {isQuickTranslating ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Send className="w-4 h-4" />
                        )}
                        <span>ترجمة فورية</span>
                      </button>
                    </div>
                  </form>

                  {quickError && (
                    <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
                      <span>{quickError}</span>
                      <button
                        type="button"
                        onClick={() => setQuickError(null)}
                        aria-label="إغلاق التنبيه"
                        className="p-1 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-900/50 shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {quickResult && (() => {
                    const isHarsh = Boolean(
                      quickResult.toneWarning &&
                        (quickResult.toneWarning.includes("شتيمة") ||
                          quickResult.toneWarning.includes("قاس") ||
                          quickResult.toneWarning.includes("تنبيه"))
                    );
                    return (
                      <div className="p-3.5 sm:p-4 rounded-2xl bg-[#EBF1F8] dark:bg-[#222B36] space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                            <span>{quickResult.detectedLanguage}</span>
                            <span aria-hidden="true">·</span>
                            <span>{quickResult.targetArabicName}</span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={`inline-flex items-center gap-1 font-semibold ${
                                isHarsh
                                  ? "text-rose-700 dark:text-rose-300"
                                  : "text-slate-600 dark:text-slate-300"
                              }`}
                            >
                              {isHarsh && <AlertTriangle className="w-3.5 h-3.5" />}
                              <span>{quickResult.toneWarning}</span>
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setQuickResult(null)}
                            aria-label="إخفاء النتيجة"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-white/60 dark:hover:bg-slate-700/50"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        <p
                          dir={quickResult.targetDir}
                          className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 leading-relaxed"
                        >
                          {quickResult.translatedText}
                        </p>

                        {quickResult.literalExplanation && (
                          <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                            المعنى الدقيق: {quickResult.literalExplanation}
                          </p>
                        )}

                        {quickResult.pronunciation && (
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            النطق التقريبي: {quickResult.pronunciation}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={handleSpeakQuickResult}
                            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-[#181E26] text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                          >
                            <Volume2 className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                            <span>نطق</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyText("quick-word-result", quickResult.translatedText)
                            }
                            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-[#181E26] text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                          >
                            {copiedId === "quick-word-result" ? (
                              <Check className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                            ) : (
                              <Copy className="w-4 h-4" />
                            )}
                            <span>
                              {copiedId === "quick-word-result" ? "تم النسخ" : "نسخ"}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              addManualTurn({
                                inputText: quickResult.sourceText,
                                outputText: quickResult.translatedText,
                                sourceLabel: quickResult.detectedLanguage || "كشف تلقائي",
                                targetCode: quickResult.targetCode,
                                targetName: quickResult.targetArabicName,
                                isFavorite: true,
                                mode: "text",
                                pronunciation: quickResult.pronunciation,
                              });
                              setQuickSaved(true);
                            }}
                            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-[#181E26] text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                          >
                            <Bookmark
                              className={`w-4 h-4 ${
                                quickSaved
                                  ? "fill-teal-600 text-teal-600 dark:fill-teal-400 dark:text-teal-400"
                                  : ""
                              }`}
                            />
                            <span>{quickSaved ? "محفوظة" : "حفظ"}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Live & Recent Conversation Stream */}
                <div
                  ref={feedRef}
                  className="space-y-3 min-h-[280px] sm:min-h-[340px]"
                >
                  {/* Active Streaming Turn */}
                  {(activeInputText || activeOutputText || isSessionLive) && (
                    <div className="bg-white dark:bg-[#181E26] rounded-3xl border border-teal-500/40 dark:border-teal-500/30 p-4 sm:p-5 space-y-3">
                      <div className="flex items-center justify-between text-xs text-teal-700 dark:text-teal-300">
                        <div className="flex items-center gap-2 font-semibold">
                          {connectionState === "listening" && (
                            <span
                              className="w-2 h-2 rounded-full bg-teal-500 animate-pulse"
                              aria-hidden="true"
                            />
                          )}
                          <span>
                            {connectionState === "connecting"
                              ? "جارٍ الاتصال بمحرك الترجمة..."
                              : connectionState === "reconfiguring"
                                ? "جارٍ تبديل اللغة..."
                                : isMuted
                                  ? "الميكروفون مكتوم مؤقتاً"
                                  : "استماع وترجمة مباشرة"}
                          </span>
                        </div>
                        <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
                          {formatDuration(elapsedSeconds)}
                        </span>
                      </div>

                      <div className="space-y-2.5">
                        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed min-h-[20px]">
                          {activeInputText || "تحدث الآن بأي لغة..."}
                        </p>
                        <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                          <p
                            dir={targetLanguage.dir}
                            className="text-lg font-semibold text-slate-900 dark:text-slate-100 leading-relaxed min-h-[28px]"
                          >
                            {activeOutputText || "سيظهر النص المترجم وينطق صوتياً هنا..."}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Finalized Turns */}
                  {turns.length > 0 ? (
                    <div className="space-y-3">
                      {turns.map(renderTurnCard)}
                    </div>
                  ) : (
                    !isSessionLive && (
                      <div className="bg-white dark:bg-[#181E26] rounded-3xl border border-slate-200/80 dark:border-slate-800 p-8 sm:p-12 text-center space-y-3">
                        <div className="w-14 h-14 mx-auto rounded-2xl bg-[#EBF1F8] dark:bg-[#222B36] flex items-center justify-center text-teal-700 dark:text-teal-400">
                          <Languages className="w-7 h-7" />
                        </div>
                        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 text-balance">
                          مترجم صوتي فوري بتجربة أندرويد
                        </h1>
                        <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
                          اضغط على زر الميكروفون أدناه وابدأ التحدث بأي لغة. يترجم التطبيق كلامك صوتياً ونصياً في الوقت الفعلي إلى {targetLanguage.arabicName}.
                        </p>
                      </div>
                    )
                  )}
                </div>

                {/* Thumb-Zone Android Live Mic Deck */}
                <div className="bg-white dark:bg-[#181E26] rounded-3xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 space-y-4">
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {connectionState === "listening"
                        ? `متصل · إلى ${targetLanguage.arabicName}`
                        : connectionState === "connecting"
                          ? "جارٍ بدء الجلسة الصوتية..."
                          : `جاهز للترجمة الصوتية إلى ${targetLanguage.arabicName}`}
                    </span>
                    <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                      {formatDuration(elapsedSeconds)}
                    </span>
                  </div>

                  <AudioWaveform
                    isActive={connectionState === "listening"}
                    isMuted={isMuted}
                    audioLevelRef={audioLevelRef}
                    outputLevelRef={outputLevelRef}
                  />

                  <div className="flex items-center justify-center gap-4 sm:gap-6">
                    <button
                      type="button"
                      onClick={togglePlaybackMute}
                      aria-label={
                        isPlaybackMuted ? "تشغيل صوت الترجمة" : "كتم صوت الترجمة"
                      }
                      className={`min-h-[48px] min-w-[48px] px-4 rounded-2xl flex items-center justify-center gap-2 text-xs font-semibold transition-colors ${
                        isPlaybackMuted
                          ? "bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200"
                          : "bg-slate-100 dark:bg-[#222B36] text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
                      }`}
                    >
                      {isPlaybackMuted ? (
                        <VolumeX className="w-5 h-5" />
                      ) : (
                        <Volume2 className="w-5 h-5" />
                      )}
                      <span className="hidden sm:inline whitespace-nowrap shrink-0">
                        {isPlaybackMuted ? "الصوت مكتوم" : "صوت المترجم"}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={handleToggleLiveMic}
                      aria-label={
                        isSessionLive ? "إيقاف الترجمة الفورية" : "بدء الترجمة الفورية"
                      }
                      className={`w-16 h-16 rounded-2xl flex items-center justify-center shadow-lg active:scale-95 transition-all ${
                        isSessionLive
                          ? "bg-rose-600 hover:bg-rose-700 text-white shadow-rose-600/20"
                          : "bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 text-white dark:text-slate-950 shadow-teal-700/25"
                      }`}
                    >
                      {isSessionLive ? (
                        <Square className="w-6 h-6 fill-current" />
                      ) : (
                        <Mic className="w-7 h-7" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={toggleMute}
                      disabled={!isSessionLive}
                      aria-label={isMuted ? "إلغاء كتم الميكروفون" : "كتم الميكروفون"}
                      className={`min-h-[48px] min-w-[48px] px-4 rounded-2xl flex items-center justify-center gap-2 text-xs font-semibold transition-colors disabled:opacity-40 ${
                        isMuted
                          ? "bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200"
                          : "bg-slate-100 dark:bg-[#222B36] text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
                      }`}
                    >
                      {isMuted ? (
                        <MicOff className="w-5 h-5" />
                      ) : (
                        <Mic className="w-5 h-5" />
                      )}
                      <span className="hidden sm:inline whitespace-nowrap shrink-0">
                        {isMuted ? "الميكروفون مكتوم" : "كتم المايك"}
                      </span>
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* TAB 2: TWO-WAY CONVERSATION MODE */}
            {activeTab === "conversation" && (
              <>
                <div className="bg-white dark:bg-[#181E26] rounded-3xl border border-slate-200/80 dark:border-slate-800 p-3 sm:p-4 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setPickerContext("convA")}
                    className="flex-1 min-w-0 min-h-[52px] px-3.5 py-2 rounded-2xl bg-[#EBF1F8] dark:bg-[#222B36] hover:bg-slate-200/70 dark:hover:bg-slate-700/70 flex items-center justify-between gap-2 text-right transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        المتحدث الأول
                      </p>
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        {langA.arabicName}
                      </p>
                    </div>
                    <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={handleSwapConversationLanguages}
                    aria-label="تبديل لغتي المحادثة"
                    className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 dark:bg-[#222B36] hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 transition-colors shrink-0"
                  >
                    <ArrowLeftRight className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setPickerContext("convB")}
                    className="flex-1 min-w-0 min-h-[52px] px-3.5 py-2 rounded-2xl bg-[#EBF1F8] dark:bg-[#222B36] hover:bg-slate-200/70 dark:hover:bg-slate-700/70 flex items-center justify-between gap-2 text-right transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        المتحدث الثاني
                      </p>
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        {langB.arabicName}
                      </p>
                    </div>
                    <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                  </button>
                </div>

                {/* Active Conversation Stream */}
                <div className="space-y-3 min-h-[260px]">
                  {(activeInputText || activeOutputText || isSessionLive) && (
                    <div className="bg-white dark:bg-[#181E26] rounded-3xl border border-teal-500/40 p-4 sm:p-5 space-y-2.5">
                      <div className="flex items-center justify-between text-xs text-teal-700 dark:text-teal-300 font-semibold">
                        <span>
                          {activeSpeaker === "A"
                            ? `يتحدث الآن: ${langA.arabicName} ← ${langB.arabicName}`
                            : `يتحدث الآن: ${langB.arabicName} ← ${langA.arabicName}`}
                        </span>
                        <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
                          {formatDuration(elapsedSeconds)}
                        </span>
                      </div>
                      <p className="text-sm text-slate-600 dark:text-slate-300">
                        {activeInputText || "في انتظار حديث المتحدث..."}
                      </p>
                      <p
                        dir={activeSpeaker === "A" ? langB.dir : langA.dir}
                        className="text-lg font-semibold text-slate-900 dark:text-slate-100 pt-2 border-t border-slate-100 dark:border-slate-800"
                      >
                        {activeOutputText || "الترجمة الصوتية الفورية..."}
                      </p>
                    </div>
                  )}

                  {turns.length > 0 ? (
                    <div className="space-y-3">
                      {turns.map(renderTurnCard)}
                    </div>
                  ) : (
                    !isSessionLive && (
                      <div className="bg-white dark:bg-[#181E26] rounded-3xl border border-slate-200/80 dark:border-slate-800 p-8 text-center space-y-2">
                        <p className="text-base font-bold text-slate-900 dark:text-slate-100">
                          وضع المحادثة الثنائية المباشرة
                        </p>
                        <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                          اضغط على زر لغة المتحدث في الأسفل للتبديل الفوري بين الطرفين أثناء الحديث.
                        </p>
                      </div>
                    )
                  )}
                </div>

                {/* Dual-Speaker Thumb Deck */}
                <div className="bg-white dark:bg-[#181E26] rounded-3xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-4">
                  <AudioWaveform
                    isActive={connectionState === "listening"}
                    isMuted={isMuted}
                    audioLevelRef={audioLevelRef}
                    outputLevelRef={outputLevelRef}
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => handleSpeakAs("A")}
                      className={`min-h-[56px] px-4 py-3 rounded-2xl font-semibold text-sm flex items-center justify-center gap-2 transition-colors ${
                        isSessionLive && activeSpeaker === "A"
                          ? "bg-teal-700 text-white dark:bg-teal-500 dark:text-slate-950"
                          : "bg-[#EBF1F8] dark:bg-[#222B36] text-slate-900 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700"
                      }`}
                    >
                      <Mic className="w-5 h-5" />
                      <span className="truncate">تحدث: {langA.arabicName}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSpeakAs("B")}
                      className={`min-h-[56px] px-4 py-3 rounded-2xl font-semibold text-sm flex items-center justify-center gap-2 transition-colors ${
                        isSessionLive && activeSpeaker === "B"
                          ? "bg-teal-700 text-white dark:bg-teal-500 dark:text-slate-950"
                          : "bg-[#EBF1F8] dark:bg-[#222B36] text-slate-900 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700"
                      }`}
                    >
                      <Mic className="w-5 h-5" />
                      <span className="truncate">تحدث: {langB.arabicName}</span>
                    </button>
                  </div>

                  {isSessionLive && (
                    <button
                      type="button"
                      onClick={stopSession}
                      className="w-full min-h-[48px] rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                    >
                      <Square className="w-4 h-4 fill-current" />
                      <span>إنهاء المحادثة</span>
                    </button>
                  )}
                </div>
              </>
            )}

            {/* TAB 2: VIDEO TRANSLATOR */}
            {activeTab === "video" && (
              <VideoTranslatorView
                targetLanguage={targetLanguage}
                voiceName={voiceName}
                onOpenTargetPicker={() => setPickerContext("liveTarget")}
                onSaveTurn={addManualTurn}
                tabCapture={tabCapture}
              />
            )}

            {/* TAB 3: PHRASEBOOK & TEXT TRANSLATOR */}
            {activeTab === "phrasebook" && (
              <PhrasebookView
                targetLanguage={targetLanguage}
                onOpenTargetPicker={() => setPickerContext("liveTarget")}
                onSaveTurn={addManualTurn}
              />
            )}

            {/* TAB 4: SAVED FAVORITES */}
            {activeTab === "saved" && (
              <div className="space-y-4">
                <div className="bg-white dark:bg-[#181E26] rounded-3xl border border-slate-200/80 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                      العبارات والترجمات المحفوظة
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono-tabular">{savedTurns.length}</span>{" "}
                      عبارة محفوظة على هذا الجهاز
                    </p>
                  </div>
                  <input
                    type="text"
                    value={savedSearch}
                    onChange={(e) => setSavedSearch(e.target.value)}
                    placeholder="بحث في المحفوظات..."
                    className="min-h-[44px] px-4 rounded-xl bg-slate-100 dark:bg-[#222B36] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/40"
                  />
                </div>

                {savedTurns.length === 0 ? (
                  <div className="bg-white dark:bg-[#181E26] rounded-3xl border border-slate-200/80 dark:border-slate-800 p-10 text-center space-y-2">
                    <Bookmark className="w-8 h-8 mx-auto text-slate-400" />
                    <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                      لا توجد ترجمات محفوظة بعد
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      اضغط على أيقونة الحفظ بجانب أي ترجمة فورية لإضافتها هنا.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">{savedTurns.map(renderTurnCard)}</div>
                )}
              </div>
            )}
          </section>

          {/* Desktop Companion Panel (4 cols) */}
          <aside className="hidden lg:flex lg:col-span-4 flex-col gap-4 sticky top-20">
            {/* Quick Target Language Switcher */}
            <div className="bg-white dark:bg-[#181E26] rounded-3xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  لغات سريعة
                </h2>
                <button
                  type="button"
                  onClick={() => setPickerContext("liveTarget")}
                  className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap shrink-0"
                >
                  كل اللغات ({SUPPORTED_LANGUAGES.length})
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {quickLanguageChips.map((lang) => {
                  const isCurrent = lang.code === targetCode;
                  return (
                    <button
                      key={lang.code}
                      type="button"
                      onClick={() => {
                        setTargetCode(lang.code);
                        if (isSessionLive && activeTab === "live") {
                          reconfigureSession({
                            targetCode: lang.code,
                            voiceName,
                            echoTargetLanguage,
                            sourceLabel: "كشف تلقائي",
                            mode: "live",
                          });
                        }
                      }}
                      className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold text-right flex items-center justify-between transition-colors ${
                        isCurrent
                          ? "bg-teal-700 text-white dark:bg-teal-500 dark:text-slate-950"
                          : "bg-slate-100 dark:bg-[#222B36] text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
                      }`}
                    >
                      <span className="truncate">{lang.arabicName}</span>
                      <span className="font-mono-tabular opacity-75">
                        {lang.code.toUpperCase()}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Interpreter Voice & Audio Controls */}
            <div className="bg-white dark:bg-[#181E26] rounded-3xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  صوت المترجم والخيارات
                </h2>
                <button
                  type="button"
                  onClick={() => setIsDark((prev) => !prev)}
                  aria-label="تبديل المظهر"
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 dark:bg-[#222B36] flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                >
                  {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {VOICE_OPTIONS.map((v) => {
                  const selected = v.id === voiceName;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => handleChangeVoice(v.id)}
                      className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold text-right transition-colors ${
                        selected
                          ? "bg-slate-900 text-white dark:bg-teal-500 dark:text-slate-950"
                          : "bg-slate-100 dark:bg-[#222B36] text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
                      }`}
                    >
                      {v.arabicName} · {v.id}
                    </button>
                  );
                })}
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  إعادة نطق لغة الهدف
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={echoTargetLanguage}
                  onClick={handleToggleEcho}
                  className={`min-h-[44px] min-w-[52px] px-1 flex items-center rounded-full transition-colors shrink-0 ${
                    echoTargetLanguage
                      ? "bg-teal-600 dark:bg-teal-500 justify-end"
                      : "bg-slate-200 dark:bg-slate-700 justify-start"
                  }`}
                >
                  <span className="w-6 h-6 rounded-full bg-white shadow-xs block mx-0.5" />
                </button>
              </div>
            </div>

            {/* Session Transcript Actions */}
            <div className="bg-white dark:bg-[#181E26] rounded-3xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  سجل الجلسة
                </h2>
                <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                  {turns.length} ترجمة
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyAllTranscript}
                  disabled={turns.length === 0}
                  className="flex-1 min-h-[44px] px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#222B36] text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  {copiedAll ? (
                    <Check className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  <span>{copiedAll ? "تم النسخ" : "نسخ السجل"}</span>
                </button>
                <button
                  type="button"
                  onClick={clearHistory}
                  disabled={turns.every((t) => t.isFavorite)}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#222B36] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/40 dark:hover:text-rose-300 disabled:opacity-40 transition-colors whitespace-nowrap"
                >
                  مسح السجل
                </button>
              </div>
            </div>
          </aside>
        </div>
      </main>

      {/* Mobile Fixed Bottom Navigation Bar (64px height, <=15% total sticky height) */}
      <nav
        aria-label="شريط التنقل السفلي"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 dark:bg-[#181E26]/95 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800"
      >
        <div className="grid grid-cols-5 h-full">
          <button
            type="button"
            onClick={() => handleTabChange("live")}
            className={`flex flex-col items-center justify-center gap-1 transition-colors ${
              activeTab === "live"
                ? "text-teal-700 dark:text-teal-400 font-semibold"
                : "text-slate-500 dark:text-slate-400"
            }`}
          >
            <Mic className="w-5 h-5" />
            <span className="text-[11px] leading-none whitespace-nowrap">فوري</span>
          </button>
          <button
            type="button"
            onClick={() => handleTabChange("video")}
            className={`flex flex-col items-center justify-center gap-1 transition-colors ${
              activeTab === "video"
                ? "text-teal-700 dark:text-teal-400 font-semibold"
                : "text-slate-500 dark:text-slate-400"
            }`}
          >
            <Film className="w-5 h-5" />
            <span className="text-[11px] leading-none whitespace-nowrap">فيديو</span>
          </button>
          <button
            type="button"
            onClick={() => handleTabChange("conversation")}
            className={`flex flex-col items-center justify-center gap-1 transition-colors ${
              activeTab === "conversation"
                ? "text-teal-700 dark:text-teal-400 font-semibold"
                : "text-slate-500 dark:text-slate-400"
            }`}
          >
            <MessageSquare className="w-5 h-5" />
            <span className="text-[11px] leading-none whitespace-nowrap">محادثة</span>
          </button>
          <button
            type="button"
            onClick={() => handleTabChange("phrasebook")}
            className={`flex flex-col items-center justify-center gap-1 transition-colors ${
              activeTab === "phrasebook"
                ? "text-teal-700 dark:text-teal-400 font-semibold"
                : "text-slate-500 dark:text-slate-400"
            }`}
          >
            <BookOpen className="w-5 h-5" />
            <span className="text-[11px] leading-none whitespace-nowrap">عبارات</span>
          </button>
          <button
            type="button"
            onClick={() => handleTabChange("saved")}
            className={`flex flex-col items-center justify-center gap-1 transition-colors ${
              activeTab === "saved"
                ? "text-teal-700 dark:text-teal-400 font-semibold"
                : "text-slate-500 dark:text-slate-400"
            }`}
          >
            <Bookmark className="w-5 h-5" />
            <span className="text-[11px] leading-none whitespace-nowrap">محفوظات</span>
          </button>
        </div>
      </nav>

      {/* Android Language Picker Sheet */}
      <LanguageSheet
        isOpen={pickerContext !== null}
        title={activePickerTitle}
        selectedCode={activePickerCode}
        onSelect={handleSelectLanguage}
        onClose={() => setPickerContext(null)}
      />

      {/* Android Voice & Theme Settings Sheet */}
      <VoiceSettingsModal
        isOpen={isSettingsOpen}
        voiceName={voiceName}
        echoTargetLanguage={echoTargetLanguage}
        isDark={isDark}
        onChangeVoice={handleChangeVoice}
        onToggleEcho={handleToggleEcho}
        onToggleTheme={() => setIsDark((prev) => !prev)}
        onClose={() => setIsSettingsOpen(false)}
      />

      {/* Android Direct Install & Safe APK Guide Modal */}
      <AndroidInstallModal
        isOpen={isInstallModalOpen}
        isInstallable={pwa.isInstallable}
        isInstalled={pwa.isInstalled}
        isIOS={pwa.isIOS}
        onInstallPWA={pwa.install}
        onClose={() => setIsInstallModalOpen(false)}
      />

      {/* Offline Connectivity Banner */}
      {!pwa.isOnline && (
        <div className="fixed bottom-20 md:bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
          <WifiOff className="w-4 h-4" />
          <span>لا يوجد اتصال بالإنترنت · بعض الميزات المباشرة متوقفة</span>
        </div>
      )}
    </div>
  );
}
