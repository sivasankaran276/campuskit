"use client";

import { useMemo, useState } from "react";
import { Binary, Cpu, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";

type ActiveTab = "integer" | "ieee754";
type BitWidth = 8 | 16 | 32;

const FLOAT_PRESETS: ReadonlyArray<{ label: string; value: string }> = [
  { label: "0.1", value: "0.1" },
  { label: "-42.625", value: "-42.625" },
  { label: "π (3.1415927)", value: "3.1415927" },
  { label: "Subnormal (1e-40)", value: "1e-40" },
  { label: "-0", value: "-0" },
  { label: "Infinity", value: "Infinity" },
  { label: "NaN", value: "NaN" },
];

function maskToWidth(value: number, width: BitWidth): number {
  if (width === 8) return value & 0xff;
  if (width === 16) return value & 0xffff;
  return value >>> 0;
}

function toSignedValue(unsigned: number, width: BitWidth): number {
  const signBit = width === 32 ? 0x80000000 : 1 << (width - 1);
  if ((unsigned & signBit) !== 0) {
    if (width === 32) return unsigned | 0;
    return unsigned - (1 << width);
  }
  return unsigned;
}

function formatBinaryNibbles(unsigned: number, width: BitWidth): string {
  const raw = unsigned.toString(2).padStart(width, "0");
  return raw.replace(/(.{4})(?=.)/g, "$1 ");
}

function floatToUint32(value: number): number {
  const buf = new ArrayBuffer(4);
  const view = new DataView(buf);
  view.setFloat32(0, value, false);
  return view.getUint32(0, false);
}

function uint32ToFloat(bits: number): number {
  const buf = new ArrayBuffer(4);
  const view = new DataView(buf);
  view.setUint32(0, bits >>> 0, false);
  return view.getFloat32(0, false);
}

function analyzeIeee754(bits: number, inputDecimal: number | null) {
  const u = bits >>> 0;
  const signBit = (u >>> 31) & 1;
  const exponentBits = (u >>> 23) & 0xff;
  const mantissaBits = u & 0x7fffff;
  const storedValue = uint32ToFloat(u);

  const signMultiplier = signBit === 1 ? -1 : 1;
  const fractionDecimal = mantissaBits / Math.pow(2, 23);

  let classification:
    | "Normal"
    | "Subnormal"
    | "Zero"
    | "+Infinity"
    | "-Infinity"
    | "NaN";
  let formulaText: string;
  let unbiasedExponent: number | null = null;
  let effectiveSignificand = 1 + fractionDecimal;

  if (exponentBits === 0xff) {
    if (mantissaBits === 0) {
      classification = signBit === 1 ? "-Infinity" : "+Infinity";
      formulaText =
        signBit === 1
          ? "Exponent = 255, Mantissa = 0 → −∞"
          : "Exponent = 255, Mantissa = 0 → +∞";
    } else {
      classification = "NaN";
      formulaText = "Exponent = 255, Mantissa ≠ 0 → NaN (Not a Number)";
    }
    effectiveSignificand = 0;
  } else if (exponentBits === 0) {
    if (mantissaBits === 0) {
      classification = "Zero";
      formulaText =
        signBit === 1 ? "(-1)¹ × 0 = -0.0" : "(-1)⁰ × 0 = +0.0";
      unbiasedExponent = -126;
      effectiveSignificand = 0;
    } else {
      classification = "Subnormal";
      unbiasedExponent = -126;
      effectiveSignificand = fractionDecimal;
      formulaText = `(-1)^${signBit} × 2^(-126) × (0 + ${fractionDecimal.toFixed(7)})`;
    }
  } else {
    classification = "Normal";
    unbiasedExponent = exponentBits - 127;
    effectiveSignificand = 1 + fractionDecimal;
    formulaText = `(-1)^${signBit} × 2^(${exponentBits} - 127) × (1 + ${fractionDecimal.toFixed(7)})`;
  }

  let exactStoredString: string;
  if (Number.isNaN(storedValue)) {
    exactStoredString = "NaN";
  } else if (!Number.isFinite(storedValue)) {
    exactStoredString = storedValue < 0 ? "-Infinity" : "+Infinity";
  } else if (Object.is(storedValue, -0)) {
    exactStoredString = "-0";
  } else if (storedValue === 0) {
    exactStoredString = "0";
  } else {
    exactStoredString = storedValue.toPrecision(10).replace(/\.?0+(?=e|$)/, "");
  }

  let roundingError: string | null = null;
  if (
    inputDecimal !== null &&
    Number.isFinite(inputDecimal) &&
    Number.isFinite(storedValue)
  ) {
    const diff = Math.abs(storedValue - inputDecimal);
    roundingError = diff === 0 ? "0 (Exact)" : diff.toExponential(4);
  }

  const hex = `0x${u.toString(16).toUpperCase().padStart(8, "0")}`;

  return {
    signBit,
    signMultiplier,
    exponentBits,
    unbiasedExponent,
    mantissaBits,
    fractionDecimal,
    effectiveSignificand,
    storedValue,
    exactStoredString,
    classification,
    formulaText,
    roundingError,
    hex,
  };
}

export default function BitIeee754VisualizerTool() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("integer");

  // Tab 1: Integer Bit Inspector
  const [bitWidth, setBitWidth] = useState<BitWidth>(8);
  const [intUnsigned, setIntUnsigned] = useState<number>(0b00101010); // 42
  const [intInputText, setIntInputText] = useState<string>("42");

  // Tab 2: IEEE-754 32-bit Float
  const [floatBits, setFloatBits] = useState<number>(() => floatToUint32(0.1));
  const [floatInputText, setFloatInputText] = useState<string>("0.1");
  const [lastParsedDecimal, setLastParsedDecimal] = useState<number | null>(0.1);

  const maskedUnsigned = useMemo(
    () => maskToWidth(intUnsigned, bitWidth),
    [intUnsigned, bitWidth]
  );
  const signedVal = useMemo(
    () => toSignedValue(maskedUnsigned, bitWidth),
    [maskedUnsigned, bitWidth]
  );

  const setIntegerValue = (nextRaw: number, width: BitWidth = bitWidth) => {
    const masked = maskToWidth(nextRaw, width);
    setIntUnsigned(masked);
    setIntInputText(String(masked));
  };

  const handleWidthChange = (nextWidth: BitWidth) => {
    setBitWidth(nextWidth);
    const masked = maskToWidth(intUnsigned, nextWidth);
    setIntUnsigned(masked);
    setIntInputText(String(masked));
  };

  const handleIntInputChange = (raw: string) => {
    setIntInputText(raw);
    const trimmed = raw.trim();
    if (!trimmed) return;
    let parsed: number;
    if (/^0x[0-9a-f]+$/i.test(trimmed)) {
      parsed = parseInt(trimmed.slice(2), 16);
    } else if (/^0b[01]+$/i.test(trimmed)) {
      parsed = parseInt(trimmed.slice(2), 2);
    } else if (/^-?\d+$/.test(trimmed)) {
      parsed = parseInt(trimmed, 10);
    } else {
      return;
    }
    if (Number.isFinite(parsed)) {
      setIntUnsigned(maskToWidth(parsed, bitWidth));
    }
  };

  const toggleIntBit = (bitIndex: number) => {
    const bitMask = (1 << bitIndex) >>> 0;
    const next = maskToWidth((maskedUnsigned ^ bitMask) >>> 0, bitWidth);
    setIntUnsigned(next);
    setIntInputText(String(next));
  };

  const handleFloatInputChange = (raw: string) => {
    setFloatInputText(raw);
    const trimmed = raw.trim();
    if (!trimmed) return;
    if (/^nan$/i.test(trimmed)) {
      setFloatBits(0x7fc00000);
      setLastParsedDecimal(null);
      return;
    }
    if (/^\+?inf(inity)?$/i.test(trimmed)) {
      setFloatBits(0x7f800000);
      setLastParsedDecimal(null);
      return;
    }
    if (/^-inf(inity)?$/i.test(trimmed)) {
      setFloatBits(0xff800000);
      setLastParsedDecimal(null);
      return;
    }
    if (trimmed === "-0" || trimmed === "-0.0") {
      setFloatBits(0x80000000);
      setLastParsedDecimal(-0);
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isNaN(parsed)) {
      setFloatBits(floatToUint32(parsed));
      setLastParsedDecimal(parsed);
    }
  };

  const toggleFloatBit = (bitIndex: number) => {
    const bitMask = (1 << bitIndex) >>> 0;
    const nextBits = (floatBits ^ bitMask) >>> 0;
    setFloatBits(nextBits);
    const nextVal = uint32ToFloat(nextBits);
    setLastParsedDecimal(null);
    setFloatInputText(
      Object.is(nextVal, -0)
        ? "-0"
        : Number.isNaN(nextVal)
          ? "NaN"
          : String(nextVal)
    );
  };

  const ieee = useMemo(
    () => analyzeIeee754(floatBits, lastParsedDecimal),
    [floatBits, lastParsedDecimal]
  );

  const intNibbleGroups = useMemo(() => {
    const groups: number[][] = [];
    for (let high = bitWidth - 1; high >= 0; high -= 4) {
      groups.push([high, high - 1, high - 2, high - 3]);
    }
    return groups;
  }, [bitWidth]);

  return (
    <div className="space-y-6">
      <div
        role="tablist"
        aria-label="Bit Visualizer modes"
        className="inline-flex rounded-xl border border-zinc-200 bg-zinc-100/80 p-1 dark:border-zinc-800 dark:bg-zinc-900"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "integer"}
          onClick={() => setActiveTab("integer")}
          className={cn(
            "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-all sm:text-sm",
            activeTab === "integer"
              ? "bg-white text-zinc-950 shadow-2xs dark:bg-zinc-800 dark:text-zinc-50"
              : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
          )}
        >
          <Binary className="h-4 w-4" />
          Integer Bit Inspector
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "ieee754"}
          onClick={() => setActiveTab("ieee754")}
          className={cn(
            "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-all sm:text-sm",
            activeTab === "ieee754"
              ? "bg-white text-zinc-950 shadow-2xs dark:bg-zinc-800 dark:text-zinc-50"
              : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
          )}
        >
          <Cpu className="h-4 w-4" />
          IEEE-754 Float (32-bit)
        </button>
      </div>

      {activeTab === "integer" ? (
        <div className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 dark:border-zinc-800 dark:bg-zinc-950/60">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <span className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  Bit Width
                </span>
                <div className="mt-1 inline-flex rounded-lg border border-zinc-200 bg-white p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
                  {([8, 16, 32] as const).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => handleWidthChange(w)}
                      className={cn(
                        "rounded-md px-3 py-1 font-mono text-xs font-semibold transition-colors",
                        bitWidth === w
                          ? "bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950"
                          : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
                      )}
                    >
                      {w}-bit
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="int-value-input"
                  className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
                >
                  Enter Decimal, 0xHex, or 0bBin
                </label>
                <input
                  id="int-value-input"
                  type="text"
                  value={intInputText}
                  onChange={(event) => handleIntInputChange(event.target.value)}
                  placeholder="42, -5, 0xFF, 0b1010"
                  className="mt-1 w-48 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 font-mono text-xs text-zinc-950 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setIntegerValue((maskedUnsigned << 1) >>> 0)}
                className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 font-mono text-xs font-semibold text-zinc-800 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                &lt;&lt; 1
              </button>
              <button
                type="button"
                onClick={() => setIntegerValue(maskedUnsigned >>> 1)}
                className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 font-mono text-xs font-semibold text-zinc-800 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                &gt;&gt; 1
              </button>
              <button
                type="button"
                onClick={() => setIntegerValue(~maskedUnsigned >>> 0)}
                className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 font-mono text-xs font-semibold text-zinc-800 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                NOT (~)
              </button>
              <button
                type="button"
                onClick={() => setIntegerValue(0)}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
              <span>Click any bit tile to flip between 0 and 1</span>
              <span className="font-mono text-[11px]">
                MSB (bit {bitWidth - 1}) → LSB (bit 0)
              </span>
            </div>

            <div className="flex flex-wrap gap-3 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950/60">
              {intNibbleGroups.map((nibble) => (
                <div
                  key={nibble[0]}
                  className="flex items-center gap-1 rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-1.5 dark:border-zinc-800 dark:bg-zinc-900/50"
                >
                  {nibble.map((bitIdx) => {
                    const isOne = ((maskedUnsigned >>> bitIdx) & 1) === 1;
                    const isSignBit = bitIdx === bitWidth - 1;
                    return (
                      <button
                        key={bitIdx}
                        type="button"
                        onClick={() => toggleIntBit(bitIdx)}
                        aria-label={`Bit ${bitIdx}: ${isOne ? 1 : 0}`}
                        className={cn(
                          "flex h-12 w-9 flex-col items-center justify-center rounded-lg border font-mono transition-all",
                          isOne
                            ? isSignBit
                              ? "border-rose-500 bg-rose-600 text-white shadow-2xs dark:border-rose-400 dark:bg-rose-500"
                              : "border-zinc-950 bg-zinc-950 text-white shadow-2xs dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                            : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:border-zinc-500"
                        )}
                      >
                        <span className="text-sm font-bold leading-none">
                          {isOne ? "1" : "0"}
                        </span>
                        <span
                          className={cn(
                            "mt-1 text-[9px] leading-none",
                            isOne
                              ? "opacity-75"
                              : "text-zinc-400 dark:text-zinc-500"
                          )}
                        >
                          {bitIdx}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-900/60">
              <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                Unsigned Decimal
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-zinc-950 tabular-nums dark:text-zinc-50">
                {maskedUnsigned.toLocaleString()}
              </div>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-900/60">
              <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                Signed (2&apos;s Complement)
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-zinc-950 tabular-nums dark:text-zinc-50">
                {signedVal.toLocaleString()}
              </div>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-900/60">
              <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                Hexadecimal
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-emerald-700 dark:text-emerald-400">
                0x
                {maskedUnsigned
                  .toString(16)
                  .toUpperCase()
                  .padStart(bitWidth / 4, "0")}
              </div>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-900/60">
              <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                Octal
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-zinc-950 dark:text-zinc-50">
                0o{maskedUnsigned.toString(8)}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950/60">
            <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              Binary ({bitWidth}-bit)
            </div>
            <div className="mt-1 break-all font-mono text-sm font-semibold tracking-wider text-zinc-900 dark:text-zinc-100">
              {formatBinaryNibbles(maskedUnsigned, bitWidth)}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 sm:flex-row sm:items-end sm:justify-between dark:border-zinc-800 dark:bg-zinc-950/60">
            <div>
              <label
                htmlFor="ieee-float-input"
                className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
              >
                Decimal Float Value (Single Precision 32-bit)
              </label>
              <input
                id="ieee-float-input"
                type="text"
                value={floatInputText}
                onChange={(event) => handleFloatInputChange(event.target.value)}
                placeholder="e.g. 0.1, -42.625, Infinity, NaN"
                className="mt-1.5 w-64 rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm font-semibold text-zinc-950 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {FLOAT_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => handleFloatInputChange(preset.value)}
                  className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 font-mono text-[11px] font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950/60">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1.5 font-medium text-rose-700 dark:text-rose-400">
                  <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" />
                  Sign (1 bit)
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                  <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
                  Exponent (8 bits)
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium text-blue-700 dark:text-blue-400">
                  <span className="h-2.5 w-2.5 rounded-sm bg-blue-500" />
                  Mantissa (23 bits)
                </span>
              </div>
              <span className="font-mono text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                {ieee.hex}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Sign bit (31) */}
              <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-1.5 dark:border-rose-900/60 dark:bg-rose-950/30">
                <button
                  type="button"
                  onClick={() => toggleFloatBit(31)}
                  aria-label={`Sign bit 31: ${ieee.signBit}`}
                  className={cn(
                    "flex h-11 w-8 flex-col items-center justify-center rounded-md border font-mono text-xs transition-colors",
                    ieee.signBit === 1
                      ? "border-rose-600 bg-rose-600 text-white"
                      : "border-rose-200 bg-white text-rose-700 dark:border-rose-900 dark:bg-zinc-950 dark:text-rose-300"
                  )}
                >
                  <span className="font-bold">{ieee.signBit}</span>
                  <span className="text-[8px] opacity-75">31</span>
                </button>
              </div>

              {/* Exponent bits (30..23) */}
              <div className="flex flex-wrap gap-1 rounded-xl border border-emerald-200 bg-emerald-50/60 p-1.5 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                {Array.from({ length: 8 }, (_, i) => 30 - i).map((bitIdx) => {
                  const isOne = ((floatBits >>> bitIdx) & 1) === 1;
                  return (
                    <button
                      key={bitIdx}
                      type="button"
                      onClick={() => toggleFloatBit(bitIdx)}
                      aria-label={`Exponent bit ${bitIdx}: ${isOne ? 1 : 0}`}
                      className={cn(
                        "flex h-11 w-7 flex-col items-center justify-center rounded-md border font-mono text-xs transition-colors",
                        isOne
                          ? "border-emerald-600 bg-emerald-600 text-white"
                          : "border-emerald-200 bg-white text-emerald-800 dark:border-emerald-900 dark:bg-zinc-950 dark:text-emerald-300"
                      )}
                    >
                      <span className="font-bold">{isOne ? "1" : "0"}</span>
                      <span className="text-[8px] opacity-75">{bitIdx}</span>
                    </button>
                  );
                })}
              </div>

              {/* Mantissa bits (22..0) */}
              <div className="flex flex-wrap gap-1 rounded-xl border border-blue-200 bg-blue-50/60 p-1.5 dark:border-blue-900/60 dark:bg-blue-950/30">
                {Array.from({ length: 23 }, (_, i) => 22 - i).map((bitIdx) => {
                  const isOne = ((floatBits >>> bitIdx) & 1) === 1;
                  return (
                    <button
                      key={bitIdx}
                      type="button"
                      onClick={() => toggleFloatBit(bitIdx)}
                      aria-label={`Mantissa bit ${bitIdx}: ${isOne ? 1 : 0}`}
                      className={cn(
                        "flex h-11 w-7 flex-col items-center justify-center rounded-md border font-mono text-xs transition-colors",
                        isOne
                          ? "border-blue-600 bg-blue-600 text-white"
                          : "border-blue-200 bg-white text-blue-800 dark:border-blue-900 dark:bg-zinc-950 dark:text-blue-300"
                      )}
                    >
                      <span className="font-bold">{isOne ? "1" : "0"}</span>
                      <span className="text-[8px] opacity-75">{bitIdx}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="space-y-3 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-4 dark:border-zinc-800 dark:bg-zinc-900/40">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                IEEE-754 Formula Breakdown
              </span>
              <span
                className={cn(
                  "rounded-full px-2.5 py-0.5 text-xs font-semibold",
                  ieee.classification === "Normal"
                    ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                    : ieee.classification === "Subnormal"
                      ? "bg-amber-50 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300"
                      : "bg-rose-50 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300"
                )}
              >
                {ieee.classification}
              </span>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-white px-4 py-3 font-mono text-xs font-semibold text-zinc-900 sm:text-sm dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100">
              {ieee.formulaText}
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Exact Stored Value
                </div>
                <div className="mt-1 truncate font-mono text-sm font-bold text-zinc-950 dark:text-zinc-50">
                  {ieee.exactStoredString}
                </div>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Exponent (Raw / Unbiased)
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-emerald-700 dark:text-emerald-400">
                  {ieee.exponentBits} /{" "}
                  {ieee.unbiasedExponent === null ? "Special" : ieee.unbiasedExponent}
                </div>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Significand
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-blue-700 dark:text-blue-400">
                  {ieee.classification === "NaN" ||
                  ieee.classification === "+Infinity" ||
                  ieee.classification === "-Infinity"
                    ? "—"
                    : ieee.effectiveSignificand.toFixed(7)}
                </div>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Rounding Error
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-zinc-950 dark:text-zinc-50">
                  {ieee.roundingError ?? "—"}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
