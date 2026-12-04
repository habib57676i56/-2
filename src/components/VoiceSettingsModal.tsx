import { Check, Moon, Sun, Volume2, X } from "lucide-react";
import { useEffect } from "react";
import { VOICE_OPTIONS, VoiceName } from "../types/translator";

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
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="إعدادات الصوت والمظهر"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-md bg-white dark:bg-[#181E26] rounded-t-3xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-2xl flex flex-col max-h-[86vh] overflow-hidden">
        <div className="sm:hidden pt-3 pb-1 flex justify-center">
          <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            إعدادات الصوت والمظهر
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-6 overflow-y-auto">
          {/* Theme Switch */}
          <div className="flex items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-[#222B36] flex items-center justify-center text-slate-700 dark:text-slate-200 shrink-0">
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
              className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-[#222B36] text-slate-900 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              {isDark ? "تبديل للفاتح" : "تبديل للداكن"}
            </button>
          </div>

          {/* Echo Target Language Toggle */}
          <div className="flex items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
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
                  : "bg-slate-200 dark:bg-slate-700 justify-start"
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
                    className={`w-full min-h-[54px] px-4 py-2.5 rounded-2xl border text-right flex items-center justify-between transition-colors ${
                      selected
                        ? "border-teal-600 dark:border-teal-500 bg-teal-50/70 dark:bg-teal-950/30"
                        : "border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-[#222B36]/70"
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
        </div>
      </div>
    </div>
  );
}
