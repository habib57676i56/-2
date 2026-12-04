const SERVER_URL_STORAGE_KEY = "turjuman_server_url";

export const DEFAULT_PUBLIC_SERVER_URL =
  "https://ais-pre-nyplpza66jceghp6dyxbkt-624953094430.europe-west2.run.app";

export class ApiTransportError extends Error {
  readonly isOfflineOrUnlinked: boolean;

  constructor(message: string, isOfflineOrUnlinked = false) {
    super(message);
    this.name = "ApiTransportError";
    this.isOfflineOrUnlinked = isOfflineOrUnlinked;
  }
}

export function normalizeServerUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

export function isCapacitorNativeApp(): boolean {
  if (typeof window === "undefined") return false;
  const win = window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean };
  };
  if (win.Capacitor?.isNativePlatform?.()) return true;
  const proto = window.location.protocol;
  if (proto === "capacitor:" || proto === "file:") return true;
  // Capacitor Android defaults to https://localhost (no port)
  if (
    window.location.hostname === "localhost" &&
    !window.location.port
  ) {
    return true;
  }
  return false;
}

export function getSavedServerUrl(): string {
  try {
    const saved = localStorage.getItem(SERVER_URL_STORAGE_KEY);
    if (saved && saved.trim()) {
      return normalizeServerUrl(saved);
    }
  } catch {
    // Ignore storage errors
  }
  const envUrl =
    typeof import.meta !== "undefined" &&
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      ?.VITE_API_BASE_URL;
  if (envUrl && envUrl.trim()) {
    return normalizeServerUrl(envUrl);
  }
  if (isCapacitorNativeApp()) {
    return DEFAULT_PUBLIC_SERVER_URL;
  }
  return "";
}

export function setSavedServerUrl(raw: string): string {
  const normalized = normalizeServerUrl(raw);
  try {
    if (normalized) {
      localStorage.setItem(SERVER_URL_STORAGE_KEY, normalized);
    } else {
      localStorage.removeItem(SERVER_URL_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
  return normalized;
}

export function resolveApiUrl(path: string): string {
  if (path.startsWith("http://") || path.startsWith("https://")) {
    return path;
  }
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const baseUrl = getSavedServerUrl();
  if (baseUrl) {
    return `${baseUrl}${cleanPath}`;
  }
  return cleanPath;
}

export function resolveWsUrl(path: string): string | null {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const baseUrl = getSavedServerUrl();
  if (baseUrl) {
    const wsBase = baseUrl.replace(/^http:/i, "ws:").replace(/^https:/i, "wss:");
    return `${wsBase}${cleanPath}`;
  }
  if (isCapacitorNativeApp()) {
    return null;
  }
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}${cleanPath}`;
}

export async function checkServerHealth(candidateUrl: string): Promise<boolean> {
  const normalized = normalizeServerUrl(candidateUrl);
  if (!normalized) return false;
  try {
    const response = await fetch(`${normalized}/api/health`, {
      method: "GET",
      signal: AbortSignal.timeout(7000),
    });
    if (!response.ok) return false;
    const text = await response.text();
    const parsed = JSON.parse(text) as { ok?: boolean };
    return Boolean(parsed?.ok);
  } catch {
    return false;
  }
}

export async function fetchApiJson<T>(
  input: string,
  init?: RequestInit,
  maxRetries = 2
): Promise<T> {
  if (isCapacitorNativeApp() && !getSavedServerUrl()) {
    throw new ApiTransportError(
      "خدمة الترجمة السحابية غير متاحة حالياً. يمكنك استخدام الترجمة الفورية المدمجة.",
      true
    );
  }

  const targetUrl = resolveApiUrl(input);
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetch(targetUrl, init);
      const rawText = await response.text();
      const trimmed = rawText.trim();
      const contentType = (response.headers.get("content-type") || "").toLowerCase();

      const looksLikeHtml =
        contentType.includes("text/html") ||
        trimmed.startsWith("<!") ||
        trimmed.startsWith("<html") ||
        trimmed.startsWith("<HTML");

      if (looksLikeHtml) {
        if (attempt < maxRetries && response.status >= 500) {
          await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
          continue;
        }
        throw new ApiTransportError(
          "خدمة الترجمة السحابية غير متصلة حالياً. تأكد من اتصالك بالإنترنت أو حاول بعد قليل.",
          true
        );
      }

      let parsed: Record<string, unknown> = {};
      if (trimmed) {
        try {
          parsed = JSON.parse(trimmed) as Record<string, unknown>;
        } catch {
          if (attempt < maxRetries && response.status >= 500) {
            await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
            continue;
          }
          throw new ApiTransportError(
            "تعذر قراءة رد خدمة الترجمة. يرجى المحاولة مرة أخرى.",
            false
          );
        }
      }

      if (!response.ok) {
        const errMsg =
          typeof parsed.error === "string" && parsed.error.trim()
            ? parsed.error
            : `تعذر إتمام الطلب (${response.status}). يرجى المحاولة مرة أخرى.`;
        if (
          attempt < maxRetries &&
          (response.status === 502 || response.status === 503 || response.status === 504)
        ) {
          await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
          continue;
        }
        throw new ApiTransportError(errMsg, false);
      }

      return parsed as T;
    } catch (err: unknown) {
      if (err instanceof ApiTransportError) {
        lastError = err;
        if (!err.isOfflineOrUnlinked) {
          throw err;
        }
      } else {
        const msg =
          err instanceof Error ? err.message : "حدث خطأ غير متوقع في الاتصال.";
        const isNetworkFailure =
          err instanceof TypeError ||
          msg.includes("Failed to fetch") ||
          msg.includes("NetworkError");
        lastError = new ApiTransportError(msg, isNetworkFailure);
        if (isNetworkFailure && attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
          continue;
        }
      }
      throw lastError;
    }
  }

  throw (
    lastError ??
    new ApiTransportError("تعذر الاتصال بخادم الترجمة حالياً.", true)
  );
}
