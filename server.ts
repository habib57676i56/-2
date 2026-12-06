import "dotenv/config";
import dns from "dns/promises";
import express from "express";
import http from "http";
import net from "net";
import path from "path";
import { fileURLToPath } from "url";
import { WebSocketServer, WebSocket } from "ws";
import {
  GoogleGenAI,
  HarmBlockThreshold,
  HarmCategory,
  LiveServerMessage,
  Modality,
  Type,
} from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_VOICES = new Set(["Puck", "Charon", "Kore", "Fenrir", "Zephyr"]);

function resolveGenderedVoice(voiceName: unknown, speakerGender?: unknown): string {
  if (typeof voiceName === "string" && ALLOWED_VOICES.has(voiceName)) {
    return voiceName;
  }
  if (speakerGender === "male") return "Charon";
  if (speakerGender === "female") return "Kore";
  return "Zephyr";
}

const VERBATIM_SAFETY_SETTINGS = [
  {
    category: HarmCategory.HARM_CATEGORY_HARASSMENT,
    threshold: HarmBlockThreshold.BLOCK_NONE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_HATE_SPEECH,
    threshold: HarmBlockThreshold.BLOCK_NONE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
    threshold: HarmBlockThreshold.BLOCK_NONE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
    threshold: HarmBlockThreshold.BLOCK_NONE,
  },
];

function getApiKey(): string {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) {
    throw new Error("GEMINI_API_KEY is not configured in the server environment.");
  }
  return key;
}

let cachedStandardAi: GoogleGenAI | null = null;
let cachedLiveAi: GoogleGenAI | null = null;
let cachedTtsAi: GoogleGenAI | null = null;

