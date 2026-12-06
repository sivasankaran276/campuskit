"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bell,
  BellOff,
  CheckCircle2,
  Coffee,
  Flame,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Volume2,
  VolumeX,
  Waves,
} from "lucide-react";
import { cn } from "@/lib/utils";

type TimerPresetId = "25-5" | "50-10" | "custom";
type TimerPhase = "focus" | "break";
type NoiseKey = "brown" | "pink" | "white";

interface TimerPreset {
  id: TimerPresetId;
  label: string;
  sublabel: string;
  focusMinutes: number;
  breakMinutes: number;
}

interface NoiseEngine {
  ctx: AudioContext;
  masterGain: GainNode;
  gains: Record<NoiseKey, GainNode>;
  sources: AudioBufferSourceNode[];
}

const TIMER_PRESETS: readonly TimerPreset[] = [
  {
    id: "25-5",
    label: "25 / 5",
    sublabel: "Classic Pomodoro",
    focusMinutes: 25,
    breakMinutes: 5,
  },
  {
    id: "50-10",
    label: "50 / 10",
    sublabel: "Deep Work",
    focusMinutes: 50,
    breakMinutes: 10,
  },
  {
    id: "custom",
    label: "Custom",
    sublabel: "Set minutes",
    focusMinutes: 30,
    breakMinutes: 5,
  },
];

const NOISE_CHANNELS: ReadonlyArray<{
  key: NoiseKey;
  label: string;
  description: string;
}> = [
  {
    key: "brown",
    label: "Brown Noise",
    description: "Deep warm low-end rumble · masks hallway chatter",
  },
  {
    key: "pink",
    label: "Pink Noise",
    description: "Balanced waterfall texture · gentle full-spectrum hum",
  },
  {
    key: "white",
    label: "White Noise",
    description: "Crisp air-like static · smooths sharp background clicks",
  },
];

const MIX_PRESETS: ReadonlyArray<{
  label: string;
  levels: Record<NoiseKey, number>;
}> = [
  { label: "Deep Library", levels: { brown: 65, pink: 20, white: 0 } },
  { label: "Rainy Cabin", levels: { brown: 35, pink: 55, white: 12 } },
  { label: "Crisp Air", levels: { brown: 15, pink: 30, white: 40 } },
  { label: "Silence All", levels: { brown: 0, pink: 0, white: 0 } },
];

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function volumeToGain(percent: number): number {
  const normalized = Math.max(0, Math.min(100, percent)) / 100;
  return Math.pow(normalized, 1.65);
}

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === "undefined") return null;
  const win = window as Window & {
    webkitAudioContext?: typeof AudioContext;
  };
  return window.AudioContext ?? win.webkitAudioContext ?? null;
}

function applyLoopCrossfade(data: Float32Array, fadeSamples = 256) {
  const len = data.length;
  const count = Math.min(fadeSamples, Math.floor(len / 8));
  for (let i = 0; i < count; i++) {
    const t = i / count;
    data[len - count + i] = data[len - count + i] * (1 - t) + data[i] * t;
  }
}

function createProceduralNoiseBuffer(
  ctx: AudioContext,
  type: NoiseKey
): AudioBuffer {
  const durationSeconds = 4;
  const sampleRate = ctx.sampleRate;
  const frameCount = sampleRate * durationSeconds;
  const buffer = ctx.createBuffer(2, frameCount, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const output = buffer.getChannelData(ch);

    if (type === "white") {
      for (let i = 0; i < frameCount; i++) {
        output[i] = (Math.random() * 2 - 1) * 0.14;
      }
    } else if (type === "pink") {
      // Paul Kellet's refined 7-stage pink noise filter
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < frameCount; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
        b6 = white * 0.115926;
        output[i] = pink * 0.042;
      }
    } else {
      // Brownian noise via leaky integrator
      let lastOut = 0;
      for (let i = 0; i < frameCount; i++) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.02 * white) / 1.02;
        output[i] = Math.max(-0.9, Math.min(0.9, lastOut * 2.6));
      }
    }

    applyLoopCrossfade(output);
  }

  return buffer;
}

