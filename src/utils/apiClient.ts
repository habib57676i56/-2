export async function fetchApiJson<T>(
  input: string,
  init?: RequestInit,
  maxRetries = 2
): Promise<T> {
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetch(input, init);
      const rawText = await response.text();
      const trimmed = rawText.trim();
      const contentType = (response.headers.get("content-type") || "").toLowerCase();

      const looksLikeHtml =
        contentType.includes("text/html") ||
        trimmed.startsWith("<!") ||
        trimmed.startsWith("<html") ||
        trimmed.startsWith("<HTML");

      if (looksLikeHtml) {
        if (attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
          continue;
        }
        throw new Error(
          "تعذر الاتصال بخادم الترجمة لحظياً. أعد المحاولة بعد ثوانٍ أو حدّث الصفحة."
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
          throw new Error("استجابة الخادم غير صالحة. يرجى المحاولة مرة أخرى.");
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
        throw new Error(errMsg);
      }

      return parsed as T;
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "حدث خطأ غير متوقع في الاتصال.";
      lastError = new Error(msg);
      const isNetworkFailure =
        err instanceof TypeError ||
        msg.includes("Failed to fetch") ||
        msg.includes("NetworkError");
      if (isNetworkFailure && attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
        continue;
      }
      throw lastError;
    }
  }

  throw lastError ?? new Error("تعذر الاتصال بخادم الترجمة حالياً.");
}
