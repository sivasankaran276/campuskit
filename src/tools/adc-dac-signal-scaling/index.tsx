"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  SlidersHorizontal,
} from "lucide-react";
import { cn } from "@/lib/utils";

type ScalerTab = "adc" | "loop" | "pwm";
type AdcBits = 8 | 10 | 12 | 14 | 16;
type LoopStandard = "4-20mA" | "0-10V";
type ResUnit = "ohm" | "kohm" | "mohm";
type CapUnit = "pF" | "nF" | "uF";

const RES_MULT: Record<ResUnit, number> = { ohm: 1, kohm: 1e3, mohm: 1e6 };
const CAP_MULT: Record<CapUnit, number> = { pF: 1e-12, nF: 1e-9, uF: 1e-6 };

function formatVoltageSmall(volts: number): string {
  if (!Number.isFinite(volts)) return "—";
  const abs = Math.abs(volts);
  if (abs === 0) return "0 mV";
  if (abs < 1e-3) return `${(volts * 1e6).toFixed(2)} µV`;
  if (abs < 1) return `${(volts * 1e3).toFixed(3)} mV`;
  return `${volts.toFixed(4)} V`;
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

function groupBinary(bin: string): string {
  const padded = bin.padStart(Math.ceil(bin.length / 4) * 4, "0");
  return padded.replace(/(.{4})(?=.)/g, "$1 ");
}

export default function AdcDacSignalScalingTool() {
  const [activeTab, setActiveTab] = useState<ScalerTab>("adc");

  // --- Tab 1: ADC / DAC Quantizer ---
  const [bits, setBits] = useState<AdcBits>(12);
  const [vref, setVref] = useState<number>(3.3);
  const [analogV, setAnalogV] = useState<number>(1.65);

  const adcStats = useMemo(() => {
    const levels = Math.pow(2, bits);
    const maxCode = levels - 1;
    const safeVref = Math.max(0.001, vref);
    const lsb = safeVref / levels;
    const maxQuantError = 0.5 * lsb;
    const clampedV = Math.min(safeVref, Math.max(0, analogV));
    const code = Math.round((clampedV / safeVref) * maxCode);
    const reconstructedV = (code / maxCode) * safeVref;
    const percentFs = (code / maxCode) * 100;
    const hexWidth = Math.ceil(bits / 4);
    const hex = `0x${code.toString(16).toUpperCase().padStart(hexWidth, "0")}`;
    const binary = groupBinary(code.toString(2).padStart(bits, "0"));
    return {
      levels,
      maxCode,
      lsb,
      maxQuantError,
      code,
      reconstructedV,
      percentFs,
      hex,
      binary,
    };
  }, [bits, vref, analogV]);

  const handleCodeChange = (nextCode: number) => {
    const clamped = Math.min(adcStats.maxCode, Math.max(0, Math.round(nextCode)));
    const nextV = (clamped / adcStats.maxCode) * Math.max(0.001, vref);
    setAnalogV(Number(nextV.toFixed(6)));
  };

  // --- Tab 2: 4-20 mA / 0-10 V Loop Scaler ---
  const [loopStd, setLoopStd] = useState<LoopStandard>("4-20mA");
  const [engMin, setEngMin] = useState<number>(0);
  const [engMax, setEngMax] = useState<number>(100);
  const [engUnit, setEngUnit] = useState<string>("°C");
  const [spanPct, setSpanPct] = useState<number>(50);
  const [shuntOhms, setShuntOhms] = useState<number>(250);
  const [loopSupplyV, setLoopSupplyV] = useState<number>(24);
  const [txMinV, setTxMinV] = useState<number>(12);

  const loopCalc = useMemo(() => {
    const frac = spanPct / 100;
    const engValue = engMin + frac * (engMax - engMin);
    const currentMa = 4 + frac * 16;
    const signalV010 = frac * 10;
    const shuntV = (currentMa / 1000) * Math.max(0, shuntOhms);
    const maxLoadOhms = Math.max(0, ((loopSupplyV - txMinV) / 0.02));
    const loadOk = shuntOhms <= maxLoadOhms;
    return {
      engValue,
      currentMa,
      signalV010,
      shuntV,
      maxLoadOhms,
      loadOk,
      shuntMinV: 0.004 * shuntOhms,
      shuntMaxV: 0.02 * shuntOhms,
    };
  }, [spanPct, engMin, engMax, shuntOhms, loopSupplyV, txMinV]);

  const setFromEngValue = (val: number) => {
    const range = engMax - engMin;
    if (Math.abs(range) < 1e-12) return;
    setSpanPct(((val - engMin) / range) * 100);
  };

  const setFromCurrentMa = (ma: number) => {
    setSpanPct(((ma - 4) / 16) * 100);
  };

  const setFromSignalV010 = (v: number) => {
    setSpanPct((v / 10) * 100);
  };

  const setFromShuntV = (v: number) => {
    if (shuntOhms <= 0) return;
    const ma = (v / shuntOhms) * 1000;
    setFromCurrentMa(ma);
  };

  // --- Tab 3: MCU PWM & RC Smoothing ---
  const [clkMhz, setClkMhz] = useState<number>(72);
  const [psc, setPsc] = useState<number>(71);
  const [arr, setArr] = useState<number>(999);
  const [ccr, setCcr] = useState<number>(500);
  const [pwmVhigh, setPwmVhigh] = useState<number>(3.3);
  const [useRcFilter, setUseRcFilter] = useState<boolean>(true);
  const [rcR, setRcR] = useState<number>(10);
  const [rcRUnit, setRcRUnit] = useState<ResUnit>("kohm");
  const [rcC, setRcC] = useState<number>(100);
  const [rcCUnit, setRcCUnit] = useState<CapUnit>("nF");

  const pwmCalc = useMemo(() => {
    const safePsc = Math.max(0, Math.floor(psc));
    const safeArr = Math.max(1, Math.floor(arr));
    const safeCcr = Math.min(safeArr + 1, Math.max(0, Math.floor(ccr)));
    const fClkHz = Math.max(0, clkMhz) * 1e6;

    const timerTickHz = fClkHz / (safePsc + 1);
    const freqHz = timerTickHz / (safeArr + 1);
    const periodSec = freqHz > 0 ? 1 / freqHz : 0;
    const dutyFrac = safeCcr / (safeArr + 1);
    const dutyPct = dutyFrac * 100;
    const avgDcV = pwmVhigh * dutyFrac;

    const rOhms = Math.max(0, rcR) * RES_MULT[rcRUnit];
    const cFarads = Math.max(0, rcC) * CAP_MULT[rcCUnit];
    const tau = rOhms * cFarads;
    const fcHz = tau > 0 ? 1 / (2 * Math.PI * tau) : 0;

    let rippleVpp = pwmVhigh;
    if (useRcFilter && tau > 0 && periodSec > 0) {
      if (dutyFrac <= 0 || dutyFrac >= 1) {
        rippleVpp = 0;
      } else {
        const expT = Math.exp(-periodSec / tau);
        const expHigh = Math.exp((-dutyFrac * periodSec) / tau);
        const expLow = Math.exp((-(1 - dutyFrac) * periodSec) / tau);
        const denom = 1 - expT;
        rippleVpp =
          denom > 1e-12
            ? pwmVhigh * ((1 - expHigh) * (1 - expLow)) / denom
            : pwmVhigh * dutyFrac * (1 - dutyFrac) * (periodSec / tau);
      }
    }

    return {
      safeArr,
      safeCcr,
      freqHz,
      periodSec,
      dutyFrac,
      dutyPct,
      avgDcV,
      fcHz,
      rippleVpp,
      ratioFreq: fcHz > 0 ? freqHz / fcHz : 0,
    };
  }, [clkMhz, psc, arr, ccr, pwmVhigh, useRcFilter, rcR, rcRUnit, rcC, rcCUnit]);

  return (
    <div className="space-y-6">
      <div
        role="tablist"
        aria-label="ADC DAC and Signal Scaling tabs"
        className="flex flex-wrap gap-1.5 rounded-xl border border-zinc-200 bg-zinc-100/80 p-1 dark:border-zinc-800 dark:bg-zinc-900"
      >
        {(
          [
            { id: "adc", label: "ADC / DAC Quantizer", icon: Cpu },
            { id: "loop", label: "4–20 mA / 0–10 V Loop", icon: SlidersHorizontal },
            { id: "pwm", label: "MCU PWM & RC Filter", icon: Activity },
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

      {/* TAB 1: ADC / DAC QUANTIZER */}
      {activeTab === "adc" ? (
        <div className="space-y-5">
          <div className="grid gap-4 rounded-2xl border border-zinc-200 bg-zinc-50/60 p-5 md:grid-cols-2 dark:border-zinc-800 dark:bg-zinc-950/50">
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Resolution (Bits)
              </span>
              <div className="grid grid-cols-5 gap-1.5">
                {([8, 10, 12, 14, 16] as const).map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setBits(b)}
                    className={cn(
                      "rounded-lg border py-2 font-mono text-xs font-semibold transition-colors",
                      bits === b
                        ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                        : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
                    )}
                  >
                    {b}-bit
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="adc-vref" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Reference Voltage (V_ref)
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  id="adc-vref"
                  type="number"
                  step="0.1"
                  min="0.1"
                  value={vref}
                  onChange={(e) => setVref(Number(e.target.value))}
                  className="w-28 rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm font-semibold dark:border-zinc-800 dark:bg-zinc-900"
                />
                <span className="font-mono text-xs text-zinc-500">V</span>
                {[1.1, 3.3, 5.0].map((presetV) => (
                  <button
                    key={presetV}
                    type="button"
                    onClick={() => setVref(presetV)}
                    className={cn(
                      "rounded-lg border px-2.5 py-1.5 font-mono text-xs font-medium transition-colors",
                      Math.abs(vref - presetV) < 1e-6
                        ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                        : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
                    )}
                  >
                    {presetV} V
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/50">
              <div className="text-[11px] font-medium text-zinc-500">Total Levels (2^{bits})</div>
              <div className="mt-1 font-mono text-xl font-bold text-zinc-950 dark:text-zinc-50">
                {adcStats.levels.toLocaleString()}
              </div>
              <div className="font-mono text-[11px] text-zinc-500">
                Codes 0 – {adcStats.maxCode.toLocaleString()}
              </div>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/50">
              <div className="text-[11px] font-medium text-zinc-500">LSB Step Size (V_ref / 2^N)</div>
              <div className="mt-1 font-mono text-xl font-bold text-emerald-700 dark:text-emerald-400">
                {formatVoltageSmall(adcStats.lsb)}
              </div>
              <div className="font-mono text-[11px] text-zinc-500">per code increment</div>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/50">
              <div className="text-[11px] font-medium text-zinc-500">Max Quantization Error</div>
              <div className="mt-1 font-mono text-xl font-bold text-zinc-950 dark:text-zinc-50">
                ±{formatVoltageSmall(adcStats.maxQuantError)}
              </div>
              <div className="font-mono text-[11px] text-zinc-500">±0.5 LSB ideal</div>
            </div>
          </div>

          <div className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900/40">
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label htmlFor="adc-analog-v" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Analog Voltage (V_in / V_out)
                </label>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    id="adc-analog-v"
                    type="number"
                    step="0.01"
                    min="0"
                    max={vref}
                    value={analogV}
                    onChange={(e) => setAnalogV(Number(e.target.value))}
                    className="w-full rounded-lg border border-zinc-200 bg-zinc-50/70 px-3 py-2 font-mono text-sm font-semibold focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-950"
                  />
                  <span className="font-mono text-xs text-zinc-500">V</span>
                </div>
                <p className="mt-1 font-mono text-[11px] text-zinc-500">
                  Quantized DAC value: {adcStats.reconstructedV.toFixed(4)} V
                </p>
              </div>

              <div>
                <label htmlFor="adc-code" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Digital Code (Decimal)
                </label>
                <input
                  id="adc-code"
                  type="number"
                  min={0}
                  max={adcStats.maxCode}
                  value={adcStats.code}
                  onChange={(e) => handleCodeChange(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-zinc-200 bg-zinc-50/70 px-3 py-2 font-mono text-sm font-semibold focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-950"
                />
                <p className="mt-1 font-mono text-[11px] text-zinc-500">
                  Hex: <span className="font-semibold text-zinc-800 dark:text-zinc-200">{adcStats.hex}</span> ·{" "}
                  {adcStats.percentFs.toFixed(2)}% FS
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex justify-between font-mono text-[11px] text-zinc-500">
                <span>0 (0.00 V)</span>
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                  Code {adcStats.code} · {adcStats.percentFs.toFixed(1)}%
                </span>
                <span>
                  {adcStats.maxCode} ({vref} V)
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={adcStats.maxCode}
                value={adcStats.code}
                onChange={(e) => handleCodeChange(Number(e.target.value))}
                aria-label="Digital code slider"
                className="w-full accent-zinc-950 dark:accent-zinc-100"
              />
              {/* Visual Quantization Bar */}
              <div className="relative h-5 overflow-hidden rounded-lg border border-zinc-200 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950">
                <div
                  className="h-full bg-emerald-500/80 transition-all dark:bg-emerald-400/80"
                  style={{ width: `${adcStats.percentFs}%` }}
                />
                <div className="pointer-events-none absolute inset-0 flex justify-between px-0.5">
                  {Array.from({ length: 17 }).map((_, i) => (
                    <span
                      key={i}
                      className="h-full w-px bg-zinc-950/15 dark:bg-white/15"
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 px-4 py-3 font-mono text-xs dark:border-zinc-800 dark:bg-zinc-950/60">
              <span className="text-zinc-500 dark:text-zinc-400">Binary ({bits}-bit): </span>
              <span className="font-bold tracking-wide text-zinc-950 dark:text-zinc-50">
                0b {adcStats.binary}
              </span>
            </div>
          </div>
        </div>
      ) : null}

      {/* TAB 2: 4-20 mA / 0-10 V LOOP SCALER */}
      {activeTab === "loop" ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 dark:border-zinc-800 dark:bg-zinc-950">
              {(["4-20mA", "0-10V"] as const).map((std) => (
                <button
                  key={std}
                  type="button"
                  onClick={() => setLoopStd(std)}
                  className={cn(
                    "rounded-md px-3.5 py-1.5 font-mono text-xs font-semibold transition-colors",
                    loopStd === std
                      ? "bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950"
                      : "text-zinc-600 dark:text-zinc-400"
                  )}
                >
                  {std === "4-20mA" ? "4–20 mA Loop" : "0–10 V Signal"}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                { label: "0–100 °C", min: 0, max: 100, unit: "°C" },
                { label: "0–10 bar", min: 0, max: 10, unit: "bar" },
                { label: "0–1500 RPM", min: 0, max: 1500, unit: "RPM" },
                { label: "-50–150 °C", min: -50, max: 150, unit: "°C" },
              ].map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setEngMin(p.min);
                    setEngMax(p.max);
                    setEngUnit(p.unit);
                  }}
                  className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 font-mono text-[11px] text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-4 rounded-2xl border border-zinc-200 bg-zinc-50/60 p-5 sm:grid-cols-3 lg:grid-cols-5 dark:border-zinc-800 dark:bg-zinc-950/50">
            <div>
              <label htmlFor="eng-min" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Eng. Min (LRV)
              </label>
              <input
                id="eng-min"
                type="number"
                step="any"
                value={engMin}
                onChange={(e) => setEngMin(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm font-semibold dark:border-zinc-800 dark:bg-zinc-900"
              />
            </div>
            <div>
              <label htmlFor="eng-max" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Eng. Max (URV)
              </label>
              <input
                id="eng-max"
                type="number"
                step="any"
                value={engMax}
                onChange={(e) => setEngMax(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm font-semibold dark:border-zinc-800 dark:bg-zinc-900"
              />
            </div>
            <div>
              <label htmlFor="eng-unit" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Unit
              </label>
              <input
                id="eng-unit"
                type="text"
                value={engUnit}
                onChange={(e) => setEngUnit(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm font-semibold dark:border-zinc-800 dark:bg-zinc-900"
              />
            </div>
            <div>
              <label htmlFor="shunt-r" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Shunt Resistor (Ω)
              </label>
              <input
                id="shunt-r"
                type="number"
                step="1"
                min="1"
                value={shuntOhms}
                onChange={(e) => setShuntOhms(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm font-semibold dark:border-zinc-800 dark:bg-zinc-900"
              />
            </div>
            <div>
              <label htmlFor="loop-vsup" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Loop Supply (V)
              </label>
              <input
                id="loop-vsup"
                type="number"
                step="1"
                min="5"
                value={loopSupplyV}
                onChange={(e) => setLoopSupplyV(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm font-semibold dark:border-zinc-800 dark:bg-zinc-900"
              />
            </div>
          </div>

          <div className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900/40">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between font-mono text-xs">
                <span className="text-zinc-500">0% ({engMin} {engUnit})</span>
                <span className="font-bold text-emerald-700 dark:text-emerald-400">
                  {spanPct.toFixed(1)}% Span
                </span>
                <span className="text-zinc-500">100% ({engMax} {engUnit})</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={0.5}
                value={Math.min(100, Math.max(0, spanPct))}
                onChange={(e) => setSpanPct(Number(e.target.value))}
                aria-label="Loop span percentage slider"
                className="w-full accent-zinc-950 dark:accent-zinc-100"
              />
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-950/60">
                <label htmlFor="live-eng" className="block text-[11px] font-medium text-zinc-500">
                  Engineering Value ({engUnit || "units"})
                </label>
                <input
                  id="live-eng"
                  type="number"
                  step="any"
                  value={Number(loopCalc.engValue.toFixed(3))}
                  onChange={(e) => setFromEngValue(Number(e.target.value))}
                  className="mt-1.5 w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 font-mono text-base font-bold dark:border-zinc-800 dark:bg-zinc-900"
                />
              </div>

              <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-950/60">
                <label htmlFor="live-pct" className="block text-[11px] font-medium text-zinc-500">
                  Percent Span (%)
                </label>
                <input
                  id="live-pct"
                  type="number"
                  step="0.5"
                  value={Number(spanPct.toFixed(2))}
                  onChange={(e) => setSpanPct(Number(e.target.value))}
                  className="mt-1.5 w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 font-mono text-base font-bold dark:border-zinc-800 dark:bg-zinc-900"
                />
              </div>

              {loopStd === "4-20mA" ? (
                <>
                  <div className="rounded-xl border border-zinc-900 bg-zinc-900 p-3.5 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950">
                    <label htmlFor="live-ma" className="block text-[11px] opacity-75">
                      Loop Current (mA)
                    </label>
                    <input
                      id="live-ma"
                      type="number"
                      step="0.1"
                      value={Number(loopCalc.currentMa.toFixed(3))}
                      onChange={(e) => setFromCurrentMa(Number(e.target.value))}
                      className="mt-1.5 w-full rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 font-mono text-base font-bold text-white focus:outline-none dark:border-zinc-900/20 dark:bg-zinc-900/10 dark:text-zinc-950"
                    />
                  </div>
                  <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-950/60">
                    <label htmlFor="live-shuntv" className="block text-[11px] font-medium text-zinc-500">
                      Shunt Voltage ({shuntOhms} Ω)
                    </label>
                    <input
                      id="live-shuntv"
                      type="number"
                      step="0.05"
                      value={Number(loopCalc.shuntV.toFixed(3))}
                      onChange={(e) => setFromShuntV(Number(e.target.value))}
                      className="mt-1.5 w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 font-mono text-base font-bold dark:border-zinc-800 dark:bg-zinc-900"
                    />
                    <span className="mt-1 block font-mono text-[10px] text-zinc-500">
                      Range: {loopCalc.shuntMinV.toFixed(2)}–{loopCalc.shuntMaxV.toFixed(2)} V
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <div className="rounded-xl border border-zinc-900 bg-zinc-900 p-3.5 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950">
                    <label htmlFor="live-v010" className="block text-[11px] opacity-75">
                      Analog Voltage (0–10 V)
                    </label>
                    <input
                      id="live-v010"
                      type="number"
                      step="0.1"
                      value={Number(loopCalc.signalV010.toFixed(3))}
                      onChange={(e) => setFromSignalV010(Number(e.target.value))}
                      className="mt-1.5 w-full rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 font-mono text-base font-bold text-white focus:outline-none dark:border-zinc-900/20 dark:bg-zinc-900/10 dark:text-zinc-950"
                    />
                  </div>
                  <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-950/60">
                    <span className="block text-[11px] font-medium text-zinc-500">
                      Equivalent 4–20 mA
                    </span>
                    <div className="mt-2 font-mono text-base font-bold text-zinc-900 dark:text-zinc-100">
                      {loopCalc.currentMa.toFixed(2)} mA
                    </div>
                  </div>
                </>
              )}
            </div>

            {loopStd === "4-20mA" ? (
              <div
                className={cn(
                  "flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs",
                  loopCalc.loadOk
                    ? "border-emerald-200 bg-emerald-50/70 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                    : "border-amber-200 bg-amber-50/80 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
                )}
              >
                <div className="flex items-center gap-2 font-medium">
                  {loopCalc.loadOk ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                  )}
                  <span>
                    Max Loop Load Resistance:{" "}
                    <strong className="font-mono">{loopCalc.maxLoadOhms.toFixed(0)} Ω</strong>{" "}
                    (at {loopSupplyV} V supply, {txMinV} V transmitter min) — Shunt {shuntOhms} Ω{" "}
                    {loopCalc.loadOk ? "is within budget." : "exceeds max loop resistance!"}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 font-mono text-[11px]">
                  <label htmlFor="tx-min-v">V_tx,min:</label>
                  <input
                    id="tx-min-v"
                    type="number"
                    min={0}
                    max={loopSupplyV}
                    value={txMinV}
                    onChange={(e) => setTxMinV(Number(e.target.value))}
                    className="w-14 rounded border border-current/25 bg-white/70 px-1.5 py-0.5 text-center dark:bg-zinc-900/60"
                  />
                  <span>V</span>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* TAB 3: MCU PWM & RC SMOOTHING */}
      {activeTab === "pwm" ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 rounded-2xl border border-zinc-200 bg-zinc-50/60 p-5 lg:col-span-6 dark:border-zinc-800 dark:bg-zinc-950/50">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-zinc-500">MCU Presets:</span>
              {[
                { label: "Arduino 16MHz", clk: 16, psc: 0, arr: 255, v: 5.0 },
                { label: "STM32 72MHz", clk: 72, psc: 71, arr: 999, v: 3.3 },
                { label: "ESP32 80MHz", clk: 80, psc: 79, arr: 999, v: 3.3 },
              ].map((m) => (
                <button
                  key={m.label}
                  type="button"
                  onClick={() => {
                    setClkMhz(m.clk);
                    setPsc(m.psc);
                    setArr(m.arr);
                    setCcr(Math.round((m.arr + 1) / 2));
                    setPwmVhigh(m.v);
                  }}
                  className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 font-mono text-[11px] text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="pwm-clk" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Timer Clock (MHz)
                </label>
                <input
                  id="pwm-clk"
                  type="number"
                  step="any"
                  min="0.1"
                  value={clkMhz}
                  onChange={(e) => setClkMhz(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm font-semibold dark:border-zinc-800 dark:bg-zinc-900"
                />
              </div>
              <div>
                <label htmlFor="pwm-vhigh" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Logic High (V_high)
                </label>
                <input
                  id="pwm-vhigh"
                  type="number"
                  step="0.1"
                  min="0.1"
                  value={pwmVhigh}
                  onChange={(e) => setPwmVhigh(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm font-semibold dark:border-zinc-800 dark:bg-zinc-900"
                />
              </div>
              <div>
                <label htmlFor="pwm-psc" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Prescaler (PSC)
                </label>
                <input
                  id="pwm-psc"
                  type="number"
                  min={0}
                  value={psc}
                  onChange={(e) => setPsc(Math.max(0, Number(e.target.value)))}
                  className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm font-semibold dark:border-zinc-800 dark:bg-zinc-900"
                />
              </div>
              <div>
                <label htmlFor="pwm-arr" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Auto-Reload (ARR)
                </label>
                <input
                  id="pwm-arr"
                  type="number"
                  min={1}
                  value={arr}
                  onChange={(e) => setArr(Math.max(1, Number(e.target.value)))}
                  className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm font-semibold dark:border-zinc-800 dark:bg-zinc-900"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="pwm-ccr" className="font-medium text-zinc-600 dark:text-zinc-400">
                  Compare Register (CCR)
                </label>
                <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                  {pwmCalc.safeCcr} / {pwmCalc.safeArr + 1} ({pwmCalc.dutyPct.toFixed(1)}%)
                </span>
              </div>
              <input
                id="pwm-ccr"
                type="range"
                min={0}
                max={pwmCalc.safeArr + 1}
                value={pwmCalc.safeCcr}
                onChange={(e) => setCcr(Number(e.target.value))}
                className="w-full accent-zinc-950 dark:accent-zinc-100"
              />
            </div>

            <div className="space-y-3 rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900">
              <label className="flex cursor-pointer items-center justify-between text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                <span>Optional RC Low-Pass DAC Filter</span>
                <input
                  type="checkbox"
                  checked={useRcFilter}
                  onChange={(e) => setUseRcFilter(e.target.checked)}
                  className="h-4 w-4 accent-zinc-950 dark:accent-zinc-100"
                />
              </label>

              {useRcFilter ? (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={rcR}
                      onChange={(e) => setRcR(Number(e.target.value))}
                      aria-label="Filter R"
                      className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 font-mono text-xs font-semibold dark:border-zinc-800 dark:bg-zinc-950"
                    />
                    <select
                      value={rcRUnit}
                      onChange={(e) => setRcRUnit(e.target.value as ResUnit)}
                      aria-label="Filter R unit"
                      className="rounded-lg border border-zinc-200 bg-white px-2 font-mono text-xs dark:border-zinc-800 dark:bg-zinc-950"
                    >
                      <option value="ohm">Ω</option>
                      <option value="kohm">kΩ</option>
                      <option value="mohm">MΩ</option>
                    </select>
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={rcC}
                      onChange={(e) => setRcC(Number(e.target.value))}
                      aria-label="Filter C"
                      className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 font-mono text-xs font-semibold dark:border-zinc-800 dark:bg-zinc-950"
                    />
                    <select
                      value={rcCUnit}
                      onChange={(e) => setRcCUnit(e.target.value as CapUnit)}
                      aria-label="Filter C unit"
                      className="rounded-lg border border-zinc-200 bg-white px-2 font-mono text-xs dark:border-zinc-800 dark:bg-zinc-950"
                    >
                      <option value="pF">pF</option>
                      <option value="nF">nF</option>
                      <option value="uF">µF</option>
                    </select>
                  </div>
                </div>
              ) : null}
            </div>
          </div>

          <div className="space-y-4 lg:col-span-6">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-zinc-900 bg-zinc-900 p-4 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950">
                <div className="text-[11px] opacity-75">PWM Frequency</div>
                <div className="mt-1 font-mono text-xl font-bold">
                  {formatFreq(pwmCalc.freqHz)}
                </div>
                <div className="font-mono text-[10px] opacity-70">
                  T = {formatTime(pwmCalc.periodSec)}
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
                <div className="text-[11px] text-zinc-500">Average DC Output</div>
                <div className="mt-1 font-mono text-xl font-bold text-emerald-700 dark:text-emerald-400">
                  {pwmCalc.avgDcV.toFixed(3)} V
                </div>
                <div className="font-mono text-[10px] text-zinc-500">
                  Duty: {pwmCalc.dutyPct.toFixed(2)}%
                </div>
              </div>
              {useRcFilter ? (
                <>
                  <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
                    <div className="text-[11px] text-zinc-500">RC Cutoff (f_c)</div>
                    <div className="mt-1 font-mono text-base font-bold">
                      {formatFreq(pwmCalc.fcHz)}
                    </div>
                    <div className="font-mono text-[10px] text-zinc-500">
                      f_pwm / f_c = {pwmCalc.ratioFreq.toFixed(1)}×
                    </div>
                  </div>
                  <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
                    <div className="text-[11px] text-zinc-500">Est. Peak-to-Peak Ripple</div>
                    <div className="mt-1 font-mono text-base font-bold text-amber-700 dark:text-amber-400">
                      {formatVoltageSmall(pwmCalc.rippleVpp)}
                    </div>
                    <div className="font-mono text-[10px] text-zinc-500">
                      {pwmVhigh > 0 ? `${((pwmCalc.rippleVpp / pwmVhigh) * 100).toFixed(2)}% of V_high` : "—"}
                    </div>
                  </div>
                </>
              ) : null}
            </div>

            <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950/60">
              <div className="mb-2 flex items-center justify-between text-[11px] text-zinc-500">
                <span className="font-semibold uppercase">PWM vs. Filtered Output</span>
                <span className="font-mono">f = f_clk / ((PSC+1)(ARR+1))</span>
              </div>
              {(() => {
                const d = pwmCalc.dutyFrac;
                const yTop = 24;
                const yBot = 114;
                const spanY = yBot - yTop;
                const yAvg = yBot - d * spanY;
                const ripPx = useRcFilter
                  ? Math.min(spanY / 2, ((pwmCalc.rippleVpp / Math.max(0.01, pwmVhigh)) * spanY) / 2)
                  : 0;
                const cycle = 90;
                const xStart = 20;
                const pwmPoints: string[] = [];
                const ripplePoints: string[] = [];

                for (let c = 0; c < 3; c++) {
                  const xs = xStart + c * cycle;
                  const xh = xs + d * cycle;
                  const xe = xs + cycle;
                  pwmPoints.push(`${c === 0 ? "M" : "L"} ${xs} ${yBot} L ${xs} ${yTop} L ${xh} ${yTop} L ${xh} ${yBot} L ${xe} ${yBot}`);
                  ripplePoints.push(
                    `${c === 0 ? "M" : "L"} ${xs} ${yAvg + ripPx} L ${xh} ${yAvg - ripPx} L ${xe} ${yAvg + ripPx}`
                  );
                }

                return (
                  <svg
                    viewBox="0 0 310 135"
                    className="h-auto w-full text-zinc-900 dark:text-zinc-100"
                    role="img"
                    aria-label="PWM and RC filtered ripple waveform"
                  >
                    <line x1={16} y1={yTop} x2={296} y2={yTop} stroke="currentColor" strokeOpacity={0.12} strokeDasharray="3 3" />
                    <line x1={16} y1={yBot} x2={296} y2={yBot} stroke="currentColor" strokeOpacity={0.18} />
                    <path d={pwmPoints.join(" ")} fill="none" stroke="currentColor" strokeOpacity={0.35} strokeWidth={1.8} />
                    <line x1={16} y1={yAvg} x2={296} y2={yAvg} stroke="#10b981" strokeDasharray="4 4" strokeWidth={1.5} />
                    {useRcFilter ? (
                      <path d={ripplePoints.join(" ")} fill="none" stroke="#f59e0b" strokeWidth={2.2} />
                    ) : null}
                  </svg>
                );
              })()}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