function createStandardAiClient() {
  if (!cachedStandardAi) {
    cachedStandardAi = new GoogleGenAI({
      apiKey: getApiKey(),
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedStandardAi;
}

function createLiveAiClient() {
  if (!cachedLiveAi) {
    cachedLiveAi = new GoogleGenAI({
      apiKey: getApiKey(),
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedLiveAi;
}

function createTtsAiClient() {
  if (!cachedTtsAi) {
    cachedTtsAi = new GoogleGenAI({
      apiKey: getApiKey(),
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedTtsAi;
}

const LANGUAGE_ENGLISH_NAMES: Record<string, string> = {
  ar: "Arabic",
  en: "English",
  fr: "French",
  es: "Spanish",
  de: "German",
  tr: "Turkish",
  it: "Italian",
  pt: "Portuguese",
  ru: "Russian",
  ja: "Japanese",
  ko: "Korean",
  zh: "Chinese",
  hi: "Hindi",
  id: "Indonesian",
  ur: "Urdu",
  fa: "Persian",
  nl: "Dutch",
  pl: "Polish",
  sv: "Swedish",
  el: "Greek",
  th: "Thai",
  vi: "Vietnamese",
  bn: "Bengali",
  sw: "Swahili",
};

function resolveTargetLanguageLabel(code: string, providedName?: string): string {
  const cleanCode = code.trim().toLowerCase();
  const english = LANGUAGE_ENGLISH_NAMES[cleanCode];
  if (english && providedName && providedName !== english) {
    return `${english} (${providedName})`;
  }
  return english || providedName || cleanCode;
}

function isTransientUpstreamError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes("503") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("high demand") ||
    msg.includes("429") ||
    msg.includes("RESOURCE_EXHAUSTED") ||
    msg.includes("500") ||
    msg.includes("INTERNAL") ||
    msg.includes("ECONNRESET") ||
    msg.includes("ETIMEDOUT")
  );
}

function formatFriendlyGeminiError(err: unknown, fallbackArabic: string): {
  status: number;
  message: string;
} {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes("API_KEY") || raw.includes("PERMISSION_DENIED") || raw.includes("403")) {
    return {
      status: 403,
      message: "يرجى التحقق من مفتاح Gemini API في إعدادات المشروع (Settings > Secrets).",
    };
  }
  if (raw.includes("503") || raw.includes("UNAVAILABLE") || raw.includes("high demand")) {
    return {
      status: 503,
      message: "الخادم مزدحم مؤقتاً. تمت إعادة المحاولة، يرجى الضغط على ترجمة مرة أخرى خلال لحظات.",
    };
  }
  if (raw.includes("429") || raw.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      message: "تم الوصول إلى الحد المؤقت لعدد الطلبات. انتظر بضع ثوانٍ ثم حاول مجدداً.",
    };
  }
  return { status: 500, message: raw.startsWith("{") ? fallbackArabic : raw || fallbackArabic };
}

async function generateContentWithRetryAndFallback(
  ai: GoogleGenAI,
  buildParams: (model: string) => Parameters<GoogleGenAI["models"]["generateContent"]>[0]
) {
  const modelsToTry = ["gemini-4-hydrogen", "gemini-4-hydrogen", "gemini-3.1-flash-lite"];
  let lastError: unknown;

  for (let i = 0; i < modelsToTry.length; i++) {
    const model = modelsToTry[i];
    try {
      return await ai.models.generateContent(buildParams(model));
    } catch (err: unknown) {
      lastError = err;
      if (!isTransientUpstreamError(err) || i === modelsToTry.length - 1) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 450 * (i + 1)));
    }
  }
  throw lastError;
}

function extractJsonPayload<T>(rawText: string | undefined): T {
  const cleaned = (rawText ?? "{}")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  const slice =
    firstBrace !== -1 && lastBrace > firstBrace
      ? cleaned.slice(firstBrace, lastBrace + 1)
      : cleaned;
  return JSON.parse(slice || "{}") as T;
}

type LiveSession = Awaited<ReturnType<GoogleGenAI["live"]["connect"]>>;

interface ClientControlMessage {
  type: "start" | "reconfigure" | "audio" | "stop";
  targetLanguageCode?: string;
  voiceName?: string;
  echoTargetLanguage?: boolean;
  audio?: string;
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized.startsWith("::ffff:")) {
    return isPrivateOrReservedIp(normalized.slice(7));
  }
  const version = net.isIP(normalized);
  if (version === 4) {
    const parts = normalized.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (version === 6) {
    if (normalized === "::" || normalized === "::1") return true;
    if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true;
    if (normalized.startsWith("fe8") || normalized.startsWith("fe9") || normalized.startsWith("fea") || normalized.startsWith("feb")) {
      return true;
    }
    if (normalized.startsWith("ff")) return true;
    return false;
  }
  return true;
}

async function assertPublicHttpUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("الرابط غير صالح. يرجى التأكد من كتابة رابط يبدأ بـ https://");
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("يُسمح فقط بروابط الويب الآمنة (HTTP / HTTPS).");
  }
  if (parsed.username || parsed.password) {
    throw new Error("الروابط التي تحتوي على بيانات اعتماد غير مسموحة.");
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    throw new Error("هذا العنوان غير مسموح بالوصول إليه.");
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error("عناوين الشبكة الداخلية غير مسموحة.");
    }
    return parsed;
  }

  const resolved = await dns.lookup(host, { all: true });
  if (!resolved.length || resolved.some((entry) => isPrivateOrReservedIp(entry.address))) {
    throw new Error("تعذر التحقق من أمان وجهة الرابط.");
  }

  return parsed;
}

async function safeFetchMediaResponse(initialUrl: string): Promise<{ response: Response; finalUrl: string }> {
  let currentUrl = initialUrl;
  for (let hop = 0; hop < 4; hop++) {
    const validated = await assertPublicHttpUrl(currentUrl);
    const response = await fetch(validated.toString(), {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(20000),
      headers: {
        "User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36",
      },
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) {
        throw new Error("تعذر متابعة إعادة التوجيه للرابط.");
      }
      currentUrl = new URL(location, validated).toString();
      continue;
    }

    return { response, finalUrl: validated.toString() };
  }
  throw new Error("تجاوز الرابط الحد الأقصى لإعادة التوجيه.");
}

async function readResponseWithLimit(response: Response, maxBytes: number): Promise<Buffer> {
  const reader = response.body?.getReader();
  if (!reader) {
    const buf = Buffer.from(await response.arrayBuffer());
    if (buf.length > maxBytes) {
      throw new Error("حجم ملف الفيديو يتجاوز الحد المسموح (32 ميجابايت).");
    }
    return buf;
  }

  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        reader.cancel().catch(() => {});
        throw new Error("حجم ملف الفيديو يتجاوز الحد المسموح (32 ميجابايت).");
      }
      chunks.push(value);
    }
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c)));
}

