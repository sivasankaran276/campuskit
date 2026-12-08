"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  Cpu,
  Lightbulb,
  Plus,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";

type LabTab = "ohm" | "led" | "timer555" | "combiner";
type OhmKey = "V" | "I" | "R" | "P";

type VoltUnit = "mV" | "V";
type CurrUnit = "uA" | "mA" | "A";
type ResUnit = "ohm" | "kohm" | "mohm";
type PowUnit = "mW" | "W";
type CapUnit = "pF" | "nF" | "uF" | "mF";
type IndUnit = "nH" | "uH" | "mH" | "H";
type CombinerKind = "resistor" | "capacitor" | "inductor";

const VOLT_MULT: Record<VoltUnit, number> = { mV: 1e-3, V: 1 };
const CURR_MULT: Record<CurrUnit, number> = { uA: 1e-6, mA: 1e-3, A: 1 };
const RES_MULT: Record<ResUnit, number> = { ohm: 1, kohm: 1e3, mohm: 1e6 };
const POW_MULT: Record<PowUnit, number> = { mW: 1e-3, W: 1 };
const CAP_MULT: Record<CapUnit, number> = {
  pF: 1e-12,
  nF: 1e-9,
  uF: 1e-6,
  mF: 1e-3,
};
const IND_MULT: Record<IndUnit, number> = {
  nH: 1e-9,
  uH: 1e-6,
  mH: 1e-3,
  H: 1,
};

const E12_BASE = [1.0, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2];
const E24_BASE = [
  1.0, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2.0, 2.2, 2.4, 2.7, 3.0, 3.3, 3.6, 3.9,
  4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1,
];

const LED_PRESETS = [
  { id: "red", label: "Red", vf: 2.0, hex: "#ef4444" },
  { id: "green", label: "Green", vf: 2.2, hex: "#22c55e" },
  { id: "blue", label: "Blue", vf: 3.2, hex: "#3b82f6" },
  { id: "white", label: "White", vf: 3.3, hex: "#e4e4e7" },
  { id: "custom", label: "Custom", vf: 2.0, hex: "#f59e0b" },
] as const;

function nearestStandardAbove(targetOhms: number, series: number[]): number {
  if (!Number.isFinite(targetOhms) || targetOhms <= 0) return 0;
  const exp = Math.floor(Math.log10(targetOhms));
  const decade = Math.pow(10, exp);
  const norm = targetOhms / decade;

  for (const val of series) {
    if (val >= norm - 1e-9) {
      return Number((val * decade).toPrecision(3));
    }
  }
  return Number((series[0] * decade * 10).toPrecision(3));
}

function recommendedWattRating(watts: number): string {
  // Apply 2x safety derating margin for bench resistors
  const safe = watts * 2;
  if (safe <= 0.125) return "1/8 W (0.125 W)";
  if (safe <= 0.25) return "1/4 W (0.25 W)";
  if (safe <= 0.5) return "1/2 W (0.5 W)";
  if (safe <= 1) return "1 W";
  if (safe <= 2) return "2 W";
  return `${Math.ceil(safe)} W (Power Resistor)`;
}

function formatOhms(v: number): string {
  if (!Number.isFinite(v) || v < 0) return "—";
  if (v >= 1e6) return `${Number((v / 1e6).toFixed(3))} MΩ`;
  if (v >= 1e3) return `${Number((v / 1e3).toFixed(3))} kΩ`;
  return `${Number(v.toFixed(2))} Ω`;
}

function formatFarads(v: number): string {
  if (!Number.isFinite(v) || v < 0) return "—";
  if (v === 0) return "0 F";
  if (v < 1e-9) return `${Number((v * 1e12).toFixed(3))} pF`;
  if (v < 1e-6) return `${Number((v * 1e9).toFixed(3))} nF`;
  if (v < 1e-3) return `${Number((v * 1e6).toFixed(3))} µF`;
  if (v < 1) return `${Number((v * 1e3).toFixed(3))} mF`;
  return `${Number(v.toFixed(4))} F`;
}

function formatHenries(v: number): string {
  if (!Number.isFinite(v) || v < 0) return "—";
  if (v === 0) return "0 H";
  if (v < 1e-6) return `${Number((v * 1e9).toFixed(3))} nH`;
  if (v < 1e-3) return `${Number((v * 1e6).toFixed(3))} µH`;
  if (v < 1) return `${Number((v * 1e3).toFixed(3))} mH`;
  return `${Number(v.toFixed(4))} H`;
}

function formatFreq(hz: number): string {
  if (!Number.isFinite(hz) || hz <= 0) return "—";
  if (hz >= 1e6) return `${(hz / 1e6).toFixed(3)} MHz`;
  if (hz >= 1e3) return `${(hz / 1e3).toFixed(3)} kHz`;
  return `${hz.toFixed(2)} Hz`;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return "—";
  if (sec < 1e-6) return `${(sec * 1e9).toFixed(2)} ns`;
  if (sec < 1e-3) return `${(sec * 1e6).toFixed(2)} µs`;
  if (sec < 1) return `${(sec * 1e3).toFixed(3)} ms`;
  return `${sec.toFixed(4)} s`;
}

function formatNum(val: number): string {
  if (!Number.isFinite(val)) return "";
  if (val === 0) return "0";
  const abs = Math.abs(val);
  if (abs >= 1000) return String(Number(val.toFixed(2)));
  if (abs >= 1) return String(Number(val.toFixed(4)));
  return String(Number(val.toPrecision(4)));
}

interface CombinerItem {
  id: string;
  value: number;
  unit: string;
}

