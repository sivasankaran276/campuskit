"use client";

import { useMemo, useState } from "react";
import { BatteryCharging, CircuitBoard, Cpu, Search } from "lucide-react";
import { cn } from "@/lib/utils";

type RefTab = "smd" | "pcb" | "pinouts";
type PinType = "Power" | "GND" | "Input" | "Output" | "Control";

interface PinDef {
  number: number;
  name: string;
  type: PinType;
  note: string;
}

interface IcDef {
  id: string;
  name: string;
  subtitle: string;
  packageType: "DIP" | "TO-220";
  pins: PinDef[];
  quickTip: string;
}

// Complete standard EIA-96 1% significant digit table (01..96)
const EIA96_VALUES: readonly number[] = [
  100, 102, 105, 107, 110, 113, 115, 118, 121, 124, 127, 130,
  133, 137, 140, 143, 147, 150, 154, 158, 162, 165, 169, 174,
  178, 182, 187, 191, 196, 200, 205, 210, 215, 221, 226, 232,
  237, 243, 249, 255, 261, 267, 274, 280, 287, 294, 301, 309,
  316, 324, 332, 340, 348, 357, 365, 374, 383, 392, 402, 412,
  422, 432, 442, 453, 464, 475, 487, 499, 511, 523, 536, 549,
  562, 576, 590, 604, 619, 634, 649, 665, 681, 698, 715, 732,
  750, 768, 787, 806, 825, 845, 866, 887, 909, 931, 953, 976,
];

const EIA96_MULTIPLIERS: Record<string, number> = {
  Z: 0.001,
  Y: 0.01,
  R: 0.01,
  X: 0.1,
  S: 0.1,
  A: 1,
  B: 10,
  H: 10,
  C: 100,
  D: 1_000,
  E: 10_000,
  F: 100_000,
};

const CAP_TOLERANCES: Record<string, string> = {
  B: "±0.1 pF",
  C: "±0.25 pF",
  D: "±0.5 pF",
  F: "±1%",
  G: "±2%",
  J: "±5%",
  K: "±10%",
  M: "±20%",
  Z: "+80% / −20%",
};

