"use client";

import { useMemo, useState } from "react";
import { Activity, Cpu, Gauge, Zap } from "lucide-react";
import { cn } from "@/lib/utils";

type CalcTab = "resistor" | "divider" | "rc" | "opamp";
type ResistorUnit = "ohm" | "kohm" | "mohm";
type CapUnit = "pF" | "nF" | "uF" | "mF";
type FreqUnit = "Hz" | "kHz" | "MHz";

interface BandColorDef {
  id: string;
  label: string;
  hex: string;
  textDark?: boolean;
  digit?: number;
  multiplier?: number;
  tolerance?: number;
}

const BAND_COLORS: readonly BandColorDef[] = [
  { id: "black", label: "Black", hex: "#18181b", digit: 0, multiplier: 1 },
  { id: "brown", label: "Brown", hex: "#78350f", digit: 1, multiplier: 10, tolerance: 1 },
  { id: "red", label: "Red", hex: "#dc2626", digit: 2, multiplier: 100, tolerance: 2 },
  { id: "orange", label: "Orange", hex: "#ea580c", digit: 3, multiplier: 1_000 },
  { id: "yellow", label: "Yellow", hex: "#eab308", textDark: true, digit: 4, multiplier: 10_000 },
  { id: "green", label: "Green", hex: "#16a34a", digit: 5, multiplier: 100_000, tolerance: 0.5 },
  { id: "blue", label: "Blue", hex: "#2563eb", digit: 6, multiplier: 1_000_000, tolerance: 0.25 },
  { id: "violet", label: "Violet", hex: "#7c3aed", digit: 7, multiplier: 10_000_000, tolerance: 0.1 },
  { id: "grey", label: "Grey", hex: "#71717a", digit: 8, multiplier: 100_000_000, tolerance: 0.05 },
  { id: "white", label: "White", hex: "#f4f4f5", textDark: true, digit: 9, multiplier: 1_000_000_000 },
  { id: "gold", label: "Gold", hex: "#ca8a04", multiplier: 0.1, tolerance: 5 },
  { id: "silver", label: "Silver", hex: "#a1a1aa", textDark: true, multiplier: 0.01, tolerance: 10 },
];

const DIGIT_COLORS = BAND_COLORS.filter((c) => c.digit !== undefined);
const FIRST_DIGIT_COLORS = DIGIT_COLORS.filter((c) => (c.digit ?? 0) > 0);
const MULTIPLIER_COLORS = BAND_COLORS.filter((c) => c.multiplier !== undefined);
const TOLERANCE_COLORS = BAND_COLORS.filter((c) => c.tolerance !== undefined);

const R_UNIT_MULT: Record<ResistorUnit, number> = {
  ohm: 1,
  kohm: 1e3,
  mohm: 1e6,
};

const C_UNIT_MULT: Record<CapUnit, number> = {
  pF: 1e-12,
  nF: 1e-9,
  uF: 1e-6,
  mF: 1e-3,
};

const F_UNIT_MULT: Record<FreqUnit, number> = {
  Hz: 1,
  kHz: 1e3,
  MHz: 1e6,
};

function formatResistance(ohms: number): string {
  if (!Number.isFinite(ohms) || ohms < 0) return "—";
  if (ohms >= 1e9) return `${Number((ohms / 1e9).toFixed(3))} GΩ`;
  if (ohms >= 1e6) return `${Number((ohms / 1e6).toFixed(3))} MΩ`;
  if (ohms >= 1e3) return `${Number((ohms / 1e3).toFixed(3))} kΩ`;
  return `${Number(ohms.toFixed(3))} Ω`;
}

function formatFrequency(hz: number): string {
  if (!Number.isFinite(hz) || hz <= 0) return "—";
  if (hz >= 1e6) return `${(hz / 1e6).toFixed(3)} MHz`;
  if (hz >= 1e3) return `${(hz / 1e3).toFixed(3)} kHz`;
  return `${hz.toFixed(2)} Hz`;
}

function formatTimeConstant(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return "—";
  if (sec < 1e-6) return `${(sec * 1e9).toFixed(2)} ns`;
  if (sec < 1e-3) return `${(sec * 1e6).toFixed(2)} μs`;
  if (sec < 1) return `${(sec * 1e3).toFixed(3)} ms`;
  return `${sec.toFixed(4)} s`;
}

function formatCurrent(amps: number): string {
  const abs = Math.abs(amps);
  if (!Number.isFinite(amps)) return "—";
  if (abs === 0) return "0 mA";
  if (abs < 1e-3) return `${(amps * 1e6).toFixed(2)} μA`;
  if (abs < 1) return `${(amps * 1e3).toFixed(3)} mA`;
  return `${amps.toFixed(3)} A`;
}

function formatPower(watts: number): string {
  if (!Number.isFinite(watts) || watts < 0) return "—";
  if (watts === 0) return "0 mW";
  if (watts < 1e-3) return `${(watts * 1e6).toFixed(1)} μW`;
  if (watts < 1) return `${(watts * 1e3).toFixed(2)} mW`;
  return `${watts.toFixed(3)} W`;
}

function findColorById(id: string): BandColorDef {
  return BAND_COLORS.find((c) => c.id === id) ?? BAND_COLORS[0];
}