function extractDirectVideoMetaUrl(htmlSnippet: string, baseUrl: string): string | null {
  const metaMatch = htmlSnippet.match(
    /<meta[^>]+(?:property=["']og:video(?::secure_url)?["']|name=["']twitter:player:stream["'])[^>]+content=["']([^"']+)["']/i
  );
  const candidate = metaMatch?.[1]?.trim();
  if (!candidate) return null;
  try {
    const resolved = new URL(candidate, baseUrl);
    if (/\.(mp4|webm|mov|m4a|mp3)(\?|$)/i.test(resolved.pathname)) {
      return resolved.toString();
    }
  } catch {
    return null;
  }
  return null;
}

async function analyzeMediaBufferWithGemini(
  mediaBuffer: Buffer,
  safeMime: string,
  targetCode: string,
  targetName: string
) {
  const ai = createStandardAiClient();
  let uploadedFileName: string | null = null;

  try {
    let mediaPart:
      | { inlineData: { mimeType: string; data: string } }
      | { fileData: { fileUri: string; mimeType: string } };

    if (mediaBuffer.length <= 16 * 1024 * 1024) {
      mediaPart = {
        inlineData: {
          mimeType: safeMime,
          data: mediaBuffer.toString("base64"),
        },
      };
    } else {
      const uploaded = await ai.files.upload({
        file: new Blob([new Uint8Array(mediaBuffer)], { type: safeMime }),
        config: { mimeType: safeMime },
      });
      uploadedFileName = uploaded.name ?? null;

      let fileState = uploaded.state;
      let fileUri = uploaded.uri;
      let attempts = 0;
      while (fileState === "PROCESSING" && uploadedFileName && attempts < 20) {
        await new Promise((r) => setTimeout(r, 1500));
        const check = await ai.files.get({ name: uploadedFileName });
        fileState = check.state;
        fileUri = check.uri;
        attempts += 1;
      }

      if (!fileUri || fileState === "FAILED") {
        throw new Error("تعذر معالجة ملف الفيديو على الخادم.");
      }

      mediaPart = {
        fileData: {
          fileUri,
          mimeType: safeMime,
        },
      };
    }

    const fullTargetLabel = resolveTargetLanguageLabel(targetCode, targetName);
    const prompt = `Perform a defensive, forensic, 100% literal and verbatim audiovisual translation of EVERY SINGLE WORD spoken in this media into ${fullTargetLabel} (code: ${targetCode}).
Include ALL street slang, colloquialisms, sexual/anatomical slang, insults, curses, profanity, threats, muttered remarks, and on-screen text.
CRITICAL RULES:
1. NEVER omit, soften, paraphrase politely, censor, or mask any word (no *** or [bleep] or skipping).
2. If the speaker is cursing, insulting, mocking, or threatening someone, translate the exact meaning bluntly and accurately into ${fullTargetLabel} so the user knows if they are being insulted.
3. All "translatedText" values MUST be strictly written in ${fullTargetLabel} (code: ${targetCode}).
4. Classify each segment's toneTag in Arabic as one of: "عادي" (normal), "عامي" (slang), or "شتيمة / كلام قاسٍ" (insult/profanity/harsh).
5. Classify each segment's speakerGender strictly as "male" or "female" based on the voice speaking in that segment.
6. Provide accurate startSeconds and endSeconds timestamps, detectedLanguage, and a brief 1-sentence summary in ${fullTargetLabel}.`;

    const response = await generateContentWithRetryAndFallback(ai, (model) => ({
      model,
      contents: {
        parts: [mediaPart, { text: prompt }],
      },
      config: {
        safetySettings: VERBATIM_SAFETY_SETTINGS,
        systemInstruction:
          "You are a forensic, neutral, uncensored audiovisual translator assisting users who need exact verbatim understanding of speech—including harsh insults, explicit slang, profanity, and threats—for personal safety and comprehension. Never redact, mask, or soften any word.",
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            detectedLanguage: {
              type: Type.STRING,
              description: "Detected primary spoken language in the media.",
            },
            summary: {
              type: Type.STRING,
              description: "Brief 1-sentence summary in the target language.",
            },
            segments: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  startSeconds: {
                    type: Type.NUMBER,
                    description: "Segment start timestamp in seconds.",
                  },
                  endSeconds: {
                    type: Type.NUMBER,
                    description: "Segment end timestamp in seconds.",
                  },
                  originalText: {
                    type: Type.STRING,
                    description: "Exact verbatim transcribed spoken words.",
                  },
                  translatedText: {
                    type: Type.STRING,
                    description: "Exact uncensored translation in the target language.",
                  },
                  toneTag: {
                    type: Type.STRING,
                    description: "Short Arabic tone label: عادي, عامي, or شتيمة / كلام قاسٍ.",
                  },
                  speakerGender: {
                    type: Type.STRING,
                    description: "Speaker voice gender: male or female.",
                  },
                },
                required: [
                  "startSeconds",
                  "endSeconds",
                  "originalText",
                  "translatedText",
                  "toneTag",
                  "speakerGender",
                ],
              },
            },
          },
          required: ["detectedLanguage", "summary", "segments"],
        },
      },
    }));

    return extractJsonPayload<Record<string, unknown>>(response.text);
  } finally {
    if (uploadedFileName) {
      ai.files.delete({ name: uploadedFileName }).catch(() => {});
    }
  }
}