const IC_DATABASE: readonly IcDef[] = [
  {
    id: "ne555",
    name: "NE555",
    subtitle: "Precision Timer IC (DIP-8)",
    packageType: "DIP",
    quickTip: "Connect Pin 4 (RESET) to VCC when unused; add 10 nF from Pin 5 (CTRL) to GND for noise immunity.",
    pins: [
      { number: 1, name: "GND", type: "GND", note: "Ground reference (0 V)." },
      { number: 2, name: "TRIG", type: "Input", note: "Active-low trigger; pulls OUT high when voltage drops below 1/3 VCC." },
      { number: 3, name: "OUT", type: "Output", note: "Push-pull output (sources/sinks up to 200 mA)." },
      { number: 4, name: "RESET", type: "Control", note: "Active-low reset; tie to VCC for normal operation." },
      { number: 5, name: "CTRL", type: "Control", note: "Control voltage (2/3 VCC internal); decouple with 10 nF to GND." },
      { number: 6, name: "THRES", type: "Input", note: "Threshold; resets output low when voltage exceeds 2/3 VCC." },
      { number: 7, name: "DISCH", type: "Output", note: "Open-collector discharge pin for timing capacitor." },
      { number: 8, name: "VCC", type: "Power", note: "Positive supply (+4.5 V to +16 V)." },
    ],
  },
  {
    id: "lm741",
    name: "LM741",
    subtitle: "General-Purpose Op-Amp (DIP-8)",
    packageType: "DIP",
    quickTip: "Requires dual supplies (e.g. ±12 V or ±15 V) and is NOT rail-to-rail — output swings ~2 V inside rails.",
    pins: [
      { number: 1, name: "OFF N1", type: "Control", note: "Offset null pin 1 (leave unconnected for basic labs)." },
      { number: 2, name: "IN−", type: "Input", note: "Inverting input terminal." },
      { number: 3, name: "IN+", type: "Input", note: "Non-inverting input terminal." },
      { number: 4, name: "V−", type: "Power", note: "Negative supply rail (e.g. −12 V or −15 V)." },
      { number: 5, name: "OFF N2", type: "Control", note: "Offset null pin 2 (10 kΩ trim pot between pins 1 & 5)." },
      { number: 6, name: "OUT", type: "Output", note: "Op-amp voltage output." },
      { number: 7, name: "V+", type: "Power", note: "Positive supply rail (e.g. +12 V or +15 V)." },
      { number: 8, name: "NC", type: "Control", note: "No internal connection." },
    ],
  },
  {
    id: "lm358",
    name: "LM358",
    subtitle: "Dual Single-Supply Op-Amp (DIP-8)",
    packageType: "DIP",
    quickTip: "Single-supply friendly (+3 V to +32 V) with ground-sensing inputs; max output is ~VCC − 1.5 V.",
    pins: [
      { number: 1, name: "OUT1", type: "Output", note: "Channel 1 op-amp output." },
      { number: 2, name: "IN1−", type: "Input", note: "Channel 1 inverting input." },
      { number: 3, name: "IN1+", type: "Input", note: "Channel 1 non-inverting input." },
      { number: 4, name: "GND", type: "GND", note: "Ground or negative supply V−." },
      { number: 5, name: "IN2+", type: "Input", note: "Channel 2 non-inverting input." },
      { number: 6, name: "IN2−", type: "Input", note: "Channel 2 inverting input." },
      { number: 7, name: "OUT2", type: "Output", note: "Channel 2 op-amp output." },
      { number: 8, name: "VCC", type: "Power", note: "Positive supply (+3 V to +32 V)." },
    ],
  },
  {
    id: "lm7805",
    name: "LM7805",
    subtitle: "+5 V Linear Voltage Regulator (TO-220)",
    packageType: "TO-220",
    quickTip: "Needs Vin ≥ 7 V (2 V dropout). Place 0.33 µF on IN and 0.1 µF on OUT close to pins; metal tab is GND.",
    pins: [
      { number: 1, name: "IN", type: "Power", note: "Unregulated DC input (+7 V to +35 V; keep ≤ 12 V to limit heat)." },
      { number: 2, name: "GND", type: "GND", note: "Common ground (electrically connected to metal heatsink tab)." },
      { number: 3, name: "OUT", type: "Output", note: "Regulated +5.0 V output (up to 1 A with heatsink)." },
    ],
  },
  {
    id: "l293d",
    name: "L293D",
    subtitle: "Quad Half-H Motor Driver (DIP-16)",
    packageType: "DIP",
    quickTip: "Pin 16 powers 5 V logic (VCC1); Pin 8 powers motors (VCC2, up to 36 V). Tie all 4 center GND pins together.",
    pins: [
      { number: 1, name: "EN 1,2", type: "Control", note: "Enable for channels 1 & 2 (apply PWM here for speed control)." },
      { number: 2, name: "IN 1", type: "Input", note: "Logic input 1 (controls OUT 1)." },
      { number: 3, name: "OUT 1", type: "Output", note: "Motor A terminal 1 (600 mA max continuous)." },
      { number: 4, name: "GND", type: "GND", note: "Ground & heatsink pin." },
      { number: 5, name: "GND", type: "GND", note: "Ground & heatsink pin." },
      { number: 6, name: "OUT 2", type: "Output", note: "Motor A terminal 2." },
      { number: 7, name: "IN 2", type: "Input", note: "Logic input 2 (controls OUT 2)." },
      { number: 8, name: "VCC2", type: "Power", note: "Motor supply voltage (+4.5 V to +36 V)." },
      { number: 9, name: "EN 3,4", type: "Control", note: "Enable for channels 3 & 4 (PWM speed input)." },
      { number: 10, name: "IN 3", type: "Input", note: "Logic input 3 (controls OUT 3)." },
      { number: 11, name: "OUT 3", type: "Output", note: "Motor B terminal 1." },
      { number: 12, name: "GND", type: "GND", note: "Ground & heatsink pin." },
      { number: 13, name: "GND", type: "GND", note: "Ground & heatsink pin." },
      { number: 14, name: "OUT 4", type: "Output", note: "Motor B terminal 2." },
      { number: 15, name: "IN 4", type: "Input", note: "Logic input 4 (controls OUT 4)." },
      { number: 16, name: "VCC1", type: "Power", note: "Internal logic supply (+5 V)." },
    ],
  },
  {
    id: "7400",
    name: "7400 (Quad NAND)",
    subtitle: "74LS00 / 74HC00 Quad 2-Input NAND (DIP-14)",
    packageType: "DIP",
    quickTip: "Standard TTL corner power: Pin 14 = VCC (+5 V), Pin 7 = GND. Tie unused inputs high or low (never float CMOS).",
    pins: [
      { number: 1, name: "1A", type: "Input", note: "Gate 1 input A." },
      { number: 2, name: "1B", type: "Input", note: "Gate 1 input B." },
      { number: 3, name: "1Y", type: "Output", note: "Gate 1 output = (1A · 1B)'." },
      { number: 4, name: "2A", type: "Input", note: "Gate 2 input A." },
      { number: 5, name: "2B", type: "Input", note: "Gate 2 input B." },
      { number: 6, name: "2Y", type: "Output", note: "Gate 2 output = (2A · 2B)'." },
      { number: 7, name: "GND", type: "GND", note: "Ground (0 V)." },
      { number: 8, name: "3Y", type: "Output", note: "Gate 3 output = (3A · 3B)'." },
      { number: 9, name: "3A", type: "Input", note: "Gate 3 input A." },
      { number: 10, name: "3B", type: "Input", note: "Gate 3 input B." },
      { number: 11, name: "4Y", type: "Output", note: "Gate 4 output = (4A · 4B)'." },
      { number: 12, name: "4A", type: "Input", note: "Gate 4 input A." },
      { number: 13, name: "4B", type: "Input", note: "Gate 4 input B." },
      { number: 14, name: "VCC", type: "Power", note: "Supply voltage (+5 V for 74LS00; 2–6 V for 74HC00)." },
    ],
  },
];

const PIN_TYPE_STYLE: Record<PinType, { dot: string; badge: string; svgFill: string }> = {
  Power: {
    dot: "bg-red-500",
    badge: "border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300",
    svgFill: "#ef4444",
  },
  GND: {
    dot: "bg-zinc-600",
    badge: "border-zinc-300 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
    svgFill: "#52525b",
  },
  Input: {
    dot: "bg-blue-500",
    badge: "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900/60 dark:bg-blue-950/50 dark:text-blue-300",
    svgFill: "#3b82f6",
  },
  Output: {
    dot: "bg-emerald-500",
    badge: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300",
    svgFill: "#10b981",
  },
  Control: {
    dot: "bg-amber-500",
    badge: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300",
    svgFill: "#f59e0b",
  },
};