function reverseLookupBands(
  ohms: number,
  bandCount: 4 | 5
): { d1: string; d2: string; d3: string; mult: string } | null {
  if (!Number.isFinite(ohms) || ohms <= 0) return null;

  const sigDigits = bandCount === 5 ? 3 : 2;
  const minSig = bandCount === 5 ? 100 : 10;
  const maxSig = bandCount === 5 ? 999 : 99;

  let best: { d1: number; d2: number; d3: number; mult: BandColorDef; err: number } | null =
    null;

  for (const mult of MULTIPLIER_COLORS) {
    const mVal = mult.multiplier ?? 1;
    const scaled = Math.round(ohms / mVal);
    if (scaled < minSig || scaled > maxSig) continue;
    const approx = scaled * mVal;
    const err = Math.abs(approx - ohms) / ohms;
    if (!best || err < best.err) {
      const digits = String(scaled).padStart(sigDigits, "0");
      best = {
        d1: Number(digits[0]),
        d2: Number(digits[1]),
        d3: sigDigits === 3 ? Number(digits[2]) : 0,
        mult,
        err,
      };
    }
  }

  if (!best) return null;
  const c1 = DIGIT_COLORS.find((c) => c.digit === best.d1)?.id ?? "brown";
  const c2 = DIGIT_COLORS.find((c) => c.digit === best.d2)?.id ?? "black";
  const c3 = DIGIT_COLORS.find((c) => c.digit === best.d3)?.id ?? "black";
  return { d1: c1, d2: c2, d3: c3, mult: best.mult.id };
}

