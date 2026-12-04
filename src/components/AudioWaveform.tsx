import { useEffect, useRef } from "react";
import type { MutableRefObject } from "react";

interface AudioWaveformProps {
  isActive: boolean;
  isMuted: boolean;
  audioLevelRef: MutableRefObject<number>;
  outputLevelRef: MutableRefObject<number>;
}

const BAR_COUNT = 20;
const WEIGHTS = [
  0.32, 0.45, 0.62, 0.78, 0.9, 0.98, 0.85, 0.7, 0.92, 1.0,
  0.96, 0.88, 0.72, 0.86, 0.95, 0.8, 0.65, 0.5, 0.4, 0.3,
];

export function AudioWaveform({
  isActive,
  isMuted,
  audioLevelRef,
  outputLevelRef,
}: AudioWaveformProps) {
  const barRefs = useRef<(HTMLSpanElement | null)[]>([]);

  useEffect(() => {
    let rafId = 0;
    let phase = 0;

    const tick = () => {
      phase += 0.12;
      const micLevel = isActive && !isMuted ? audioLevelRef.current : 0;
      const outLevel = isActive ? outputLevelRef.current : 0;
      const combined = Math.max(micLevel, outLevel);

      for (let i = 0; i < BAR_COUNT; i++) {
        const el = barRefs.current[i];
        if (!el) continue;

        let scale = 0.16;
        if (isActive) {
          const wave = Math.sin(phase + i * 0.55) * 0.5 + 0.5;
          const baseIdle = isMuted ? 0.16 : 0.22 + wave * 0.12;
          const dynamic = combined * WEIGHTS[i] * (0.65 + wave * 0.55);
          scale = Math.min(1, Math.max(0.16, baseIdle + dynamic));
        }

        el.style.transform = `scaleY(${scale.toFixed(3)})`;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isActive, isMuted, audioLevelRef, outputLevelRef]);

  return (
    <div
      className="flex items-center justify-center gap-1 h-9 px-2 select-none"
      aria-hidden="true"
    >
      {WEIGHTS.map((_, index) => (
        <span
          key={index}
          ref={(el) => {
            barRefs.current[index] = el;
          }}
          className={`w-1 h-8 rounded-full origin-center transition-colors duration-150 ${
            isActive && !isMuted
              ? "bg-teal-600 dark:bg-teal-400"
              : isActive && isMuted
                ? "bg-amber-500/70 dark:bg-amber-400/70"
                : "bg-slate-300 dark:bg-slate-700"
          }`}
          style={{ transform: "scaleY(0.16)" }}
        />
      ))}
    </div>
  );
}