function formatOhms(ohms: number): string {
  if (!Number.isFinite(ohms) || ohms < 0) return "—";
  if (ohms === 0) return "0 Ω (Jumper)";
  if (ohms >= 1e9) return `${Number((ohms / 1e9).toPrecision(4))} GΩ`;
  if (ohms >= 1e6) return `${Number((ohms / 1e6).toPrecision(4))} MΩ`;
  if (ohms >= 1e3) return `${Number((ohms / 1e3).toPrecision(4))} kΩ`;
  return `${Number(ohms.toPrecision(4))} Ω`;
}

function decodeSmdResistor(raw: string): {
  valid: boolean;
  ohms: number;
  standard: string;
  tolerance: string;
  explanation: string;
} {
  const code = raw.trim().toUpperCase();
  if (!code) {
    return { valid: false, ohms: 0, standard: "", tolerance: "", explanation: "Enter a code like 472, 4701, 4R7, or 01C." };
  }

  // Zero-ohm jumper
  if (/^0{1,4}$/.test(code)) {
    return {
      valid: true,
      ohms: 0,
      standard: "Zero-Ohm Jumper",
      tolerance: "N/A",
      explanation: "0 Ω bridge resistor used as a PCB jumper.",
    };
  }

  // R / K / M radix notation (e.g. 4R7, R22, 4K7, 1M5)
  const radixMatch = code.match(/^(\d*)([RKM])(\d*)$/);
  if (radixMatch && (radixMatch[1] || radixMatch[3])) {
    const num = Number.parseFloat(`${radixMatch[1] || "0"}.${radixMatch[3] || "0"}`);
    const mult = radixMatch[2] === "M" ? 1e6 : radixMatch[2] === "K" ? 1e3 : 1;
    const ohms = num * mult;
    return {
      valid: true,
      ohms,
      standard: "R-Notation",
      tolerance: "±1% / ±5%",
      explanation: `Letter "${radixMatch[2]}" acts as the decimal point (${radixMatch[2] === "R" ? "Ω" : radixMatch[2] === "K" ? "kΩ" : "MΩ"}).`,
    };
  }

  // EIA-96: 2 digits (01..96) + multiplier letter
  const eiaMatch = code.match(/^(\d{2})([ZYRXSABHCDEF])$/);
  if (eiaMatch) {
    const idx = Number(eiaMatch[1]);
    if (idx >= 1 && idx <= 96) {
      const sig = EIA96_VALUES[idx - 1];
      const mult = EIA96_MULTIPLIERS[eiaMatch[2]];
      const ohms = sig * mult;
      return {
        valid: true,
        ohms,
        standard: "EIA-96 (1%)",
        tolerance: "±1%",
        explanation: `Code ${eiaMatch[1]} → ${sig}, multiplier ${eiaMatch[2]} → ×${mult}.`,
      };
    }
  }

  // 3-digit standard (e.g. 472)
  if (/^\d{3}$/.test(code)) {
    const sig = Number(code.slice(0, 2));
    const exp = Number(code[2]);
    const ohms = sig * Math.pow(10, exp);
    return {
      valid: true,
      ohms,
      standard: "3-Digit SMD",
      tolerance: "±5%",
      explanation: `${sig} × 10^${exp} Ω.`,
    };
  }

  // 4-digit precision (e.g. 4701)
  if (/^\d{4}$/.test(code)) {
    const sig = Number(code.slice(0, 3));
    const exp = Number(code[3]);
    const ohms = sig * Math.pow(10, exp);
    return {
      valid: true,
      ohms,
      standard: "4-Digit Precision SMD",
      tolerance: "±1%",
      explanation: `${sig} × 10^${exp} Ω.`,
    };
  }

  return {
    valid: false,
    ohms: 0,
    standard: "",
    tolerance: "",
    explanation: `Unrecognized SMD resistor code "${code}". Try 3-digit (472), 4-digit (4701), R-notation (4R7), or EIA-96 (01C).`,
  };
}

function decodeCeramicCap(raw: string): {
  valid: boolean;
  pf: number;
  nf: number;
  uf: number;
  tolerance: string | null;
  explanation: string;
} {
  const code = raw.trim().toUpperCase();
  if (!code) {
    return { valid: false, pf: 0, nf: 0, uf: 0, tolerance: null, explanation: "Enter a 3-digit code like 104, 223K, or 471J." };
  }

  // R-notation pF (e.g. 4R7 = 4.7 pF)
  const rMatch = code.match(/^(\d*)R(\d+)([BCDFGJKMZ])?$/);
  if (rMatch) {
    const pf = Number.parseFloat(`${rMatch[1] || "0"}.${rMatch[2]}`);
    const tol = rMatch[3] ? `${rMatch[3]} (${CAP_TOLERANCES[rMatch[3]]})` : null;
    return {
      valid: true,
      pf,
      nf: pf / 1e3,
      uf: pf / 1e6,
      tolerance: tol,
      explanation: `Decimal pF notation: ${pf} pF.`,
    };
  }

  const m = code.match(/^(\d{2})(\d)([BCDFGJKMZ])?$/);
  if (m) {
    const sig = Number(m[1]);
    const multDigit = Number(m[2]);
    const mult =
      multDigit === 8 ? 0.01 : multDigit === 9 ? 0.1 : Math.pow(10, multDigit);
    const pf = sig * mult;
    const tol = m[3] ? `${m[3]} (${CAP_TOLERANCES[m[3]]})` : null;
    return {
      valid: true,
      pf,
      nf: pf / 1e3,
      uf: pf / 1e6,
      tolerance: tol,
      explanation:
        multDigit >= 8
          ? `${sig} × ${mult} pF`
          : `${sig} × 10^${multDigit} pF`,
    };
  }

  return {
    valid: false,
    pf: 0,
    nf: 0,
    uf: 0,
    tolerance: null,
    explanation: `Unrecognized ceramic capacitor code "${code}". Use 3 digits plus optional tolerance letter (e.g. 104, 223K, 471J).`,
  };
}