export default function ElectronicsLabSuiteTool() {
  const [activeTab, setActiveTab] = useState<LabTab>("ohm");

  // --- Tab 1: Ohm's Law & Power ---
  const [knownPair, setKnownPair] = useState<[OhmKey, OhmKey]>(["V", "R"]);
  const [ohmInputs, setOhmInputs] = useState<Record<OhmKey, string>>({
    V: "5",
    I: "5",
    R: "1",
    P: "25",
  });
  const [vUnit, setVUnit] = useState<VoltUnit>("V");
  const [iUnit, setIUnit] = useState<CurrUnit>("mA");
  const [rUnit, setRUnit] = useState<ResUnit>("kohm");
  const [pUnit, setPUnit] = useState<PowUnit>("mW");

  const ohmSolved = useMemo(() => {
    const k1 = knownPair[0];
    const k2 = knownPair[1];
    const has = (k: OhmKey) => k === k1 || k === k2;

    const rawV = Number.parseFloat(ohmInputs.V) * VOLT_MULT[vUnit];
    const rawI = Number.parseFloat(ohmInputs.I) * CURR_MULT[iUnit];
    const rawR = Number.parseFloat(ohmInputs.R) * RES_MULT[rUnit];
    const rawP = Number.parseFloat(ohmInputs.P) * POW_MULT[pUnit];

    let V = NaN;
    let I = NaN;
    let R = NaN;
    let P = NaN;

    if (has("V") && has("I")) {
      V = rawV;
      I = rawI;
      R = I !== 0 ? V / I : NaN;
      P = V * I;
    } else if (has("V") && has("R")) {
      V = rawV;
      R = rawR;
      I = R > 0 ? V / R : NaN;
      P = R > 0 ? (V * V) / R : NaN;
    } else if (has("V") && has("P")) {
      V = rawV;
      P = rawP;
      I = V !== 0 ? P / V : NaN;
      R = P > 0 ? (V * V) / P : NaN;
    } else if (has("I") && has("R")) {
      I = rawI;
      R = rawR;
      V = I * R;
      P = I * I * R;
    } else if (has("I") && has("P")) {
      I = rawI;
      P = rawP;
      V = I !== 0 ? P / I : NaN;
      R = I !== 0 ? P / (I * I) : NaN;
    } else if (has("R") && has("P")) {
      R = rawR;
      P = rawP;
      V = R >= 0 && P >= 0 ? Math.sqrt(P * R) : NaN;
      I = R > 0 && P >= 0 ? Math.sqrt(P / R) : NaN;
    }

    return {
      V,
      I,
      R,
      P,
      display: {
        V: has("V") ? ohmInputs.V : formatNum(V / VOLT_MULT[vUnit]),
        I: has("I") ? ohmInputs.I : formatNum(I / CURR_MULT[iUnit]),
        R: has("R") ? ohmInputs.R : formatNum(R / RES_MULT[rUnit]),
        P: has("P") ? ohmInputs.P : formatNum(P / POW_MULT[pUnit]),
      },
    };
  }, [knownPair, ohmInputs, vUnit, iUnit, rUnit, pUnit]);

  const handleOhmChange = (field: OhmKey, value: string) => {
    setOhmInputs((prev) => ({
      ...prev,
      V: ohmSolved.display.V,
      I: ohmSolved.display.I,
      R: ohmSolved.display.R,
      P: ohmSolved.display.P,
      [field]: value,
    }));
    setKnownPair((prev) => {
      if (prev[0] === field || prev[1] === field) return prev;
      return [prev[1], field];
    });
  };

  // --- Tab 2: LED Current-Limiting Resistor ---
  const [ledVs, setLedVs] = useState(5);
  const [ledPreset, setLedPreset] = useState<string>("red");
  const [ledVf, setLedVf] = useState(2.0);
  const [ledIfMa, setLedIfMa] = useState(20);
  const [ledCount, setLedCount] = useState(1);

  const ledCalc = useMemo(() => {
    const totalVf = ledVf * Math.max(1, ledCount);
    const vDrop = ledVs - totalVf;
    const ifAmps = ledIfMa / 1000;
    if (vDrop <= 0 || ifAmps <= 0) {
      return {
        valid: false,
        totalVf,
        vDrop,
        exactOhms: 0,
        powerW: 0,
        e12: 0,
        e24: 0,
        e12CurrentMa: 0,
        e24CurrentMa: 0,
      };
    }
    const exactOhms = vDrop / ifAmps;
    const powerW = vDrop * ifAmps;
    const e12 = nearestStandardAbove(exactOhms, E12_BASE);
    const e24 = nearestStandardAbove(exactOhms, E24_BASE);
    return {
      valid: true,
      totalVf,
      vDrop,
      exactOhms,
      powerW,
      e12,
      e24,
      e12CurrentMa: e12 > 0 ? (vDrop / e12) * 1000 : 0,
      e24CurrentMa: e24 > 0 ? (vDrop / e24) * 1000 : 0,
    };
  }, [ledVs, ledVf, ledIfMa, ledCount]);

  // --- Tab 3: 555 Timer ---
  const [t555Mode, setT555Mode] = useState<"astable" | "monostable">("astable");
  const [t555R1, setT555R1] = useState(1);
  const [t555R1Unit, setT555R1Unit] = useState<ResUnit>("kohm");
  const [t555R2, setT555R2] = useState(10);
  const [t555R2Unit, setT555R2Unit] = useState<ResUnit>("kohm");
  const [t555C, setT555C] = useState(10);
  const [t555CUnit, setT555CUnit] = useState<CapUnit>("uF");

  const t555Calc = useMemo(() => {
    const r1 = Math.max(0, t555R1) * RES_MULT[t555R1Unit];
    const r2 = Math.max(0, t555R2) * RES_MULT[t555R2Unit];
    const c = Math.max(0, t555C) * CAP_MULT[t555CUnit];
    const ln2 = Math.LN2;

    if (t555Mode === "astable") {
      const tHigh = ln2 * (r1 + r2) * c;
      const tLow = ln2 * r2 * c;
      const period = tHigh + tLow;
      const freq = period > 0 ? 1 / period : 0;
      const duty = period > 0 ? (tHigh / period) * 100 : 0;
      return { tHigh, tLow, period, freq, duty, pulseWidth: 0 };
    }
    const pulseWidth = 1.1 * r1 * c;
    return { tHigh: pulseWidth, tLow: 0, period: pulseWidth, freq: 0, duty: 100, pulseWidth };
  }, [t555Mode, t555R1, t555R1Unit, t555R2, t555R2Unit, t555C, t555CUnit]);

  // --- Tab 4: Series & Parallel Combiner ---
  const [combKind, setCombKind] = useState<CombinerKind>("resistor");
  const [combItems, setCombItems] = useState<CombinerItem[]>([
    { id: "c1", value: 10, unit: "kohm" },
    { id: "c2", value: 10, unit: "kohm" },
    { id: "c3", value: 4.7, unit: "kohm" },
  ]);

  const handleSwitchCombKind = (nextKind: CombinerKind) => {
    setCombKind(nextKind);
    if (nextKind === "resistor") {
      setCombItems([
        { id: "r1", value: 10, unit: "kohm" },
        { id: "r2", value: 10, unit: "kohm" },
      ]);
    } else if (nextKind === "capacitor") {
      setCombItems([
        { id: "cap1", value: 100, unit: "nF" },
        { id: "cap2", value: 100, unit: "nF" },
      ]);
    } else {
      setCombItems([
        { id: "ind1", value: 10, unit: "mH" },
        { id: "ind2", value: 22, unit: "mH" },
      ]);
    }
  };

  const combCalc = useMemo(() => {
    const baseValues = combItems
      .map((item) => {
        const val = Number(item.value);
        if (!Number.isFinite(val) || val <= 0) return 0;
        if (combKind === "resistor") return val * (RES_MULT[item.unit as ResUnit] ?? 1);
        if (combKind === "capacitor") return val * (CAP_MULT[item.unit as CapUnit] ?? 1e-6);
        return val * (IND_MULT[item.unit as IndUnit] ?? 1e-3);
      })
      .filter((v) => v > 0);

    if (baseValues.length === 0) return { series: 0, parallel: 0 };

    const sum = baseValues.reduce((a, b) => a + b, 0);
    const invSum = baseValues.reduce((a, b) => a + 1 / b, 0);
    const reciprocal = invSum > 0 ? 1 / invSum : 0;

    if (combKind === "capacitor") {
      // Capacitors invert the rule: Parallel adds, Series is reciprocal
      return { series: reciprocal, parallel: sum };
    }
    return { series: sum, parallel: reciprocal };
  }, [combItems, combKind]);

  const formatCombValue = (v: number) => {
    if (combKind === "resistor") return formatOhms(v);
    if (combKind === "capacitor") return formatFarads(v);
    return formatHenries(v);
  };

  const activeLedColor =
    LED_PRESETS.find((p) => p.id === ledPreset)?.hex ?? "#ef4444";

  const handleTryExample = () => {
    if (activeTab === "ohm") {
      setKnownPair(["V", "R"]);
      setVUnit("V");
      setIUnit("mA");
      setRUnit("ohm");
      setPUnit("mW");
      setOhmInputs({ V: "5", I: "15.15", R: "330", P: "75.76" });
    } else if (activeTab === "led") {
      setLedVs(5);
      setLedPreset("red");
      setLedVf(2.0);
      setLedIfMa(20);
      setLedCount(1);
    } else if (activeTab === "timer555") {
      setT555Mode("astable");
      setT555R1(4.7);
      setT555R1Unit("kohm");
      setT555R2(4.7);
      setT555R2Unit("kohm");
      setT555C(100);
      setT555CUnit("nF");
    } else {
      if (combKind === "resistor") {
        setCombItems([
          { id: "ex-r1", value: 10, unit: "kohm" },
          { id: "ex-r2", value: 10, unit: "kohm" },
          { id: "ex-r3", value: 4.7, unit: "kohm" },
        ]);
      } else if (combKind === "capacitor") {
        setCombItems([
          { id: "ex-c1", value: 100, unit: "nF" },
          { id: "ex-c2", value: 100, unit: "nF" },
          { id: "ex-c3", value: 47, unit: "nF" },
        ]);
      } else {
        setCombItems([
          { id: "ex-l1", value: 10, unit: "mH" },
          { id: "ex-l2", value: 22, unit: "mH" },
        ]);
      }
    }
  };

  const exampleTooltip =
    activeTab === "timer555"
      ? "Load 1 kHz 555 Astable example (4.7 kΩ, 4.7 kΩ, 100 nF)"
      : activeTab === "led"
        ? "Load 5V Red LED example (Vf = 2.0 V, If = 20 mA)"
        : activeTab === "ohm"
          ? "Load 5V / 330 Ω breadboard example"
          : "Load standard lab component values";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Electronics Lab Suite tabs"
          className="no-scrollbar flex max-w-full flex-nowrap items-center gap-1.5 overflow-x-auto whitespace-nowrap rounded-xl border border-zinc-200 bg-zinc-100/80 p-1 dark:border-zinc-800 dark:bg-zinc-900"
        >
          {(
            [
              { id: "ohm", label: "Ohm's Law & Power", icon: Zap },
              { id: "led", label: "LED Resistor", icon: Lightbulb },
              { id: "timer555", label: "555 Timer", icon: Activity },
              { id: "combiner", label: "Series / Parallel", icon: Cpu },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-all",
                  active
                    ? "bg-white text-zinc-950 shadow-2xs dark:bg-zinc-800 dark:text-zinc-50"
                    : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={handleTryExample}
          title={exampleTooltip}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-50"
        >
          <Sparkles className="h-3.5 w-3.5 text-amber-500" />
          Try Example
        </button>
      </div>

      {/* TAB 1: OHM'S LAW & POWER */}
      {activeTab === "ohm" ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 rounded-2xl border border-zinc-200 bg-zinc-50/60 p-5 lg:col-span-7 dark:border-zinc-800 dark:bg-zinc-950/50">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                Edit any <span className="font-semibold text-zinc-900 dark:text-zinc-100">2 fields</span> — the other 2 solve automatically.
              </p>
              <span className="rounded-md bg-zinc-200/80 px-2 py-0.5 font-mono text-[11px] font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                Locked: {knownPair[0]} &amp; {knownPair[1]}
              </span>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              {/* Voltage */}
              <div
                className={cn(
                  "rounded-xl border p-3.5 transition-colors",
                  knownPair.includes("V")
                    ? "border-zinc-900 bg-white dark:border-zinc-200 dark:bg-zinc-900"
                    : "border-zinc-200 bg-white/70 dark:border-zinc-800 dark:bg-zinc-900/40"
                )}
              >
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="ohm-v" className="font-semibold text-zinc-700 dark:text-zinc-300">
                    Voltage (V)
                  </label>
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 text-[10px] font-semibold",
                      knownPair.includes("V")
                        ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                        : "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                    )}
                  >
                    {knownPair.includes("V") ? "Input" : "Solved"}
                  </span>
                </div>
                <div className="mt-2 flex gap-1.5">
                  <input
                    id="ohm-v"
                    type="number"
                    step="any"
                    value={ohmSolved.display.V}
                    onChange={(e) => handleOhmChange("V", e.target.value)}
                    className="min-h-[42px] w-full rounded-lg border border-zinc-200 bg-zinc-50/70 px-3 py-2 font-mono text-base font-semibold text-zinc-950 tabular-nums focus:border-zinc-400 focus:bg-white focus:outline-none sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                  <select
                    value={vUnit}
                    onChange={(e) => setVUnit(e.target.value as VoltUnit)}
                    aria-label="Voltage unit"
                    className="min-h-[42px] shrink-0 rounded-lg border border-zinc-200 bg-white px-2.5 font-mono text-base sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-950"
                  >
                    <option value="mV">mV</option>
                    <option value="V">V</option>
                  </select>
                </div>
              </div>

              {/* Current */}
              <div
                className={cn(
                  "rounded-xl border p-3.5 transition-colors",
                  knownPair.includes("I")
                    ? "border-zinc-900 bg-white dark:border-zinc-200 dark:bg-zinc-900"
                    : "border-zinc-200 bg-white/70 dark:border-zinc-800 dark:bg-zinc-900/40"
                )}
              >
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="ohm-i" className="font-semibold text-zinc-700 dark:text-zinc-300">
                    Current (I)
                  </label>
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 text-[10px] font-semibold",
                      knownPair.includes("I")
                        ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                        : "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                    )}
                  >
                    {knownPair.includes("I") ? "Input" : "Solved"}
                  </span>
                </div>
                <div className="mt-2 flex gap-1.5">
                  <input
                    id="ohm-i"
                    type="number"
                    step="any"
                    value={ohmSolved.display.I}
                    onChange={(e) => handleOhmChange("I", e.target.value)}
                    className="min-h-[42px] w-full rounded-lg border border-zinc-200 bg-zinc-50/70 px-3 py-2 font-mono text-base font-semibold text-zinc-950 tabular-nums focus:border-zinc-400 focus:bg-white focus:outline-none sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                  <select
                    value={iUnit}
                    onChange={(e) => setIUnit(e.target.value as CurrUnit)}
                    aria-label="Current unit"
                    className="min-h-[42px] shrink-0 rounded-lg border border-zinc-200 bg-white px-2.5 font-mono text-base sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-950"
                  >
                    <option value="uA">µA</option>
                    <option value="mA">mA</option>
                    <option value="A">A</option>
                  </select>
                </div>
              </div>

              {/* Resistance */}
              <div
                className={cn(
                  "rounded-xl border p-3.5 transition-colors",
                  knownPair.includes("R")
                    ? "border-zinc-900 bg-white dark:border-zinc-200 dark:bg-zinc-900"
                    : "border-zinc-200 bg-white/70 dark:border-zinc-800 dark:bg-zinc-900/40"
                )}
              >
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="ohm-r" className="font-semibold text-zinc-700 dark:text-zinc-300">
                    Resistance (R)
                  </label>
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 text-[10px] font-semibold",
                      knownPair.includes("R")
                        ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                        : "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                    )}
                  >
                    {knownPair.includes("R") ? "Input" : "Solved"}
                  </span>
                </div>
                <div className="mt-2 flex gap-1.5">
                  <input
                    id="ohm-r"
                    type="number"
                    step="any"
                    value={ohmSolved.display.R}
                    onChange={(e) => handleOhmChange("R", e.target.value)}
                    className="min-h-[42px] w-full rounded-lg border border-zinc-200 bg-zinc-50/70 px-3 py-2 font-mono text-base font-semibold text-zinc-950 tabular-nums focus:border-zinc-400 focus:bg-white focus:outline-none sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                  <select
                    value={rUnit}
                    onChange={(e) => setRUnit(e.target.value as ResUnit)}
                    aria-label="Resistance unit"
                    className="min-h-[42px] shrink-0 rounded-lg border border-zinc-200 bg-white px-2.5 font-mono text-base sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-950"
                  >
                    <option value="ohm">Ω</option>
                    <option value="kohm">kΩ</option>
                    <option value="mohm">MΩ</option>
                  </select>
                </div>
              </div>

              {/* Power */}
              <div
                className={cn(
                  "rounded-xl border p-3.5 transition-colors",
                  knownPair.includes("P")
                    ? "border-zinc-900 bg-white dark:border-zinc-200 dark:bg-zinc-900"
                    : "border-zinc-200 bg-white/70 dark:border-zinc-800 dark:bg-zinc-900/40"
                )}
              >
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="ohm-p" className="font-semibold text-zinc-700 dark:text-zinc-300">
                    Power (P)
                  </label>
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 text-[10px] font-semibold",
                      knownPair.includes("P")
                        ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                        : "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                    )}
                  >
                    {knownPair.includes("P") ? "Input" : "Solved"}
                  </span>
                </div>
                <div className="mt-2 flex gap-1.5">
                  <input
                    id="ohm-p"
                    type="number"
                    step="any"
                    value={ohmSolved.display.P}
                    onChange={(e) => handleOhmChange("P", e.target.value)}
                    className="min-h-[42px] w-full rounded-lg border border-zinc-200 bg-zinc-50/70 px-3 py-2 font-mono text-base font-semibold text-zinc-950 tabular-nums focus:border-zinc-400 focus:bg-white focus:outline-none sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                  <select
                    value={pUnit}
                    onChange={(e) => setPUnit(e.target.value as PowUnit)}
                    aria-label="Power unit"
                    className="min-h-[42px] shrink-0 rounded-lg border border-zinc-200 bg-white px-2.5 font-mono text-base sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-950"
                  >
                    <option value="mW">mW</option>
                    <option value="W">W</option>
                  </select>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-col items-center justify-center rounded-2xl border border-zinc-200 bg-white p-6 lg:col-span-5 dark:border-zinc-800 dark:bg-zinc-950/60">
            <svg
              viewBox="0 0 280 200"
              className="h-auto w-full max-w-[280px] text-zinc-900 dark:text-zinc-100"
              role="img"
              aria-label="Ohm's law circuit schematic"
            >
              {/* Loop wires */}
              <rect
                x={55}
                y={35}
                width={170}
                height={130}
                rx={6}
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
              />
              {/* Voltage source circle */}
              <circle cx={55} cy={100} r={22} className="fill-white dark:fill-zinc-950" stroke="currentColor" strokeWidth={2} />
              <text x={55} y={96} textAnchor="middle" fontSize={12} fontWeight={700} fill="currentColor">
                +
              </text>
              <text x={55} y={114} textAnchor="middle" fontSize={13} fontWeight={700} fill="currentColor">
                −
              </text>
              <text x={24} y={104} textAnchor="end" fontSize={11} fontFamily="monospace" fontWeight={700} fill="currentColor">
                {ohmSolved.display.V || "—"}{vUnit}
              </text>

              {/* Current arrow */}
              <line x1={105} y1={35} x2={165} y2={35} stroke="#10b981" strokeWidth={2.5} />
              <polygon points="170,35 160,30 160,40" fill="#10b981" />
              <text x={140} y={24} textAnchor="middle" fontSize={11} fontFamily="monospace" fontWeight={700} fill="#10b981">
                I = {ohmSolved.display.I || "—"} {iUnit}
              </text>

              {/* Load resistor */}
              <rect
                x={211}
                y={74}
                width={28}
                height={52}
                rx={4}
                className="fill-white dark:fill-zinc-950"
                stroke="currentColor"
                strokeWidth={2}
              />
              <text x={246} y={96} fontSize={11} fontFamily="monospace" fontWeight={700} fill="currentColor">
                R
              </text>
              <text x={246} y={111} fontSize={10} fontFamily="monospace" fill="currentColor">
                {ohmSolved.display.R || "—"}
              </text>

              {/* Power badge */}
              <text x={140} y={185} textAnchor="middle" fontSize={11} fontFamily="monospace" fill="#10b981" fontWeight={700}>
                P = {ohmSolved.display.P || "—"} {pUnit}
              </text>
            </svg>
            <p className="mt-2 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
              V = I · R &nbsp;|&nbsp; P = V · I = I²R = V² / R
            </p>
          </div>
        </div>
      ) : null}

      {/* TAB 2: LED CURRENT-LIMITING RESISTOR */}
      {activeTab === "led" ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 rounded-2xl border border-zinc-200 bg-zinc-50/60 p-5 lg:col-span-6 dark:border-zinc-800 dark:bg-zinc-950/50">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="led-vs" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Supply Voltage (V_s)
                </label>
                <div className="mt-1 flex items-center gap-1.5">
                  <input
                    id="led-vs"
                    type="number"
                    step="0.1"
                    min="0"
                    value={ledVs}
                    onChange={(e) => setLedVs(Number(e.target.value))}
                    className="min-h-[42px] w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-base font-semibold tabular-nums sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-900"
                  />
                  <span className="font-mono text-xs text-zinc-500">V</span>
                </div>
              </div>

              <div>
                <label htmlFor="led-if" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Forward Current (I_f)
                </label>
                <div className="mt-1 flex items-center gap-1.5">
                  <input
                    id="led-if"
                    type="number"
                    step="1"
                    min="1"
                    value={ledIfMa}
                    onChange={(e) => setLedIfMa(Number(e.target.value))}
                    className="min-h-[42px] w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-base font-semibold tabular-nums sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-900"
                  />
                  <span className="font-mono text-xs text-zinc-500">mA</span>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                LED Color / Forward Voltage Preset
              </span>
              <div className="flex flex-wrap gap-1.5">
                {LED_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setLedPreset(p.id);
                      if (p.id !== "custom") setLedVf(p.vf);
                    }}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors",
                      ledPreset === p.id
                        ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                        : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
                    )}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full border border-black/20"
                      style={{ backgroundColor: p.hex }}
                    />
                    {p.label}
                    {p.id !== "custom" ? ` (${p.vf}V)` : ""}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="led-vf" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  LED Forward Voltage (V_f)
                </label>
                <div className="mt-1 flex items-center gap-1.5">
                  <input
                    id="led-vf"
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={ledVf}
                    onChange={(e) => {
                      setLedVf(Number(e.target.value));
                      setLedPreset("custom");
                    }}
                    className="min-h-[42px] w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-base font-semibold tabular-nums sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-900"
                  />
                  <span className="font-mono text-xs text-zinc-500">V</span>
                </div>
              </div>

              <div>
                <label htmlFor="led-count" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  LEDs in Series (N)
                </label>
                <input
                  id="led-count"
                  type="number"
                  min={1}
                  max={20}
                  value={ledCount}
                  onChange={(e) => setLedCount(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-base font-semibold tabular-nums sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-900"
                />
              </div>
            </div>

            {!ledCalc.valid ? (
              <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                Supply voltage ({ledVs} V) must be higher than total LED forward drop ({ledCalc.totalVf.toFixed(2)} V).
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="rounded-xl border border-zinc-900 bg-zinc-900 p-3.5 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950">
                  <div className="text-[11px] opacity-75">Exact Resistor (R)</div>
                  <div className="mt-1 font-mono text-xl font-bold tabular-nums">
                    {formatOhms(ledCalc.exactOhms)}
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900">
                  <div className="text-[11px] text-zinc-500">Power Rating</div>
                  <div className="mt-1 font-mono text-sm font-bold text-zinc-950 tabular-nums dark:text-zinc-50">
                    {recommendedWattRating(ledCalc.powerW)}
                  </div>
                  <div className="font-mono text-[10px] text-zinc-500 tabular-nums">
                    Actual: {(ledCalc.powerW * 1000).toFixed(1)} mW
                  </div>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                  <div className="text-[11px] text-emerald-700 dark:text-emerald-400">Nearest Standard E12</div>
                  <div className="mt-1 font-mono text-base font-bold text-emerald-900 tabular-nums dark:text-emerald-200">
                    {formatOhms(ledCalc.e12)}
                  </div>
                  <div className="font-mono text-[10px] text-emerald-700/80 tabular-nums dark:text-emerald-400/80">
                    I_actual ≈ {ledCalc.e12CurrentMa.toFixed(1)} mA
                  </div>
                </div>
                <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3.5 dark:border-blue-900/60 dark:bg-blue-950/30">
                  <div className="text-[11px] text-blue-700 dark:text-blue-400">Nearest Standard E24</div>
                  <div className="mt-1 font-mono text-base font-bold text-blue-900 tabular-nums dark:text-blue-200">
                    {formatOhms(ledCalc.e24)}
                  </div>
                  <div className="font-mono text-[10px] text-blue-700/80 tabular-nums dark:text-blue-400/80">
                    I_actual ≈ {ledCalc.e24CurrentMa.toFixed(1)} mA
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-col items-center justify-center rounded-2xl border border-zinc-200 bg-white p-6 lg:col-span-6 dark:border-zinc-800 dark:bg-zinc-950/60">
            <svg
              viewBox="0 0 320 170"
              className="h-auto w-full max-w-[320px] text-zinc-900 dark:text-zinc-100"
              role="img"
              aria-label="LED series current limiting resistor schematic"
            >
              <circle cx={34} cy={75} r={4} fill="currentColor" />
              <text x={34} y={56} textAnchor="middle" fontSize={11} fontFamily="monospace" fontWeight={700} fill="currentColor">
                +{ledVs}V
              </text>
              <line x1={38} y1={75} x2={75} y2={75} stroke="currentColor" strokeWidth={2} />
              {/* Resistor */}
              <rect x={75} y={62} width={54} height={26} rx={4} fill="none" stroke="currentColor" strokeWidth={2} />
              <text x={102} y={52} textAnchor="middle" fontSize={11} fontFamily="monospace" fontWeight={700} fill="#10b981">
                {ledCalc.valid ? formatOhms(ledCalc.e12) : "R"}
              </text>
              <line x1={129} y1={75} x2={176} y2={75} stroke="currentColor" strokeWidth={2} />
              {/* LED triangle + cathode bar */}
              <polygon
                points="176,58 176,92 206,75"
                fill={activeLedColor}
                fillOpacity={0.35}
                stroke={activeLedColor}
                strokeWidth={2}
              />
              <line x1={206} y1={58} x2={206} y2={92} stroke="currentColor" strokeWidth={2.5} />
              {/* Emission arrows */}
              <line x1={194} y1={50} x2={206} y2={38} stroke={activeLedColor} strokeWidth={1.8} />
              <line x1={204} y1={54} x2={216} y2={42} stroke={activeLedColor} strokeWidth={1.8} />
              <text x={192} y={114} textAnchor="middle" fontSize={10} fontFamily="monospace" fill="currentColor">
                {ledCount}× LED ({ledCalc.totalVf.toFixed(1)}V)
              </text>
              {/* To ground */}
              <line x1={206} y1={75} x2={265} y2={75} stroke="currentColor" strokeWidth={2} />
              <line x1={265} y1={75} x2={265} y2={115} stroke="currentColor" strokeWidth={2} />
              <line x1={249} y1={115} x2={281} y2={115} stroke="currentColor" strokeWidth={2} />
              <line x1={255} y1={121} x2={275} y2={121} stroke="currentColor" strokeWidth={2} />
              <line x1={261} y1={127} x2={269} y2={127} stroke="currentColor" strokeWidth={2} />
            </svg>
            <p className="mt-2 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
              R = (V_s − N · V_f) / I_f
            </p>
          </div>
        </div>
      ) : null}

      {/* TAB 3: 555 TIMER CALCULATOR */}
      {activeTab === "timer555" ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 rounded-2xl border border-zinc-200 bg-zinc-50/60 p-5 lg:col-span-6 dark:border-zinc-800 dark:bg-zinc-950/50">
            <div className="no-scrollbar inline-flex max-w-full flex-nowrap overflow-x-auto whitespace-nowrap rounded-lg border border-zinc-200 bg-white p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
              {(["astable", "monostable"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setT555Mode(m)}
                  className={cn(
                    "shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold capitalize whitespace-nowrap transition-colors",
                    t555Mode === m
                      ? "bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950"
                      : "text-zinc-600 dark:text-zinc-400"
                  )}
                >
                  {m}
                </button>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="t555-r1" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  {t555Mode === "astable" ? "Resistor R₁" : "Timing Resistor R"}
                </label>
                <div className="mt-1 flex gap-1.5">
                  <input
                    id="t555-r1"
                    type="number"
                    step="any"
                    min="0"
                    value={t555R1}
                    onChange={(e) => setT555R1(Number(e.target.value))}
                    className="min-h-[42px] w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-base font-semibold tabular-nums sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-900"
                  />
                  <select
                    value={t555R1Unit}
                    onChange={(e) => setT555R1Unit(e.target.value as ResUnit)}
                    aria-label="R1 unit"
                    className="min-h-[42px] shrink-0 rounded-lg border border-zinc-200 bg-white px-2.5 font-mono text-base sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-900"
                  >
                    <option value="ohm">Ω</option>
                    <option value="kohm">kΩ</option>
                    <option value="mohm">MΩ</option>
                  </select>
                </div>
              </div>

              {t555Mode === "astable" ? (
                <div>
                  <label htmlFor="t555-r2" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                    Resistor R₂
                  </label>
                  <div className="mt-1 flex gap-1.5">
                    <input
                      id="t555-r2"
                      type="number"
                      step="any"
                      min="0"
                      value={t555R2}
                      onChange={(e) => setT555R2(Number(e.target.value))}
                      className="min-h-[42px] w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-base font-semibold tabular-nums sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-900"
                    />
                    <select
                      value={t555R2Unit}
                      onChange={(e) => setT555R2Unit(e.target.value as ResUnit)}
                      aria-label="R2 unit"
                      className="min-h-[42px] shrink-0 rounded-lg border border-zinc-200 bg-white px-2.5 font-mono text-base sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-900"
                    >
                      <option value="ohm">Ω</option>
                      <option value="kohm">kΩ</option>
                      <option value="mohm">MΩ</option>
                    </select>
                  </div>
                </div>
              ) : null}

              <div>
                <label htmlFor="t555-c" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Timing Capacitor (C)
                </label>
                <div className="mt-1 flex gap-1.5">
                  <input
                    id="t555-c"
                    type="number"
                    step="any"
                    min="0"
                    value={t555C}
                    onChange={(e) => setT555C(Number(e.target.value))}
                    className="min-h-[42px] w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-base font-semibold tabular-nums sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-900"
                  />
                  <select
                    value={t555CUnit}
                    onChange={(e) => setT555CUnit(e.target.value as CapUnit)}
                    aria-label="Capacitor unit"
                    className="min-h-[42px] shrink-0 rounded-lg border border-zinc-200 bg-white px-2.5 font-mono text-base sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-900"
                  >
                    <option value="pF">pF</option>
                    <option value="nF">nF</option>
                    <option value="uF">µF</option>
                    <option value="mF">mF</option>
                  </select>
                </div>
              </div>
            </div>

            {t555Mode === "astable" ? (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="rounded-xl border border-zinc-900 bg-zinc-900 p-3.5 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950">
                  <div className="text-[11px] opacity-75">Frequency (f)</div>
                  <div className="mt-1 font-mono text-xl font-bold tabular-nums">
                    {formatFreq(t555Calc.freq)}
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900">
                  <div className="text-[11px] text-zinc-500">Duty Cycle</div>
                  <div className="mt-1 font-mono text-xl font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                    {t555Calc.duty.toFixed(1)}%
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900">
                  <div className="text-[11px] text-zinc-500">Period (T)</div>
                  <div className="mt-1 font-mono text-sm font-semibold tabular-nums">
                    {formatTime(t555Calc.period)}
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900">
                  <div className="text-[11px] text-zinc-500">T_high / T_low</div>
                  <div className="mt-1 font-mono text-xs font-semibold tabular-nums">
                    {formatTime(t555Calc.tHigh)} / {formatTime(t555Calc.tLow)}
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-zinc-900 bg-zinc-900 p-4 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950">
                <div className="text-xs opacity-75">One-Shot Output Pulse Width (T = 1.1 · R · C)</div>
                <div className="mt-1 font-mono text-2xl font-bold tabular-nums">
                  {formatTime(t555Calc.pulseWidth)}
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-col items-center justify-center rounded-2xl border border-zinc-200 bg-white p-6 lg:col-span-6 dark:border-zinc-800 dark:bg-zinc-950/60">
            <span className="mb-3 text-xs font-semibold tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
              {t555Mode === "astable"
                ? "Live Proportional Output Waveform"
                : "Monostable Trigger & Output Pulse"}
            </span>
            {t555Mode === "astable" ? (
              (() => {
                const dutyFrac = Math.min(0.95, Math.max(0.5, t555Calc.duty / 100));
                const cycleW = 140;
                const highW = cycleW * dutyFrac;
                const x0 = 20;
                const x1 = x0 + highW;
                const x2 = x0 + cycleW;
                const x3 = x2 + highW;
                const x4 = x2 + cycleW;
                const yHigh = 44;
                const yLow = 114;
                const pathD = `M ${x0} ${yLow} L ${x0} ${yHigh} L ${x1} ${yHigh} L ${x1} ${yLow} L ${x2} ${yLow} L ${x2} ${yHigh} L ${x3} ${yHigh} L ${x3} ${yLow} L ${x4} ${yLow}`;

                return (
                  <svg
                    viewBox="0 0 320 165"
                    className="h-auto w-full max-w-md text-zinc-900 dark:text-zinc-100"
                    role="img"
                    aria-label="555 astable square wave timing diagram"
                  >
                    <line x1={15} y1={yHigh} x2={308} y2={yHigh} stroke="currentColor" strokeOpacity={0.15} strokeDasharray="4 4" />
                    <line x1={15} y1={yLow} x2={308} y2={yLow} stroke="currentColor" strokeOpacity={0.15} />
                    <path d={pathD} fill="none" stroke="#10b981" strokeWidth={2.5} strokeLinejoin="round" />

                    {/* T_high bracket */}
                    <line x1={x0} y1={28} x2={x1} y2={28} stroke="#10b981" strokeWidth={1.5} />
                    <text x={(x0 + x1) / 2} y={20} textAnchor="middle" fontSize={10} fontFamily="monospace" fill="#10b981" fontWeight={700}>
                      T_high ({formatTime(t555Calc.tHigh)})
                    </text>

                    {/* T_low bracket */}
                    <line x1={x1} y1={130} x2={x2} y2={130} stroke="currentColor" strokeWidth={1.5} />
                    <text x={(x1 + x2) / 2} y={145} textAnchor="middle" fontSize={10} fontFamily="monospace" fill="currentColor">
                      T_low
                    </text>

                    {/* Full period */}
                    <line x1={x2} y1={130} x2={x4} y2={130} stroke="#3b82f6" strokeWidth={1.5} />
                    <text x={(x2 + x4) / 2} y={145} textAnchor="middle" fontSize={10} fontFamily="monospace" fill="#3b82f6" fontWeight={700}>
                      T = {formatTime(t555Calc.period)}
                    </text>
                  </svg>
                );
              })()
            ) : (
              <svg
                viewBox="0 0 320 165"
                className="h-auto w-full max-w-md text-zinc-900 dark:text-zinc-100"
                role="img"
                aria-label="555 monostable timing diagram"
              >
                {/* Trigger input */}
                <text x={12} y={36} fontSize={10} fontFamily="monospace" fill="currentColor">
                  TRIG
                </text>
                <path
                  d="M 48 26 L 86 26 L 86 52 L 106 52 L 106 26 L 304 26"
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth={2}
                />
                {/* Output pulse */}
                <text x={12} y={110} fontSize={10} fontFamily="monospace" fill="#10b981" fontWeight={700}>
                  OUT
                </text>
                <path
                  d="M 48 122 L 86 122 L 86 80 L 236 80 L 236 122 L 304 122"
                  fill="none"
                  stroke="#10b981"
                  strokeWidth={2.5}
                />
                <line x1={86} y1={140} x2={236} y2={140} stroke="#10b981" strokeWidth={1.5} />
                <text x={161} y={154} textAnchor="middle" fontSize={10} fontFamily="monospace" fill="#10b981" fontWeight={700}>
                  T = {formatTime(t555Calc.pulseWidth)}
                </text>
              </svg>
            )}
            <p className="mt-2 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
              {t555Mode === "astable"
                ? "f = 1.44 / ((R₁ + 2R₂) · C)"
                : "T_pulse = 1.1 · R · C"}
            </p>
          </div>
        </div>
      ) : null}

      {/* TAB 4: SERIES & PARALLEL COMBINER */}
      {activeTab === "combiner" ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 rounded-2xl border border-zinc-200 bg-zinc-50/60 p-5 lg:col-span-7 dark:border-zinc-800 dark:bg-zinc-950/50">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="no-scrollbar inline-flex max-w-full flex-nowrap overflow-x-auto whitespace-nowrap rounded-lg border border-zinc-200 bg-white p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
                {(
                  [
                    { id: "resistor", label: "Resistors" },
                    { id: "capacitor", label: "Capacitors" },
                    { id: "inductor", label: "Inductors" },
                  ] as const
                ).map((k) => (
                  <button
                    key={k.id}
                    type="button"
                    onClick={() => handleSwitchCombKind(k.id)}
                    className={cn(
                      "shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors",
                      combKind === k.id
                        ? "bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950"
                        : "text-zinc-600 dark:text-zinc-400"
                    )}
                  >
                    {k.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() =>
                  setCombItems((prev) => [
                    ...prev,
                    {
                      id: `item-${Date.now()}-${prev.length}`,
                      value: 10,
                      unit:
                        combKind === "resistor"
                          ? "kohm"
                          : combKind === "capacitor"
                            ? "nF"
                            : "mH",
                    },
                  ])
                }
                className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Component
              </button>
            </div>

            <div className="space-y-2">
              {combItems.map((item, idx) => (
                <div
                  key={item.id}
                  className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900"
                >
                  <span className="w-8 shrink-0 font-mono text-xs font-semibold text-zinc-400 tabular-nums">
                    {combKind === "resistor" ? "R" : combKind === "capacitor" ? "C" : "L"}
                    {idx + 1}
                  </span>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={item.value}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setCombItems((prev) =>
                        prev.map((row) =>
                          row.id === item.id ? { ...row, value: val } : row
                        )
                      );
                    }}
                    aria-label={`Component ${idx + 1} value`}
                    className="min-h-[42px] w-full rounded-lg border border-zinc-200 bg-zinc-50/70 px-3 py-1.5 font-mono text-base font-semibold tabular-nums sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-950"
                  />
                  <select
                    value={item.unit}
                    onChange={(e) => {
                      const nextUnit = e.target.value;
                      setCombItems((prev) =>
                        prev.map((row) =>
                          row.id === item.id ? { ...row, unit: nextUnit } : row
                        )
                      );
                    }}
                    aria-label={`Component ${idx + 1} unit`}
                    className="min-h-[42px] shrink-0 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 font-mono text-base sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-950"
                  >
                    {combKind === "resistor" ? (
                      <>
                        <option value="ohm">Ω</option>
                        <option value="kohm">kΩ</option>
                        <option value="mohm">MΩ</option>
                      </>
                    ) : combKind === "capacitor" ? (
                      <>
                        <option value="pF">pF</option>
                        <option value="nF">nF</option>
                        <option value="uF">µF</option>
                        <option value="mF">mF</option>
                      </>
                    ) : (
                      <>
                        <option value="nH">nH</option>
                        <option value="uH">µH</option>
                        <option value="mH">mH</option>
                        <option value="H">H</option>
                      </>
                    )}
                  </select>
                  <button
                    type="button"
                    disabled={combItems.length <= 1}
                    onClick={() =>
                      setCombItems((prev) =>
                        prev.filter((row) => row.id !== item.id)
                      )
                    }
                    aria-label={`Remove component ${idx + 1}`}
                    className="inline-flex min-h-[42px] min-w-[42px] shrink-0 items-center justify-center rounded-lg border border-zinc-200 text-zinc-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-35 sm:min-h-[38px] sm:min-w-[38px] dark:border-zinc-800 dark:hover:border-red-900/60 dark:hover:bg-red-950/50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-4 lg:col-span-5">
            <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900/50">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
                  Total in Series
                </span>
                <span className="font-mono text-[11px] text-zinc-400">
                  {combKind === "capacitor" ? "1 / Σ(1/Ci)" : "Σ Xi"}
                </span>
              </div>
              <div className="mt-2 font-mono text-2xl font-bold text-zinc-950 tabular-nums dark:text-zinc-50">
                {formatCombValue(combCalc.series)}
              </div>
              <svg
                viewBox="0 0 240 44"
                className="mt-3 h-auto w-full text-zinc-700 dark:text-zinc-300"
                aria-hidden="true"
              >
                <line x1={10} y1={22} x2={45} y2={22} stroke="currentColor" strokeWidth={2} />
                <rect x={45} y={12} width={38} height={20} rx={3} fill="none" stroke="currentColor" strokeWidth={2} />
                <line x1={83} y1={22} x2={101} y2={22} stroke="currentColor" strokeWidth={2} />
                <rect x={101} y={12} width={38} height={20} rx={3} fill="none" stroke="currentColor" strokeWidth={2} />
                <line x1={139} y1={22} x2={157} y2={22} stroke="currentColor" strokeWidth={2} />
                <rect x={157} y={12} width={38} height={20} rx={3} fill="none" stroke="currentColor" strokeWidth={2} />
                <line x1={195} y1={22} x2={230} y2={22} stroke="currentColor" strokeWidth={2} />
              </svg>
            </div>

            <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900/50">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
                  Total in Parallel
                </span>
                <span className="font-mono text-[11px] text-zinc-400">
                  {combKind === "capacitor" ? "Σ Ci" : "1 / Σ(1/Xi)"}
                </span>
              </div>
              <div className="mt-2 font-mono text-2xl font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                {formatCombValue(combCalc.parallel)}
              </div>
              <svg
                viewBox="0 0 240 76"
                className="mt-3 h-auto w-full text-zinc-700 dark:text-zinc-300"
                aria-hidden="true"
              >
                <line x1={10} y1={38} x2={60} y2={38} stroke="currentColor" strokeWidth={2} />
                <line x1={60} y1={16} x2={60} y2={60} stroke="currentColor" strokeWidth={2} />
                <line x1={60} y1={16} x2={98} y2={16} stroke="currentColor" strokeWidth={2} />
                <rect x={98} y={7} width={44} height={18} rx={3} fill="none" stroke="currentColor" strokeWidth={2} />
                <line x1={142} y1={16} x2={180} y2={16} stroke="currentColor" strokeWidth={2} />

                <line x1={60} y1={60} x2={98} y2={60} stroke="currentColor" strokeWidth={2} />
                <rect x={98} y={51} width={44} height={18} rx={3} fill="none" stroke="currentColor" strokeWidth={2} />
                <line x1={142} y1={60} x2={180} y2={60} stroke="currentColor" strokeWidth={2} />

                <line x1={180} y1={16} x2={180} y2={60} stroke="currentColor" strokeWidth={2} />
                <line x1={180} y1={38} x2={230} y2={38} stroke="currentColor" strokeWidth={2} />
              </svg>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
