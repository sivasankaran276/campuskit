"use client";

import { useEffect, useMemo, useState } from "react";
import { Activity, Check, Link2, Radio, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

type AnalyzerTab = "rlc" | "bode";
type RlcTopology = "series" | "parallel";
type BodeModel = "lp1" | "hp1" | "lp2";

type ResUnit = "ohm" | "kohm" | "mohm";
type IndUnit = "nH" | "uH" | "mH" | "H";
type CapUnit = "pF" | "nF" | "uF" | "mF";
type FreqUnit = "Hz" | "kHz" | "MHz";

const RES_MULT: Record<ResUnit, number> = { ohm: 1, kohm: 1e3, mohm: 1e6 };
const IND_MULT: Record<IndUnit, number> = { nH: 1e-9, uH: 1e-6, mH: 1e-3, H: 1 };
const CAP_MULT: Record<CapUnit, number> = { pF: 1e-12, nF: 1e-9, uF: 1e-6, mF: 1e-3 };
const FREQ_MULT: Record<FreqUnit, number> = { Hz: 1, kHz: 1e3, MHz: 1e6 };

function formatFreq(hz: number): string {
  if (!Number.isFinite(hz) || hz <= 0) return "—";
  if (hz >= 1e6) return `${(hz / 1e6).toFixed(3)} MHz`;
  if (hz >= 1e3) return `${(hz / 1e3).toFixed(3)} kHz`;
  return `${hz.toFixed(2)} Hz`;
}

function formatOhms(ohms: number): string {
  if (!Number.isFinite(ohms) || ohms < 0) return "—";
  if (ohms >= 1e6) return `${(ohms / 1e6).toFixed(3)} MΩ`;
  if (ohms >= 1e3) return `${(ohms / 1e3).toFixed(3)} kΩ`;
  return `${ohms.toFixed(2)} Ω`;
}

function formatOmega(radSec: number): string {
  if (!Number.isFinite(radSec) || radSec <= 0) return "—";
  if (radSec >= 1e6) return `${(radSec / 1e6).toFixed(3)} Mrad/s`;
  if (radSec >= 1e3) return `${(radSec / 1e3).toFixed(3)} krad/s`;
  return `${radSec.toFixed(2)} rad/s`;
}

function evalBodePoint(
  model: BodeModel,
  freqHz: number,
  cornerHz: number,
  zeta: number
): { magDb: number; magLinear: number; phaseDeg: number } {
  const u = Math.max(1e-6, freqHz / Math.max(1e-6, cornerHz));

  if (model === "lp1") {
    const magLinear = 1 / Math.sqrt(1 + u * u);
    const magDb = 20 * Math.log10(magLinear);
    const phaseDeg = (-Math.atan(u) * 180) / Math.PI;
    return { magDb, magLinear, phaseDeg };
  }

  if (model === "hp1") {
    const magLinear = u / Math.sqrt(1 + u * u);
    const magDb = 20 * Math.log10(Math.max(1e-9, magLinear));
    const phaseDeg = 90 - (Math.atan(u) * 180) / Math.PI;
    return { magDb, magLinear, phaseDeg };
  }

  // 2nd-order low-pass: 1 / ((1 - u^2) + j*(2*zeta*u))
  const real = 1 - u * u;
  const imag = 2 * Math.max(0.01, zeta) * u;
  const denom = Math.sqrt(real * real + imag * imag);
  const magLinear = denom > 1e-12 ? 1 / denom : 1e6;
  const magDb = 20 * Math.log10(Math.max(1e-9, magLinear));
  const phaseDeg = (-Math.atan2(imag, real) * 180) / Math.PI;
  return { magDb, magLinear, phaseDeg };
}

type ParsedShareState =
  | {
      tab: "rlc";
      topology: RlcTopology;
      rlcR: number;
      rlcRUnit: ResUnit;
      rlcL: number;
      rlcLUnit: IndUnit;
      rlcC: number;
      rlcCUnit: CapUnit;
      testFreq: number;
      testFreqUnit: FreqUnit;
    }
  | {
      tab: "bode";
      bodeModel: BodeModel;
      cornerVal: number;
      cornerUnit: FreqUnit;
      bodeZeta: number;
      cursorDecade: number;
    };

function isValidKey<T extends Record<string, number>>(
  map: T,
  key: string
): key is Extract<keyof T, string> {
  return Object.prototype.hasOwnProperty.call(map, key);
}

function encodeBodeRlcShareState(state: ParsedShareState): string {
  if (state.tab === "rlc") {
    return [
      "rlc",
      state.topology,
      state.rlcR,
      state.rlcRUnit,
      state.rlcL,
      state.rlcLUnit,
      state.rlcC,
      state.rlcCUnit,
      state.testFreq,
      state.testFreqUnit,
    ].join(",");
  }
  return [
    "bode",
    state.bodeModel,
    state.cornerVal,
    state.cornerUnit,
    state.bodeZeta,
    state.cursorDecade,
  ].join(",");
}

function decodeBodeRlcShareHash(hash: string): ParsedShareState | null {
  try {
    const match = /^#s=(.+)$/.exec(hash.trim());
    if (!match) return null;
    const parts = decodeURIComponent(match[1]).split(",");
    const kind = parts[0];

    if (kind === "rlc" && parts.length === 10) {
      const topology = parts[1];
      const rlcR = Number(parts[2]);
      const rlcRUnit = parts[3];
      const rlcL = Number(parts[4]);
      const rlcLUnit = parts[5];
      const rlcC = Number(parts[6]);
      const rlcCUnit = parts[7];
      const testFreq = Number(parts[8]);
      const testFreqUnit = parts[9];

      if (topology !== "series" && topology !== "parallel") return null;
      if (
        !Number.isFinite(rlcR) ||
        rlcR <= 0 ||
        !Number.isFinite(rlcL) ||
        rlcL <= 0 ||
        !Number.isFinite(rlcC) ||
        rlcC <= 0 ||
        !Number.isFinite(testFreq) ||
        testFreq <= 0
      ) {
        return null;
      }
      if (
        !isValidKey(RES_MULT, rlcRUnit) ||
        !isValidKey(IND_MULT, rlcLUnit) ||
        !isValidKey(CAP_MULT, rlcCUnit) ||
        !isValidKey(FREQ_MULT, testFreqUnit)
      ) {
        return null;
      }

      return {
        tab: "rlc",
        topology,
        rlcR,
        rlcRUnit,
        rlcL,
        rlcLUnit,
        rlcC,
        rlcCUnit,
        testFreq,
        testFreqUnit,
      };
    }

    if (kind === "bode" && parts.length === 6) {
      const bodeModel = parts[1];
      const cornerVal = Number(parts[2]);
      const cornerUnit = parts[3];
      const bodeZeta = Number(parts[4]);
      const cursorDecade = Number(parts[5]);

      if (bodeModel !== "lp1" && bodeModel !== "hp1" && bodeModel !== "lp2") {
        return null;
      }
      if (
        !Number.isFinite(cornerVal) ||
        cornerVal <= 0 ||
        !isValidKey(FREQ_MULT, cornerUnit) ||
        !Number.isFinite(bodeZeta) ||
        !Number.isFinite(cursorDecade)
      ) {
        return null;
      }

      return {
        tab: "bode",
        bodeModel,
        cornerVal,
        cornerUnit,
        bodeZeta: Math.min(2.0, Math.max(0.08, bodeZeta)),
        cursorDecade: Math.min(2, Math.max(-2, cursorDecade)),
      };
    }

    return null;
  } catch {
    return null;
  }
}

export default function BodeRlcResonanceTool() {
  const [activeTab, setActiveTab] = useState<AnalyzerTab>("rlc");
  const [copiedLink, setCopiedLink] = useState(false);

  // --- Tab 1: RLC Resonance ---
  const [topology, setTopology] = useState<RlcTopology>("series");
  const [rlcR, setRlcR] = useState(100);
  const [rlcRUnit, setRlcRUnit] = useState<ResUnit>("ohm");
  const [rlcL, setRlcL] = useState(10);
  const [rlcLUnit, setRlcLUnit] = useState<IndUnit>("mH");
  const [rlcC, setRlcC] = useState(100);
  const [rlcCUnit, setRlcCUnit] = useState<CapUnit>("nF");
  const [testFreq, setTestFreq] = useState(5);
  const [testFreqUnit, setTestFreqUnit] = useState<FreqUnit>("kHz");

  const rlcCalc = useMemo(() => {
    const R = Math.max(1e-6, rlcR * RES_MULT[rlcRUnit]);
    const L = Math.max(1e-12, rlcL * IND_MULT[rlcLUnit]);
    const C = Math.max(1e-15, rlcC * CAP_MULT[rlcCUnit]);

    const omega0 = 1 / Math.sqrt(L * C);
    const f0 = omega0 / (2 * Math.PI);
    const z0 = Math.sqrt(L / C);

    const Q = topology === "series" ? z0 / R : R / z0;
    const zeta = Q > 0 ? 1 / (2 * Q) : Infinity;
    const bw = Q > 0 ? f0 / Q : Infinity;

    const term = Math.sqrt(1 + 1 / (4 * Q * Q));
    const f1 = f0 * (term - 1 / (2 * Q));
    const f2 = f0 * (term + 1 / (2 * Q));

    const dampingLabel =
      zeta < 0.995
        ? "Underdamped"
        : zeta <= 1.005
          ? "Critically Damped"
          : "Overdamped";

    const fTestHz = Math.max(1e-3, testFreq * FREQ_MULT[testFreqUnit]);
    const omega = 2 * Math.PI * fTestHz;

    let zMag = R;
    let zPhaseDeg = 0;

    if (topology === "series") {
      const react = omega * L - 1 / (omega * C);
      zMag = Math.sqrt(R * R + react * react);
      zPhaseDeg = (Math.atan2(react, R) * 180) / Math.PI;
    } else {
      const G = 1 / R;
      const B = omega * C - 1 / (omega * L);
      const yMag = Math.sqrt(G * G + B * B);
      zMag = yMag > 0 ? 1 / yMag : Infinity;
      zPhaseDeg = (-Math.atan2(B, G) * 180) / Math.PI;
    }

    // Generate normalized resonance response curve from 0.2*f0 to 5*f0
    const samples = 120;
    const minLog = Math.log10(f0 * 0.2);
    const maxLog = Math.log10(f0 * 5);
    const curvePts: Array<{ xNorm: number; yNorm: number }> = [];

    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const f = Math.pow(10, minLog + t * (maxLog - minLog));
      const w = 2 * Math.PI * f;
      let resp = 0;
      if (topology === "series") {
        // Current response |I| / |I_max| = R / |Z|
        const x = w * L - 1 / (w * C);
        resp = R / Math.sqrt(R * R + x * x);
      } else {
        // Voltage response |Z| / R
        const G = 1 / R;
        const B = w * C - 1 / (w * L);
        resp = (1 / Math.sqrt(G * G + B * B)) / R;
      }
      curvePts.push({ xNorm: t, yNorm: Math.min(1, Math.max(0, resp)) });
    }

    const freqToNorm = (f: number) =>
      Math.min(1, Math.max(0, (Math.log10(Math.max(1e-6, f)) - minLog) / (maxLog - minLog)));

    return {
      f0,
      omega0,
      Q,
      zeta,
      bw,
      f1,
      f2,
      dampingLabel,
      zMag,
      zPhaseDeg,
      fTestHz,
      curvePts,
      f0Norm: freqToNorm(f0),
      f1Norm: freqToNorm(f1),
      f2Norm: freqToNorm(f2),
      fTestNorm: freqToNorm(fTestHz),
    };
  }, [topology, rlcR, rlcRUnit, rlcL, rlcLUnit, rlcC, rlcCUnit, testFreq, testFreqUnit]);

  const handleSetTestToF0 = () => {
    const f0 = rlcCalc.f0;
    if (f0 >= 1e6) {
      setTestFreq(Number((f0 / 1e6).toFixed(3)));
      setTestFreqUnit("MHz");
    } else if (f0 >= 1e3) {
      setTestFreq(Number((f0 / 1e3).toFixed(3)));
      setTestFreqUnit("kHz");
    } else {
      setTestFreq(Number(f0.toFixed(2)));
      setTestFreqUnit("Hz");
    }
  };

  // --- Tab 2: Interactive SVG Bode Plotter ---
  const [bodeModel, setBodeModel] = useState<BodeModel>("lp2");
  const [cornerVal, setCornerVal] = useState(1);
  const [cornerUnit, setCornerUnit] = useState<FreqUnit>("kHz");
  const [bodeZeta, setBodeZeta] = useState(0.35);
  // Cursor position as log10(f / f_c) in [-2, +2]
  const [cursorDecade, setCursorDecade] = useState(0);

  const cornerHz = Math.max(1e-3, cornerVal * FREQ_MULT[cornerUnit]);

  const bodeData = useMemo(() => {
    const minDec = -2;
    const maxDec = 2;
    const steps = 160;
    const points: Array<{
      dec: number;
      freq: number;
      magDb: number;
      phaseDeg: number;
    }> = [];

    for (let i = 0; i <= steps; i++) {
      const dec = minDec + (i / steps) * (maxDec - minDec);
      const freq = cornerHz * Math.pow(10, dec);
      const pt = evalBodePoint(bodeModel, freq, cornerHz, bodeZeta);
      points.push({ dec, freq, magDb: pt.magDb, phaseDeg: pt.phaseDeg });
    }

    const cursorFreq = cornerHz * Math.pow(10, cursorDecade);
    const cursorEval = evalBodePoint(bodeModel, cursorFreq, cornerHz, bodeZeta);

    return { points, cursorFreq, cursorEval, minDec, maxDec };
  }, [bodeModel, cornerHz, bodeZeta, cursorDecade]);

  // SVG plot geometry
  const plotW = 600;
  const padL = 52;
  const padR = 20;
  const padT = 16;
  const padB = 28;
  const innerW = plotW - padL - padR;

  const magH = 190;
  const magInnerH = magH - padT - padB;
  const magMaxDb = bodeModel === "lp2" ? 20 : 10;
  const magMinDb = bodeModel === "lp2" ? -60 : -50;

  const phaseH = 170;
  const phaseInnerH = phaseH - padT - padB;
  const phaseMax = bodeModel === "hp1" ? 90 : 0;
  const phaseMin = bodeModel === "lp2" ? -180 : bodeModel === "lp1" ? -90 : 0;

  const decToX = (dec: number) =>
    padL + ((dec - bodeData.minDec) / (bodeData.maxDec - bodeData.minDec)) * innerW;

  const dbToY = (db: number) => {
    const clamped = Math.min(magMaxDb, Math.max(magMinDb, db));
    return padT + ((magMaxDb - clamped) / (magMaxDb - magMinDb)) * magInnerH;
  };

  const phaseToY = (deg: number) => {
    const clamped = Math.min(phaseMax, Math.max(phaseMin, deg));
    return padT + ((phaseMax - clamped) / (phaseMax - phaseMin)) * phaseInnerH;
  };

  const magPath = bodeData.points
    .map((p, idx) => `${idx === 0 ? "M" : "L"} ${decToX(p.dec).toFixed(1)} ${dbToY(p.magDb).toFixed(1)}`)
    .join(" ");

  const phasePath = bodeData.points
    .map((p, idx) => `${idx === 0 ? "M" : "L"} ${decToX(p.dec).toFixed(1)} ${phaseToY(p.phaseDeg).toFixed(1)}`)
    .join(" ");

  const handleSvgPointerMove = (event: React.MouseEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((event.clientX - rect.left) / rect.width) * plotW;
    const norm = Math.min(1, Math.max(0, (svgX - padL) / innerW));
    const dec = bodeData.minDec + norm * (bodeData.maxDec - bodeData.minDec);
    setCursorDecade(Number(dec.toFixed(3)));
  };

  const cursorX = decToX(cursorDecade);
  const cornerX = decToX(0);

  useEffect(() => {
    const hydrateFromHash = () => {
      const parsed = decodeBodeRlcShareHash(window.location.hash);
      if (!parsed) return;
      setActiveTab(parsed.tab);
      if (parsed.tab === "rlc") {
        setTopology(parsed.topology);
        setRlcR(parsed.rlcR);
        setRlcRUnit(parsed.rlcRUnit);
        setRlcL(parsed.rlcL);
        setRlcLUnit(parsed.rlcLUnit);
        setRlcC(parsed.rlcC);
        setRlcCUnit(parsed.rlcCUnit);
        setTestFreq(parsed.testFreq);
        setTestFreqUnit(parsed.testFreqUnit);
      } else {
        setBodeModel(parsed.bodeModel);
        setCornerVal(parsed.cornerVal);
        setCornerUnit(parsed.cornerUnit);
        setBodeZeta(parsed.bodeZeta);
        setCursorDecade(parsed.cursorDecade);
      }
    };

    const timer = window.setTimeout(hydrateFromHash, 0);
    window.addEventListener("hashchange", hydrateFromHash);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("hashchange", hydrateFromHash);
    };
  }, []);

  const handleTryExample = () => {
    // Underdamped 2nd-order RLC circuit: R = 100 Ω, L = 10 mH, C = 1 µF -> f0 ≈ 1.592 kHz, ζ = 0.5
    setTopology("series");
    setRlcR(100);
    setRlcRUnit("ohm");
    setRlcL(10);
    setRlcLUnit("mH");
    setRlcC(1);
    setRlcCUnit("uF");
    setTestFreq(1.592);
    setTestFreqUnit("kHz");

    setBodeModel("lp2");
    setCornerVal(1.592);
    setCornerUnit("kHz");
    setBodeZeta(0.5);
    setCursorDecade(0);
  };

  const handleCopyShareLink = async () => {
    try {
      const encoded =
        activeTab === "rlc"
          ? encodeBodeRlcShareState({
              tab: "rlc",
              topology,
              rlcR,
              rlcRUnit,
              rlcL,
              rlcLUnit,
              rlcC,
              rlcCUnit,
              testFreq,
              testFreqUnit,
            })
          : encodeBodeRlcShareState({
              tab: "bode",
              bodeModel,
              cornerVal,
              cornerUnit,
              bodeZeta,
              cursorDecade,
            });
      const hash = `#s=${encoded}`;
      const shareUrl = `${window.location.origin}${window.location.pathname}${window.location.search}${hash}`;
      try {
        window.history.replaceState(null, "", hash);
      } catch {
        // Ignore history restrictions
      }
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Ignore clipboard errors in restricted contexts
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="RLC and Bode visualizer tabs"
          className="no-scrollbar flex max-w-full flex-nowrap items-center gap-1.5 overflow-x-auto whitespace-nowrap rounded-xl border border-zinc-200 bg-zinc-100/80 p-1 dark:border-zinc-800 dark:bg-zinc-900"
        >
          {(
            [
              { id: "rlc", label: "RLC Resonance Analyzer", icon: Radio },
              { id: "bode", label: "Interactive SVG Bode Plotter", icon: Activity },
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

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleTryExample}
            title="Load underdamped 2nd-order RLC example (R = 100 Ω, L = 10 mH, C = 1 µF)"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-50"
          >
            <Sparkles className="h-3.5 w-3.5 text-amber-500" />
            Try Example
          </button>

          <button
            type="button"
            onClick={handleCopyShareLink}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors",
              copiedLink
                ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-50"
            )}
          >
            {copiedLink ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Link copied!
              </>
            ) : (
              <>
                <Link2 className="h-3.5 w-3.5" />
                Copy Share Link
              </>
            )}
          </button>
        </div>
      </div>

      {/* TAB 1: RLC RESONANCE ANALYZER */}
      {activeTab === "rlc" ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 rounded-2xl border border-zinc-200 bg-zinc-50/60 p-4 sm:p-5 lg:col-span-4 dark:border-zinc-800 dark:bg-zinc-950/50">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-lg border border-zinc-200 bg-white p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
                {(["series", "parallel"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTopology(t)}
                    className={cn(
                      "rounded-md px-3 py-1.5 text-xs font-semibold capitalize whitespace-nowrap transition-colors",
                      topology === t
                        ? "bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950"
                        : "text-zinc-600 dark:text-zinc-400"
                    )}
                  >
                    {t} RLC
                  </button>
                ))}
              </div>

              <span
                className={cn(
                  "rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums",
                  rlcCalc.dampingLabel === "Underdamped"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300"
                    : rlcCalc.dampingLabel === "Critically Damped"
                      ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300"
                      : "border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-900/60 dark:bg-violet-950/50 dark:text-violet-300"
                )}
              >
                {rlcCalc.dampingLabel} (ζ = {rlcCalc.zeta.toFixed(3)})
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-1">
              <div>
                <label htmlFor="rlc-r" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Resistance (R)
                </label>
                <div className="mt-1 flex gap-1.5">
                  <input
                    id="rlc-r"
                    type="number"
                    step="any"
                    min="0.001"
                    value={rlcR}
                    onChange={(e) => setRlcR(Number(e.target.value))}
                    className="min-h-[42px] w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-base font-semibold tabular-nums sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-900"
                  />
                  <select
                    value={rlcRUnit}
                    onChange={(e) => setRlcRUnit(e.target.value as ResUnit)}
                    aria-label="R unit"
                    className="min-h-[42px] shrink-0 rounded-lg border border-zinc-200 bg-white px-2.5 font-mono text-base sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-900"
                  >
                    <option value="ohm">Ω</option>
                    <option value="kohm">kΩ</option>
                    <option value="mohm">MΩ</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="rlc-l" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Inductance (L)
                </label>
                <div className="mt-1 flex gap-1.5">
                  <input
                    id="rlc-l"
                    type="number"
                    step="any"
                    min="0.001"
                    value={rlcL}
                    onChange={(e) => setRlcL(Number(e.target.value))}
                    className="min-h-[42px] w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-base font-semibold tabular-nums sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-900"
                  />
                  <select
                    value={rlcLUnit}
                    onChange={(e) => setRlcLUnit(e.target.value as IndUnit)}
                    aria-label="L unit"
                    className="min-h-[42px] shrink-0 rounded-lg border border-zinc-200 bg-white px-2.5 font-mono text-base sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-900"
                  >
                    <option value="nH">nH</option>
                    <option value="uH">µH</option>
                    <option value="mH">mH</option>
                    <option value="H">H</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="rlc-c" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Capacitance (C)
                </label>
                <div className="mt-1 flex gap-1.5">
                  <input
                    id="rlc-c"
                    type="number"
                    step="any"
                    min="0.001"
                    value={rlcC}
                    onChange={(e) => setRlcC(Number(e.target.value))}
                    className="min-h-[42px] w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-base font-semibold tabular-nums sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-900"
                  />
                  <select
                    value={rlcCUnit}
                    onChange={(e) => setRlcCUnit(e.target.value as CapUnit)}
                    aria-label="C unit"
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

            <div className="space-y-1.5 border-t border-zinc-200/80 pt-3 dark:border-zinc-800">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <label htmlFor="rlc-ftest" className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Test Frequency Z(f)
                </label>
                <button
                  type="button"
                  onClick={handleSetTestToF0}
                  className="rounded-md border border-zinc-200 bg-white px-2 py-1 font-mono text-[10px] font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
                >
                  Snap to f₀
                </button>
              </div>
              <div className="flex gap-1.5">
                <input
                  id="rlc-ftest"
                  type="number"
                  step="any"
                  min="0.001"
                  value={testFreq}
                  onChange={(e) => setTestFreq(Number(e.target.value))}
                  className="min-h-[42px] w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-base font-semibold tabular-nums sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-900"
                />
                <select
                  value={testFreqUnit}
                  onChange={(e) => setTestFreqUnit(e.target.value as FreqUnit)}
                  aria-label="Test frequency unit"
                  className="min-h-[42px] shrink-0 rounded-lg border border-zinc-200 bg-white px-2.5 font-mono text-base sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-900"
                >
                  <option value="Hz">Hz</option>
                  <option value="kHz">kHz</option>
                  <option value="MHz">MHz</option>
                </select>
              </div>
            </div>
          </div>

          <div className="flex flex-col justify-between gap-4 rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 lg:col-span-8 dark:border-zinc-800 dark:bg-zinc-950/60">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-xl border border-zinc-900 bg-zinc-900 p-3 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950">
                <div className="text-[11px] opacity-75">Resonant Freq (f₀)</div>
                <div className="mt-1 font-mono text-base font-bold tabular-nums sm:text-lg">
                  {formatFreq(rlcCalc.f0)}
                </div>
                <div className="truncate font-mono text-[10px] opacity-70 tabular-nums">
                  ω₀ = {formatOmega(rlcCalc.omega0)}
                </div>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-900">
                <div className="text-[11px] text-zinc-500">Quality (Q) &amp; BW</div>
                <div className="mt-1 font-mono text-base font-bold text-emerald-700 tabular-nums sm:text-lg dark:text-emerald-400">
                  Q = {rlcCalc.Q.toFixed(3)}
                </div>
                <div className="truncate font-mono text-[10px] text-zinc-500 tabular-nums">
                  BW = {formatFreq(rlcCalc.bw)}
                </div>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-900">
                <div className="text-[11px] text-zinc-500">−3 dB (f₁ / f₂)</div>
                <div className="mt-1 font-mono text-xs font-semibold tabular-nums">
                  {formatFreq(rlcCalc.f1)}
                </div>
                <div className="font-mono text-xs font-semibold text-zinc-500 tabular-nums">
                  {formatFreq(rlcCalc.f2)}
                </div>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-900">
                <div className="truncate text-[11px] text-zinc-500">
                  Z at {formatFreq(rlcCalc.fTestHz)}
                </div>
                <div className="mt-1 font-mono text-sm font-bold tabular-nums">
                  |Z| = {formatOhms(rlcCalc.zMag)}
                </div>
                <div className="font-mono text-[11px] text-blue-600 tabular-nums dark:text-blue-400">
                  ∠Z = {rlcCalc.zPhaseDeg >= 0 ? "+" : ""}
                  {rlcCalc.zPhaseDeg.toFixed(2)}°
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                  Normalized Resonance Curve ({topology === "series" ? "|I| / I_max" : "|Z| / R"})
                </span>
                <span className="font-mono text-[11px] text-zinc-500 tabular-nums">0.2·f₀ → 5·f₀</span>
              </div>

            {(() => {
              const w = 440;
              const h = 230;
              const pl = 38;
              const pr = 18;
              const pt = 20;
              const pb = 30;
              const iw = w - pl - pr;
              const ih = h - pt - pb;
              const xOf = (n: number) => pl + n * iw;
              const yOf = (v: number) => pt + (1 - v) * ih;
              const pathD = rlcCalc.curvePts
                .map((p, idx) => `${idx === 0 ? "M" : "L"} ${xOf(p.xNorm).toFixed(1)} ${yOf(p.yNorm).toFixed(1)}`)
                .join(" ");
              const y3db = yOf(Math.SQRT1_2);

              return (
                <svg
                  viewBox={`0 0 ${w} ${h}`}
                  className="my-3 h-auto w-full text-zinc-900 dark:text-zinc-100"
                  role="img"
                  aria-label="RLC resonance selectivity curve"
                >
                  {/* Grid & -3dB line */}
                  <line x1={pl} y1={pt} x2={pl} y2={h - pb} stroke="currentColor" strokeOpacity={0.25} />
                  <line x1={pl} y1={h - pb} x2={w - pr} y2={h - pb} stroke="currentColor" strokeOpacity={0.25} />
                  <line x1={pl} y1={y3db} x2={w - pr} y2={y3db} stroke="#f59e0b" strokeDasharray="4 4" strokeWidth={1.2} />
                  <text x={pl - 5} y={y3db + 3} textAnchor="end" fontSize={9} fontFamily="monospace" fill="#f59e0b">
                    0.707
                  </text>
                  <text x={pl - 5} y={pt + 4} textAnchor="end" fontSize={9} fontFamily="monospace" fill="currentColor" fillOpacity={0.6}>
                    1.0
                  </text>

                  {/* f1..f2 bandwidth shading */}
                  <rect
                    x={xOf(rlcCalc.f1Norm)}
                    y={pt}
                    width={Math.max(1, xOf(rlcCalc.f2Norm) - xOf(rlcCalc.f1Norm))}
                    height={ih}
                    fill="#10b981"
                    fillOpacity={0.12}
                  />

                  {/* f0 vertical line */}
                  <line
                    x1={xOf(rlcCalc.f0Norm)}
                    y1={pt}
                    x2={xOf(rlcCalc.f0Norm)}
                    y2={h - pb}
                    stroke="#10b981"
                    strokeDasharray="3 3"
                    strokeWidth={1.4}
                  />
                  <text
                    x={xOf(rlcCalc.f0Norm)}
                    y={h - pb + 14}
                    textAnchor="middle"
                    fontSize={10}
                    fontFamily="monospace"
                    fill="#10b981"
                    fontWeight={700}
                  >
                    f₀
                  </text>

                  {/* Response curve */}
                  <path d={pathD} fill="none" stroke="#10b981" strokeWidth={2.5} />

                  {/* Test frequency marker */}
                  <line
                    x1={xOf(rlcCalc.fTestNorm)}
                    y1={pt}
                    x2={xOf(rlcCalc.fTestNorm)}
                    y2={h - pb}
                    stroke="#3b82f6"
                    strokeWidth={1.6}
                  />
                  <text
                    x={xOf(rlcCalc.fTestNorm)}
                    y={pt - 5}
                    textAnchor="middle"
                    fontSize={9}
                    fontFamily="monospace"
                    fill="#3b82f6"
                    fontWeight={700}
                  >
                    f_test
                  </text>
                </svg>
              );
            })()}

            <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 px-3.5 py-2.5 font-mono text-[11px] text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400">
              f₀ = 1 / (2π√(LC)) &nbsp;·&nbsp;{" "}
              {topology === "series"
                ? "Q = (1/R)√(L/C)"
                : "Q = R√(C/L)"}{" "}
              &nbsp;·&nbsp; BW = f₀ / Q
            </div>
            </div>
          </div>
        </div>
      ) : (
        /* TAB 2: INTERACTIVE SVG BODE PLOTTER */
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 rounded-2xl border border-zinc-200 bg-zinc-50/60 p-4 sm:p-5 lg:col-span-4 dark:border-zinc-800 dark:bg-zinc-950/50">
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Transfer Function Model
              </span>
              <div className="grid grid-cols-3 gap-1.5 lg:grid-cols-1">
                {(
                  [
                    { id: "lp1", label: "1st-Order LP" },
                    { id: "hp1", label: "1st-Order HP" },
                    { id: "lp2", label: "2nd-Order LP" },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setBodeModel(m.id)}
                    className={cn(
                      "min-h-[38px] rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors",
                      bodeModel === m.id
                        ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                        : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
                    )}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="bode-fc" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                {bodeModel === "lp2" ? "Natural Frequency (f_n)" : "Corner Frequency (f_c)"}
              </label>
              <div className="flex gap-1.5">
                <input
                  id="bode-fc"
                  type="number"
                  step="any"
                  min="0.01"
                  value={cornerVal}
                  onChange={(e) => setCornerVal(Number(e.target.value))}
                  className="min-h-[42px] w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-base font-semibold tabular-nums sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-900"
                />
                <select
                  value={cornerUnit}
                  onChange={(e) => setCornerUnit(e.target.value as FreqUnit)}
                  aria-label="Corner frequency unit"
                  className="min-h-[42px] shrink-0 rounded-lg border border-zinc-200 bg-white px-2.5 font-mono text-base sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-900"
                >
                  <option value="Hz">Hz</option>
                  <option value="kHz">kHz</option>
                  <option value="MHz">MHz</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <label
                  htmlFor="bode-zeta"
                  className={cn(
                    "font-medium",
                    bodeModel === "lp2"
                      ? "text-zinc-600 dark:text-zinc-400"
                      : "text-zinc-400 dark:text-zinc-600"
                  )}
                >
                  Damping (ζ)
                </label>
                <span className="font-mono font-semibold text-zinc-900 tabular-nums dark:text-zinc-100">
                  {bodeModel === "lp2" ? bodeZeta.toFixed(2) : "N/A"}
                </span>
              </div>
              <input
                id="bode-zeta"
                type="range"
                min={0.08}
                max={2.0}
                step={0.02}
                disabled={bodeModel !== "lp2"}
                value={bodeZeta}
                onChange={(e) => setBodeZeta(Number(e.target.value))}
                className="w-full accent-zinc-950 disabled:opacity-40 dark:accent-zinc-100"
              />
              <div className="flex justify-between font-mono text-[10px] text-zinc-400 tabular-nums">
                <span>Peaky (0.1)</span>
                <span>0.707</span>
                <span>Over (2.0)</span>
              </div>
            </div>

            <div className="space-y-1.5 border-t border-zinc-200/80 pt-3 dark:border-zinc-800">
              <div className="flex justify-between font-mono text-[11px] text-zinc-500 tabular-nums">
                <span>0.01×f_c</span>
                <span>Cursor</span>
                <span>100×f_c</span>
              </div>
              <input
                type="range"
                min={-2}
                max={2}
                step={0.01}
                value={cursorDecade}
                onChange={(e) => setCursorDecade(Number(e.target.value))}
                aria-label="Bode frequency cursor slider"
                className="w-full accent-zinc-950 dark:accent-zinc-100"
              />
            </div>
          </div>

          <div className="space-y-4 lg:col-span-8">
            {/* Cursor Readout Bar */}
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-zinc-200 bg-white p-3.5 sm:grid-cols-4 dark:border-zinc-800 dark:bg-zinc-900/50">
              <div>
                <span className="text-[10px] font-semibold tracking-wider text-zinc-400 uppercase">
                  Cursor Frequency
                </span>
                <p className="mt-0.5 font-mono text-sm font-bold text-zinc-950 tabular-nums dark:text-zinc-50">
                  {formatFreq(bodeData.cursorFreq)}
                </p>
              </div>
              <div>
                <span className="text-[10px] font-semibold tracking-wider text-zinc-400 uppercase">
                  Magnitude (dB)
                </span>
                <p className="mt-0.5 font-mono text-sm font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                  {bodeData.cursorEval.magDb.toFixed(2)} dB
                </p>
              </div>
              <div>
                <span className="text-[10px] font-semibold tracking-wider text-zinc-400 uppercase">
                  Linear Gain |H|
                </span>
                <p className="mt-0.5 font-mono text-sm font-bold text-zinc-900 tabular-nums dark:text-zinc-100">
                  {bodeData.cursorEval.magLinear.toFixed(4)}
                </p>
              </div>
              <div>
                <span className="text-[10px] font-semibold tracking-wider text-zinc-400 uppercase">
                  Phase Angle
                </span>
                <p className="mt-0.5 font-mono text-sm font-bold text-blue-600 tabular-nums dark:text-blue-400">
                  {bodeData.cursorEval.phaseDeg >= 0 ? "+" : ""}
                  {bodeData.cursorEval.phaseDeg.toFixed(1)}°
                </p>
              </div>
            </div>

            {/* Dual SVG Bode Plots */}
            <div className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950/60">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
                <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                  Magnitude Plot (dB vs. Log Frequency)
                </span>
                <span className="text-[11px]">Hover plot or drag cursor slider</span>
              </div>

            <svg
              viewBox={`0 0 ${plotW} ${magH}`}
              onMouseMove={handleSvgPointerMove}
              className="h-auto w-full cursor-crosshair text-zinc-900 dark:text-zinc-100"
              role="img"
              aria-label="Bode magnitude plot in decibels"
            >
              {/* Horizontal dB gridlines */}
              {Array.from(
                { length: Math.floor((magMaxDb - magMinDb) / 10) + 1 },
                (_, i) => magMinDb + i * 10
              ).map((db) => (
                <g key={db}>
                  <line
                    x1={padL}
                    y1={dbToY(db)}
                    x2={plotW - padR}
                    y2={dbToY(db)}
                    stroke="currentColor"
                    strokeOpacity={db === 0 ? 0.35 : 0.1}
                  />
                  <text
                    x={padL - 8}
                    y={dbToY(db) + 3}
                    textAnchor="end"
                    fontSize={9}
                    fontFamily="monospace"
                    fill="currentColor"
                    fillOpacity={0.65}
                  >
                    {db}dB
                  </text>
                </g>
              ))}

              {/* -3 dB reference line */}
              <line
                x1={padL}
                y1={dbToY(-3)}
                x2={plotW - padR}
                y2={dbToY(-3)}
                stroke="#f59e0b"
                strokeDasharray="4 4"
                strokeWidth={1.1}
              />

              {/* Decade vertical gridlines */}
              {[-2, -1, 0, 1, 2].map((dec) => {
                const x = decToX(dec);
                const f = cornerHz * Math.pow(10, dec);
                return (
                  <g key={dec}>
                    <line
                      x1={x}
                      y1={padT}
                      x2={x}
                      y2={magH - padB}
                      stroke={dec === 0 ? "#f59e0b" : "currentColor"}
                      strokeOpacity={dec === 0 ? 0.65 : 0.12}
                      strokeDasharray={dec === 0 ? "4 3" : undefined}
                    />
                    <text
                      x={x}
                      y={magH - 8}
                      textAnchor="middle"
                      fontSize={9}
                      fontFamily="monospace"
                      fill={dec === 0 ? "#f59e0b" : "currentColor"}
                      fillOpacity={dec === 0 ? 1 : 0.65}
                      fontWeight={dec === 0 ? 700 : 400}
                    >
                      {formatFreq(f)}
                    </text>
                  </g>
                );
              })}

              {/* Magnitude Curve */}
              <path d={magPath} fill="none" stroke="#10b981" strokeWidth={2.5} />

              {/* Corner dot */}
              <circle
                cx={cornerX}
                cy={dbToY(evalBodePoint(bodeModel, cornerHz, cornerHz, bodeZeta).magDb)}
                r={3.5}
                fill="#f59e0b"
              />

              {/* Active cursor */}
              <line x1={cursorX} y1={padT} x2={cursorX} y2={magH - padB} stroke="#3b82f6" strokeWidth={1.2} />
              <circle cx={cursorX} cy={dbToY(bodeData.cursorEval.magDb)} r={4.5} fill="#3b82f6" />
            </svg>

            <div className="pt-1 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              Phase Plot (Degrees vs. Log Frequency)
            </div>

            <svg
              viewBox={`0 0 ${plotW} ${phaseH}`}
              onMouseMove={handleSvgPointerMove}
              className="h-auto w-full cursor-crosshair text-zinc-900 dark:text-zinc-100"
              role="img"
              aria-label="Bode phase plot in degrees"
            >
              {(bodeModel === "lp2"
                ? [0, -45, -90, -135, -180]
                : bodeModel === "lp1"
                  ? [0, -45, -90]
                  : [90, 45, 0]
              ).map((deg) => (
                <g key={deg}>
                  <line
                    x1={padL}
                    y1={phaseToY(deg)}
                    x2={plotW - padR}
                    y2={phaseToY(deg)}
                    stroke="currentColor"
                    strokeOpacity={0.14}
                  />
                  <text
                    x={padL - 8}
                    y={phaseToY(deg) + 3}
                    textAnchor="end"
                    fontSize={9}
                    fontFamily="monospace"
                    fill="currentColor"
                    fillOpacity={0.65}
                  >
                    {deg}°
                  </text>
                </g>
              ))}

              {[-2, -1, 0, 1, 2].map((dec) => {
                const x = decToX(dec);
                const f = cornerHz * Math.pow(10, dec);
                return (
                  <g key={dec}>
                    <line
                      x1={x}
                      y1={padT}
                      x2={x}
                      y2={phaseH - padB}
                      stroke={dec === 0 ? "#f59e0b" : "currentColor"}
                      strokeOpacity={dec === 0 ? 0.65 : 0.12}
                      strokeDasharray={dec === 0 ? "4 3" : undefined}
                    />
                    <text
                      x={x}
                      y={phaseH - 8}
                      textAnchor="middle"
                      fontSize={9}
                      fontFamily="monospace"
                      fill={dec === 0 ? "#f59e0b" : "currentColor"}
                      fillOpacity={dec === 0 ? 1 : 0.65}
                    >
                      {formatFreq(f)}
                    </text>
                  </g>
                );
              })}

              <path d={phasePath} fill="none" stroke="#3b82f6" strokeWidth={2.5} />

              <circle
                cx={cornerX}
                cy={phaseToY(evalBodePoint(bodeModel, cornerHz, cornerHz, bodeZeta).phaseDeg)}
                r={3.5}
                fill="#f59e0b"
              />

              <line x1={cursorX} y1={padT} x2={cursorX} y2={phaseH - padB} stroke="#10b981" strokeWidth={1.2} />
              <circle cx={cursorX} cy={phaseToY(bodeData.cursorEval.phaseDeg)} r={4.5} fill="#10b981" />
            </svg>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
