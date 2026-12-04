import { Check, Search, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { LanguageOption, SUPPORTED_LANGUAGES } from "../types/translator";

interface LanguageSheetProps {
  isOpen: boolean;
  title: string;
  selectedCode: string;
  onSelect: (lang: LanguageOption) => void;
  onClose: () => void;
}

export function LanguageSheet({
  isOpen,
  title,
  selectedCode,
  onSelect,
  onClose,
}: LanguageSheetProps) {
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!isOpen) {
      setQuery("");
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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SUPPORTED_LANGUAGES;
    return SUPPORTED_LANGUAGES.filter(
      (lang) =>
        lang.arabicName.includes(q) ||
        lang.nativeName.toLowerCase().includes(q) ||
        lang.code.toLowerCase().includes(q)
    );
  }, [query]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-panel w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl flex flex-col max-h-[82vh] overflow-hidden">
        {/* Android Bottom Sheet Drag Handle */}
        <div className="sm:hidden pt-3 pb-1 flex justify-center">
          <div className="w-10 h-1.5 rounded-full bg-slate-400/50 dark:bg-white/20" />
        </div>

        {/* Sheet Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200/50 dark:border-white/10">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {title}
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

        {/* Search Bar */}
        <div className="px-5 py-3 border-b border-slate-200/50 dark:border-white/10">
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث عن لغة (مثال: الإنجليزية، French، ja)..."
              className="glass-subsurface w-full min-h-[44px] pr-10 pl-4 rounded-xl text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/50"
              autoFocus
            />
          </div>
        </div>

        {/* Language List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-200/50 dark:divide-white/10">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              لا توجد لغة مطابقة لبحثك.
            </div>
          ) : (
            filtered.map((lang) => {
              const isSelected = lang.code === selectedCode;
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => {
                    onSelect(lang);
                    onClose();
                  }}
                  className={`w-full min-h-[56px] px-5 py-3 flex items-center justify-between text-right transition-colors ${
                    isSelected
                      ? "bg-teal-50/80 dark:bg-teal-950/30"
                      : "hover:bg-slate-50 dark:hover:bg-[#222B36]/60"
                  }`}
                >
                  <div className="flex flex-col items-start gap-0.5">
                    <span
                      className={`text-sm font-semibold ${
                        isSelected
                          ? "text-teal-700 dark:text-teal-300"
                          : "text-slate-900 dark:text-slate-100"
                      }`}
                    >
                      {lang.arabicName}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {lang.nativeName} · {lang.code.toUpperCase()}
                    </span>
                  </div>
                  {isSelected && (
                    <span className="w-7 h-7 rounded-full bg-teal-600 dark:bg-teal-500 text-white flex items-center justify-center shrink-0">
                      <Check className="w-4 h-4" />
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
