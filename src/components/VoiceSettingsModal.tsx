import { Check, Link2, Loader2, Moon, Sun, Volume2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { VOICE_OPTIONS, VoiceName } from "../types/translator";
import {
  checkServerHealth,
  getSavedServerUrl,
  isCapacitorNativeApp,
  setSavedServerUrl,
} from "../utils/apiClient";

interface VoiceSettingsModalProps {
  isOpen: boolean;
  voiceName: VoiceName;
  echoTargetLanguage: boolean;
  isDark: boolean;
  onChangeVoice: (voice: VoiceName) => void;
  onToggleEcho: () => void;
  onToggleTheme: () => void;
  onClose: () => void;
}

export function VoiceSettingsModal({
  isOpen,
  voiceName,
  echoTargetLanguage,
  isDark,
  onChangeVoice,
  onToggleEcho,
  onToggleTheme,
  onClose,
}: VoiceSettingsModalProps) {
  const [serverUrlInput, setServerUrlInput] = useState<string>(() =>
    getSavedServerUrl()
  );
  const [serverStatus, setServerStatus] = useState<{
    type: "idle" | "checking" | "ok" | "error";
    text: string;
  }>({ type: "idle", text: "" });

  useEffect(() => {
    if (isOpen) {
      setServerUrlInput(getSavedServerUrl());
      setServerStatus({ type: "idle", text: "" });
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSaveAndTestServer = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = serverUrlInput.trim();
    if (!cleaned) {
      setSavedServerUrl("");
      setServerStatus({ type: "ok", text: "تمت إعادة تعيين رابط الخادم الافتراضي." });
      return;
    }
    setServerStatus({ type: "checking", text: "جارٍ فحص الاتصال بالخادم..." });
    const ok = await checkServerHealth(cleaned);
    if (ok) {
      const saved = setSavedServerUrl(cleaned);
      setServerUrlInput(saved);
      setServerStatus({
        type: "ok",
        text: "تم الاتصال بالخادم وحفظ الرابط بنجاح.",
      });
    } else {
      setServerStatus({
        type: "error",
        text: "تعذر الاتصال بهذا الرابط. تأكد من اتصالك بالإنترنت وصحة الرابط.",
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="إعدادات الصوت والمظهر"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-panel w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl flex flex-col max-h-[86vh] overflow-hidden">
        <div className="sm:hidden pt-3 pb-1 flex justify-center">
          <div className="w-10 h-1.5 rounded-full bg-slate-400/50 dark:bg-white/20" />
        </div>

        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200/50 dark:border-white/10">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            إعدادات الصوت والمظهر
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white hover:bg-white/40 dark:hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-6 overflow-y-auto">
          {/* Theme Switch */}
          <div className="flex items-center justify-between gap-4 pb-5 border-b border-slate-200/50 dark:border-white/10">
            <div className="flex items-center gap-3">
              <div className="glass-subsurface w-10 h-10 rounded-xl flex items-center justify-center text-slate-700 dark:text-slate-200 shrink-0">
                {isDark ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  مظهر التطبيق
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isDark ? "الوضع الداكن مفعّل" : "الوضع الفاتح مفعّل"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleTheme}
              className="glass-subsurface min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold text-slate-900 dark:text-slate-100 hover:opacity-90 transition-all whitespace-nowrap shrink-0"
            >
              {isDark ? "تبديل للفاتح" : "تبديل للداكن"}
            </button>
          </div>

          {/* Echo Target Language Toggle */}
          <div className="flex items-center justify-between gap-4 pb-5 border-b border-slate-200/50 dark:border-white/10">
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                إعادة نطق لغة الهدف
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                عند التعطيل (الافتراضي)، يتجاهل المترجم الكلام المنطوق بلغة الهدف ولا يكرره.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={echoTargetLanguage}
              onClick={onToggleEcho}
              className={`min-h-[44px] min-w-[56px] px-1 flex items-center rounded-full transition-colors shrink-0 ${
                echoTargetLanguage
                  ? "bg-teal-600 dark:bg-teal-500 justify-end"
                  : "bg-slate-300/70 dark:bg-white/15 justify-start"
              }`}
            >
              <span className="w-7 h-7 rounded-full bg-white shadow-sm block mx-1" />
            </button>
          </div>

          {/* Voice Presets */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Volume2 className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              <span>صوت المترجم الفوري</span>
            </div>

            <div className="space-y-2">
              {VOICE_OPTIONS.map((voice) => {
                const selected = voice.id === voiceName;
                return (
                  <button
                    key={voice.id}
                    type="button"
                    onClick={() => onChangeVoice(voice.id)}
                    className={`w-full min-h-[54px] px-4 py-2.5 rounded-2xl border text-right flex items-center justify-between transition-all ${
                      selected
                        ? "border-teal-500/50 bg-teal-500/15"
                        : "glass-subsurface hover:opacity-90"
                    }`}
                  >
                    <div>
                      <p
                        className={`text-sm font-semibold ${
                          selected
                            ? "text-teal-700 dark:text-teal-300"
                            : "text-slate-900 dark:text-slate-100"
                        }`}
                      >
                        {voice.arabicName} · {voice.id}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {voice.description}
                      </p>
                    </div>
                    {selected && (
                      <Check className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional Advanced Server Link (pre-configured automatically) */}
          <details className="pt-4 border-t border-slate-200/50 dark:border-white/10">
            <summary className="cursor-pointer list-none flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300">
              <span className="flex items-center gap-2">
                <Link2 className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                <span>خيارات الاتصال المتقدمة (مضبوط تلقائياً)</span>
              </span>
              <span className="text-[11px] text-slate-400">تعديل اختياري</span>
            </summary>

            <form
              onSubmit={handleSaveAndTestServer}
              className="mt-3 space-y-2.5"
            >
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {isCapacitorNativeApp()
                  ? "التطبيق مضبوط تلقائياً للعمل دون أي إعدادات. يمكنك تغيير رابط الخدمة هنا فقط إذا أردت ربطه بنسخة خاصة."
                  : "مضبوط تلقائياً على هذا الجهاز."}
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="url"
                  dir="ltr"
                  value={serverUrlInput}
                  onChange={(e) => setServerUrlInput(e.target.value)}
                  placeholder="https://..."
                  className="glass-subsurface flex-1 min-h-[44px] px-3.5 rounded-xl text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/50"
                />
                <button
                  type="submit"
                  disabled={serverStatus.type === "checking"}
                  className="glass-accent min-h-[44px] px-3.5 py-2 rounded-xl text-white dark:text-slate-950 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  {serverStatus.type === "checking" && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  )}
                  <span>حفظ</span>
                </button>
              </div>
              {serverStatus.text && (
                <p
                  className={`text-xs leading-relaxed ${
                    serverStatus.type === "error"
                      ? "text-rose-600 dark:text-rose-300"
                      : "text-teal-700 dark:text-teal-300"
                  }`}
                >
                  {serverStatus.text}
                </p>
              )}
            </form>
          </details>
        </div>
      </div>
    </div>
  );
}