export default function SmdIcPinoutFinderTool() {
  const [activeTab, setActiveTab] = useState<RefTab>("smd");

  // --- Tab 1: SMD & Cap ---
  const [smdInput, setSmdInput] = useState("472");
  const [capInput, setCapInput] = useState("104K");

  const smdResult = useMemo(() => decodeSmdResistor(smdInput), [smdInput]);
  const capResult = useMemo(() => decodeCeramicCap(capInput), [capInput]);

  // --- Tab 2: PCB Trace Width & Battery Life ---
  const [traceCurrent, setTraceCurrent] = useState(2.0);
  const [copperOz, setCopperOz] = useState(1);
  const [tempRise, setTempRise] = useState(10);
  const [layerType, setLayerType] = useState<"external" | "internal">("external");

  const traceCalc = useMemo(() => {
    const I = Math.max(0.01, traceCurrent);
    const dT = Math.max(1, tempRise);
    const thicknessMil = Math.max(0.1, copperOz) * 1.378;
    const k = layerType === "external" ? 0.048 : 0.024;
    const b = 0.44;
    const c = 0.725;
    const areaSqMil = Math.pow(I / (k * Math.pow(dT, b)), 1 / c);
    const widthMil = areaSqMil / thicknessMil;
    const widthMm = widthMil * 0.0254;
    return { areaSqMil, widthMil, widthMm, thicknessUm: copperOz * 35 };
  }, [traceCurrent, copperOz, tempRise, layerType]);

  const [battMah, setBattMah] = useState(2000);
  const [activeMa, setActiveMa] = useState(80);
  const [activeSec, setActiveSec] = useState(2);
  const [sleepUa, setSleepUa] = useState(50);
  const [sleepSec, setSleepSec] = useState(58);
  const [battEffPct, setBattEffPct] = useState(85);

  const batteryCalc = useMemo(() => {
    const totalCycle = Math.max(0.001, activeSec + sleepSec);
    const sleepMa = Math.max(0, sleepUa) / 1000;
    const avgMa =
      (Math.max(0, activeMa) * Math.max(0, activeSec) +
        sleepMa * Math.max(0, sleepSec)) /
      totalCycle;
    const usableMah = Math.max(0, battMah) * (Math.min(100, Math.max(10, battEffPct)) / 100);
    const hours = avgMa > 0 ? usableMah / avgMa : 0;
    const days = hours / 24;
    const activeDuty = (Math.max(0, activeSec) / totalCycle) * 100;
    return { avgMa, hours, days, activeDuty };
  }, [battMah, activeMa, activeSec, sleepUa, sleepSec, battEffPct]);

  // --- Tab 3: Lab IC Quick Pinouts ---
  const [selectedIcId, setSelectedIcId] = useState<string>("ne555");
  const [selectedPinNum, setSelectedPinNum] = useState<number>(3);

  const activeIc = useMemo(
    () => IC_DATABASE.find((ic) => ic.id === selectedIcId) ?? IC_DATABASE[0],
    [selectedIcId]
  );

  const activePin = useMemo(
    () =>
      activeIc.pins.find((p) => p.number === selectedPinNum) ??
      activeIc.pins[0],
    [activeIc, selectedPinNum]
  );

  const handleSelectIc = (icId: string) => {
    setSelectedIcId(icId);
    setSelectedPinNum(1);
  };

  return (
    <div className="space-y-6">
      <div
        role="tablist"
        aria-label="SMD, PCB, and IC Pinout tabs"
        className="flex flex-wrap gap-1.5 rounded-xl border border-zinc-200 bg-zinc-100/80 p-1 dark:border-zinc-800 dark:bg-zinc-900"
      >
        {(
          [
            { id: "smd", label: "SMD Resistor & Cap Decoder", icon: Search },
            { id: "pcb", label: "PCB Trace Width & Battery", icon: BatteryCharging },
            { id: "pinouts", label: "Lab IC Quick Pinouts", icon: CircuitBoard },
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

      {/* TAB 1: SMD RESISTOR & CAP DECODER */}
      {activeTab === "smd" ? (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* SMD Resistor Card */}
          <div className="space-y-4 rounded-2xl border border-zinc-200 bg-zinc-50/60 p-5 dark:border-zinc-800 dark:bg-zinc-950/50">
            <div>
              <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                SMD Resistor Code Decoder
              </h3>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                Supports 3-digit (472), 4-digit (4701), R-notation (4R7), and EIA-96 (01C).
              </p>
            </div>

            <div className="flex items-center gap-4">
              <input
                type="text"
                value={smdInput}
                onChange={(e) => setSmdInput(e.target.value)}
                placeholder="e.g. 472, 4701, 4R7, 01C"
                aria-label="SMD resistor code"
                className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 font-mono text-base font-bold uppercase tracking-wider text-zinc-950 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50"
              />

              {/* Live Mini SMD Package SVG */}
              <svg
                viewBox="0 0 110 56"
                className="h-12 w-24 shrink-0"
                role="img"
                aria-label="SMD chip resistor visual"
              >
                <rect x={4} y={6} width={20} height={44} rx={3} fill="#d4d4d8" stroke="#71717a" strokeWidth={1.5} />
                <rect x={86} y={6} width={20} height={44} rx={3} fill="#d4d4d8" stroke="#71717a" strokeWidth={1.5} />
                <rect x={22} y={8} width={66} height={40} rx={2} fill="#18181b" />
                <text
                  x={55}
                  y={33}
                  textAnchor="middle"
                  fontSize={14}
                  fontFamily="monospace"
                  fontWeight={700}
                  fill="#fafafa"
                >
                  {smdInput.trim().toUpperCase().slice(0, 5) || "—"}
                </text>
              </svg>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {["472", "103", "4701", "4R7", "R22", "01C", "68B", "000"].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => setSmdInput(sample)}
                  className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 font-mono text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
                >
                  {sample}
                </button>
              ))}
            </div>

            {smdResult.valid ? (
              <div className="rounded-xl border border-zinc-900 bg-zinc-950 p-4 text-white dark:border-zinc-200 dark:bg-zinc-100 dark:text-zinc-950">
                <div className="flex items-center justify-between text-[11px] opacity-75">
                  <span>{smdResult.standard}</span>
                  <span className="font-mono">{smdResult.tolerance}</span>
                </div>
                <div className="mt-1 font-mono text-2xl font-bold">
                  {formatOhms(smdResult.ohms)}
                </div>
                <div className="mt-1 font-mono text-xs opacity-75">
                  {smdResult.explanation}
                </div>
              </div>
            ) : (
              <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                {smdResult.explanation}
              </p>
            )}
          </div>

          {/* Ceramic Capacitor Card */}
          <div className="space-y-4 rounded-2xl border border-zinc-200 bg-zinc-50/60 p-5 dark:border-zinc-800 dark:bg-zinc-950/50">
            <div>
              <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                Ceramic Capacitor Code Decoder
              </h3>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                Decode 3-digit EIA codes (104, 223, 471) + optional tolerance letters (J, K, M).
              </p>
            </div>

            <div className="flex items-center gap-4">
              <input
                type="text"
                value={capInput}
                onChange={(e) => setCapInput(e.target.value)}
                placeholder="e.g. 104, 223K, 471J"
                aria-label="Ceramic capacitor code"
                className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 font-mono text-base font-bold uppercase tracking-wider text-zinc-950 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50"
              />
              {/* Mini Ceramic Disc Cap SVG */}
              <svg
                viewBox="0 0 64 64"
                className="h-14 w-14 shrink-0"
                role="img"
                aria-label="Ceramic disc capacitor visual"
              >
                <line x1={22} y1={42} x2={22} y2={62} stroke="#a1a1aa" strokeWidth={2.5} />
                <line x1={42} y1={42} x2={42} y2={62} stroke="#a1a1aa" strokeWidth={2.5} />
                <circle cx={32} cy={26} r={22} fill="#eab308" stroke="#a16207" strokeWidth={1.8} />
                <text
                  x={32}
                  y={30}
                  textAnchor="middle"
                  fontSize={11}
                  fontFamily="monospace"
                  fontWeight={700}
                  fill="#18181b"
                >
                  {capInput.trim().toUpperCase().slice(0, 4) || "—"}
                </text>
              </svg>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {["104", "104K", "223", "471J", "102", "220", "105M", "4R7"].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => setCapInput(sample)}
                  className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 font-mono text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
                >
                  {sample}
                </button>
              ))}
            </div>

            {capResult.valid ? (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
                    <div className="text-[10px] font-medium text-zinc-500">Picofarads</div>
                    <div className="mt-1 font-mono text-sm font-bold text-zinc-950 dark:text-zinc-50">
                      {Number(capResult.pf.toPrecision(5)).toLocaleString()} pF
                    </div>
                  </div>
                  <div className="rounded-xl border border-zinc-900 bg-zinc-950 p-3 text-white dark:border-zinc-200 dark:bg-zinc-100 dark:text-zinc-950">
                    <div className="text-[10px] opacity-75">Nanofarads</div>
                    <div className="mt-1 font-mono text-sm font-bold">
                      {Number(capResult.nf.toPrecision(5))} nF
                    </div>
                  </div>
                  <div className="rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
                    <div className="text-[10px] font-medium text-zinc-500">Microfarads</div>
                    <div className="mt-1 font-mono text-sm font-bold text-emerald-700 dark:text-emerald-400">
                      {Number(capResult.uf.toPrecision(5))} µF
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 font-mono text-xs dark:border-zinc-800 dark:bg-zinc-900">
                  <span className="text-zinc-500">{capResult.explanation}</span>
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                    Tol: {capResult.tolerance ?? "Unspecified"}
                  </span>
                </div>
              </div>
            ) : (
              <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                {capResult.explanation}
              </p>
            )}

            <div className="flex flex-wrap gap-1.5 border-t border-zinc-200/80 pt-3 font-mono text-[10px] text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
              <span>Common tolerances:</span>
              <span className="rounded bg-white px-1.5 py-0.5 dark:bg-zinc-900">J = ±5%</span>
              <span className="rounded bg-white px-1.5 py-0.5 dark:bg-zinc-900">K = ±10%</span>
              <span className="rounded bg-white px-1.5 py-0.5 dark:bg-zinc-900">M = ±20%</span>
              <span className="rounded bg-white px-1.5 py-0.5 dark:bg-zinc-900">Z = +80/−20%</span>
            </div>
          </div>
        </div>
      ) : null}

      {/* TAB 2: PCB TRACE WIDTH & BATTERY LIFE */}
      {activeTab === "pcb" ? (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* IPC-2221 PCB Trace Width */}
          <div className="space-y-4 rounded-2xl border border-zinc-200 bg-zinc-50/60 p-5 dark:border-zinc-800 dark:bg-zinc-950/50">
            <div>
              <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                IPC-2221 PCB Trace Width Calculator
              </h3>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                Size copper traces safely for current and allowable temperature rise.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="pcb-curr" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Trace Current (A)
                </label>
                <input
                  id="pcb-curr"
                  type="number"
                  step="0.1"
                  min="0.05"
                  value={traceCurrent}
                  onChange={(e) => setTraceCurrent(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm font-semibold dark:border-zinc-800 dark:bg-zinc-900"
                />
              </div>
              <div>
                <label htmlFor="pcb-dt" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Max Temp Rise ΔT (°C)
                </label>
                <input
                  id="pcb-dt"
                  type="number"
                  step="1"
                  min="1"
                  value={tempRise}
                  onChange={(e) => setTempRise(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm font-semibold dark:border-zinc-800 dark:bg-zinc-900"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Copper Weight
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {[0.5, 1, 2].map((oz) => (
                    <button
                      key={oz}
                      type="button"
                      onClick={() => setCopperOz(oz)}
                      className={cn(
                        "rounded-lg border py-2 font-mono text-xs font-semibold transition-colors",
                        copperOz === oz
                          ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                          : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
                      )}
                    >
                      {oz} oz
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  PCB Layer
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(["external", "internal"] as const).map((layer) => (
                    <button
                      key={layer}
                      type="button"
                      onClick={() => setLayerType(layer)}
                      className={cn(
                        "rounded-lg border py-2 text-xs font-semibold capitalize transition-colors",
                        layerType === layer
                          ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                          : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
                      )}
                    >
                      {layer}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="rounded-xl border border-zinc-900 bg-zinc-950 p-4 text-white dark:border-zinc-200 dark:bg-zinc-100 dark:text-zinc-950">
                <div className="text-[11px] opacity-75">Min Trace Width (mm)</div>
                <div className="mt-1 font-mono text-2xl font-bold">
                  {traceCalc.widthMm.toFixed(3)} mm
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
                <div className="text-[11px] text-zinc-500">Min Trace Width (mil)</div>
                <div className="mt-1 font-mono text-2xl font-bold text-emerald-700 dark:text-emerald-400">
                  {traceCalc.widthMil.toFixed(1)} mil
                </div>
              </div>
            </div>

            <p className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
              Copper thickness: {traceCalc.thicknessUm} µm · Cross-section: {traceCalc.areaSqMil.toFixed(1)} mil²
            </p>
          </div>

          {/* IoT Battery Runtime Estimator */}
          <div className="space-y-4 rounded-2xl border border-zinc-200 bg-zinc-50/60 p-5 dark:border-zinc-800 dark:bg-zinc-950/50">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                  IoT Battery Life Estimator
                </h3>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  Duty-cycled active + deep-sleep runtime for ESP32 / STM32 / Arduino nodes.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                { label: "CR2032 (220mAh)", mah: 220 },
                { label: "LiPo (1000mAh)", mah: 1000 },
                { label: "18650 (2600mAh)", mah: 2600 },
              ].map((b) => (
                <button
                  key={b.label}
                  type="button"
                  onClick={() => setBattMah(b.mah)}
                  className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 font-mono text-[11px] text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
                >
                  {b.label}
                </button>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="batt-mah" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Battery Capacity (mAh)
                </label>
                <input
                  id="batt-mah"
                  type="number"
                  min={10}
                  value={battMah}
                  onChange={(e) => setBattMah(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-xs font-semibold dark:border-zinc-800 dark:bg-zinc-900"
                />
              </div>
              <div>
                <label htmlFor="batt-eff" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Usable Factor (%)
                </label>
                <input
                  id="batt-eff"
                  type="number"
                  min={10}
                  max={100}
                  value={battEffPct}
                  onChange={(e) => setBattEffPct(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-xs font-semibold dark:border-zinc-800 dark:bg-zinc-900"
                />
              </div>
              <div>
                <label htmlFor="batt-act-ma" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Active Current (mA)
                </label>
                <input
                  id="batt-act-ma"
                  type="number"
                  step="any"
                  min={0}
                  value={activeMa}
                  onChange={(e) => setActiveMa(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-xs font-semibold dark:border-zinc-800 dark:bg-zinc-900"
                />
              </div>
              <div>
                <label htmlFor="batt-act-s" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Active Time / Cycle (s)
                </label>
                <input
                  id="batt-act-s"
                  type="number"
                  step="any"
                  min={0}
                  value={activeSec}
                  onChange={(e) => setActiveSec(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-xs font-semibold dark:border-zinc-800 dark:bg-zinc-900"
                />
              </div>
              <div>
                <label htmlFor="batt-slp-ua" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Sleep Current (µA)
                </label>
                <input
                  id="batt-slp-ua"
                  type="number"
                  step="any"
                  min={0}
                  value={sleepUa}
                  onChange={(e) => setSleepUa(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-xs font-semibold dark:border-zinc-800 dark:bg-zinc-900"
                />
              </div>
              <div>
                <label htmlFor="batt-slp-s" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Sleep Time / Cycle (s)
                </label>
                <input
                  id="batt-slp-s"
                  type="number"
                  step="any"
                  min={0}
                  value={sleepSec}
                  onChange={(e) => setSleepSec(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-xs font-semibold dark:border-zinc-800 dark:bg-zinc-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 pt-1">
              <div className="rounded-xl border border-zinc-900 bg-zinc-950 p-3 text-white dark:border-zinc-200 dark:bg-zinc-100 dark:text-zinc-950">
                <div className="text-[10px] opacity-75">Est. Days</div>
                <div className="mt-1 font-mono text-lg font-bold">
                  {batteryCalc.days >= 365
                    ? `${(batteryCalc.days / 365).toFixed(1)} yr`
                    : `${batteryCalc.days.toFixed(1)} d`}
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
                <div className="text-[10px] text-zinc-500">Est. Hours</div>
                <div className="mt-1 font-mono text-lg font-bold text-emerald-700 dark:text-emerald-400">
                  {Math.round(batteryCalc.hours).toLocaleString()} h
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
                <div className="text-[10px] text-zinc-500">Avg Current</div>
                <div className="mt-1 font-mono text-sm font-bold">
                  {batteryCalc.avgMa < 1
                    ? `${(batteryCalc.avgMa * 1000).toFixed(1)} µA`
                    : `${batteryCalc.avgMa.toFixed(2)} mA`}
                </div>
                <div className="font-mono text-[9px] text-zinc-400">
                  {batteryCalc.activeDuty.toFixed(1)}% active
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* TAB 3: LAB IC QUICK PINOUTS (SVG) */}
      {activeTab === "pinouts" ? (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2">
            {IC_DATABASE.map((ic) => (
              <button
                key={ic.id}
                type="button"
                onClick={() => handleSelectIc(ic.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 font-mono text-xs font-semibold transition-colors",
                  activeIc.id === ic.id
                    ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                    : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
                )}
              >
                <Cpu className="h-3.5 w-3.5" />
                {ic.name}
              </button>
            ))}
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Interactive IC Pinout SVG */}
            <div className="flex flex-col items-center justify-center rounded-2xl border border-zinc-200 bg-white p-6 lg:col-span-6 dark:border-zinc-800 dark:bg-zinc-950/60">
              <div className="mb-3 text-center">
                <h3 className="font-mono text-base font-bold text-zinc-950 dark:text-zinc-50">
                  {activeIc.name}
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {activeIc.subtitle} · Click or hover any pin
                </p>
              </div>

              {activeIc.packageType === "DIP" ? (
                (() => {
                  const total = activeIc.pins.length;
                  const half = total / 2;
                  const leftPins = activeIc.pins.slice(0, half);
                  const rightPins = activeIc.pins.slice(half).reverse(); // Top-to-bottom on right side
                  const rowPitch = 34;
                  const bodyTop = 26;
                  const bodyH = half * rowPitch + 20;
                  const svgH = bodyTop + bodyH + 24;
                  const bodyX = 116;
                  const bodyW = 108;

                  return (
                    <svg
                      viewBox={`0 0 340 ${svgH}`}
                      className="h-auto w-full max-w-[340px]"
                      role="img"
                      aria-label={`${activeIc.name} interactive DIP pinout diagram`}
                    >
                      {/* IC Body */}
                      <rect
                        x={bodyX}
                        y={bodyTop}
                        width={bodyW}
                        height={bodyH}
                        rx={8}
                        className="fill-zinc-900 stroke-zinc-700 dark:fill-zinc-800 dark:stroke-zinc-600"
                        strokeWidth={2}
                      />
                      {/* Top Notch */}
                      <path
                        d={`M ${bodyX + bodyW / 2 - 14} ${bodyTop} A 14 14 0 0 0 ${bodyX + bodyW / 2 + 14} ${bodyTop}`}
                        fill="none"
                        stroke="#a1a1aa"
                        strokeWidth={2}
                      />
                      {/* Pin 1 Dot */}
                      <circle cx={bodyX + 16} cy={bodyTop + 18} r={4} fill="#a1a1aa" />
                      {/* Center label */}
                      <text
                        x={bodyX + bodyW / 2}
                        y={bodyTop + bodyH / 2 + 4}
                        textAnchor="middle"
                        fontSize={13}
                        fontFamily="monospace"
                        fontWeight={700}
                        fill="#f4f4f5"
                      >
                        {activeIc.name.split(" ")[0]}
                      </text>

                      {/* Left Side Pins (1 .. N/2) */}
                      {leftPins.map((pin, idx) => {
                        const cy = bodyTop + 26 + idx * rowPitch;
                        const selected = activePin.number === pin.number;
                        const fill = PIN_TYPE_STYLE[pin.type].svgFill;
                        return (
                          <g
                            key={pin.number}
                            onClick={() => setSelectedPinNum(pin.number)}
                            onMouseEnter={() => setSelectedPinNum(pin.number)}
                            className="cursor-pointer"
                          >
                            <rect
                              x={bodyX - 24}
                              y={cy - 9}
                              width={24}
                              height={18}
                              rx={3}
                              fill={selected ? fill : "#d4d4d8"}
                              stroke={selected ? "#18181b" : "#71717a"}
                              strokeWidth={selected ? 1.8 : 1}
                            />
                            <text
                              x={bodyX - 12}
                              y={cy + 4}
                              textAnchor="middle"
                              fontSize={10}
                              fontFamily="monospace"
                              fontWeight={700}
                              fill={selected ? "#ffffff" : "#18181b"}
                            >
                              {pin.number}
                            </text>
                            <text
                              x={bodyX - 32}
                              y={cy + 4}
                              textAnchor="end"
                              fontSize={11}
                              fontFamily="monospace"
                              fontWeight={selected ? 700 : 500}
                              fill={selected ? fill : "currentColor"}
                              className="text-zinc-700 dark:text-zinc-300"
                            >
                              {pin.name}
                            </text>
                          </g>
                        );
                      })}

                      {/* Right Side Pins (N down to N/2+1) */}
                      {rightPins.map((pin, idx) => {
                        const cy = bodyTop + 26 + idx * rowPitch;
                        const selected = activePin.number === pin.number;
                        const fill = PIN_TYPE_STYLE[pin.type].svgFill;
                        return (
                          <g
                            key={pin.number}
                            onClick={() => setSelectedPinNum(pin.number)}
                            onMouseEnter={() => setSelectedPinNum(pin.number)}
                            className="cursor-pointer"
                          >
                            <rect
                              x={bodyX + bodyW}
                              y={cy - 9}
                              width={24}
                              height={18}
                              rx={3}
                              fill={selected ? fill : "#d4d4d8"}
                              stroke={selected ? "#18181b" : "#71717a"}
                              strokeWidth={selected ? 1.8 : 1}
                            />
                            <text
                              x={bodyX + bodyW + 12}
                              y={cy + 4}
                              textAnchor="middle"
                              fontSize={10}
                              fontFamily="monospace"
                              fontWeight={700}
                              fill={selected ? "#ffffff" : "#18181b"}
                            >
                              {pin.number}
                            </text>
                            <text
                              x={bodyX + bodyW + 32}
                              y={cy + 4}
                              textAnchor="start"
                              fontSize={11}
                              fontFamily="monospace"
                              fontWeight={selected ? 700 : 500}
                              fill={selected ? fill : "currentColor"}
                              className="text-zinc-700 dark:text-zinc-300"
                            >
                              {pin.name}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  );
                })()
              ) : (
                /* TO-220 Package (LM7805) */
                <svg
                  viewBox="0 0 260 220"
                  className="h-auto w-full max-w-[260px]"
                  role="img"
                  aria-label="LM7805 TO-220 interactive pinout diagram"
                >
                  {/* Metal Heatsink Tab */}
                  <rect x={60} y={12} width={140} height={46} rx={4} fill="#d4d4d8" stroke="#71717a" strokeWidth={1.8} />
                  <circle cx={130} cy={35} r={12} className="fill-white dark:fill-zinc-950" stroke="#71717a" strokeWidth={1.8} />
                  {/* Epoxy Body */}
                  <rect x={60} y={56} width={140} height={68} rx={4} className="fill-zinc-900 dark:fill-zinc-800" stroke="#52525b" strokeWidth={1.8} />
                  <text x={130} y={96} textAnchor="middle" fontSize={16} fontFamily="monospace" fontWeight={700} fill="#f4f4f5">
                    LM7805
                  </text>

                  {activeIc.pins.map((pin, idx) => {
                    const cx = 86 + idx * 44;
                    const selected = activePin.number === pin.number;
                    const fill = PIN_TYPE_STYLE[pin.type].svgFill;
                    return (
                      <g
                        key={pin.number}
                        onClick={() => setSelectedPinNum(pin.number)}
                        onMouseEnter={() => setSelectedPinNum(pin.number)}
                        className="cursor-pointer"
                      >
                        <rect
                          x={cx - 8}
                          y={124}
                          width={16}
                          height={58}
                          rx={2}
                          fill={selected ? fill : "#d4d4d8"}
                          stroke={selected ? "#18181b" : "#71717a"}
                          strokeWidth={selected ? 1.8 : 1}
                        />
                        <text
                          x={cx}
                          y={156}
                          textAnchor="middle"
                          fontSize={11}
                          fontFamily="monospace"
                          fontWeight={700}
                          fill={selected ? "#ffffff" : "#18181b"}
                        >
                          {pin.number}
                        </text>
                        <text
                          x={cx}
                          y={202}
                          textAnchor="middle"
                          fontSize={12}
                          fontFamily="monospace"
                          fontWeight={700}
                          fill={selected ? fill : "currentColor"}
                          className="text-zinc-700 dark:text-zinc-300"
                        >
                          {pin.name}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              )}
            </div>

            {/* Pin Details + Quick Table */}
            <div className="space-y-4 lg:col-span-6">
              <div className="rounded-2xl border border-zinc-200 bg-zinc-50/70 p-5 dark:border-zinc-800 dark:bg-zinc-950/60">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-950 font-mono text-sm font-bold text-white dark:bg-zinc-100 dark:text-zinc-950">
                      {activePin.number}
                    </span>
                    <div>
                      <div className="font-mono text-base font-bold text-zinc-950 dark:text-zinc-50">
                        Pin {activePin.number} · {activePin.name}
                      </div>
                    </div>
                  </div>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                      PIN_TYPE_STYLE[activePin.type].badge
                    )}
                  >
                    <span className={cn("h-1.5 w-1.5 rounded-full", PIN_TYPE_STYLE[activePin.type].dot)} />
                    {activePin.type}
                  </span>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                  {activePin.note}
                </p>
              </div>

              <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/60 px-4 py-3 text-xs leading-relaxed text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
                <strong className="font-semibold">Lab Note: </strong>
                {activeIc.quickTip}
              </div>

              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {activeIc.pins.map((pin) => {
                  const selected = activePin.number === pin.number;
                  return (
                    <button
                      key={pin.number}
                      type="button"
                      onClick={() => setSelectedPinNum(pin.number)}
                      className={cn(
                        "flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-left font-mono text-[11px] transition-colors",
                        selected
                          ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                          : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
                      )}
                    >
                      <span className={cn("h-2 w-2 shrink-0 rounded-full", PIN_TYPE_STYLE[pin.type].dot)} />
                      <span className="font-bold">{pin.number}</span>
                      <span className="truncate opacity-80">{pin.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
