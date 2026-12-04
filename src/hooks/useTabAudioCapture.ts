import { useCallback, useEffect, useRef, useState } from "react";
import { VoiceName } from "../types/translator";
import { resolveWsUrl } from "../utils/apiClient";
import {
  INPUT_SAMPLE_RATE,
  OUTPUT_SAMPLE_RATE,
  downsampleTo16k,
  float32ToPcm16Base64,
  pcm24kBase64ToAudioBuffer,
} from "../utils/audioEngine";

export interface CapturedSegment {
  id: string;
  input: string;
  output: string;
  timestamp: string;
}

interface DocumentPiP {
  requestWindow(options?: { width?: number; height?: number }): Promise<Window>;
}

export function useTabAudioCapture() {
  const [captureState, setCaptureState] = useState<
    "idle" | "connecting" | "capturing"
  >("idle");
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [liveInput, setLiveInput] = useState<string>("");
  const [liveOutput, setLiveOutput] = useState<string>("");
  const [capturedHistory, setCapturedHistory] = useState<CapturedSegment[]>([]);
  const [isAudioMuted, setIsAudioMuted] = useState<boolean>(false);
  const [isPiPOpen, setIsPiPOpen] = useState<boolean>(false);

  const streamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const zeroGainRef = useRef<GainNode | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());

  const isReadyRef = useRef<boolean>(false);
  const isMutedRef = useRef<boolean>(false);
  const activeInRef = useRef<string>("");
  const activeOutRef = useRef<string>("");

  // Optional floating Document PiP window refs
  const pipWindowRef = useRef<Window | null>(null);
  const pipInNodeRef = useRef<HTMLParagraphElement | null>(null);
  const pipOutNodeRef = useRef<HTMLParagraphElement | null>(null);

  useEffect(() => {
    isMutedRef.current = isAudioMuted;
  }, [isAudioMuted]);

  const updatePiPText = useCallback((inText: string, outText: string) => {
    if (pipInNodeRef.current) {
      pipInNodeRef.current.textContent =
        inText || "جارٍ الاستماع لصوت الفيديو في التبويب...";
    }
    if (pipOutNodeRef.current) {
      pipOutNodeRef.current.textContent =
        outText || "ستظهر الترجمة الفورية هنا مباشرة";
    }
  }, []);

  const stopPlaybackQueue = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // Ignore stopped sources
      }
    }
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
  }, []);

  const closePiP = useCallback(() => {
    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      pipWindowRef.current.close();
    }
    pipWindowRef.current = null;
    pipInNodeRef.current = null;
    pipOutNodeRef.current = null;
    setIsPiPOpen(false);
  }, []);

  const stopTabCapture = useCallback(() => {
    isReadyRef.current = false;
    stopPlaybackQueue();

    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      try {
        processorRef.current.disconnect();
      } catch {
        // Ignore
      }
      processorRef.current = null;
    }

    if (zeroGainRef.current) {
      try {
        zeroGainRef.current.disconnect();
      } catch {
        // Ignore
      }
      zeroGainRef.current = null;
    }

    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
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
        // Ignore
      }
      wsRef.current = null;
    }

    const inText = activeInRef.current.trim();
    const outText = activeOutRef.current.trim();
    if (inText || outText) {
      const now = new Date().toLocaleTimeString("ar-EG", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
      setCapturedHistory((prev) => [
        {
          id: `${Date.now()}`,
          input: inText || "…",
          output: outText || "…",
          timestamp: now,
        },
        ...prev,
      ]);
      activeInRef.current = "";
      activeOutRef.current = "";
    }

    setLiveInput("");
    setLiveOutput("");
    setCaptureState("idle");
  }, [stopPlaybackQueue]);

  useEffect(() => {
    return () => {
      stopTabCapture();
      closePiP();
    };
  }, [stopTabCapture, closePiP]);

  const scheduleAudioChunk = useCallback((base64Audio: string) => {
    if (isMutedRef.current) return;
    const ctx = outputCtxRef.current;
    if (!ctx) return;

    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }

    try {
      const buffer = pcm24kBase64ToAudioBuffer(ctx, base64Audio);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);

      const now = ctx.currentTime;
      if (nextStartTimeRef.current < now) {
        nextStartTimeRef.current = now + 0.025;
      }

      const startAt = nextStartTimeRef.current;
      nextStartTimeRef.current = startAt + buffer.duration;
      activeSourcesRef.current.add(source);

      source.onended = () => {
        activeSourcesRef.current.delete(source);
      };
      source.start(startAt);
    } catch {
      // Ignore malformed chunk
    }
  }, []);

  const supportsTabCapture =
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getDisplayMedia);

  const supportsFloatingPiP =
    typeof window !== "undefined" &&
    "documentPictureInPicture" in window;

  const openFloatingSubtitles = useCallback(
    async (dir: "rtl" | "ltr" = "rtl") => {
      if (!supportsFloatingPiP) return false;
      try {
        const pipApi = (
          window as unknown as { documentPictureInPicture: DocumentPiP }
        ).documentPictureInPicture;
        const pipWin = await pipApi.requestWindow({
          width: 460,
          height: 170,
        });

        pipWindowRef.current = pipWin;
        pipWin.document.documentElement.dir = "rtl";
        pipWin.document.body.style.margin = "0";
        pipWin.document.body.style.padding = "14px 16px";
        pipWin.document.body.style.background = "#0F1318";
        pipWin.document.body.style.color = "#F8FAFC";
        pipWin.document.body.style.fontFamily =
          "'IBM Plex Sans Arabic', system-ui, sans-serif";
        pipWin.document.body.style.display = "flex";
        pipWin.document.body.style.flexDirection = "column";
        pipWin.document.body.style.justifyContent = "center";
        pipWin.document.body.style.gap = "8px";

        const badge = pipWin.document.createElement("div");
        badge.textContent = "ترجمان لايف · ترجمة الفيديو المباشرة";
        badge.style.fontSize = "11px";
        badge.style.color = "#2DD4BF";
        badge.style.fontWeight = "600";

        const inP = pipWin.document.createElement("p");
        inP.style.margin = "0";
        inP.style.fontSize = "12px";
        inP.style.color = "#94A3B8";
        inP.textContent =
          activeInRef.current || "جارٍ الاستماع لصوت الفيديو في التبويب...";

        const outP = pipWin.document.createElement("p");
        outP.style.margin = "0";
        outP.style.fontSize = "16px";
        outP.style.fontWeight = "700";
        outP.style.lineHeight = "1.5";
        outP.dir = dir;
        outP.textContent =
          activeOutRef.current || "ستظهر الترجمة الفورية هنا مباشرة";

        pipWin.document.body.append(badge, inP, outP);
        pipInNodeRef.current = inP;
        pipOutNodeRef.current = outP;
        setIsPiPOpen(true);

        pipWin.addEventListener("pagehide", () => {
          pipWindowRef.current = null;
          pipInNodeRef.current = null;
          pipOutNodeRef.current = null;
          setIsPiPOpen(false);
        });

        return true;
      } catch {
        return false;
      }
    },
    [supportsFloatingPiP]
  );

  const startTabCapture = useCallback(
    async (targetCode: string, voiceName: VoiceName) => {
      stopTabCapture();
      setCaptureError(null);

      if (!supportsTabCapture) {
        setCaptureError(
          "التقاط صوت التبويب متاح على متصفحات سطح المكتب (Chrome / Edge). على هاتف أندرويد يمكنك لصق رابط الفيديو أو تشغيل الميكروفون الفوري."
        );
        return;
      }

      setCaptureState("connecting");
      activeInRef.current = "";
      activeOutRef.current = "";
      setLiveInput("");
      setLiveOutput("");

      try {
        const displayStream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          } as MediaTrackConstraints,
        });

        const audioTracks = displayStream.getAudioTracks();
        if (audioTracks.length === 0) {
          for (const track of displayStream.getTracks()) track.stop();
          throw new Error(
            "لم يتم تضمين الصوت! يرجى اختيار تبويب المتصفح وتفعيل خيار «مشاركة صوت التبويب» (Share tab audio)."
          );
        }

        streamRef.current = displayStream;

        audioTracks[0].addEventListener("ended", () => {
          stopTabCapture();
        });

        const audioOnlyStream = new MediaStream([audioTracks[0]]);
        const inputCtx = new AudioContext({ sampleRate: INPUT_SAMPLE_RATE });
        const outputCtx = new AudioContext({ sampleRate: OUTPUT_SAMPLE_RATE });
        inputCtxRef.current = inputCtx;
        outputCtxRef.current = outputCtx;

        if (inputCtx.state === "suspended") await inputCtx.resume();
        if (outputCtx.state === "suspended") await outputCtx.resume();

        const wsUrl = resolveWsUrl("/api/live-translate");
        if (!wsUrl) {
          throw new Error(
            "تطبيق أندرويد يحتاج لرابط الخادم لتشغيل البث الصوتي المباشر. أضف رابط الخادم في «الإعدادات»."
          );
        }
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          ws.send(
            JSON.stringify({
              type: "start",
              targetLanguageCode: targetCode,
              voiceName,
              echoTargetLanguage: false,
            })
          );
        };

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data);
            if (msg.type === "ready") {
              isReadyRef.current = true;
              setCaptureState("capturing");
              return;
            }
            if (msg.type === "inputTranscript" && typeof msg.text === "string") {
              activeInRef.current = `${activeInRef.current}${msg.text}`;
              setLiveInput(activeInRef.current);
              updatePiPText(activeInRef.current, activeOutRef.current);
              return;
            }
            if (msg.type === "outputTranscript" && typeof msg.text === "string") {
              activeOutRef.current = `${activeOutRef.current}${msg.text}`;
              setLiveOutput(activeOutRef.current);
              updatePiPText(activeInRef.current, activeOutRef.current);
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
              const inTxt = activeInRef.current.trim();
              const outTxt = activeOutRef.current.trim();
              if (inTxt || outTxt) {
                const now = new Date().toLocaleTimeString("ar-EG", {
                  hour: "2-digit",
                  minute: "2-digit",
                  hour12: false,
                });
                setCapturedHistory((prev) => [
                  {
                    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                    input: inTxt || "…",
                    output: outTxt || "…",
                    timestamp: now,
                  },
                  ...prev,
                ]);
                activeInRef.current = "";
                activeOutRef.current = "";
                setLiveInput("");
                setLiveOutput("");
              }
              return;
            }
            if (msg.type === "error") {
              setCaptureError(
                msg.message || "حدث خطأ أثناء الترجمة الفورية للتبويب."
              );
              stopTabCapture();
            }
          } catch {
            // Ignore malformed message
          }
        };

        ws.onerror = () => {
          setCaptureError("تعذر الاتصال بخادم الترجمة الفورية.");
          stopTabCapture();
        };

        const sourceNode = inputCtx.createMediaStreamSource(audioOnlyStream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        const zeroGain = inputCtx.createGain();
        zeroGain.gain.value = 0;

        processor.onaudioprocess = (audioEvent) => {
          if (
            !isReadyRef.current ||
            !wsRef.current ||
            wsRef.current.readyState !== WebSocket.OPEN
          ) {
            return;
          }
          const channel = audioEvent.inputBuffer.getChannelData(0);
          const resampled = downsampleTo16k(channel, inputCtx.sampleRate);
          const base64Audio = float32ToPcm16Base64(resampled);
          wsRef.current.send(
            JSON.stringify({
              type: "audio",
              audio: base64Audio,
            })
          );
        };

        sourceNode.connect(processor);
        processor.connect(zeroGain);
        zeroGain.connect(inputCtx.destination);
        processorRef.current = processor;
        zeroGainRef.current = zeroGain;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "";
        if (msg.toLowerCase().includes("cancel") || msg.toLowerCase().includes("abort") || msg.toLowerCase().includes("denied")) {
          setCaptureError("تم إلغاء مشاركة صوت التبويب.");
        } else {
          setCaptureError(msg || "تعذر بدء التقاط صوت التبويب.");
        }
        stopTabCapture();
      }
    },
    [
      scheduleAudioChunk,
      stopPlaybackQueue,
      stopTabCapture,
      supportsTabCapture,
      updatePiPText,
    ]
  );

  return {
    captureState,
    captureError,
    setCaptureError,
    liveInput,
    liveOutput,
    capturedHistory,
    isAudioMuted,
    setIsAudioMuted,
    isPiPOpen,
    supportsTabCapture,
    supportsFloatingPiP,
    startTabCapture,
    stopTabCapture,
    openFloatingSubtitles,
    closePiP,
  };
}