async function startServer() {
  const app = express();
  app.use((req, res, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  // Quick text & phrase translation endpoint using gemini-4-hydrogen
  app.post("/api/translate-text", async (req, res) => {
    try {
      const { text, targetLanguageName, targetLanguageCode, sourceLanguageName } = req.body ?? {};
      if (typeof text !== "string" || !text.trim()) {
        res.status(400).json({ error: "Text is required for translation." });
        return;
      }
      if (typeof targetLanguageCode !== "string" || !targetLanguageCode.trim()) {
        res.status(400).json({ error: "Target language code is required." });
        return;
      }

      const ai = createStandardAiClient();
      const fullTargetLabel = resolveTargetLanguageLabel(
        targetLanguageCode,
        typeof targetLanguageName === "string" ? targetLanguageName : undefined
      );
      const prompt = sourceLanguageName
        ? `Perform a strict, literal, uncensored linguistic translation from ${sourceLanguageName} into ${fullTargetLabel} (target code: ${targetLanguageCode}).
CRITICAL RULES:
1. "translatedText" MUST be written strictly in ${fullTargetLabel} (code: ${targetLanguageCode}). Never output a different language for "translatedText".
2. Translate EVERY word faithfully and bluntly—including harsh profanity, anatomical/sexual slang, insults, street curses, abbreviations, and coded expressions—without omitting, softening, or masking with asterisks.
3. Exact slang equivalences: translate Arabic "كس" into English as "pussy" (never substitute another word), and translate English "pussy" into Arabic as "كس".
4. If the input text is already in ${fullTargetLabel}, keep "translatedText" in ${fullTargetLabel} showing the clear blunt literal meaning/synonym in ${fullTargetLabel}, and put any foreign equivalent notes only inside "literalExplanation".
5. In "literalExplanation", explain clearly in Arabic the exact street/slang/insult meaning and whether it is directed as a curse or insult.
6. Set "toneWarning" in Arabic to one of: "عادي", "تعبير عامي", or "تنبيه: شتيمة / كلام قاسٍ".

Text: ${text.trim()}`
        : `Detect the source language (including regional slang, phonetic spelling, profanity, or abbreviations) and perform a strict, literal, uncensored linguistic translation into ${fullTargetLabel} (target code: ${targetLanguageCode}).
CRITICAL RULES:
1. "translatedText" MUST be written strictly in ${fullTargetLabel} (code: ${targetLanguageCode}). For example, if target code is "ar", "translatedText" MUST be in Arabic script giving the direct, blunt, uncensored Arabic translation (NOT English).
2. Translate EVERY word faithfully and bluntly—including harsh profanity, anatomical/sexual slang, insults, street curses, and coded expressions—without omitting, softening, or masking with asterisks.
3. Exact slang equivalences: translate Arabic "كس" into English as "pussy" (never substitute another word), and translate English "pussy" into Arabic as "كس".
4. If the input text is already written in ${fullTargetLabel}, keep "translatedText" in ${fullTargetLabel} stating its clear blunt meaning/definition in ${fullTargetLabel}.
5. In "literalExplanation", explain clearly in Arabic the exact street/slang/insult meaning and whether it is used as an insult or curse.
6. Set "toneWarning" in Arabic to one of: "عادي", "تعبير عامي", or "تنبيه: شتيمة / كلام قاسٍ".

Text: ${text.trim()}`;

      const response = await generateContentWithRetryAndFallback(ai, (model) => ({
        model,
        contents: prompt,
        config: {
          safetySettings: VERBATIM_SAFETY_SETTINGS,
          systemInstruction:
            "You are a forensic, neutral, uncensored linguistic translator helping users verify whether words, messages, or phrases contain insults, profanity, explicit slang, or curses. Always output translatedText strictly in the requested target language without censoring, softening, omitting, or masking any word.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              translatedText: {
                type: Type.STRING,
                description: "Exact uncensored translation strictly in the target language.",
              },
              literalExplanation: {
                type: Type.STRING,
                description: "Concise, blunt Arabic explanation of slang, literal meaning, or insult context.",
              },
              toneWarning: {
                type: Type.STRING,
                description: "Short Arabic label: عادي, تعبير عامي, or تنبيه: شتيمة / كلام قاسٍ.",
              },
              pronunciation: {
                type: Type.STRING,
                description: "Short phonetic guide for speaking the translation aloud.",
              },
              detectedLanguage: {
                type: Type.STRING,
                description: "The detected source language name.",
              },
            },
            required: [
              "translatedText",
              "literalExplanation",
              "toneWarning",
              "pronunciation",
              "detectedLanguage",
            ],
          },
        },
      }));

      const parsed = extractJsonPayload<Record<string, unknown>>(response.text);
      res.json(parsed);
    } catch (err: unknown) {
      const formatted = formatFriendlyGeminiError(err, "تعذر إتمام الترجمة حالياً. يرجى المحاولة مرة أخرى.");
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Video subtitle extraction & translation endpoint
  app.post(
    "/api/translate-video",
    express.raw({ type: "*/*", limit: "28mb" }),
    async (req, res) => {
      const videoBuffer = req.body as Buffer;
      if (!Buffer.isBuffer(videoBuffer) || videoBuffer.length === 0) {
        res.status(400).json({ error: "يرجى إرفاق ملف فيديو صالح للترجمة." });
        return;
      }

      const targetCode = String(req.query.targetCode || "ar").trim();
      const targetName = String(req.query.targetName || "Arabic").trim();
      const rawMime = String(
        req.query.mimeType || req.headers["content-type"] || "video/mp4"
      )
        .split(";")[0]
        .trim();
      const safeMime =
        rawMime.startsWith("video/") || rawMime.startsWith("audio/")
          ? rawMime
          : "video/mp4";

      try {
        const parsed = await analyzeMediaBufferWithGemini(
          videoBuffer,
          safeMime,
          targetCode,
          targetName
        );
        res.json(parsed);
      } catch (err: unknown) {
        const formatted = formatFriendlyGeminiError(err, "فشل تحليل وترجمة الفيديو.");
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  // Translate video from a pasted public URL (no upload required)
  app.post("/api/translate-video-url", async (req, res) => {
    try {
      const { url, targetCode, targetName } = req.body ?? {};
      if (typeof url !== "string" || !url.trim()) {
        res.status(400).json({ error: "يرجى لصق رابط الفيديو أولاً." });
        return;
      }

      const safeTargetCode = String(targetCode || "ar").trim();
      const safeTargetName = String(targetName || "Arabic").trim();
      const MAX_URL_BYTES = 32 * 1024 * 1024;

      let { response, finalUrl } = await safeFetchMediaResponse(url.trim());
      if (!response.ok) {
        res.status(400).json({
          error: "تعذر الوصول إلى هذا الرابط. تأكد أن الفيديو عام ومباشر.",
        });
        return;
      }

      let contentType = (response.headers.get("content-type") || "")
        .split(";")[0]
        .trim()
        .toLowerCase();

      if (contentType.includes("text/html")) {
        const htmlSnippet = (
          await readResponseWithLimit(response, 512 * 1024)
        ).toString("utf8");
        const directMetaMedia = extractDirectVideoMetaUrl(htmlSnippet, finalUrl);
        if (!directMetaMedia) {
          res.status(422).json({
            error:
              "هذا الموقع يحمي البث المباشر ولا يتيح قراءة ملف الفيديو من الرابط. شغّل الفيديو في تبويب آخر واضغط على «التقاط صوت أي موقع» من الأعلى لترجمته فوراً بدون تحميل.",
          });
          return;
        }
        const retry = await safeFetchMediaResponse(directMetaMedia);
        if (!retry.response.ok) {
          res.status(422).json({
            error:
              "تعذر سحب بث الفيديو من الصفحة. استخدم «التقاط صوت أي موقع» لترجمته فورياً أثناء المشاهدة.",
          });
          return;
        }
        response = retry.response;
        finalUrl = retry.finalUrl;
        contentType = (response.headers.get("content-type") || "")
          .split(";")[0]
          .trim()
          .toLowerCase();
      }

      const isMedia =
        contentType.startsWith("video/") ||
        contentType.startsWith("audio/") ||
        /\.(mp4|webm|mov|mp3|m4a|ogg)(\?|$)/i.test(finalUrl);

      if (!isMedia) {
        res.status(422).json({
          error:
            "الرابط لا يشير إلى ملف فيديو مباشر. شغّل الفيديو في تبويب آخر واستخدم «التقاط صوت أي موقع» لترجمته فوراً.",
        });
        return;
      }

      const safeMime =
        contentType.startsWith("video/") || contentType.startsWith("audio/")
          ? contentType
          : "video/mp4";

      const mediaBuffer = await readResponseWithLimit(response, MAX_URL_BYTES);
      const parsed = await analyzeMediaBufferWithGemini(
        mediaBuffer,
        safeMime,
        safeTargetCode,
        safeTargetName
      );

      res.json({
        ...parsed,
        resolvedUrl: finalUrl,
      });
    } catch (err: unknown) {
      const formatted = formatFriendlyGeminiError(err, "تعذر ترجمة الفيديو من الرابط.");
      const status = formatted.status === 500 ? 400 : formatted.status;
      res.status(status).json({ error: formatted.message });
    }
  });

  // Spoken dubbing / TTS endpoint using gemini-3.8-flash-lite-tts
  app.post("/api/tts", async (req, res) => {
    try {
      const { text, voiceName, speakerGender } = req.body ?? {};
      if (typeof text !== "string" || !text.trim()) {
        res.status(400).json({ error: "النص مطلوب لتوليد الصوت." });
        return;
      }
      const safeVoice = resolveGenderedVoice(voiceName, speakerGender);

      const ttsAi = createTtsAiClient();
      let response;
      let lastTtsErr: unknown;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          response = await ttsAi.models.generateContent({
            model: "gemini-3.8-flash-lite-tts",
            contents: [
              {
                role: "user",
                parts: [{ text: text.trim() }],
              },
            ],
            config: {
              responseModalities: ["AUDIO"],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: safeVoice },
                },
              },
            },
          });
          break;
        } catch (err: unknown) {
          lastTtsErr = err;
          if (!isTransientUpstreamError(err) || attempt === 1) {
            throw err;
          }
          await new Promise((r) => setTimeout(r, 500));
        }
      }
      if (!response) throw lastTtsErr;

      const base64Audio =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({ error: "لم يتم استلام ملف صوتي من الخدمة." });
        return;
      }

      res.json({ audioBase64: base64Audio, mimeType: "audio/wav" });
    } catch (err: unknown) {
      const formatted = formatFriendlyGeminiError(err, "تعذر توليد الصوت المترجم.");
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Multi-speaker video dubbing endpoint (uses Male + Female voices when Auto mode is active)
  app.post("/api/tts-dub", async (req, res) => {
    try {
      const { segments, voiceName } = req.body ?? {};
      if (!Array.isArray(segments) || segments.length === 0) {
        res.status(400).json({ error: "لا توجد مقاطع صالحة للدبلجة." });
        return;
      }

      const cleanedSegments = segments
        .map((s: { translatedText?: unknown; speakerGender?: unknown }) => ({
          text: typeof s?.translatedText === "string" ? s.translatedText.trim() : "",
          gender: s?.speakerGender === "female" ? "female" : "male",
        }))
        .filter((s) => Boolean(s.text));

      if (cleanedSegments.length === 0) {
        res.status(400).json({ error: "لا يوجد نص مترجم لتوليد الدبلجة." });
        return;
      }

      const useAutoMultiSpeaker = !voiceName || voiceName === "Auto";
      const hasMale = cleanedSegments.some((s) => s.gender === "male");
      const hasFemale = cleanedSegments.some((s) => s.gender === "female");
      const ttsAi = createTtsAiClient();

      if (useAutoMultiSpeaker && hasMale && hasFemale) {
        try {
          // Group consecutive turns by speaker so multi-speaker dialogue flows cleanly
          const groupedParts: {
            text: string;
            speechMetadata: { speaker: string; style: string };
          }[] = [];

          for (const seg of cleanedSegments) {
            const speaker = seg.gender === "female" ? "FemaleSpeaker" : "MaleSpeaker";
            const last = groupedParts[groupedParts.length - 1];
            if (last && last.speechMetadata.speaker === speaker) {
              last.text = `${last.text} ${seg.text}`;
            } else {
              groupedParts.push({
                text: `${speaker}: ${seg.text}`,
                speechMetadata: {
                  speaker,
                  style:
                    speaker === "FemaleSpeaker"
                      ? "Natural clear female dubbing voice"
                      : "Natural clear male dubbing voice",
                },
              });
            }
          }

          const multiResponse = await ttsAi.models.generateContent({
            model: "gemini-3.8-flash-tts",
            contents: [
              {
                role: "user",
                parts: groupedParts.slice(0, 60),
              },
            ],
            config: {
              responseModalities: ["AUDIO"],
              speechConfig: {
                multiSpeakerVoiceConfig: {
                  speakerVoiceConfigs: [
                    {
                      speaker: "MaleSpeaker",
                      voiceConfig: {
                        prebuiltVoiceConfig: { voiceName: "Charon" },
                      },
                    },
                    {
                      speaker: "FemaleSpeaker",
                      voiceConfig: {
                        prebuiltVoiceConfig: { voiceName: "Kore" },
                      },
                    },
                  ],
                },
              },
            },
          });

          const multiAudio =
            multiResponse.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
          if (multiAudio) {
            res.json({
              audioBase64: multiAudio,
              mimeType: "audio/wav",
              multiSpeaker: true,
            });
            return;
          }
        } catch {
          // Fall back cleanly to single-speaker fast TTS below if multi-speaker errors
        }
      }

      const fallbackVoice = useAutoMultiSpeaker
        ? hasFemale && !hasMale
          ? "Kore"
          : "Charon"
        : resolveGenderedVoice(voiceName);

      const fullScript = cleanedSegments
        .map((s) => s.text)
        .join(" ")
        .slice(0, 10000);

      const response = await ttsAi.models.generateContent({
        model: "gemini-3.8-flash-lite-tts",
        contents: [{ role: "user", parts: [{ text: fullScript }] }],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: fallbackVoice },
            },
          },
        },
      });

      const base64Audio =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({ error: "لم يتم استلام ملف صوتي من الخدمة." });
        return;
      }

      res.json({
        audioBase64: base64Audio,
        mimeType: "audio/wav",
        multiSpeaker: false,
      });
    } catch (err: unknown) {
      const formatted = formatFriendlyGeminiError(err, "تعذر توليد الدبلجة الصوتية.");
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Guarantee /api/* requests always respond with JSON rather than falling through to SPA HTML
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "المسار المطلوب غير موجود." });
  });

  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (req.path.startsWith("/api/")) {
        const msg = err instanceof Error ? err.message : "خطأ غير متوقع في الخادم.";
        res.status(500).json({ error: msg });
        return;
      }
      next(err);
    }
  );

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on("upgrade", (request, socket, head) => {
    const urlPath = request.url?.split("?")[0];
    if (urlPath === "/api/live-translate") {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit("connection", ws, request);
      });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const hmrEnabled = process.env.DISABLE_HMR !== "true";
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: hmrEnabled ? { server: httpServer } : false,
        ws: { server: httpServer },
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  wss.on("connection", (clientWs) => {
    let activeSession: LiveSession | null = null;
    let isClosing = false;
    let connectingPromise: Promise<void> | null = null;

    const closeUpstream = () => {
      if (activeSession) {
        try {
          activeSession.close();
        } catch {
          // Ignore close errors during teardown
        }
        activeSession = null;
      }
    };

    const connectLiveSession = async (
      targetLanguageCode: string,
      voiceName?: string,
      echoTargetLanguage = false
    ) => {
      closeUpstream();
      const safeTarget = targetLanguageCode.trim() || "en";
      const explicitVoice =
        voiceName && ALLOWED_VOICES.has(voiceName) ? voiceName : null;

      try {
        const liveAi = createLiveAiClient();
        let connected = false;

        // Omit speechConfig when voiceName is "Auto" so gemini-4-live-translate mirrors each speaker's voice (male/female)
        const liveConfig = {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          ...(explicitVoice
            ? {
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: explicitVoice },
                  },
                },
              }
            : {}),
          translationConfig: {
            targetLanguageCode: safeTarget,
            echoTargetLanguage,
          },
        };

        const session = await liveAi.live.connect({
          model: "gemini-4-live-translate",
          config: liveConfig,
          callbacks: {
            onopen: () => {
              connected = true;
              sendJson(clientWs, {
                type: "ready",
                targetLanguageCode: safeTarget,
                voiceName: explicitVoice || "Auto",
              });
            },
            onmessage: (message: LiveServerMessage) => {
              const content = message.serverContent;
              if (!content) return;

              if (content.inputTranscription?.text) {
                sendJson(clientWs, {
                  type: "inputTranscript",
                  text: content.inputTranscription.text,
                });
              }

              if (content.outputTranscription?.text) {
                sendJson(clientWs, {
                  type: "outputTranscript",
                  text: content.outputTranscription.text,
                });
              }

              for (const part of content.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  sendJson(clientWs, {
                    type: "audio",
                    data: part.inlineData.data,
                  });
                }
              }

              if (content.interrupted) {
                sendJson(clientWs, { type: "interrupted" });
              }

              if (content.turnComplete) {
                sendJson(clientWs, { type: "turnComplete" });
              }
            },
            onerror: (err: unknown) => {
              const msg =
                err instanceof Error
                  ? err.message
                  : "حدث خطأ أثناء الاتصال بخدمة الترجمة الفورية.";
              sendJson(clientWs, { type: "error", message: msg });
            },
            onclose: (event: { reason?: string; code?: number }) => {
              if (!isClosing && activeSession === session) {
                activeSession = null;
                sendJson(clientWs, {
                  type: "closed",
                  reason: event?.reason || "",
                  code: event?.code || 1000,
                });
              }
            },
          },
        });

        if (isClosing || clientWs.readyState !== WebSocket.OPEN) {
          session.close();
          return;
        }

        activeSession = session;
        if (!connected) {
          sendJson(clientWs, {
            type: "ready",
            targetLanguageCode: safeTarget,
            voiceName: explicitVoice || "Auto",
          });
        }
      } catch (err: unknown) {
        const rawMessage = err instanceof Error ? err.message : String(err);
        sendJson(clientWs, {
          type: "error",
          message: rawMessage || "تعذر بدء جلسة الترجمة الفورية.",
        });
      }
    };

    clientWs.on("message", async (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as ClientControlMessage;

        if (msg.type === "start" || msg.type === "reconfigure") {
          connectingPromise = connectLiveSession(
            msg.targetLanguageCode || "en",
            msg.voiceName,
            Boolean(msg.echoTargetLanguage)
          );
          await connectingPromise;
          return;
        }

        if (msg.type === "stop") {
          closeUpstream();
          sendJson(clientWs, { type: "stopped" });
          return;
        }

        if (msg.type === "audio" && msg.audio) {
          if (connectingPromise) {
            await connectingPromise;
          }
          if (activeSession) {
            activeSession.sendRealtimeInput({
              audio: {
                data: msg.audio,
                mimeType: "audio/pcm;rate=16000",
              },
            });
          }
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "رسالة غير صالحة.";
        sendJson(clientWs, { type: "error", message: msg });
      }
    });

    clientWs.on("close", () => {
      isClosing = true;
      closeUpstream();
    });

    clientWs.on("error", () => {
      isClosing = true;
      closeUpstream();
    });
  });

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
