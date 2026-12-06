import {
  Bookmark,
  ChevronDown,
  ClipboardPaste,
  Download,
  ExternalLink,
  Film,
  Link2,
  Loader2,
  Play,
  Radio,
  Square,
  Subtitles,
  Upload,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CapturedSegment } from "../hooks/useTabAudioCapture";
import {
  LanguageOption,
  TranslationTurn,
  VideoSubtitleSegment,
  VideoTranslationResult,
  VoiceName,
} from "../types/translator";
import {
  OUTPUT_SAMPLE_RATE,
  downsampleTo16k,
  float32ToPcm16Base64,
  pcm24kBase64ToAudioBuffer,
} from "../utils/audioEngine";
import {
  ApiTransportError,
  fetchApiJson,
  resolveWsUrl,
} from "../utils/apiClient";
import {
  prefetchTranslatedSpeech,
  speakTranslatedText,
  stopSpokenAudio,
} from "../utils/speakText";

interface VideoTranslatorViewProps {
  targetLanguage: LanguageOption;
  voiceName: VoiceName;
  onOpenTargetPicker: () => void;
  onOpenSettings?: () => void;
  onSaveTurn: (turn: Omit<TranslationTurn, "id" | "timestamp">) => void;
  tabCapture: {
    captureState: "idle" | "connecting" | "capturing";
    captureError: string | null;
    setCaptureError: (err: string | null) => void;
    liveInput: string;
    liveOutput: string;
    capturedHistory: CapturedSegment[];
    isAudioMuted: boolean;
    setIsAudioMuted: (muted: boolean) => void;
    isPiPOpen: boolean;
    supportsTabCapture: boolean;
    supportsFloatingPiP: boolean;
    startTabCapture: (targetCode: string, voiceName: VoiceName) => Promise<void>;
    stopTabCapture: () => void;
    openFloatingSubtitles: (dir?: "rtl" | "ltr") => Promise<boolean>;
    closePiP: () => void;
  };
}

function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatSrtTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}

function buildSrtContent(segments: VideoSubtitleSegment[]): string {
  return segments
    .map(
      (seg, idx) =>
        `${idx + 1}\n${formatSrtTime(seg.startSeconds)} --> ${formatSrtTime(seg.endSeconds)}\n${seg.translatedText}`
    )
    .join("\n\n");
}

