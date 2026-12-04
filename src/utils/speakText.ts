import { VoiceName } from "../types/translator";
import { fetchApiJson } from "./apiClient";

let activeAudio: HTMLAudioElement | null = null;
let activeObjectUrl: string | null = null;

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
  voiceName: VoiceName = "Zephyr"
): Promise<void> {
  const clean = text.trim();
  if (!clean) return;

  stopSpokenAudio();

  try {
    const data = await fetchApiJson<{ audioBase64?: string }>(
      "/api/tts",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: clean, voiceName }),
      },
      1
    );
    if (data.audioBase64) {
      const binary = atob(data.audioBase64);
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
  } catch {
    // Fall back to browser SpeechSynthesis below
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
