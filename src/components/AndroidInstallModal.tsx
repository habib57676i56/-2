import {
  Check,
  Copy,
  Download,
  ExternalLink,
  ShieldCheck,
  Smartphone,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";

interface AndroidInstallModalProps {
  isOpen: boolean;
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  onInstallPWA: () => Promise<boolean>;
  onClose: () => void;
}

export function AndroidInstallModal({
  isOpen,
  isInstallable,
  isInstalled,
  isIOS,
  onInstallPWA,
  onClose,
}: AndroidInstallModalProps) {
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const appUrl =
    typeof window !== "undefined" ? window.location.origin : "";

  const handleCopyUrl = async () => {
    if (!appUrl) return;
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="تثبيت التطبيق وتصدير APK للأندرويد"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-lg bg-white dark:bg-[#181E26] rounded-t-3xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-2xl flex flex-col max-h-[88vh] overflow-hidden">
        <div className="sm:hidden pt-3 pb-1 flex justify-center">
          <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Smartphone className="w-5 h-5 text-teal-600 dark:text-teal-400" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              التثبيت على أندرويد وتنزيل APK
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto">
          {/* Safety Guarantee */}
          <div className="p-3.5 rounded-2xl bg-teal-50/80 dark:bg-teal-950/35 border border-teal-200/80 dark:border-teal-800/60 flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-xs font-bold text-teal-900 dark:text-teal-200">
                تطبيق آمن ونظيف بالكامل
              </p>
              <p className="text-xs text-teal-800/90 dark:text-teal-300/90 leading-relaxed">
                لا يطلب التطبيق أي أذونات مشبوهة ولا يخزن بياناتك أو صوتك على خوادم خارجية. يمكنك تثبيته مباشرة على أندرويد أو تصديره بصيغة APK دون الحاجة لمتجر Google Play.
              </p>
            </div>
          </div>

          {/* Option 1: Direct Android WebAPK Install (No Play Store needed) */}
          <div className="p-4 rounded-2xl bg-[#EBF1F8] dark:bg-[#222B36] space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              1. التثبيت المباشر على هاتفك (فوراً بدون Google Play)
            </h3>

            {isInstalled ? (
              <p className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                التطبيق مثبّت ويعمل حالياً بوضع التطبيق المستقل على جهازك.
              </p>
            ) : isInstallable ? (
              <button
                type="button"
                onClick={onInstallPWA}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 text-white dark:text-slate-950 text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>تثبيت التطبيق على أندرويد الآن</span>
              </button>
            ) : isIOS ? (
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                في Safari: اضغط على زر <strong>مشاركة (Share)</strong> ثم اختر{" "}
                <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.
              </p>
            ) : (
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                افتح هذا الرابط في متصفح Chrome على هاتف أندرويد، ثم اضغط على القائمة (⋮) في الأعلى واختر{" "}
                <strong>تثبيت التطبيق / Install app</strong> ليصبح تطبيق أندرويد كامل على الشاشة الرئيسية دون متجر جوجل بلاي.
              </p>
            )}
          </div>

          {/* Option 2: Generate APK Package outside Google Play */}
          <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              2. استخراج ملف APK للتثبيت اليدوي خارج Google Play
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              تم تجهيز ملف <span className="font-mono-tabular">manifest</span> والأيقونات الرسمية للتطبيق. لتحويله إلى ملف <span className="font-mono-tabular">.apk</span> جاهز للتجربة على أي هاتف أندرويد:
            </p>

            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={appUrl}
                dir="ltr"
                className="flex-1 min-h-[44px] px-3 rounded-xl bg-slate-100 dark:bg-[#222B36] text-xs font-mono-tabular text-slate-800 dark:text-slate-200 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleCopyUrl}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-teal-500 text-white dark:text-slate-950 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                {copiedUrl ? (
                  <Check className="w-4 h-4" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                <span>{copiedUrl ? "تم النسخ" : "نسخ الرابط"}</span>
              </button>
            </div>

            <ol className="text-xs text-slate-600 dark:text-slate-300 space-y-1.5 list-decimal list-inside leading-relaxed">
              <li>انسخ رابط التطبيق أعلاه بعد نشره.</li>
              <li>
                افتح أداة التغليف المجانية{" "}
                <a
                  href="https://www.pwabuilder.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-teal-700 dark:text-teal-400 font-semibold inline-flex items-center gap-1 hover:underline"
                >
                  <span>PWABuilder</span>
                  <ExternalLink className="w-3 h-3" />
                </a>{" "}
                والصق الرابط ثم اضغط Start.
              </li>
              <li>
                اختر <strong>Package for Stores ← Android</strong> ثم اضغط{" "}
                <strong>Generate Package</strong> لتحصل على ملف <strong>.apk</strong> موقع جاهز للتثبيت المباشر على أندرويد.
              </li>
            </ol>
          </div>

          {/* Option 3: Automatic GitHub Releases APK Build */}
          <div className="p-4 rounded-2xl border border-teal-200/80 dark:border-teal-800/70 bg-teal-50/40 dark:bg-teal-950/20 space-y-2.5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              3. البناء التلقائي لملف APK في الإصدارات (GitHub Releases)
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              تم تضمين مسار بناء تلقائي في المشروع يقوم عند رفع الكود إلى GitHub بتجميع ملف <strong>TurjumanLive.apk</strong> ونشره مباشرة في قسم <strong>Releases (الإصدارات)</strong>:
            </p>
            <ol className="text-xs text-slate-600 dark:text-slate-300 space-y-1.5 list-decimal list-inside leading-relaxed">
              <li>ارفع المشروع إلى مستودعك على GitHub.</li>
              <li>
                في إعدادات المستودع (Settings ← Secrets and variables ← Actions ← Variables) أضف متغيراً باسم{" "}
                <span className="font-mono-tabular font-semibold">APP_URL</span> وضع فيه رابط تطبيقك المنشور.
              </li>
              <li>
                افتح تبويب <strong>Releases (الإصدارات)</strong> في المستودع وحمّل ملف <strong>.apk</strong> مباشرة إلى هاتفك.
              </li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}