export function VideoTranslatorView({
  targetLanguage,
  voiceName,
  onOpenTargetPicker,
  onOpenSettings,
  onSaveTurn,
  tabCapture,
}: VideoTranslatorViewProps) {
  // Pasted URL state
  const [pastedUrl, setPastedUrl] = useState<string>("");
  const [isTranslatingUrl, setIsTranslatingUrl] = useState<boolean>(false);

  // Local file state (optional)
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [isObjectUrl, setIsObjectUrl] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);

  // Subtitle analysis & dubbing
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [subtitleResult, setSubtitleResult] =
    useState<VideoTranslationResult | null>(null);
  const [showOriginalOverlay, setShowOriginalOverlay] = useState<boolean>(true);
  const [autoSpeakSubtitles, setAutoSpeakSubtitles] = useState<boolean>(false);
  const [speakingSegmentIdx, setSpeakingSegmentIdx] = useState<number | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [needsServerLink, setNeedsServerLink] = useState<boolean>(false);
  const [isGeneratingDub, setIsGeneratingDub] = useState<boolean>(false);
  const [dubAudioUrl, setDubAudioUrl] = useState<string | null>(null);
  const [savedSummary, setSavedSummary] = useState<boolean>(false);
  const lastAutoSpokenKeyRef = useRef<string>("");

  // Local <video> Live Stream state
  const [liveState, setLiveState] = useState<
    "idle" | "connecting" | "streaming"
  >("idle");
  const [liveInputText, setLiveInputText] = useState<string>("");
  const [liveOutputText, setLiveOutputText] = useState<string>("");
  const [liveChunks, setLiveChunks] = useState<
    { id: string; input: string; output: string }[]
  >([]);
  const [dimOriginalAudio, setDimOriginalAudio] = useState<boolean>(true);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const mediaCtxRef = useRef<AudioContext | null>(null);
  const mediaSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const playbackGainRef = useRef<GainNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const zeroGainRef = useRef<GainNode | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const isLiveReadyRef = useRef<boolean>(false);
  const activeLiveInRef = useRef<string>("");
  const activeLiveOutRef = useRef<string>("");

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

  const stopLiveVideoStream = useCallback(() => {
    isLiveReadyRef.current = false;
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

    if (playbackGainRef.current) {
      playbackGainRef.current.gain.value = 1;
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

    const inText = activeLiveInRef.current.trim();
    const outText = activeLiveOutRef.current.trim();
    if (inText || outText) {
      setLiveChunks((prev) => [
        {
          id: `${Date.now()}`,
          input: inText || "…",
          output: outText || "…",
        },
        ...prev,
      ]);
      activeLiveInRef.current = "";
      activeLiveOutRef.current = "";
    }

    setLiveInputText("");
    setLiveOutputText("");
    setLiveState("idle");
  }, [stopPlaybackQueue]);

  useEffect(() => {
    return () => {
      stopLiveVideoStream();
      if (mediaCtxRef.current) {
        mediaCtxRef.current.close().catch(() => {});
        mediaCtxRef.current = null;
      }
    };
  }, [stopLiveVideoStream]);

  useEffect(() => {
    if (!videoUrl || !isObjectUrl) return;
    return () => {
      URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl, isObjectUrl]);

  useEffect(() => {
    if (!dubAudioUrl) return;
    return () => {
      URL.revokeObjectURL(dubAudioUrl);
    };
  }, [dubAudioUrl]);

  useEffect(() => {
    return () => {
      stopSpokenAudio();
    };
  }, []);

  useEffect(() => {
    if (playbackGainRef.current && liveState === "streaming") {
      playbackGainRef.current.gain.value = dimOriginalAudio ? 0.1 : 0;
    }
  }, [dimOriginalAudio, liveState]);

  const handleFileSelected = (file: File | null) => {
    if (!file) return;
    stopLiveVideoStream();
    setSubtitleResult(null);
    setAnalysisError(null);
    setDubAudioUrl(null);
    setLiveChunks([]);
    setSavedSummary(false);
    setCurrentTime(0);
    setVideoFile(file);
    setIsObjectUrl(true);
    setVideoUrl(URL.createObjectURL(file));
  };

  const handlePasteFromClipboard = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) setPastedUrl(clip.trim());
    } catch {
      setAnalysisError("لم نتمكن من قراءة الحافظة تلقائياً. يرجى لصق الرابط يدوياً في الحقل.");
    }
  };

  const handleTranslatePastedUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = pastedUrl.trim();
    if (!trimmed) return;

    stopLiveVideoStream();
    setIsTranslatingUrl(true);
    setAnalysisError(null);
    setNeedsServerLink(false);
    setDubAudioUrl(null);
    setSavedSummary(false);

    try {
      const data = await fetchApiJson<{
        detectedLanguage: string;
        summary: string;
        segments: VideoSubtitleSegment[];
        resolvedUrl?: string;
      }>("/api/translate-video-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: trimmed,
          targetCode: targetLanguage.code,
          targetName: targetLanguage.nativeName,
        }),
      });

      setSubtitleResult({
        detectedLanguage: data.detectedLanguage,
        summary: data.summary,
        segments: data.segments || [],
      });

      if (typeof data.resolvedUrl === "string" && data.resolvedUrl) {
        setVideoFile(null);
        setIsObjectUrl(false);
        setVideoUrl(data.resolvedUrl);
      }
    } catch (err: unknown) {
      if (err instanceof ApiTransportError && err.isOfflineOrUnlinked) {
        setNeedsServerLink(true);
      }
      setAnalysisError(
        err instanceof Error ? err.message : "فشل جلب الفيديو من الرابط."
      );
    } finally {
      setIsTranslatingUrl(false);
    }
  };

  const activeSubtitle = useMemo(() => {
    if (!subtitleResult?.segments?.length) return null;
    return (
      subtitleResult.segments.find(
        (seg) =>
          currentTime >= seg.startSeconds && currentTime <= seg.endSeconds + 0.3
      ) ?? null
    );
  }, [subtitleResult, currentTime]);

  const speakTranslatedSegment = useCallback(
    async (
      text: string,
      idx: number | null = null,
      speakerGender?: string
    ) => {
      const clean = text.trim();
      if (!clean) return;
      setSpeakingSegmentIdx(idx);
      try {
        await speakTranslatedText(
          clean,
          targetLanguage.bcp47,
          voiceName,
          speakerGender
        );
      } finally {
        setSpeakingSegmentIdx(null);
      }
    },
    [targetLanguage.bcp47, voiceName]
  );

  useEffect(() => {
    const videoEl = videoRef.current;
    if (!autoSpeakSubtitles || !activeSubtitle || !videoEl || videoEl.paused) {
      if (videoEl && !autoSpeakSubtitles) {
        videoEl.volume = 1;
      }
      return;
    }
    videoEl.volume = 0.15;
    const key = `${activeSubtitle.startSeconds}-${activeSubtitle.translatedText}`;
    if (lastAutoSpokenKeyRef.current === key) return;
    lastAutoSpokenKeyRef.current = key;
    speakTranslatedSegment(
      activeSubtitle.translatedText,
      null,
      activeSubtitle.speakerGender
    );

    // Pre-fetch the next 2 upcoming segments in memory so dubbing plays with zero delay
    if (subtitleResult?.segments?.length) {
      const currentIndex = subtitleResult.segments.indexOf(activeSubtitle);
      if (currentIndex >= 0) {
        for (let offset = 1; offset <= 2; offset++) {
          const nextSeg = subtitleResult.segments[currentIndex + offset];
          if (nextSeg?.translatedText) {
            prefetchTranslatedSpeech(
              nextSeg.translatedText,
              voiceName,
              nextSeg.speakerGender
            );
          }
        }
      }
    }
  }, [
    activeSubtitle,
    autoSpeakSubtitles,
    speakTranslatedSegment,
    subtitleResult,
    voiceName,
  ]);

  const scheduleAudioChunk = useCallback((base64Audio: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;
    if (ctx.state === "suspended") ctx.resume().catch(() => {});

    try {
      const audioBuffer = pcm24kBase64ToAudioBuffer(ctx, base64Audio);
      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(ctx.destination);

      const now = ctx.currentTime;
      if (nextStartTimeRef.current < now) {
        nextStartTimeRef.current = now + 0.01;
      }
      const startAt = nextStartTimeRef.current;
      nextStartTimeRef.current = startAt + audioBuffer.duration;
      activeSourcesRef.current.add(source);
      source.onended = () => activeSourcesRef.current.delete(source);
      source.start(startAt);
    } catch {
      // Ignore
    }
  }, []);

  const startLiveVideoStream = async () => {
    const videoEl = videoRef.current;
    if (!videoEl || !videoUrl) return;

    stopLiveVideoStream();
    setAnalysisError(null);
    setLiveState("connecting");
    activeLiveInRef.current = "";
    activeLiveOutRef.current = "";
    setLiveInputText("");
    setLiveOutputText("");

    try {
      if (!mediaCtxRef.current) {
        mediaCtxRef.current = new AudioContext();
      }
      const mediaCtx = mediaCtxRef.current;
      if (mediaCtx.state === "suspended") await mediaCtx.resume();

      if (!mediaSourceRef.current) {
        const source = mediaCtx.createMediaElementSource(videoEl);
        const gain = mediaCtx.createGain();
        source.connect(gain);
        gain.connect(mediaCtx.destination);
        mediaSourceRef.current = source;
        playbackGainRef.current = gain;
      }

      if (playbackGainRef.current) {
        playbackGainRef.current.gain.value = dimOriginalAudio ? 0.1 : 0;
      }

      const outputCtx = new AudioContext({ sampleRate: OUTPUT_SAMPLE_RATE });
      outputCtxRef.current = outputCtx;
      if (outputCtx.state === "suspended") await outputCtx.resume();

      const wsUrl = resolveWsUrl("/api/live-translate");
      if (!wsUrl) {
        throw new Error(
          "خدمة الترجمة الصوتية المباشرة للفيديو غير متاحة حالياً. تأكد من اتصالك بالإنترنت."
        );
      }
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: "start",
            targetLanguageCode: targetLanguage.code,
            voiceName,
            echoTargetLanguage: false,
          })
        );
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === "ready") {
            isLiveReadyRef.current = true;
            setLiveState("streaming");
            videoEl.play().catch(() => {});
            return;
          }
          if (msg.type === "inputTranscript" && typeof msg.text === "string") {
            activeLiveInRef.current = `${activeLiveInRef.current}${msg.text}`;
            setLiveInputText(activeLiveInRef.current);
            return;
          }
          if (msg.type === "outputTranscript" && typeof msg.text === "string") {
            activeLiveOutRef.current = `${activeLiveOutRef.current}${msg.text}`;
            setLiveOutputText(activeLiveOutRef.current);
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
            const inTxt = activeLiveInRef.current.trim();
            const outTxt = activeLiveOutRef.current.trim();
            if (inTxt || outTxt) {
              setLiveChunks((prev) => [
                {
                  id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  input: inTxt || "…",
                  output: outTxt || "…",
                },
                ...prev,
              ]);
              activeLiveInRef.current = "";
              activeLiveOutRef.current = "";
              setLiveInputText("");
              setLiveOutputText("");
            }
            return;
          }
          if (msg.type === "error") {
            setAnalysisError(
              msg.message || "تعذر تشغيل الترجمة الفورية للفيديو."
            );
            stopLiveVideoStream();
            return;
          }
          if (msg.type === "closed") {
            stopLiveVideoStream();
          }
        } catch {
          // Ignore
        }
      };

      ws.onerror = () => {
        setAnalysisError(
          "تعذر الاتصال بخدمة الترجمة الفورية للفيديو حالياً. تأكد من اتصالك بالإنترنت وحاول مرة أخرى."
        );
        stopLiveVideoStream();
      };

      const processor = mediaCtx.createScriptProcessor(2048, 1, 1);
      const zeroGain = mediaCtx.createGain();
      zeroGain.gain.value = 0;

      processor.onaudioprocess = (audioEvent) => {
        if (
          !isLiveReadyRef.current ||
          !wsRef.current ||
          wsRef.current.readyState !== WebSocket.OPEN ||
          videoEl.paused
        ) {
          return;
        }
        const channel = audioEvent.inputBuffer.getChannelData(0);
        const resampled = downsampleTo16k(channel, mediaCtx.sampleRate);
        const base64Audio = float32ToPcm16Base64(resampled);
        wsRef.current.send(JSON.stringify({ type: "audio", audio: base64Audio }));
      };

      mediaSourceRef.current.connect(processor);
      processor.connect(zeroGain);
      zeroGain.connect(mediaCtx.destination);
      processorRef.current = processor;
      zeroGainRef.current = zeroGain;
    } catch (err: unknown) {
      setAnalysisError(
        err instanceof Error ? err.message : "تعذر التقاط صوت الفيديو."
      );
      stopLiveVideoStream();
    }
  };

  const handleGenerateFullSubtitles = async () => {
    if (!videoFile) return;
    if (videoFile.size > 28 * 1024 * 1024) {
      setAnalysisError(
        "حجم الفيديو يتجاوز 28 ميجابايت. استخدم زر «ترجمة صوتية حية أثناء التشغيل» لترجمة الفيديوهات الطويلة مباشرة بدون رفع الملف."
      );
      return;
    }

    setIsAnalyzing(true);
    setAnalysisError(null);
    setNeedsServerLink(false);
    setDubAudioUrl(null);
    setSavedSummary(false);

    try {
      const params = new URLSearchParams({
        targetCode: targetLanguage.code,
        targetName: targetLanguage.nativeName,
        mimeType: videoFile.type || "video/mp4",
      });
      const data = await fetchApiJson<VideoTranslationResult>(
        `/api/translate-video?${params.toString()}`,
        {
          method: "POST",
          headers: { "Content-Type": videoFile.type || "video/mp4" },
          body: videoFile,
        }
      );
      setSubtitleResult(data);
    } catch (err: unknown) {
      if (err instanceof ApiTransportError && err.isOfflineOrUnlinked) {
        setNeedsServerLink(true);
      }
      setAnalysisError(
        err instanceof Error ? err.message : "فشل تحليل الفيديو حالياً."
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleGenerateDubbing = async () => {
    if (!subtitleResult?.segments?.length) return;

    setIsGeneratingDub(true);
    setAnalysisError(null);

    try {
      const data = await fetchApiJson<{ audioBase64?: string; error?: string }>(
        "/api/tts-dub",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            segments: subtitleResult.segments.slice(0, 80),
            voiceName,
          }),
        }
      );
      if (!data.audioBase64) {
        throw new Error(data.error || "تعذر توليد الدبلجة الصوتية.");
      }

      const binary = atob(data.audioBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const blob = new Blob([bytes], { type: "audio/wav" });
      setDubAudioUrl(URL.createObjectURL(blob));
    } catch (err: unknown) {
      setAnalysisError(
        err instanceof Error ? err.message : "حدث خطأ أثناء توليد الصوت المترجم."
      );
    } finally {
      setIsGeneratingDub(false);
    }
  };

  const handleDownloadSrt = () => {
    if (!subtitleResult?.segments?.length) return;
    const srt = buildSrtContent(subtitleResult.segments);
    const blob = new Blob([srt], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const baseName = videoFile?.name?.replace(/\.[^.]+$/, "") || "subtitles";
    link.download = `${baseName}.${targetLanguage.code}.srt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleSaveVideoSummary = () => {
    if (!subtitleResult) return;
    const originalSample = subtitleResult.segments
      .map((s) => s.originalText)
      .join(" ");
    const translatedSample = subtitleResult.segments
      .map((s) => s.translatedText)
      .join(" ");

    onSaveTurn({
      inputText: originalSample || pastedUrl || videoFile?.name || "فيديو مترجم",
      outputText: translatedSample || subtitleResult.summary,
      sourceLabel: subtitleResult.detectedLanguage || "فيديو",
      targetCode: targetLanguage.code,
      targetName: targetLanguage.arabicName,
      isFavorite: true,
      mode: "video",
    });
    setSavedSummary(true);
  };

  return (
    <div className="space-y-4">
      {/* Header & Target Language Bar */}
      <div className="glass-panel rounded-3xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="glass-subsurface w-11 h-11 rounded-2xl flex items-center justify-center text-teal-700 dark:text-teal-400 shrink-0">
            <Film className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-900 dark:text-slate-100">
              ترجمة الفيديوهات بدون رفع
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              التقط صوت أي موقع مباشرة أو الصق رابط الفيديو للترجمة الفورية
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenTargetPicker}
          className="min-h-[44px] px-4 py-2 rounded-2xl bg-teal-500/12 border border-teal-500/30 hover:bg-teal-500/20 flex items-center justify-between gap-2 text-xs font-bold text-slate-900 dark:text-slate-100 transition-colors whitespace-nowrap shrink-0"
        >
          <span>ترجمة إلى: {targetLanguage.arabicName}</span>
          <ChevronDown className="w-4 h-4 text-teal-700 dark:text-teal-300" />
        </button>
      </div>

      {/* ZERO-UPLOAD METHOD 1: Live Capture Any Website / Browser Tab (Desktop browsers) */}
      {tabCapture.supportsTabCapture && (
        <div className="glass-panel rounded-3xl p-4 sm:p-5 space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                1. ترجمة أي فيديو تشاهده الآن في أي موقع (بدون رفع)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                شغّل الفيديو في أي تبويب (يوتيوب، دورات، أخبار، تيك توك) واضغط الزر مع تفعيل «مشاركة صوت التبويب».
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={
                  tabCapture.captureState === "idle"
                    ? () => tabCapture.startTabCapture(targetLanguage.code, voiceName)
                    : tabCapture.stopTabCapture
                }
                className={`min-h-[48px] px-4 py-2.5 rounded-2xl text-xs font-semibold flex items-center gap-2 transition-all whitespace-nowrap active:scale-[0.98] ${
                  tabCapture.captureState !== "idle"
                    ? "bg-rose-600 hover:bg-rose-700 text-white shadow-lg shadow-rose-600/20"
                    : "glass-accent text-white dark:text-slate-950"
                }`}
              >
                {tabCapture.captureState === "connecting" ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : tabCapture.captureState === "capturing" ? (
                  <Square className="w-4 h-4 fill-current" />
                ) : (
                  <Radio className="w-4 h-4" />
                )}
                <span>
                  {tabCapture.captureState === "idle"
                    ? "التقاط صوت التبويب الآن"
                    : "إيقاف الالتقاط"}
                </span>
              </button>

              {tabCapture.supportsFloatingPiP && (
                <button
                  type="button"
                  onClick={() =>
                    tabCapture.isPiPOpen
                      ? tabCapture.closePiP()
                      : tabCapture.openFloatingSubtitles(targetLanguage.dir)
                  }
                  className="glass-subsurface min-h-[48px] px-3.5 py-2.5 rounded-2xl hover:opacity-90 text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 transition-all whitespace-nowrap"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>{tabCapture.isPiPOpen ? "إغلاق العائمة" : "نافذة عائمة"}</span>
                </button>
              )}
            </div>
          </div>

          {tabCapture.captureError && (
            <div className="p-3 rounded-2xl bg-amber-500/12 border border-amber-500/25 text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
              {tabCapture.captureError}
            </div>
          )}

          {tabCapture.captureState === "capturing" && (
            <div className="glass-subsurface p-4 rounded-2xl space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-teal-700 dark:text-teal-300">
                  متصل · يتم التقاط وترجمة صوت الفيديو مباشرة
                </span>
                <button
                  type="button"
                  onClick={() =>
                    tabCapture.setIsAudioMuted(!tabCapture.isAudioMuted)
                  }
                  className="text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-1"
                >
                  {tabCapture.isAudioMuted ? (
                    <VolumeX className="w-3.5 h-3.5" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" />
                  )}
                  <span>{tabCapture.isAudioMuted ? "صامت" : "نطق الترجمة"}</span>
                </button>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {tabCapture.liveInput || "في انتظار صوت الفيديو..."}
              </p>
              <p
                dir={targetLanguage.dir}
                className="text-base font-bold text-slate-900 dark:text-slate-100"
              >
                {tabCapture.liveOutput || "ستظهر الترجمة الفورية هنا..."}
              </p>
            </div>
          )}

          {tabCapture.capturedHistory.length > 0 && (
            <div className="space-y-2 max-h-72 overflow-y-auto pt-1">
              {tabCapture.capturedHistory.map((seg) => (
                <div
                  key={seg.id}
                  className="glass-subsurface p-3 rounded-2xl space-y-1"
                >
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>صوت التبويب</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => speakTranslatedSegment(seg.output, null)}
                        aria-label="نطق الترجمة"
                        className="glass-subsurface p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-400"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>
                      <span className="font-mono-tabular">{seg.timestamp}</span>
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {seg.input}
                  </p>
                  <p
                    dir={targetLanguage.dir}
                    className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                  >
                    {seg.output}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Paste Video Link & Phone Video Picker (Top & prominent on Android) */}
      <div className="glass-panel rounded-3xl p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center gap-2">
          <Link2 className="w-4 h-4 text-teal-700 dark:text-teal-400" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {tabCapture.supportsTabCapture
              ? "2. لصق رابط الفيديو أو اختيار ملف من جهازك"
              : "ترجمة فيديو من رابط أو من الهاتف"}
          </h2>
        </div>

        <form
          onSubmit={handleTranslatePastedUrl}
          className="flex flex-col sm:flex-row gap-2"
        >
          <div className="flex-1 flex items-center gap-2">
            <input
              type="url"
              dir="ltr"
              value={pastedUrl}
              onChange={(e) => setPastedUrl(e.target.value)}
              placeholder="https://example.com/video.mp4"
              className="glass-subsurface flex-1 min-h-[48px] px-4 rounded-2xl text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/50"
            />
            <button
              type="button"
              onClick={handlePasteFromClipboard}
              aria-label="لصق من الحافظة"
              className="glass-subsurface min-h-[48px] px-3.5 rounded-2xl hover:opacity-90 text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all"
            >
              <ClipboardPaste className="w-4 h-4" />
              <span>لصق</span>
            </button>
          </div>
          <button
            type="submit"
            disabled={isTranslatingUrl || !pastedUrl.trim()}
            className="glass-accent min-h-[48px] px-5 py-2.5 rounded-2xl text-white dark:text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-50 transition-all whitespace-nowrap shrink-0 active:scale-[0.98]"
          >
            {isTranslatingUrl ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Subtitles className="w-4 h-4" />
            )}
            <span>{isTranslatingUrl ? "جارٍ الترجمة..." : "ترجمة الرابط"}</span>
          </button>
        </form>

        {/* Prominent Phone Video Picker */}
        <div className="pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            أو اختر فيديو محفوظاً على هاتفك لترجمته فوراً:
          </span>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="glass-subsurface min-h-[46px] px-4 py-2 rounded-2xl hover:opacity-90 text-xs font-bold text-slate-900 dark:text-slate-100 inline-flex items-center justify-center gap-2 transition-all shrink-0"
          >
            <Upload className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            <span>اختيار فيديو من الهاتف</span>
          </button>
        </div>
      </div>

      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={(e) => handleFileSelected(e.target.files?.[0] ?? null)}
      />

      {analysisError && (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-rose-500/12 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-300 leading-relaxed space-y-2.5"
        >
          <p>{analysisError}</p>
          {needsServerLink && onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="glass-subsurface min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-900 dark:text-slate-100 hover:opacity-90 transition-all"
            >
              التحقق من إعدادات الاتصال
            </button>
          )}
        </div>
      )}

      {/* Video Player & Subtitle Controls (shown when local video OR pasted direct URL video is loaded) */}
      {videoUrl && (
        <div className="space-y-4">
          <div className="bg-black rounded-3xl overflow-hidden border border-white/15 relative shadow-xl">
            <video
              ref={videoRef}
              src={videoUrl}
              controls
              playsInline
              crossOrigin={isObjectUrl ? undefined : "anonymous"}
              onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
              onEnded={() => {
                if (liveState === "streaming") stopLiveVideoStream();
              }}
              className="w-full max-h-[400px] object-contain bg-black"
            />

            {(liveState === "streaming" && (liveOutputText || liveInputText)) ||
            activeSubtitle ? (
              <div className="pointer-events-none absolute inset-x-3 bottom-14 flex flex-col items-center gap-1.5 text-center">
                {liveState === "streaming" ? (
                  <div className="max-w-xl px-4 py-2 rounded-2xl bg-black/75 backdrop-blur-md border border-white/15 text-white space-y-1">
                    {liveInputText && (
                      <p className="text-xs text-slate-300 leading-snug">
                        {liveInputText}
                      </p>
                    )}
                    {liveOutputText && (
                      <p
                        dir={targetLanguage.dir}
                        className="text-sm sm:text-base font-bold leading-snug"
                      >
                        {liveOutputText}
                      </p>
                    )}
                  </div>
                ) : (
                  activeSubtitle && (
                    <div className="max-w-xl px-4 py-2 rounded-2xl bg-black/75 backdrop-blur-md border border-white/15 text-white space-y-1">
                      {showOriginalOverlay && (
                        <p className="text-xs text-slate-300 leading-snug">
                          {activeSubtitle.originalText}
                        </p>
                      )}
                      <p
                        dir={targetLanguage.dir}
                        className="text-sm sm:text-base font-bold leading-snug"
                      >
                        {activeSubtitle.translatedText}
                      </p>
                    </div>
                  )
                )}
              </div>
            ) : null}
          </div>

          {videoFile && (
            <div className="glass-panel rounded-3xl p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={
                    liveState === "idle"
                      ? startLiveVideoStream
                      : stopLiveVideoStream
                  }
                  className={`min-h-[48px] px-4 py-2.5 rounded-2xl font-semibold text-sm flex items-center justify-center gap-2 transition-all active:scale-[0.98] ${
                    liveState !== "idle"
                      ? "bg-rose-600 hover:bg-rose-700 text-white shadow-lg shadow-rose-600/20"
                      : "glass-accent text-white dark:text-slate-950"
                  }`}
                >
                  {liveState === "connecting" ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : liveState === "streaming" ? (
                    <Square className="w-4 h-4 fill-current" />
                  ) : (
                    <Radio className="w-4 h-4" />
                  )}
                  <span>
                    {liveState === "idle"
                      ? "ترجمة صوتية حية أثناء التشغيل"
                      : "إيقاف البث الفوري"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleGenerateFullSubtitles}
                  disabled={isAnalyzing}
                  className="glass-subsurface min-h-[48px] px-4 py-2.5 rounded-2xl hover:opacity-90 text-slate-900 dark:text-slate-100 font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-50 transition-all"
                >
                  {isAnalyzing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Subtitles className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  )}
                  <span>
                    {isAnalyzing
                      ? "جارٍ توليد الترجمة..."
                      : "توليد ترجمة زمنية + SRT"}
                  </span>
                </button>
              </div>

              {liveState === "streaming" && (
                <div className="flex items-center justify-between pt-2 border-t border-slate-200/50 dark:border-white/10">
                  <span className="text-xs text-teal-700 dark:text-teal-300 font-semibold">
                    يتم بث وترجمة صوت الفيديو مباشرة إلى {targetLanguage.arabicName}
                  </span>
                  <button
                    type="button"
                    onClick={() => setDimOriginalAudio((prev) => !prev)}
                    className="glass-subsurface min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold"
                  >
                    {dimOriginalAudio ? "خفت الصوت الأصلي" : "الصوت الأصلي مرفوع"}
                  </button>
                </div>
              )}
            </div>
          )}

          {liveChunks.length > 0 && (
            <div className="glass-panel rounded-3xl p-4 space-y-2.5">
              {liveChunks.map((chunk) => (
                <div
                  key={chunk.id}
                  className="glass-subsurface p-3 rounded-2xl flex items-start justify-between gap-2"
                >
                  <div className="space-y-1 flex-1 min-w-0">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {chunk.input}
                    </p>
                    <p
                      dir={targetLanguage.dir}
                      className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                    >
                      {chunk.output}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => speakTranslatedSegment(chunk.output, null)}
                    aria-label="نطق الترجمة"
                    className="glass-subsurface min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-400 shrink-0"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Full Subtitle Timeline & Export Card (works for both URL and local video) */}
      {subtitleResult && (
        <div className="glass-panel rounded-3xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>{subtitleResult.detectedLanguage}</span>
                <span aria-hidden="true">·</span>
                <span>{targetLanguage.arabicName}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">
                  {subtitleResult.segments.length} مقطع
                </span>
              </div>
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200 leading-relaxed">
                {subtitleResult.summary}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  lastAutoSpokenKeyRef.current = "";
                  setAutoSpeakSubtitles((prev) => {
                    const next = !prev;
                    if (next && subtitleResult?.segments?.length) {
                      for (const seg of subtitleResult.segments.slice(0, 2)) {
                        if (seg?.translatedText) {
                          prefetchTranslatedSpeech(
                            seg.translatedText,
                            voiceName,
                            seg.speakerGender
                          );
                        }
                      }
                    }
                    return next;
                  });
                }}
                className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all whitespace-nowrap ${
                  autoSpeakSubtitles
                    ? "glass-accent text-white dark:text-slate-950"
                    : "glass-subsurface text-slate-800 dark:text-slate-100 hover:opacity-90"
                }`}
              >
                <Volume2 className="w-4 h-4" />
                <span>{autoSpeakSubtitles ? "إيقاف النطق التلقائي" : "نطق تلقائي مع الفيديو"}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowOriginalOverlay((prev) => !prev)}
                className="glass-subsurface min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100 hover:opacity-90 transition-all whitespace-nowrap"
              >
                {showOriginalOverlay ? "إخفاء الأصل" : "إظهار الأصل"}
              </button>
              <button
                type="button"
                onClick={handleDownloadSrt}
                className="glass-subsurface min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100 hover:opacity-90 flex items-center gap-1.5 transition-all whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                <span>تنزيل SRT</span>
              </button>
              <button
                type="button"
                onClick={handleGenerateDubbing}
                disabled={isGeneratingDub}
                className="glass-accent min-h-[44px] px-3.5 py-2 rounded-xl text-white dark:text-slate-950 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 transition-all whitespace-nowrap"
              >
                {isGeneratingDub ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
                <span>دبلجة كاملة</span>
              </button>
              <button
                type="button"
                onClick={handleSaveVideoSummary}
                aria-label="حفظ ترجمة الفيديو"
                className="glass-subsurface min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:opacity-90 transition-all"
              >
                <Bookmark
                  className={`w-4 h-4 ${
                    savedSummary
                      ? "fill-teal-600 text-teal-600 dark:fill-teal-400 dark:text-teal-400"
                      : ""
                  }`}
                />
              </button>
            </div>
          </div>

          {dubAudioUrl && (
            <div className="glass-subsurface p-3.5 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                الدبلجة الصوتية المترجمة ({voiceName}):
              </span>
              <audio src={dubAudioUrl} controls autoPlay className="h-9 w-full sm:w-72" />
            </div>
          )}

          <div className="glass-subsurface divide-y divide-slate-200/50 dark:divide-white/10 max-h-80 overflow-y-auto rounded-2xl">
            {subtitleResult.segments.map((seg, idx) => {
              const isCurrent =
                currentTime >= seg.startSeconds &&
                currentTime <= seg.endSeconds + 0.3;
              const isSpeakingRow = speakingSegmentIdx === idx;
              return (
                <div
                  key={`${seg.startSeconds}-${idx}`}
                  className={`w-full px-4 py-3 flex items-start justify-between gap-3 transition-colors ${
                    isCurrent
                      ? "bg-teal-500/15"
                      : "hover:bg-white/40 dark:hover:bg-white/5"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (videoRef.current) {
                        videoRef.current.currentTime = seg.startSeconds;
                        videoRef.current.play().catch(() => {});
                      }
                    }}
                    className="space-y-1 flex-1 min-w-0 text-right"
                  >
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {seg.originalText}
                    </p>
                    <p
                      dir={targetLanguage.dir}
                      className={`text-sm font-semibold ${
                        isCurrent
                          ? "text-teal-800 dark:text-teal-200"
                          : "text-slate-900 dark:text-slate-100"
                      }`}
                    >
                      {seg.translatedText}
                    </p>
                  </button>
                  <div className="flex items-center gap-2 shrink-0 pt-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        speakTranslatedSegment(
                          seg.translatedText,
                          idx,
                          seg.speakerGender
                        )
                      }
                      aria-label="نطق هذا المقطع"
                      className={`min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center transition-all ${
                        isSpeakingRow
                          ? "glass-accent text-white dark:text-slate-950"
                          : "glass-subsurface text-slate-600 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-400"
                      }`}
                    >
                      {isSpeakingRow ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Volume2 className="w-4 h-4" />
                      )}
                    </button>
                    <div className="flex flex-col items-end gap-1">
                      <div className="flex items-center gap-1.5 text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                        {seg.speakerGender && (
                          <span className="font-sans text-[11px] text-slate-500 dark:text-slate-400">
                            {seg.speakerGender === "female" ? "امرأة" : "رجل"} ·
                          </span>
                        )}
                        <Play className="w-3 h-3" />
                        <span>{formatClock(seg.startSeconds)}</span>
                      </div>
                      {seg.toneTag && seg.toneTag !== "عادي" && (
                        <span
                          className={`text-[11px] font-semibold ${
                            seg.toneTag.includes("شتيمة") || seg.toneTag.includes("قاس")
                              ? "text-rose-700 dark:text-rose-300"
                              : "text-amber-700 dark:text-amber-300"
                          }`}
                        >
                          {seg.toneTag}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
