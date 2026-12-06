import { useCallback, useEffect, useRef, useState } from "react";
import {
  ConnectionState,
  TranslationTurn,
  VoiceName,
  getLanguageByCode,
} from "../types/translator";
import { resolveWsUrl } from "../utils/apiClient";
import { translateTextWithFallback } from "../utils/offlineTranslator";
import { speakTranslatedText, stopSpokenAudio } from "../utils/speakText";
import {
  INPUT_SAMPLE_RATE,
  OUTPUT_SAMPLE_RATE,
  computeRmsLevel,
  downsampleTo16k,
  float32ToPcm16Base64,
  pcm24kBase64ToAudioBuffer,
} from "../utils/audioEngine";

const STORAGE_KEY = "turjuman_live_history_v1";

interface SpeechRecognitionResultAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionResultAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => BrowserSpeechRecognition;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function loadStoredTurns(): TranslationTurn[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function formatNowTime(): string {
  const now = new Date();
  return now.toLocaleTimeString("ar-EG", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

interface StartOptions {
  targetCode: string;
  voiceName: VoiceName;
  echoTargetLanguage: boolean;
  sourceLabel?: string;
  mode?: "live" | "conversation";
}

export function useLiveTranslator() {
  const [connectionState, setConnectionState] = useState<ConnectionState>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isPlaybackMuted, setIsPlaybackMuted] = useState(false);
  const [activeInputText, setActiveInputText] = useState("");
  const [activeOutputText, setActiveOutputText] = useState("");
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [turns, setTurns] = useState<TranslationTurn[]>(loadStoredTurns);

  // Refs for real-time callbacks (no stale closures)
  const wsRef = useRef<WebSocket | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const fallbackModeRef = useRef(false);
  const lastStartOptionsRef = useRef<StartOptions | null>(null);

  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const zeroGainRef = useRef<GainNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());

  const isMutedRef = useRef(false);
  const isPlaybackMutedRef = useRef(false);
  const isSessionReadyRef = useRef(false);
  const audioLevelRef = useRef(0);
  const outputLevelRef = useRef(0);

  const activeInputRef = useRef("");
  const activeOutputRef = useRef("");
  const activeMetaRef = useRef<{
    targetCode: string;
    sourceLabel: string;
    mode: "live" | "conversation";
  }>({
    targetCode: "en",
    sourceLabel: "كشف تلقائي",
    mode: "live",
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(turns.slice(0, 100)));
    } catch {
      // Ignore storage quota errors
    }
  }, [turns]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    isPlaybackMutedRef.current = isPlaybackMuted;
  }, [isPlaybackMuted]);

  // Session duration timer
  useEffect(() => {
    if (
      connectionState !== "listening" &&
      connectionState !== "reconfiguring"
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [connectionState]);

  const stopPlaybackQueue = useCallback(() => {
    for (const source of activeSourcesRef.current) {
      try {
        source.stop();
      } catch {
        // Ignore already stopped sources
      }
    }
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
    outputLevelRef.current = 0;
    stopSpokenAudio();
  }, []);

  const commitActiveTurn = useCallback(() => {
    const input = activeInputRef.current.trim();
    const output = activeOutputRef.current.trim();
    if (!input && !output) return;

    const meta = activeMetaRef.current;
    const targetLang = getLanguageByCode(meta.targetCode);

    const newTurn: TranslationTurn = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      inputText: input || "…",
      outputText: output || "…",
      sourceLabel: meta.sourceLabel,
      targetCode: targetLang.code,
      targetName: targetLang.arabicName,
      timestamp: formatNowTime(),
      isFavorite: false,
      mode: meta.mode,
    };

    setTurns((prev) => [newTurn, ...prev]);
    activeInputRef.current = "";
    activeOutputRef.current = "";
    setActiveInputText("");
    setActiveOutputText("");
  }, []);

  const cleanupResources = useCallback(() => {
    isSessionReadyRef.current = false;
    fallbackModeRef.current = false;
    audioLevelRef.current = 0;
    stopPlaybackQueue();

    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onresult = null;
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }

    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      try {
        processorRef.current.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      processorRef.current = null;
    }

    if (zeroGainRef.current) {
      try {
        zeroGainRef.current.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      zeroGainRef.current = null;
    }

    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }

    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }

    if (outputCtxRef.current) {
      outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }

    if (wsRef.current) {
      try {
        wsRef.current.onerror = null;
        wsRef.current.onclose = null;
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: "stop" }));
        }
        wsRef.current.close();
      } catch {
        // Ignore close errors
      }
      wsRef.current = null;
    }
  }, [stopPlaybackQueue]);

  useEffect(() => {
    return () => {
      cleanupResources();
    };
  }, [cleanupResources]);

  const scheduleAudioChunk = useCallback((base64Audio: string) => {
    if (isPlaybackMutedRef.current) return;
    const ctx = outputCtxRef.current;
    if (!ctx) return;

    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }

    try {
      const audioBuffer = pcm24kBase64ToAudioBuffer(ctx, base64Audio);
      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(ctx.destination);

      const now = ctx.currentTime;
      if (nextStartTimeRef.current < now) {
        nextStartTimeRef.current = now + 0.025;
      }

      const startAt = nextStartTimeRef.current;
      nextStartTimeRef.current = startAt + audioBuffer.duration;

      activeSourcesRef.current.add(source);
      outputLevelRef.current = 0.75;

      source.onended = () => {
        activeSourcesRef.current.delete(source);
        if (activeSourcesRef.current.size === 0) {
          outputLevelRef.current = 0;
        }
      };

      source.start(startAt);
    } catch {
      // Ignore malformed chunk
    }
  }, []);

  const startOnDeviceSpeechFallback = useCallback(
    (options: StartOptions): boolean => {
      const SpeechCtor = getSpeechRecognitionCtor();
      if (!SpeechCtor) {
        return false;
      }

      if (wsRef.current) {
        try {
          wsRef.current.onerror = null;
          wsRef.current.onclose = null;
          wsRef.current.close();
        } catch {
          // Ignore
        }
        wsRef.current = null;
      }

      const rec = new SpeechCtor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = options.targetCode === "ar" ? "en-US" : "ar-SA";

      fallbackModeRef.current = true;
      recognitionRef.current = rec;
      setErrorMessage(null);
      setConnectionState("listening");

      rec.onresult = (event) => {
        if (isMutedRef.current) return;
        let interim = "";
        let finalized = "";

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const text = res?.[0]?.transcript || "";
          if (res?.isFinal) {
            finalized += `${text} `;
          } else {
            interim += text;
          }
        }

        const displayInput = (finalized || interim).trim();
        if (displayInput) {
          activeInputRef.current = displayInput;
          setActiveInputText(displayInput);
        }

        const cleanFinal = finalized.trim();
        if (cleanFinal) {
          const targetLang = getLanguageByCode(activeMetaRef.current.targetCode);
          translateTextWithFallback(
            cleanFinal,
            targetLang.code,
            targetLang.nativeName
          )
            .then(async (translated) => {
              const out = translated.translatedText.trim();
              if (!out) return;
              activeInputRef.current = cleanFinal;
              activeOutputRef.current = out;
              setActiveInputText(cleanFinal);
              setActiveOutputText(out);
              commitActiveTurn();
              if (!isPlaybackMutedRef.current) {
                outputLevelRef.current = 0.65;
                await speakTranslatedText(
                  out,
                  targetLang.bcp47,
                  options.voiceName
                );
                outputLevelRef.current = 0;
              }
            })
            .catch(() => {
              // Keep listening even if a single phrase couldn't be translated offline
            });
        }
      };

      rec.onerror = (evt) => {
        const code = evt?.error || "";
        if (code === "not-allowed" || code === "service-not-allowed") {
          setErrorMessage(
            "تم رفض إذن الميكروفون. يرجى السماح للتطبيق باستخدام الميكروفون من إعدادات الهاتف."
          );
          setConnectionState("error");
          cleanupResources();
        }
      };

      rec.onend = () => {
        if (fallbackModeRef.current && recognitionRef.current === rec) {
          try {
            rec.start();
          } catch {
            // Ignore restart collision
          }
        }
      };

      try {
        rec.start();
        return true;
      } catch {
        return false;
      }
    },
    [cleanupResources, commitActiveTurn]
  );

  const startSession = useCallback(
    async (options: StartOptions) => {
      cleanupResources();
      lastStartOptionsRef.current = options;
      setErrorMessage(null);
      setConnectionState("connecting");
      setElapsedSeconds(0);
      setIsMuted(false);
      isMutedRef.current = false;

      activeInputRef.current = "";
      activeOutputRef.current = "";
      setActiveInputText("");
      setActiveOutputText("");
      activeMetaRef.current = {
        targetCode: options.targetCode,
        sourceLabel: options.sourceLabel || "كشف تلقائي",
        mode: options.mode || "live",
      };

      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error("الهاتف أو المتصفح الحالي لا يدعم الوصول إلى الميكروفون.");
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            sampleRate: INPUT_SAMPLE_RATE,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        mediaStreamRef.current = stream;

        const inputCtx = new AudioContext({ sampleRate: INPUT_SAMPLE_RATE });
        const outputCtx = new AudioContext({ sampleRate: OUTPUT_SAMPLE_RATE });
        inputCtxRef.current = inputCtx;
        outputCtxRef.current = outputCtx;

        if (inputCtx.state === "suspended") {
          await inputCtx.resume();
        }
        if (outputCtx.state === "suspended") {
          await outputCtx.resume();
        }

        // Wire 16kHz PCM microphone capture & RMS meter
        const sourceNode = inputCtx.createMediaStreamSource(stream);
        const processorNode = inputCtx.createScriptProcessor(2048, 1, 1);
        const zeroGain = inputCtx.createGain();
        zeroGain.gain.value = 0;

        processorNode.onaudioprocess = (audioEvent) => {
          const channelData = audioEvent.inputBuffer.getChannelData(0);
          if (isMutedRef.current) {
            audioLevelRef.current = 0;
            return;
          }

          audioLevelRef.current = computeRmsLevel(channelData);

          if (
            fallbackModeRef.current ||
            !isSessionReadyRef.current ||
            !wsRef.current ||
            wsRef.current.readyState !== WebSocket.OPEN
          ) {
            return;
          }

          const resampled = downsampleTo16k(channelData, inputCtx.sampleRate);
          const base64Audio = float32ToPcm16Base64(resampled);
          wsRef.current.send(
            JSON.stringify({
              type: "audio",
              audio: base64Audio,
            })
          );
        };

        sourceNode.connect(processorNode);
        processorNode.connect(zeroGain);
        zeroGain.connect(inputCtx.destination);

        processorRef.current = processorNode;
        zeroGainRef.current = zeroGain;

        const wsUrl = resolveWsUrl("/api/live-translate");
        if (!wsUrl) {
          if (startOnDeviceSpeechFallback(options)) {
            return;
          }
          throw new Error(
            "خدمة الترجمة الصوتية المباشرة غير متاحة حالياً. استخدم تبويب «عبارات» للترجمة الفورية لأي كلمة."
          );
        }

        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          ws.send(
            JSON.stringify({
              type: "start",
              targetLanguageCode: options.targetCode,
              voiceName: options.voiceName,
              echoTargetLanguage: options.echoTargetLanguage,
            })
          );
        };

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data);

            if (msg.type === "ready") {
              isSessionReadyRef.current = true;
              setConnectionState("listening");
              return;
            }

            if (msg.type === "inputTranscript" && typeof msg.text === "string") {
              activeInputRef.current = activeInputRef.current
                ? `${activeInputRef.current}${msg.text}`
                : msg.text;
              setActiveInputText(activeInputRef.current);
              return;
            }

            if (msg.type === "outputTranscript" && typeof msg.text === "string") {
              activeOutputRef.current = activeOutputRef.current
                ? `${activeOutputRef.current}${msg.text}`
                : msg.text;
              setActiveOutputText(activeOutputRef.current);
              return;
            }

            if (msg.type === "audio" && typeof msg.data === "string") {
              scheduleAudioChunk(msg.data);
              return;
            }

            if (msg.type === "interrupted") {
              stopPlaybackQueue();
              return;
            }

            if (msg.type === "turnComplete") {
              commitActiveTurn();
              return;
            }

            if (msg.type === "error") {
              if (!isSessionReadyRef.current && startOnDeviceSpeechFallback(options)) {
                return;
              }
              setErrorMessage(
                msg.message || "تعذر إكمال البث الصوتي المباشر حالياً."
              );
              setConnectionState("error");
              cleanupResources();
              return;
            }

            if (msg.type === "closed") {
              commitActiveTurn();
              setConnectionState("idle");
              cleanupResources();
            }
          } catch {
            // Ignore unparseable message
          }
        };

        ws.onerror = () => {
          if (!isSessionReadyRef.current && startOnDeviceSpeechFallback(options)) {
            return;
          }
          setErrorMessage(
            "خدمة الترجمة الصوتية المباشرة غير متصلة حالياً. تأكد من الإنترنت أو جرّب الترجمة الفورية في «عبارات»."
          );
          setConnectionState("error");
          cleanupResources();
        };

        ws.onclose = () => {
          if (fallbackModeRef.current) return;
          if (isSessionReadyRef.current) {
            commitActiveTurn();
            setConnectionState("idle");
            cleanupResources();
          }
        };
      } catch (err: unknown) {
        const raw = err instanceof Error ? err.message : "";
        let friendly = "تعذر تشغيل الميكروفون أو بدء الترجمة الفورية.";
        if (
          raw.toLowerCase().includes("permission") ||
          raw.toLowerCase().includes("notallowed") ||
          raw.toLowerCase().includes("denied")
        ) {
          friendly =
            "تم رفض إذن الميكروفون. يرجى السماح بالوصول إلى الميكروفون من إعدادات الهاتف والمحاولة مجدداً.";
        } else if (raw) {
          friendly = raw;
        }
        setErrorMessage(friendly);
        setConnectionState("error");
        cleanupResources();
      }
    },
    [
      cleanupResources,
      commitActiveTurn,
      scheduleAudioChunk,
      startOnDeviceSpeechFallback,
      stopPlaybackQueue,
    ]
  );

  const reconfigureSession = useCallback(
    (options: StartOptions) => {
      if (fallbackModeRef.current) {
        startSession(options);
        return;
      }

      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        startSession(options);
        return;
      }

      commitActiveTurn();
      stopPlaybackQueue();
      isSessionReadyRef.current = false;
      setConnectionState("reconfiguring");

      activeMetaRef.current = {
        targetCode: options.targetCode,
        sourceLabel: options.sourceLabel || "كشف تلقائي",
        mode: options.mode || "live",
      };

      ws.send(
        JSON.stringify({
          type: "reconfigure",
          targetLanguageCode: options.targetCode,
          voiceName: options.voiceName,
          echoTargetLanguage: options.echoTargetLanguage,
        })
      );
    },
    [commitActiveTurn, startSession, stopPlaybackQueue]
  );

  const stopSession = useCallback(() => {
    commitActiveTurn();
    cleanupResources();
    setConnectionState("idle");
  }, [cleanupResources, commitActiveTurn]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => !prev);
  }, []);

  const togglePlaybackMute = useCallback(() => {
    setIsPlaybackMuted((prev) => {
      const next = !prev;
      if (next) {
        stopPlaybackQueue();
      }
      return next;
    });
  }, [stopPlaybackQueue]);

  const toggleFavoriteTurn = useCallback((id: string) => {
    setTurns((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, isFavorite: !item.isFavorite } : item
      )
    );
  }, []);

  const addManualTurn = useCallback(
    (turn: Omit<TranslationTurn, "id" | "timestamp">) => {
      const entry: TranslationTurn = {
        ...turn,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: formatNowTime(),
      };
      setTurns((prev) => [entry, ...prev]);
      return entry;
    },
    []
  );

  const deleteTurn = useCallback((id: string) => {
    setTurns((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearHistory = useCallback(() => {
    setTurns((prev) => prev.filter((item) => item.isFavorite));
  }, []);

  return {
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
  };
}