export default function CircuitQuickCalcsTool() {
  const [activeTab, setActiveTab] = useState<CalcTab>("resistor");

  // --- Tab 1: Resistor Color Code ---
  const [bandCount, setBandCount] = useState<4 | 5>(4);
  const [band1, setBand1] = useState("yellow"); // 4
  const [band2, setBand2] = useState("violet"); // 7
  const [band3, setBand3] = useState("black"); // 0 (5-band)
  const [bandMult, setBandMult] = useState("red"); // x100 -> 4.7k
  const [bandTol, setBandTol] = useState("gold"); // ±5%
  const [reverseVal, setReverseVal] = useState("4.7");
  const [reverseUnit, setReverseUnit] = useState<ResistorUnit>("kohm");
  const [reverseError, setReverseError] = useState<string | null>(null);

  // --- Tab 2: Voltage Divider ---
  const [divVin, setDivVin] = useState(5);
  const [divR1, setDivR1] = useState(10);
  const [divR1Unit, setDivR1Unit] = useState<ResistorUnit>("kohm");
  const [divR2, setDivR2] = useState(10);
  const [divR2Unit, setDivR2Unit] = useState<ResistorUnit>("kohm");

  // --- Tab 3: RC Filter Cutoff ---
  const [rcType, setRcType] = useState<"lowpass" | "highpass">("lowpass");
  const [rcR, setRcR] = useState(10);
  const [rcRUnit, setRcRUnit] = useState<ResistorUnit>("kohm");
  const [rcC, setRcC] = useState(100);
  const [rcCUnit, setRcCUnit] = useState<CapUnit>("nF");
  const [rcTestFreq, setRcTestFreq] = useState(1);
  const [rcFreqUnit, setRcFreqUnit] = useState<FreqUnit>("kHz");

  // --- Tab 4: Op-Amp Gain ---
  const [opampMode, setOpampMode] = useState<"inverting" | "non-inverting">(
    "non-inverting"
  );
  const [opampVin, setOpampVin] = useState(0.5);
  const [opampRin, setOpampRin] = useState(10);
  const [opampRinUnit, setOpampRinUnit] = useState<ResistorUnit>("kohm");
  const [opampRf, setOpampRf] = useState(47);
  const [opampRfUnit, setOpampRfUnit] = useState<ResistorUnit>("kohm");

  // Resistor computed values
  const resistorResult = useMemo(() => {
    const d1 = findColorById(band1).digit ?? 0;
    const d2 = findColorById(band2).digit ?? 0;
    const d3 = findColorById(band3).digit ?? 0;
    const mult = findColorById(bandMult).multiplier ?? 1;
    const tol = findColorById(bandTol).tolerance ?? 5;

    const base = bandCount === 5 ? d1 * 100 + d2 * 10 + d3 : d1 * 10 + d2;
    const ohms = base * mult;
    const minOhms = ohms * (1 - tol / 100);
    const maxOhms = ohms * (1 + tol / 100);
    return { ohms, tol, minOhms, maxOhms };
  }, [bandCount, band1, band2, band3, bandMult, bandTol]);

  const handleReverseLookup = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const numeric = Number(reverseVal);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      setReverseError("Enter a positive resistance value.");
      return;
    }
    const totalOhms = numeric * R_UNIT_MULT[reverseUnit];
    const match = reverseLookupBands(totalOhms, bandCount);
    if (!match) {
      setReverseError(
        "Value is outside standard color-band range (0.1 Ω – 999 GΩ)."
      );
      return;
    }
    setReverseError(null);
    setBand1(match.d1);
    setBand2(match.d2);
    if (bandCount === 5) setBand3(match.d3);
    setBandMult(match.mult);
  };

  // Voltage divider computed values
  const dividerResult = useMemo(() => {
    const r1Ohms = Math.max(0, divR1) * R_UNIT_MULT[divR1Unit];
    const r2Ohms = Math.max(0, divR2) * R_UNIT_MULT[divR2Unit];
    const totalR = r1Ohms + r2Ohms;
    if (totalR <= 0) {
      return { vout: 0, ratio: 0, current: 0, p1: 0, p2: 0, pTotal: 0 };
    }
    const ratio = r2Ohms / totalR;
    const vout = divVin * ratio;
    const current = divVin / totalR;
    const p1 = current * current * r1Ohms;
    const p2 = current * current * r2Ohms;
    return { vout, ratio, current, p1, p2, pTotal: p1 + p2 };
  }, [divVin, divR1, divR1Unit, divR2, divR2Unit]);

  // RC filter computed values
  const rcResult = useMemo(() => {
    const rOhms = Math.max(0, rcR) * R_UNIT_MULT[rcRUnit];
    const cFarads = Math.max(0, rcC) * C_UNIT_MULT[rcCUnit];
    const tau = rOhms * cFarads;
    const fc = tau > 0 ? 1 / (2 * Math.PI * tau) : 0;
    const fTest = Math.max(0, rcTestFreq) * F_UNIT_MULT[rcFreqUnit];

    let gain = 0;
    let phaseDeg = 0;
    if (fc > 0 && fTest >= 0) {
      const ratio = fTest / fc;
      if (rcType === "lowpass") {
        gain = 1 / Math.sqrt(1 + ratio * ratio);
        phaseDeg = (-Math.atan(ratio) * 180) / Math.PI;
      } else {
        gain = ratio === 0 ? 0 : ratio / Math.sqrt(1 + ratio * ratio);
        phaseDeg = ratio === 0 ? 90 : (Math.atan(1 / ratio) * 180) / Math.PI;
      }
    }
    const gainDb = gain > 0 ? 20 * Math.log10(gain) : -Infinity;
    return { tau, fc, gain, gainDb, phaseDeg };
  }, [rcType, rcR, rcRUnit, rcC, rcCUnit, rcTestFreq, rcFreqUnit]);

  // Op-amp computed values
  const opampResult = useMemo(() => {
    const rinOhms = Math.max(0, opampRin) * R_UNIT_MULT[opampRinUnit];
    const rfOhms = Math.max(0, opampRf) * R_UNIT_MULT[opampRfUnit];
    if (rinOhms <= 0) {
      return { gain: 0, gainDb: 0, vout: 0 };
    }
    const gain =
      opampMode === "inverting" ? -(rfOhms / rinOhms) : 1 + rfOhms / rinOhms;
    const absGain = Math.abs(gain);
    const gainDb = absGain > 0 ? 20 * Math.log10(absGain) : -Infinity;
    const vout = gain * opampVin;
    return { gain, gainDb, vout };
  }, [opampMode, opampVin, opampRin, opampRinUnit, opampRf, opampRfUnit]);

  const activeBands =
    bandCount === 5
      ? [
          { key: "b1", label: "1st Digit", value: band1, setter: setBand1, options: FIRST_DIGIT_COLORS },
          { key: "b2", label: "2nd Digit", value: band2, setter: setBand2, options: DIGIT_COLORS },
          { key: "b3", label: "3rd Digit", value: band3, setter: setBand3, options: DIGIT_COLORS },
          { key: "mult", label: "Multiplier", value: bandMult, setter: setBandMult, options: MULTIPLIER_COLORS },
          { key: "tol", label: "Tolerance", value: bandTol, setter: setBandTol, options: TOLERANCE_COLORS },
        ]
      : [
          { key: "b1", label: "1st Digit", value: band1, setter: setBand1, options: FIRST_DIGIT_COLORS },
          { key: "b2", label: "2nd Digit", value: band2, setter: setBand2, options: DIGIT_COLORS },
          { key: "mult", label: "Multiplier", value: bandMult, setter: setBandMult, options: MULTIPLIER_COLORS },
          { key: "tol", label: "Tolerance", value: bandTol, setter: setBandTol, options: TOLERANCE_COLORS },
        ];

  return (
    <div className="space-y-6">
      <div
        role="tablist"
        aria-label="Circuit calculator tabs"
        className="flex flex-wrap gap-1.5 rounded-xl border border-zinc-200 bg-zinc-100/80 p-1 dark:border-zinc-800 dark:bg-zinc-900"
      >
        {(
          [
            { id: "resistor", label: "Resistor Color Code", icon: Cpu },
            { id: "divider", label: "Voltage Divider", icon: Zap },
            { id: "rc", label: "RC Filter Cutoff", icon: Activity },
            { id: "opamp", label: "Op-Amp Gain", icon: Gauge },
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
                "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all",
                active
                  ? "bg-white text-zinc-950 shadow-2xs dark:bg-zinc-800 dark:text-zinc-50"
                  : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: RESISTOR COLOR CODE */}
      {activeTab === "resistor" ? (
        <div className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-12">
            <div className="flex flex-col items-center justify-center rounded-2xl border border-zinc-200 bg-zinc-50/70 p-6 lg:col-span-7 dark:border-zinc-800 dark:bg-zinc-950/60">
              <div className="mb-4 flex w-full items-center justify-between">
                <div className="inline-flex rounded-lg border border-zinc-200 bg-white p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
                  {([4, 5] as const).map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => setBandCount(cnt)}
                      className={cn(
                        "rounded-md px-3 py-1 text-xs font-semibold transition-colors",
                        bandCount === cnt
                          ? "bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950"
                          : "text-zinc-600 dark:text-zinc-400"
                      )}
                    >
                      {cnt}-Band
                    </button>
                  ))}
                </div>
                <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                  {formatResistance(resistorResult.minOhms)} –{" "}
                  {formatResistance(resistorResult.maxOhms)}
                </span>
              </div>

              <svg
                viewBox="0 0 420 120"
                className="h-auto w-full max-w-md"
                role="img"
                aria-label="Resistor color band diagram"
              >
                {/* Metal Leads */}
                <rect x={10} y={55} width={85} height={10} rx={3} fill="#a1a1aa" />
                <rect x={325} y={55} width={85} height={10} rx={3} fill="#a1a1aa" />
                {/* Ceramic Body */}
                <path
                  d="M95,30 C95,22 105,20 120,20 L138,24 L282,24 L300,20 C315,20 325,22 325,30 L325,90 C325,98 315,100 300,100 L282,96 L138,96 L120,100 C105,100 95,98 95,90 Z"
                  fill={bandCount === 5 ? "#93c5fd" : "#f3d5a5"}
                  stroke="#71717a"
                  strokeWidth={1.5}
                />
                {/* Color Bands */}
                {bandCount === 4 ? (
                  <>
                    <rect x={135} y={23} width={18} height={74} fill={findColorById(band1).hex} />
                    <rect x={175} y={24} width={18} height={72} fill={findColorById(band2).hex} />
                    <rect x={215} y={24} width={18} height={72} fill={findColorById(bandMult).hex} />
                    <rect x={275} y={23} width={18} height={74} fill={findColorById(bandTol).hex} />
                  </>
                ) : (
                  <>
                    <rect x={128} y={23} width={16} height={74} fill={findColorById(band1).hex} />
                    <rect x={160} y={24} width={16} height={72} fill={findColorById(band2).hex} />
                    <rect x={192} y={24} width={16} height={72} fill={findColorById(band3).hex} />
                    <rect x={224} y={24} width={16} height={72} fill={findColorById(bandMult).hex} />
                    <rect x={278} y={23} width={16} height={74} fill={findColorById(bandTol).hex} />
                  </>
                )}
              </svg>

              <div className="mt-4 text-center">
                <div className="font-mono text-2xl font-bold tracking-tight text-zinc-950 sm:text-3xl dark:text-zinc-50">
                  {formatResistance(resistorResult.ohms)}{" "}
                  <span className="text-lg font-semibold text-zinc-500 dark:text-zinc-400">
                    ±{resistorResult.tol}%
                  </span>
                </div>
              </div>
            </div>

            <form
              onSubmit={handleReverseLookup}
              className="flex flex-col justify-between space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 lg:col-span-5 dark:border-zinc-800 dark:bg-zinc-900/40"
            >
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                  Reverse Lookup (Value → Colors)
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Enter a target resistance to automatically set the matching{" "}
                  {bandCount}-band colors.
                </p>
                <div className="flex gap-2 pt-1">
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={reverseVal}
                    onChange={(event) => setReverseVal(event.target.value)}
                    aria-label="Resistance value for reverse lookup"
                    className="w-full rounded-lg border border-zinc-200 bg-zinc-50/70 px-3 py-2 font-mono text-sm text-zinc-950 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                  <select
                    value={reverseUnit}
                    onChange={(event) =>
                      setReverseUnit(event.target.value as ResistorUnit)
                    }
                    aria-label="Resistance unit"
                    className="rounded-lg border border-zinc-200 bg-white px-2.5 py-2 font-mono text-xs text-zinc-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                  >
                    <option value="ohm">Ω</option>
                    <option value="kohm">kΩ</option>
                    <option value="mohm">MΩ</option>
                  </select>
                </div>
                {reverseError ? (
                  <p className="text-xs text-amber-700 dark:text-amber-400">
                    {reverseError}
                  </p>
                ) : null}
              </div>

              <div className="space-y-2">
                <button
                  type="submit"
                  className="w-full rounded-xl bg-zinc-950 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
                >
                  Find Color Bands
                </button>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: "220 Ω", v: "220", u: "ohm" as ResistorUnit },
                    { label: "330 Ω", v: "330", u: "ohm" as ResistorUnit },
                    { label: "1 kΩ", v: "1", u: "kohm" as ResistorUnit },
                    { label: "4.7 kΩ", v: "4.7", u: "kohm" as ResistorUnit },
                    { label: "10 kΩ", v: "10", u: "kohm" as ResistorUnit },
                  ].map((q) => (
                    <button
                      key={q.label}
                      type="button"
                      onClick={() => {
                        setReverseVal(q.v);
                        setReverseUnit(q.u);
                        const match = reverseLookupBands(
                          Number(q.v) * R_UNIT_MULT[q.u],
                          bandCount
                        );
                        if (match) {
                          setBand1(match.d1);
                          setBand2(match.d2);
                          if (bandCount === 5) setBand3(match.d3);
                          setBandMult(match.mult);
                          setReverseError(null);
                        }
                      }}
                      className="rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 font-mono text-[11px] text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>
            </form>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
            {activeBands.map((band) => (
              <div
                key={band.key}
                className="rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/50"
              >
                <div className="mb-2 flex items-center justify-between text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  <span>{band.label}</span>
                  <span className="font-mono text-[11px] text-zinc-500">
                    {findColorById(band.value).label}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {band.options.map((opt) => {
                    const selected = band.value === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => band.setter(opt.id)}
                        style={{ backgroundColor: opt.hex }}
                        className={cn(
                          "rounded-md border px-2 py-1 text-left text-[11px] font-semibold transition-transform",
                          opt.textDark ? "text-zinc-950" : "text-white",
                          selected
                            ? "ring-2 ring-zinc-950 ring-offset-1 dark:ring-zinc-100 dark:ring-offset-zinc-900"
                            : "border-black/10 opacity-85 hover:opacity-100"
                        )}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* TAB 2: VOLTAGE DIVIDER */}
      {activeTab === "divider" ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 rounded-2xl border border-zinc-200 bg-zinc-50/60 p-5 lg:col-span-6 dark:border-zinc-800 dark:bg-zinc-950/50">
            <div>
              <label
                htmlFor="div-vin"
                className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
              >
                Input Voltage (V_in)
              </label>
              <div className="mt-1 flex items-center gap-2">
                <input
                  id="div-vin"
                  type="number"
                  step="any"
                  value={divVin}
                  onChange={(event) => setDivVin(Number(event.target.value))}
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm font-semibold text-zinc-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                />
                <span className="font-mono text-xs text-zinc-500">V</span>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="div-r1"
                  className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                >
                  Top Resistor (R₁)
                </label>
                <div className="mt-1 flex gap-1.5">
                  <input
                    id="div-r1"
                    type="number"
                    step="any"
                    min="0"
                    value={divR1}
                    onChange={(event) => setDivR1(Number(event.target.value))}
                    className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm font-semibold text-zinc-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                  <select
                    value={divR1Unit}
                    onChange={(event) =>
                      setDivR1Unit(event.target.value as ResistorUnit)
                    }
                    aria-label="R1 unit"
                    className="rounded-lg border border-zinc-200 bg-white px-2 font-mono text-xs dark:border-zinc-800 dark:bg-zinc-900"
                  >
                    <option value="ohm">Ω</option>
                    <option value="kohm">kΩ</option>
                    <option value="mohm">MΩ</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="div-r2"
                  className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                >
                  Bottom Resistor (R₂)
                </label>
                <div className="mt-1 flex gap-1.5">
                  <input
                    id="div-r2"
                    type="number"
                    step="any"
                    min="0"
                    value={divR2}
                    onChange={(event) => setDivR2(Number(event.target.value))}
                    className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm font-semibold text-zinc-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                  <select
                    value={divR2Unit}
                    onChange={(event) =>
                      setDivR2Unit(event.target.value as ResistorUnit)
                    }
                    aria-label="R2 unit"
                    className="rounded-lg border border-zinc-200 bg-white px-2 font-mono text-xs dark:border-zinc-800 dark:bg-zinc-900"
                  >
                    <option value="ohm">Ω</option>
                    <option value="kohm">kΩ</option>
                    <option value="mohm">MΩ</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <div className="rounded-xl border border-zinc-900 bg-zinc-900 p-3.5 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950">
                <div className="text-[11px] opacity-75">Output Voltage (V_out)</div>
                <div className="mt-1 font-mono text-xl font-bold">
                  {dividerResult.vout.toFixed(3)} V
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900">
                <div className="text-[11px] text-zinc-500">Branch Current (I)</div>
                <div className="mt-1 font-mono text-lg font-bold text-zinc-950 dark:text-zinc-50">
                  {formatCurrent(dividerResult.current)}
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900">
                <div className="text-[11px] text-zinc-500">Power in R₁ / R₂</div>
                <div className="mt-1 font-mono text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  {formatPower(dividerResult.p1)} / {formatPower(dividerResult.p2)}
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900">
                <div className="text-[11px] text-zinc-500">
                  Total Dissipation
                </div>
                <div className="mt-1 font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  {formatPower(dividerResult.pTotal)} (Ratio{" "}
                  {(dividerResult.ratio * 100).toFixed(1)}%)
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-col items-center justify-center rounded-2xl border border-zinc-200 bg-white p-6 lg:col-span-6 dark:border-zinc-800 dark:bg-zinc-950/60">
            <svg
              viewBox="0 0 260 230"
              className="h-auto w-full max-w-[260px] text-zinc-900 dark:text-zinc-100"
              role="img"
              aria-label="Voltage divider circuit diagram"
            >
              <circle cx={110} cy={22} r={4} fill="currentColor" />
              <text x={122} y={26} fontSize={12} fontWeight={700} fill="currentColor">
                Vin = {divVin}V
              </text>
              <line x1={110} y1={26} x2={110} y2={52} stroke="currentColor" strokeWidth={2} />
              <rect x={96} y={52} width={28} height={44} rx={4} fill="none" stroke="currentColor" strokeWidth={2} />
              <text x={132} y={78} fontSize={11} fontFamily="monospace" fill="currentColor">
                R1 = {formatResistance(divR1 * R_UNIT_MULT[divR1Unit])}
              </text>
              <line x1={110} y1={96} x2={110} y2={132} stroke="currentColor" strokeWidth={2} />
              {/* Vout tap */}
              <circle cx={110} cy={114} r={3.5} fill="#10b981" />
              <line x1={110} y1={114} x2={175} y2={114} stroke="#10b981" strokeWidth={2} />
              <circle cx={175} cy={114} r={3.5} fill="#10b981" />
              <text x={183} y={118} fontSize={12} fontWeight={700} fill="#10b981">
                {dividerResult.vout.toFixed(2)}V
              </text>
              <rect x={96} y={132} width={28} height={44} rx={4} fill="none" stroke="currentColor" strokeWidth={2} />
              <text x={132} y={158} fontSize={11} fontFamily="monospace" fill="currentColor">
                R2 = {formatResistance(divR2 * R_UNIT_MULT[divR2Unit])}
              </text>
              <line x1={110} y1={176} x2={110} y2={202} stroke="currentColor" strokeWidth={2} />
              {/* Ground symbol */}
              <line x1={92} y1={202} x2={128} y2={202} stroke="currentColor" strokeWidth={2} />
              <line x1={99} y1={208} x2={121} y2={208} stroke="currentColor" strokeWidth={2} />
              <line x1={105} y1={214} x2={115} y2={214} stroke="currentColor" strokeWidth={2} />
            </svg>
            <p className="mt-2 font-mono text-xs text-zinc-500 dark:text-zinc-400">
              V_out = V_in × R₂ / (R₁ + R₂)
            </p>
          </div>
        </div>
      ) : null}

      {/* TAB 3: RC FILTER CUTOFF */}
      {activeTab === "rc" ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 rounded-2xl border border-zinc-200 bg-zinc-50/60 p-5 lg:col-span-6 dark:border-zinc-800 dark:bg-zinc-950/50">
            <div className="inline-flex rounded-lg border border-zinc-200 bg-white p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
              {(["lowpass", "highpass"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setRcType(mode)}
                  className={cn(
                    "rounded-md px-3 py-1 text-xs font-semibold transition-colors",
                    rcType === mode
                      ? "bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950"
                      : "text-zinc-600 dark:text-zinc-400"
                  )}
                >
                  {mode === "lowpass" ? "Low-Pass RC" : "High-Pass RC"}
                </button>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="rc-r"
                  className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                >
                  Resistance (R)
                </label>
                <div className="mt-1 flex gap-1.5">
                  <input
                    id="rc-r"
                    type="number"
                    step="any"
                    min="0"
                    value={rcR}
                    onChange={(event) => setRcR(Number(event.target.value))}
                    className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm font-semibold text-zinc-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                  <select
                    value={rcRUnit}
                    onChange={(event) =>
                      setRcRUnit(event.target.value as ResistorUnit)
                    }
                    aria-label="RC resistance unit"
                    className="rounded-lg border border-zinc-200 bg-white px-2 font-mono text-xs dark:border-zinc-800 dark:bg-zinc-900"
                  >
                    <option value="ohm">Ω</option>
                    <option value="kohm">kΩ</option>
                    <option value="mohm">MΩ</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="rc-c"
                  className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                >
                  Capacitance (C)
                </label>
                <div className="mt-1 flex gap-1.5">
                  <input
                    id="rc-c"
                    type="number"
                    step="any"
                    min="0"
                    value={rcC}
                    onChange={(event) => setRcC(Number(event.target.value))}
                    className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm font-semibold text-zinc-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                  <select
                    value={rcCUnit}
                    onChange={(event) =>
                      setRcCUnit(event.target.value as CapUnit)
                    }
                    aria-label="RC capacitance unit"
                    className="rounded-lg border border-zinc-200 bg-white px-2 font-mono text-xs dark:border-zinc-800 dark:bg-zinc-900"
                  >
                    <option value="pF">pF</option>
                    <option value="nF">nF</option>
                    <option value="uF">μF</option>
                    <option value="mF">mF</option>
                  </select>
                </div>
              </div>
            </div>

            <div>
              <label
                htmlFor="rc-test-f"
                className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
              >
                Test Signal Frequency (f)
              </label>
              <div className="mt-1 flex gap-1.5">
                <input
                  id="rc-test-f"
                  type="number"
                  step="any"
                  min="0"
                  value={rcTestFreq}
                  onChange={(event) => setRcTestFreq(Number(event.target.value))}
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm font-semibold text-zinc-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                />
                <select
                  value={rcFreqUnit}
                  onChange={(event) =>
                    setRcFreqUnit(event.target.value as FreqUnit)
                  }
                  aria-label="Test frequency unit"
                  className="rounded-lg border border-zinc-200 bg-white px-2 font-mono text-xs dark:border-zinc-800 dark:bg-zinc-900"
                >
                  <option value="Hz">Hz</option>
                  <option value="kHz">kHz</option>
                  <option value="MHz">MHz</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="rounded-xl border border-zinc-900 bg-zinc-900 p-3.5 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950">
                <div className="text-[11px] opacity-75">
                  Cutoff Frequency (f_c)
                </div>
                <div className="mt-1 font-mono text-lg font-bold">
                  {formatFrequency(rcResult.fc)}
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900">
                <div className="text-[11px] text-zinc-500">Time Constant (τ)</div>
                <div className="mt-1 font-mono text-lg font-bold text-zinc-950 dark:text-zinc-50">
                  {formatTimeConstant(rcResult.tau)}
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900">
                <div className="text-[11px] text-zinc-500">Gain at f</div>
                <div className="mt-1 font-mono text-xs font-semibold text-zinc-950 dark:text-zinc-50">
                  {rcResult.gain.toFixed(4)} (
                  {Number.isFinite(rcResult.gainDb)
                    ? `${rcResult.gainDb.toFixed(2)} dB`
                    : "-∞ dB"}
                  )
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900">
                <div className="text-[11px] text-zinc-500">Phase Shift (φ)</div>
                <div className="mt-1 font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  {rcResult.phaseDeg >= 0
                    ? `+${rcResult.phaseDeg.toFixed(2)}°`
                    : `${rcResult.phaseDeg.toFixed(2)}°`}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-col items-center justify-center rounded-2xl border border-zinc-200 bg-white p-6 lg:col-span-6 dark:border-zinc-800 dark:bg-zinc-950/60">
            <svg
              viewBox="0 0 300 200"
              className="h-auto w-full max-w-[300px] text-zinc-900 dark:text-zinc-100"
              role="img"
              aria-label="RC filter circuit schematic"
            >
              <text x={14} y={64} fontSize={12} fontWeight={700} fill="currentColor">
                Vin
              </text>
              <circle cx={46} cy={60} r={3.5} fill="currentColor" />
              <line x1={46} y1={60} x2={84} y2={60} stroke="currentColor" strokeWidth={2} />

              {rcType === "lowpass" ? (
                <>
                  {/* Series Resistor */}
                  <rect x={84} y={48} width={58} height={24} rx={4} fill="none" stroke="currentColor" strokeWidth={2} />
                  <text x={113} y={38} textAnchor="middle" fontSize={11} fontFamily="monospace" fill="currentColor">
                    R = {rcR}{rcRUnit === "ohm" ? "Ω" : rcRUnit === "kohm" ? "kΩ" : "MΩ"}
                  </text>
                  <line x1={142} y1={60} x2={240} y2={60} stroke="currentColor" strokeWidth={2} />
                  {/* Shunt Capacitor */}
                  <circle cx={190} cy={60} r={3.5} fill="#10b981" />
                  <line x1={190} y1={60} x2={190} y2={105} stroke="currentColor" strokeWidth={2} />
                  <line x1={170} y1={105} x2={210} y2={105} stroke="currentColor" strokeWidth={2.5} />
                  <line x1={170} y1={117} x2={210} y2={117} stroke="currentColor" strokeWidth={2.5} />
                  <line x1={190} y1={117} x2={190} y2={162} stroke="currentColor" strokeWidth={2} />
                  <text x={218} y={115} fontSize={11} fontFamily="monospace" fill="currentColor">
                    C = {rcC}{rcCUnit}
                  </text>
                </>
              ) : (
                <>
                  {/* Series Capacitor */}
                  <line x1={84} y1={60} x2={106} y2={60} stroke="currentColor" strokeWidth={2} />
                  <line x1={106} y1={42} x2={106} y2={78} stroke="currentColor" strokeWidth={2.5} />
                  <line x1={118} y1={42} x2={118} y2={78} stroke="currentColor" strokeWidth={2.5} />
                  <line x1={118} y1={60} x2={240} y2={60} stroke="currentColor" strokeWidth={2} />
                  <text x={112} y={32} textAnchor="middle" fontSize={11} fontFamily="monospace" fill="currentColor">
                    C = {rcC}{rcCUnit}
                  </text>
                  {/* Shunt Resistor */}
                  <circle cx={190} cy={60} r={3.5} fill="#10b981" />
                  <line x1={190} y1={60} x2={190} y2={88} stroke="currentColor" strokeWidth={2} />
                  <rect x={178} y={88} width={24} height={50} rx={4} fill="none" stroke="currentColor" strokeWidth={2} />
                  <line x1={190} y1={138} x2={190} y2={162} stroke="currentColor" strokeWidth={2} />
                  <text x={210} y={117} fontSize={11} fontFamily="monospace" fill="currentColor">
                    R = {rcR}{rcRUnit === "ohm" ? "Ω" : rcRUnit === "kohm" ? "kΩ" : "MΩ"}
                  </text>
                </>
              )}

              <circle cx={240} cy={60} r={3.5} fill="#10b981" />
              <text x={250} y={64} fontSize={12} fontWeight={700} fill="#10b981">
                Vout
              </text>
              {/* Ground */}
              <line x1={174} y1={162} x2={206} y2={162} stroke="currentColor" strokeWidth={2} />
              <line x1={180} y1={168} x2={200} y2={168} stroke="currentColor" strokeWidth={2} />
              <line x1={186} y1={174} x2={194} y2={174} stroke="currentColor" strokeWidth={2} />
            </svg>
            <p className="mt-2 font-mono text-xs text-zinc-500 dark:text-zinc-400">
              f_c = 1 / (2πRC) · τ = RC
            </p>
          </div>
        </div>
      ) : null}

      {/* TAB 4: OP-AMP GAIN */}
      {activeTab === "opamp" ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 rounded-2xl border border-zinc-200 bg-zinc-50/60 p-5 lg:col-span-6 dark:border-zinc-800 dark:bg-zinc-950/50">
            <div className="inline-flex rounded-lg border border-zinc-200 bg-white p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
              {(["non-inverting", "inverting"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setOpampMode(mode)}
                  className={cn(
                    "rounded-md px-3 py-1 text-xs font-semibold transition-colors",
                    opampMode === mode
                      ? "bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950"
                      : "text-zinc-600 dark:text-zinc-400"
                  )}
                >
                  {mode === "inverting" ? "Inverting" : "Non-Inverting"}
                </button>
              ))}
            </div>

            <div>
              <label
                htmlFor="opamp-vin"
                className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
              >
                Input Voltage (V_in)
              </label>
              <div className="mt-1 flex items-center gap-2">
                <input
                  id="opamp-vin"
                  type="number"
                  step="any"
                  value={opampVin}
                  onChange={(event) => setOpampVin(Number(event.target.value))}
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm font-semibold text-zinc-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                />
                <span className="font-mono text-xs text-zinc-500">V</span>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="opamp-rin"
                  className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                >
                  Input Resistor (R_in)
                </label>
                <div className="mt-1 flex gap-1.5">
                  <input
                    id="opamp-rin"
                    type="number"
                    step="any"
                    min="0"
                    value={opampRin}
                    onChange={(event) => setOpampRin(Number(event.target.value))}
                    className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm font-semibold text-zinc-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                  <select
                    value={opampRinUnit}
                    onChange={(event) =>
                      setOpampRinUnit(event.target.value as ResistorUnit)
                    }
                    aria-label="Op-amp Rin unit"
                    className="rounded-lg border border-zinc-200 bg-white px-2 font-mono text-xs dark:border-zinc-800 dark:bg-zinc-900"
                  >
                    <option value="ohm">Ω</option>
                    <option value="kohm">kΩ</option>
                    <option value="mohm">MΩ</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="opamp-rf"
                  className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                >
                  Feedback Resistor (R_f)
                </label>
                <div className="mt-1 flex gap-1.5">
                  <input
                    id="opamp-rf"
                    type="number"
                    step="any"
                    min="0"
                    value={opampRf}
                    onChange={(event) => setOpampRf(Number(event.target.value))}
                    className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm font-semibold text-zinc-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                  <select
                    value={opampRfUnit}
                    onChange={(event) =>
                      setOpampRfUnit(event.target.value as ResistorUnit)
                    }
                    aria-label="Op-amp Rf unit"
                    className="rounded-lg border border-zinc-200 bg-white px-2 font-mono text-xs dark:border-zinc-800 dark:bg-zinc-900"
                  >
                    <option value="ohm">Ω</option>
                    <option value="kohm">kΩ</option>
                    <option value="mohm">MΩ</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 pt-1">
              <div className="rounded-xl border border-zinc-900 bg-zinc-900 p-3.5 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950">
                <div className="text-[11px] opacity-75">Gain (A_v)</div>
                <div className="mt-1 font-mono text-lg font-bold">
                  {opampResult.gain.toFixed(2)}×
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900">
                <div className="text-[11px] text-zinc-500">V_out</div>
                <div className="mt-1 font-mono text-lg font-bold text-emerald-700 dark:text-emerald-400">
                  {opampResult.vout.toFixed(3)} V
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900">
                <div className="text-[11px] text-zinc-500">Gain (dB)</div>
                <div className="mt-1 font-mono text-lg font-bold text-zinc-950 dark:text-zinc-50">
                  {Number.isFinite(opampResult.gainDb)
                    ? `${opampResult.gainDb.toFixed(2)}`
                    : "—"}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-col items-center justify-center rounded-2xl border border-zinc-200 bg-white p-6 lg:col-span-6 dark:border-zinc-800 dark:bg-zinc-950/60">
            <svg
              viewBox="0 0 320 210"
              className="h-auto w-full max-w-[320px] text-zinc-900 dark:text-zinc-100"
              role="img"
              aria-label="Op-amp amplifier schematic"
            >
              {/* Feedback path */}
              <line x1={125} y1={95} x2={125} y2={36} stroke="currentColor" strokeWidth={1.8} />
              <line x1={125} y1={36} x2={156} y2={36} stroke="currentColor" strokeWidth={1.8} />
              <rect x={156} y={26} width={52} height={20} rx={3} fill="none" stroke="currentColor" strokeWidth={1.8} />
              <text x={182} y={19} textAnchor="middle" fontSize={11} fontFamily="monospace" fill="currentColor">
                Rf
              </text>
              <line x1={208} y1={36} x2={252} y2={36} stroke="currentColor" strokeWidth={1.8} />
              <line x1={252} y1={36} x2={252} y2={115} stroke="currentColor" strokeWidth={1.8} />

              {/* Input resistor to inverting node */}
              <line x1={32} y1={95} x2={56} y2={95} stroke="currentColor" strokeWidth={1.8} />
              <rect x={56} y={85} width={48} height={20} rx={3} fill="none" stroke="currentColor" strokeWidth={1.8} />
              <text x={80} y={78} textAnchor="middle" fontSize={11} fontFamily="monospace" fill="currentColor">
                Rin
              </text>
              <line x1={104} y1={95} x2={150} y2={95} stroke="currentColor" strokeWidth={1.8} />
              <circle cx={125} cy={95} r={3} fill="currentColor" />

              {/* Op-Amp Triangle */}
              <polygon
                points="150,70 150,160 232,115"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.2}
              />
              <text x={158} y={100} fontSize={14} fontWeight={700} fill="currentColor">
                −
              </text>
              <text x={157} y={140} fontSize={14} fontWeight={700} fill="currentColor">
                +
              </text>

              {/* Non-inverting input */}
              <line x1={108} y1={135} x2={150} y2={135} stroke="currentColor" strokeWidth={1.8} />

              {opampMode === "inverting" ? (
                <>
                  <text x={12} y={99} fontSize={11} fontWeight={700} fill="currentColor">
                    Vin
                  </text>
                  <line x1={108} y1={135} x2={108} y2={172} stroke="currentColor" strokeWidth={1.8} />
                  <line x1={96} y1={172} x2={120} y2={172} stroke="currentColor" strokeWidth={1.8} />
                  <line x1={101} y1={178} x2={115} y2={178} stroke="currentColor" strokeWidth={1.8} />
                </>
              ) : (
                <>
                  <line x1={32} y1={95} x2={32} y2={172} stroke="currentColor" strokeWidth={1.8} />
                  <line x1={20} y1={172} x2={44} y2={172} stroke="currentColor" strokeWidth={1.8} />
                  <line x1={25} y1={178} x2={39} y2={178} stroke="currentColor" strokeWidth={1.8} />
                  <text x={78} y={139} fontSize={11} fontWeight={700} fill="currentColor">
                    Vin
                  </text>
                </>
              )}

              {/* Output */}
              <line x1={232} y1={115} x2={275} y2={115} stroke="#10b981" strokeWidth={2} />
              <circle cx={252} cy={115} r={3} fill="currentColor" />
              <circle cx={275} cy={115} r={3.5} fill="#10b981" />
              <text x={282} y={119} fontSize={12} fontWeight={700} fill="#10b981">
                Vout
              </text>
            </svg>

            <p className="mt-2 font-mono text-xs text-zinc-500 dark:text-zinc-400">
              {opampMode === "inverting"
                ? "A_v = −(R_f / R_in)"
                : "A_v = 1 + (R_f / R_in)"}
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
