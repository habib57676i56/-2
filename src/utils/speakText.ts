import { VoiceName } from "../types/translator";
import { fetchApiJson } from "./apiClient";

let activeAudio: HTMLAudioElement | null = null;
let activeObjectUrl: string | null = null;

const MAX_CACHE_ENTRIES = 40;
const audioBase64Cache = new Map<string, string>();
const inflightRequests = new Map<string, Promise<string | null>>();

function getCacheKey(text: string, voiceName: VoiceName, speakerGender?: string): string {
  return `${voiceName}|${speakerGender || ""}|${text}`;
}

function saveToCache(key: string, base64: string): void {
  if (audioBase64Cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = audioBase64Cache.keys().next().value;
    if (oldestKey) {
      audioBase64Cache.delete(oldestKey);
    }
  }
  audioBase64Cache.set(key, base64);
}

async function fetchTtsBase64(
  cleanText: string,
  voiceName: VoiceName,
  speakerGender?: string
): Promise<string | null> {
  const key = getCacheKey(cleanText, voiceName, speakerGender);
  const cached = audioBase64Cache.get(key);
  if (cached) return cached;

  const existing = inflightRequests.get(key);
  if (existing) return existing;

  const task = (async () => {
    try {
      const data = await fetchApiJson<{ audioBase64?: string }>(
        "/api/tts",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: cleanText,
            voiceName,
            speakerGender,
          }),
        },
        1
      );
      if (data.audioBase64) {
        saveToCache(key, data.audioBase64);
        return data.audioBase64;
      }
      return null;
    } catch {
      return null;
    } finally {
      inflightRequests.delete(key);
    }
  })();

  inflightRequests.set(key, task);
  return task;
}

export function prefetchTranslatedSpeech(
  text: string,
  voiceName: VoiceName = "Auto",
  speakerGender?: string
): void {
  const clean = text.trim();
  if (!clean) return;
  void fetchTtsBase64(clean, voiceName, speakerGender);
}

export function stopSpokenAudio(): void {
  if (activeAudio) {
    activeAudio.pause();
    activeAudio = null;
  }
  if (activeObjectUrl) {
    URL.revokeObjectURL(activeObjectUrl);
    activeObjectUrl = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

export async function speakTranslatedText(
  text: string,
  bcp47: string,
  voiceName: VoiceName = "Auto",
  speakerGender?: string
): Promise<void> {
  const clean = text.trim();
  if (!clean) return;

  stopSpokenAudio();

  const base64Audio = await fetchTtsBase64(clean, voiceName, speakerGender);
  if (base64Audio) {
    const binary = atob(base64Audio);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const url = URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
    const audio = new Audio(url);
    activeAudio = audio;
    activeObjectUrl = url;

    await new Promise<void>((resolve) => {
      audio.onended = () => {
        stopSpokenAudio();
        resolve();
      };
      audio.onerror = () => {
        stopSpokenAudio();
        resolve();
      };
      audio.play().catch(() => {
        stopSpokenAudio();
        resolve();
      });
    });
    return;
  }

  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    await new Promise<void>((resolve) => {
      const utterance = new SpeechSynthesisUtterance(clean);
      utterance.lang = bcp47;
      utterance.onend = () => resolve();
      utterance.onerror = () => resolve();
      window.speechSynthesis.speak(utterance);
    });
  }
}