function playCompletionChime(existingCtx: AudioContext | null) {
  const AudioCtx = getAudioContextConstructor();
  if (!AudioCtx) return;

  const ctx = existingCtx ?? new AudioCtx();
  const shouldCloseAfter = !existingCtx;

  if (ctx.state === "suspended") {
    void ctx.resume();
  }

  const now = ctx.currentTime;
  const notes = [523.25, 659.25, 783.99]; // C5 -> E5 -> G5

  notes.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const start = now + idx * 0.14;

    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(0.11, start + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.72);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.75);
  });

  if (shouldCloseAfter) {
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1400);
  }
}

function TimerRing({
  progress,
  phase,
  formattedTime,
  running,
}: {
  progress: number;
  phase: TimerPhase;
  formattedTime: string;
  running: boolean;
}) {
  const size = 216;
  const stroke = 10;
  const radius = size / 2;
  const normalizedRadius = radius - stroke / 2;
  const circumference = normalizedRadius * 2 * Math.PI;
  const clamped = Math.max(0, Math.min(1, progress));
  const strokeDashoffset = circumference * (1 - clamped);

  return (
    <div className="relative flex h-[216px] w-[216px] items-center justify-center">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={radius}
          cy={radius}
          r={normalizedRadius}
          fill="transparent"
          strokeWidth={stroke}
          className="stroke-zinc-200 dark:stroke-zinc-800"
        />
        <circle
          cx={radius}
          cy={radius}
          r={normalizedRadius}
          fill="transparent"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          style={{ strokeDashoffset }}
          className={cn(
            "transition-[stroke-dashoffset] duration-300",
            phase === "focus"
              ? "stroke-zinc-950 dark:stroke-zinc-100"
              : "stroke-emerald-500 dark:stroke-emerald-400"
          )}
        />
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
            phase === "focus"
              ? "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
              : "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
          )}
        >
          {phase === "focus" ? (
            <>
              <Flame className="h-3 w-3" />
              Focus
            </>
          ) : (
            <>
              <Coffee className="h-3 w-3" />
              Break
            </>
          )}
        </span>

        <div className="mt-2 font-mono text-5xl font-bold tracking-tight text-zinc-950 tabular-nums dark:text-zinc-50">
          {formattedTime}
        </div>

        <span className="mt-1.5 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
          {running ? "In progress" : "Paused"}
        </span>
      </div>
    </div>
  );
}

