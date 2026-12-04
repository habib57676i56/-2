import { useCallback, useEffect, useRef, useState } from "react";
import {
  ConnectionState,
  TranslationTurn,
  VoiceName,
  getLanguageByCode,
} from "../types/translator";
import { resolveWsUrl } from "../utils/apiClient";
import {
  INPUT_SAMPLE_RATE,
  OUTPUT_SAMPLE_RATE,
  computeRmsLevel,
  downsampleTo16k,
  float32ToPcm16Base64,
  pcm24kBase64ToAudioBuffer,
} from "../utils/audioEngine";

const STORAGE_KEY = "turjuman_live_history_v1";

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
    audioLevelRef.current = 0;
    stopPlaybackQueue();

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

  const startSession = useCallback(
    async (options: StartOptions) => {
      cleanupResources();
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
          throw new Error("المتصفح الحالي لا يدعم الوصول إلى الميكروفون.");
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

        const wsUrl = resolveWsUrl("/api/live-translate");
        if (!wsUrl) {
          throw new Error(
            "لتشغيل المترجم الصوتي المباشر داخل تطبيق أندرويد، أضف رابط الخادم المنشور في «الإعدادات»."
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
              setErrorMessage(
                msg.message || "حدث خطأ في الاتصال بخدمة الترجمة الفورية."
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
          setErrorMessage("تعذر الاتصال بخادم الترجمة الفورية عبر WebSocket.");
          setConnectionState("error");
          cleanupResources();
        };

        ws.onclose = () => {
          if (isSessionReadyRef.current) {
            commitActiveTurn();
            setConnectionState("idle");
            cleanupResources();
          }
        };

        // Wire 16kHz PCM microphone capture
        const sourceNode = inputCtx.createMediaStreamSource(stream);
        const processorNode = inputCtx.createScriptProcessor(4096, 1, 1);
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
      } catch (err: unknown) {
        const raw = err instanceof Error ? err.message : "";
        let friendly = "تعذر تشغيل الميكروفون أو بدء الترجمة الفورية.";
        if (
          raw.toLowerCase().includes("permission") ||
          raw.toLowerCase().includes("notallowed") ||
          raw.toLowerCase().includes("denied")
        ) {
          friendly =
            "تم رفض إذن الميكروفون. يرجى السماح بالوصول إلى الميكروفون من إعدادات المتصفح والمحاولة مجدداً.";
        } else if (raw) {
          friendly = raw;
        }
        setErrorMessage(friendly);
        setConnectionState("error");
        cleanupResources();
      }
    },
    [cleanupResources, commitActiveTurn, scheduleAudioChunk, stopPlaybackQueue]
  );

  const reconfigureSession = useCallback(
    (options: StartOptions) => {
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

  const addManualTurn = useCallback((turn: Omit<TranslationTurn, "id" | "timestamp">) => {
    const entry: TranslationTurn = {
      ...turn,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: formatNowTime(),
    };
    setTurns((prev) => [entry, ...prev]);
    return entry;
  }, []);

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