export default function FocusPomodoroNoiseTool() {
  const [presetId, setPresetId] = useState<TimerPresetId>("25-5");
  const [focusMinutes, setFocusMinutes] = useState(25);
  const [breakMinutes, setBreakMinutes] = useState(5);
  const [phase, setPhase] = useState<TimerPhase>("focus");
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [isRunning, setIsRunning] = useState(false);
  const [completedSessions, setCompletedSessions] = useState(0);
  const [taskLabel, setTaskLabel] = useState("");
  const [chimeEnabled, setChimeEnabled] = useState(true);
  const [completionBanner, setCompletionBanner] = useState<string | null>(null);

  // Ambient Noise Mixer state
  const [noiseLevels, setNoiseLevels] = useState<Record<NoiseKey, number>>({
    brown: 0,
    pink: 0,
    white: 0,
  });
  const [masterMuted, setMasterMuted] = useState(false);

  const endTimeRef = useRef<number | null>(null);
  const engineRef = useRef<NoiseEngine | null>(null);
  const originalTitleRef = useRef<string | null>(null);

  const phaseTotalSeconds =
    phase === "focus"
      ? Math.max(1, focusMinutes) * 60
      : Math.max(1, breakMinutes) * 60;

  const ensureAudioEngine = useCallback((): NoiseEngine | null => {
    if (engineRef.current) {
      if (engineRef.current.ctx.state === "suspended") {
        void engineRef.current.ctx.resume();
      }
      return engineRef.current;
    }

    const AudioCtx = getAudioContextConstructor();
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    const masterGain = ctx.createGain();
    masterGain.gain.value = 1;
    masterGain.connect(ctx.destination);

    const sources: AudioBufferSourceNode[] = [];
    const gains = {} as Record<NoiseKey, GainNode>;

    (["brown", "pink", "white"] as const).forEach((key) => {
      const source = ctx.createBufferSource();
      source.buffer = createProceduralNoiseBuffer(ctx, key);
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      if (key === "brown") {
        filter.type = "lowpass";
        filter.frequency.value = 520;
      } else if (key === "pink") {
        filter.type = "lowpass";
        filter.frequency.value = 2800;
      } else {
        filter.type = "lowpass";
        filter.frequency.value = 5500;
      }

      const gain = ctx.createGain();
      gain.gain.value = 0;

      source.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);
      source.start();

      sources.push(source);
      gains[key] = gain;
    });

    const engine: NoiseEngine = { ctx, masterGain, gains, sources };
    engineRef.current = engine;
    return engine;
  }, []);

  const syncMixerGains = useCallback(
    (levels: Record<NoiseKey, number>, muted: boolean) => {
      const anyActive =
        levels.brown > 0 || levels.pink > 0 || levels.white > 0;
      if (!engineRef.current && !anyActive) return;

      const engine = ensureAudioEngine();
      if (!engine) return;

      const now = engine.ctx.currentTime;
      engine.masterGain.gain.setTargetAtTime(muted ? 0 : 1, now, 0.04);
      engine.gains.brown.gain.setTargetAtTime(
        volumeToGain(levels.brown),
        now,
        0.04
      );
      engine.gains.pink.gain.setTargetAtTime(
        volumeToGain(levels.pink),
        now,
        0.04
      );
      engine.gains.white.gain.setTargetAtTime(
        volumeToGain(levels.white),
        now,
        0.04
      );
    },
    [ensureAudioEngine]
  );

  // Clean AudioContext shutdown on unmount
  useEffect(() => {
    return () => {
      const engine = engineRef.current;
      if (!engine) return;
      for (const source of engine.sources) {
        try {
          source.stop();
          source.disconnect();
        } catch {
          // Ignore already stopped sources
        }
      }
      try {
        engine.masterGain.disconnect();
      } catch {
        // Ignore disconnect error
      }
      void engine.ctx.close().catch(() => {});
      engineRef.current = null;
    };
  }, []);

  // Drift-free countdown interval
  useEffect(() => {
    if (!isRunning) {
      endTimeRef.current = null;
      return;
    }

    if (endTimeRef.current === null) {
      endTimeRef.current = Date.now() + secondsLeft * 1000;
    }

    const tick = window.setInterval(() => {
      if (endTimeRef.current === null) return;
      const remaining = Math.ceil((endTimeRef.current - Date.now()) / 1000);

      if (remaining <= 0) {
        window.clearInterval(tick);
        endTimeRef.current = null;
        setIsRunning(false);

        if (chimeEnabled) {
          playCompletionChime(engineRef.current?.ctx ?? null);
        }

        if (phase === "focus") {
          setCompletedSessions((prev) => prev + 1);
          setPhase("break");
          setSecondsLeft(Math.max(1, breakMinutes) * 60);
          setCompletionBanner(
            `Focus session complete! Ready for a ${breakMinutes}-minute break.`
          );
        } else {
          setPhase("focus");
          setSecondsLeft(Math.max(1, focusMinutes) * 60);
          setCompletionBanner("Break finished! Ready for your next focus sprint.");
        }
      } else {
        setSecondsLeft(remaining);
      }
    }, 250);

    return () => window.clearInterval(tick);
  }, [isRunning, phase, focusMinutes, breakMinutes, chimeEnabled, secondsLeft]);

  // Browser tab title countdown
  useEffect(() => {
    if (typeof document === "undefined") return;
    if (originalTitleRef.current === null) {
      originalTitleRef.current = document.title;
    }

    if (isRunning) {
      const phaseWord = phase === "focus" ? "Focus" : "Break";
      const label = taskLabel.trim();
      document.title = label
        ? `${formatClock(secondsLeft)} · ${label}`
        : `${formatClock(secondsLeft)} · ${phaseWord} — CampusKit`;
    } else if (originalTitleRef.current) {
      document.title = originalTitleRef.current;
    }
  }, [isRunning, secondsLeft, phase, taskLabel]);

  // Restore document.title on unmount
  useEffect(() => {
    return () => {
      if (typeof document !== "undefined" && originalTitleRef.current) {
        document.title = originalTitleRef.current;
      }
    };
  }, []);

  const handleSelectPreset = (preset: TimerPreset) => {
    setPresetId(preset.id);
    setIsRunning(false);
    endTimeRef.current = null;
    setCompletionBanner(null);
    if (preset.id !== "custom") {
      setFocusMinutes(preset.focusMinutes);
      setBreakMinutes(preset.breakMinutes);
      setPhase("focus");
      setSecondsLeft(preset.focusMinutes * 60);
    }
  };

  const handleToggleRunning = () => {
    setCompletionBanner(null);
    if (!isRunning) {
      endTimeRef.current = Date.now() + secondsLeft * 1000;
      setIsRunning(true);
    } else {
      endTimeRef.current = null;
      setIsRunning(false);
    }
  };

  const handleResetTimer = () => {
    setIsRunning(false);
    endTimeRef.current = null;
    setCompletionBanner(null);
    setSecondsLeft(phaseTotalSeconds);
  };

  const handleSwitchPhase = (nextPhase: TimerPhase) => {
    setIsRunning(false);
    endTimeRef.current = null;
    setCompletionBanner(null);
    setPhase(nextPhase);
    setSecondsLeft(
      (nextPhase === "focus"
        ? Math.max(1, focusMinutes)
        : Math.max(1, breakMinutes)) * 60
    );
  };

  const handleNoiseChange = (key: NoiseKey, value: number) => {
    const nextLevels = { ...noiseLevels, [key]: value };
    setNoiseLevels(nextLevels);
    const nextMuted = value > 0 && masterMuted ? false : masterMuted;
    if (nextMuted !== masterMuted) setMasterMuted(nextMuted);
    syncMixerGains(nextLevels, nextMuted);
  };

  const handleApplyMixPreset = (levels: Record<NoiseKey, number>) => {
    setNoiseLevels(levels);
    const hasSound = levels.brown > 0 || levels.pink > 0 || levels.white > 0;
    const nextMuted = hasSound ? false : masterMuted;
    if (nextMuted !== masterMuted) setMasterMuted(nextMuted);
    syncMixerGains(levels, nextMuted);
  };

  const handleToggleMasterMute = () => {
    const nextMuted = !masterMuted;
    setMasterMuted(nextMuted);
    syncMixerGains(noiseLevels, nextMuted);
  };

  const isAnyNoisePlaying =
    !masterMuted &&
    (noiseLevels.brown > 0 || noiseLevels.pink > 0 || noiseLevels.white > 0);

  const progress =
    phaseTotalSeconds > 0 ? 1 - secondsLeft / phaseTotalSeconds : 0;

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left: Pomodoro Timer */}
      <div className="space-y-5 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-5 lg:col-span-7 dark:border-zinc-800 dark:bg-zinc-950/60">
        {/* Preset Selector + Chime Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border border-zinc-200 bg-white p-1 dark:border-zinc-800 dark:bg-zinc-900">
            {TIMER_PRESETS.map((preset) => {
              const active = presetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectPreset(preset)}
                  className={cn(
                    "rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
                    active
                      ? "bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950"
                      : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
                  )}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setChimeEnabled((prev) => !prev)}
              aria-pressed={chimeEnabled}
              title={chimeEnabled ? "Mute completion chime" : "Enable completion chime"}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors",
                chimeEnabled
                  ? "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
                  : "border-zinc-200 bg-zinc-100 text-zinc-400 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-500"
              )}
            >
              {chimeEnabled ? (
                <Bell className="h-3.5 w-3.5" />
              ) : (
                <BellOff className="h-3.5 w-3.5" />
              )}
              Chime {chimeEnabled ? "On" : "Off"}
            </button>
            <button
              type="button"
              onClick={() => playCompletionChime(engineRef.current?.ctx ?? null)}
              className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-zinc-500 transition-colors hover:text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            >
              Test
            </button>
          </div>
        </div>

        {/* Custom Duration Inputs */}
        {presetId === "custom" ? (
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900/60">
            <div>
              <label
                htmlFor="pomo-custom-focus"
                className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
              >
                Focus (minutes)
              </label>
              <input
                id="pomo-custom-focus"
                type="number"
                min={1}
                max={180}
                value={focusMinutes}
                onChange={(event) => {
                  const val = Math.max(
                    1,
                    Math.min(180, Math.floor(Number(event.target.value) || 1))
                  );
                  setFocusMinutes(val);
                  if (phase === "focus" && !isRunning) {
                    setSecondsLeft(val * 60);
                  }
                }}
                className="mt-1 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 font-mono text-xs font-semibold text-zinc-950 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-50"
              />
            </div>
            <div>
              <label
                htmlFor="pomo-custom-break"
                className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
              >
                Break (minutes)
              </label>
              <input
                id="pomo-custom-break"
                type="number"
                min={1}
                max={60}
                value={breakMinutes}
                onChange={(event) => {
                  const val = Math.max(
                    1,
                    Math.min(60, Math.floor(Number(event.target.value) || 1))
                  );
                  setBreakMinutes(val);
                  if (phase === "break" && !isRunning) {
                    setSecondsLeft(val * 60);
                  }
                }}
                className="mt-1 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 font-mono text-xs font-semibold text-zinc-950 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-50"
              />
            </div>
          </div>
        ) : null}

        {/* Task Label */}
        <div>
          <label htmlFor="pomo-task-label" className="sr-only">
            Current focus task
          </label>
          <input
            id="pomo-task-label"
            type="text"
            value={taskLabel}
            onChange={(event) => setTaskLabel(event.target.value)}
            placeholder="What are you focusing on? (e.g. OS Midsem · Deadlocks)"
            className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-center text-sm font-medium text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50 dark:placeholder:text-zinc-500"
          />
        </div>

        {completionBanner ? (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/60 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {completionBanner}
          </div>
        ) : null}

        {/* Timer Ring + Phase Toggle */}
        <div className="flex flex-col items-center space-y-5 py-2">
          <div className="inline-flex rounded-full border border-zinc-200 bg-white p-1 dark:border-zinc-800 dark:bg-zinc-900">
            <button
              type="button"
              onClick={() => handleSwitchPhase("focus")}
              className={cn(
                "rounded-full px-3.5 py-1 text-xs font-semibold transition-colors",
                phase === "focus"
                  ? "bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950"
                  : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              )}
            >
              Focus ({focusMinutes}m)
            </button>
            <button
              type="button"
              onClick={() => handleSwitchPhase("break")}
              className={cn(
                "rounded-full px-3.5 py-1 text-xs font-semibold transition-colors",
                phase === "break"
                  ? "bg-emerald-600 text-white dark:bg-emerald-500 dark:text-zinc-950"
                  : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              )}
            >
              Break ({breakMinutes}m)
            </button>
          </div>

          <TimerRing
            progress={progress}
            phase={phase}
            formattedTime={formatClock(secondsLeft)}
            running={isRunning}
          />

          {/* Transport Controls */}
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={handleToggleRunning}
              className="inline-flex min-w-[136px] items-center justify-center gap-2 rounded-xl bg-zinc-950 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              {isRunning ? (
                <>
                  <Pause className="h-4 w-4" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" />
                  {secondsLeft < phaseTotalSeconds ? "Resume" : "Start"}
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleResetTimer}
              aria-label="Reset timer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>

            <button
              type="button"
              onClick={() =>
                handleSwitchPhase(phase === "focus" ? "break" : "focus")
              }
              aria-label="Skip to next phase"
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <SkipForward className="h-3.5 w-3.5" />
              Skip
            </button>
          </div>
        </div>

        {/* Session Counter Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200/80 pt-3.5 text-xs dark:border-zinc-800">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-zinc-700 dark:text-zinc-300">
              Completed Sessions:
            </span>
            <span className="rounded-full bg-zinc-950 px-2.5 py-0.5 font-mono text-xs font-bold text-white dark:bg-zinc-100 dark:text-zinc-950">
              {completedSessions}
            </span>
            <div className="flex items-center gap-1" aria-hidden="true">
              {Array.from({ length: Math.min(8, Math.max(4, completedSessions)) }).map(
                (_, idx) => (
                  <span
                    key={idx}
                    className={cn(
                      "h-2 w-2 rounded-full transition-colors",
                      idx < completedSessions
                        ? "bg-emerald-500"
                        : "bg-zinc-300 dark:bg-zinc-700"
                    )}
                  />
                )
              )}
            </div>
          </div>

          {completedSessions > 0 ? (
            <button
              type="button"
              onClick={() => setCompletedSessions(0)}
              className="text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            >
              Reset count
            </button>
          ) : (
            <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
              Live countdown appears in browser tab
            </span>
          )}
        </div>
      </div>

      {/* Right: 100% Offline Procedural Ambient Sound Mixer */}
      <div className="flex flex-col justify-between space-y-5 rounded-2xl border border-zinc-200 bg-white p-5 lg:col-span-5 dark:border-zinc-800 dark:bg-zinc-900/40">
        <div className="space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Waves className="h-4 w-4 text-zinc-700 dark:text-zinc-300" />
                <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                  Offline Ambient Sound Mixer
                </h2>
              </div>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Synthesized locally via Web Audio API — zero audio files or
                bandwidth required.
              </p>
            </div>

            <button
              type="button"
              onClick={handleToggleMasterMute}
              aria-pressed={masterMuted}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors",
                masterMuted
                  ? "border-red-200 bg-red-50 text-red-700 dark:border-red-900/70 dark:bg-red-950/60 dark:text-red-300"
                  : isAnyNoisePlaying
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/70 dark:bg-emerald-950/60 dark:text-emerald-300"
                    : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
              )}
            >
              {masterMuted ? (
                <>
                  <VolumeX className="h-3.5 w-3.5" />
                  Muted
                </>
              ) : (
                <>
                  <Volume2 className="h-3.5 w-3.5" />
                  {isAnyNoisePlaying ? "Live" : "Mute"}
                </>
              )}
            </button>
          </div>

          {/* Quick Mix Presets */}
          <div className="space-y-2">
            <span className="block text-[11px] font-semibold tracking-wider text-zinc-400 uppercase dark:text-zinc-500">
              Quick Mixes
            </span>
            <div className="grid grid-cols-2 gap-2">
              {MIX_PRESETS.map((mix) => (
                <button
                  key={mix.label}
                  type="button"
                  onClick={() => handleApplyMixPreset(mix.levels)}
                  className="rounded-xl border border-zinc-200 bg-zinc-50/70 px-3 py-2 text-left text-xs font-semibold text-zinc-800 transition-colors hover:border-zinc-300 hover:bg-zinc-100/80 dark:border-zinc-800 dark:bg-zinc-950/60 dark:text-zinc-200 dark:hover:border-zinc-700 dark:hover:bg-zinc-900"
                >
                  {mix.label}
                </button>
              ))}
            </div>
          </div>

          {/* Independent Noise Sliders */}
          <div className="space-y-4">
            {NOISE_CHANNELS.map((channel) => {
              const level = noiseLevels[channel.key];
              return (
                <div
                  key={channel.key}
                  className={cn(
                    "rounded-xl border p-3.5 transition-colors",
                    level > 0 && !masterMuted
                      ? "border-zinc-300 bg-zinc-50/80 dark:border-zinc-700 dark:bg-zinc-950/80"
                      : "border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950/40"
                  )}
                >
                  <div className="flex items-center justify-between text-xs">
                    <label
                      htmlFor={`noise-${channel.key}`}
                      className="font-semibold text-zinc-900 dark:text-zinc-100"
                    >
                      {channel.label}
                    </label>
                    <span className="font-mono text-zinc-500 dark:text-zinc-400">
                      {level}%
                    </span>
                  </div>
                  <input
                    id={`noise-${channel.key}`}
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={level}
                    onChange={(event) =>
                      handleNoiseChange(channel.key, Number(event.target.value))
                    }
                    className="mt-2 w-full accent-zinc-950 dark:accent-zinc-100"
                  />
                  <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                    {channel.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 px-3.5 py-2.5 text-[11px] leading-relaxed text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950/50 dark:text-zinc-400">
          Blend Brown + Pink noise at 40–65% for a warm, non-fatiguing study
          backdrop. Audio shuts down cleanly when you leave this page.
        </div>
      </div>
    </div>
  );
}
