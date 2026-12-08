"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Papa from "papaparse";
import {
  ClipboardPaste,
  Download,
  FileCode2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { useFileHandoff } from "@/context/FileHandoffContext";
import { cn } from "@/lib/utils";

type PlotMode = "scatter-fit" | "smooth-curve" | "line-markers";

interface DataRow {
  id: string;
  x: string;
  y: string;
}

interface NumericPoint {
  x: number;
  y: number;
}

interface RegressionStats {
  slope: number;
  intercept: number;
  rSquared: number;
  equation: string;
}

interface DatasetPreset {
  title: string;
  xLabel: string;
  xUnit: string;
  yLabel: string;
  yUnit: string;
  mode: PlotMode;
  showTrendline: boolean;
  points: Array<[number, number]>;
}

const OHMS_LAW_PRESET: DatasetPreset = {
  title: "V–I Characteristics of a Carbon Resistor (Ohm's Law)",
  xLabel: "Voltage",
  xUnit: "V",
  yLabel: "Current",
  yUnit: "mA",
  mode: "scatter-fit",
  showTrendline: true,
  points: [
    [0, 0.0],
    [1, 2.1],
    [2, 4.3],
    [3, 6.2],
    [4, 8.5],
    [5, 10.4],
    [6, 12.7],
    [7, 14.6],
    [8, 16.9],
  ],
};

const RC_CHARGING_PRESET: DatasetPreset = {
  title: "RC Circuit Capacitor Charging Curve",
  xLabel: "Time",
  xUnit: "s",
  yLabel: "Capacitor Voltage",
  yUnit: "V",
  mode: "smooth-curve",
  showTrendline: false,
  points: [
    [0, 0.0],
    [2, 1.65],
    [4, 2.75],
    [6, 3.49],
    [8, 3.99],
    [10, 4.32],
    [12, 4.55],
    [15, 4.75],
    [20, 4.91],
  ],
};

let rowIdCounter = 0;
function makeRow(x: string | number, y: string | number): DataRow {
  rowIdCounter += 1;
  return {
    id: `row-${rowIdCounter}`,
    x: String(x),
    y: String(y),
  };
}

function parseDelimitedReadings(raw: string): {
  rows: DataRow[];
  detectedXLabel?: string;
  detectedYLabel?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { rows: [] };

  const parsed = Papa.parse<string[]>(trimmed, {
    skipEmptyLines: true,
  });

  const dataRows = parsed.data.filter(
    (cells) => Array.isArray(cells) && cells.length >= 2
  );
  if (dataRows.length === 0) {
    // Fallback for whitespace-separated columns
    const lines = trimmed.split(/\r?\n/);
    const fallbackRows: DataRow[] = [];
    for (const line of lines) {
      const parts = line.trim().split(/[\t,; ]+/).filter(Boolean);
      if (parts.length >= 2) {
        const nx = Number(parts[0]);
        const ny = Number(parts[1]);
        if (Number.isFinite(nx) && Number.isFinite(ny)) {
          fallbackRows.push(makeRow(nx, ny));
        }
      }
    }
    return { rows: fallbackRows };
  }

  let startIndex = 0;
  let detectedXLabel: string | undefined;
  let detectedYLabel: string | undefined;

  const firstX = Number(String(dataRows[0][0]).trim());
  const firstY = Number(String(dataRows[0][1]).trim());
  if (!Number.isFinite(firstX) || !Number.isFinite(firstY)) {
    detectedXLabel = String(dataRows[0][0]).trim() || undefined;
    detectedYLabel = String(dataRows[0][1]).trim() || undefined;
    startIndex = 1;
  }

  const rows: DataRow[] = [];
  for (let i = startIndex; i < dataRows.length; i++) {
    const xRaw = String(dataRows[i][0]).trim();
    const yRaw = String(dataRows[i][1]).trim();
    if (xRaw === "" && yRaw === "") continue;
    const nx = Number(xRaw);
    const ny = Number(yRaw);
    if (Number.isFinite(nx) && Number.isFinite(ny)) {
      rows.push(makeRow(nx, ny));
    }
  }

  return { rows, detectedXLabel, detectedYLabel };
}

function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return "0";
  const abs = Math.abs(n);
  if (abs === 0) return "0";
  if (abs >= 10000 || abs < 0.001) return n.toExponential(2);
  if (abs >= 100) return Number(n.toFixed(1)).toString();
  if (abs >= 10) return Number(n.toFixed(2)).toString();
  return Number(n.toFixed(3)).toString();
}

function computeLinearRegression(points: NumericPoint[]): RegressionStats | null {
  const n = points.length;
  if (n < 2) return null;

  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumX2 = 0;

  for (const pt of points) {
    sumX += pt.x;
    sumY += pt.y;
    sumXY += pt.x * pt.y;
    sumX2 += pt.x * pt.x;
  }

  const denom = n * sumX2 - sumX * sumX;
  if (Math.abs(denom) < 1e-12) return null;

  const slope = (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;

  const meanY = sumY / n;
  let ssTot = 0;
  let ssRes = 0;
  for (const pt of points) {
    const predicted = slope * pt.x + intercept;
    ssTot += (pt.y - meanY) ** 2;
    ssRes += (pt.y - predicted) ** 2;
  }

  const rSquared = ssTot < 1e-12 ? 1 : Math.max(0, Math.min(1, 1 - ssRes / ssTot));
  const sign = intercept >= 0 ? "+" : "-";
  const equation = `y = ${formatNumber(slope)}x ${sign} ${formatNumber(Math.abs(intercept))}`;

  return { slope, intercept, rSquared, equation };
}

function computeNiceAxis(minVal: number, maxVal: number, tickCount = 6): {
  min: number;
  max: number;
  ticks: number[];
} {
  let lo = minVal;
  let hi = maxVal;
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
    lo = 0;
    hi = 10;
  }
  if (lo === hi) {
    const pad = lo === 0 ? 1 : Math.abs(lo) * 0.2;
    lo -= pad;
    hi += pad;
  }

  const span = hi - lo;
  const paddedLo = lo > 0 && lo - span * 0.08 <= 0 ? 0 : lo - span * 0.06;
  const paddedHi = hi + span * 0.08;
  const rawStep = (paddedHi - paddedLo) / Math.max(2, tickCount - 1);
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const normalized = rawStep / magnitude;

  let niceStep: number;
  if (normalized <= 1) niceStep = 1 * magnitude;
  else if (normalized <= 2) niceStep = 2 * magnitude;
  else if (normalized <= 2.5) niceStep = 2.5 * magnitude;
  else if (normalized <= 5) niceStep = 5 * magnitude;
  else niceStep = 10 * magnitude;

  const niceMin = Math.floor(paddedLo / niceStep) * niceStep;
  const niceMax = Math.ceil(paddedHi / niceStep) * niceStep;
  const ticks: number[] = [];
  for (
    let val = niceMin;
    val <= niceMax + niceStep * 0.001 && ticks.length < 16;
    val += niceStep
  ) {
    ticks.push(Math.abs(val) < 1e-10 ? 0 : Number(val.toPrecision(10)));
  }
  return { min: niceMin, max: niceMax, ticks };
}

function buildSmoothSvgPath(pts: Array<{ px: number; py: number }>): string {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M ${pts[0].px} ${pts[0].py}`;
  if (pts.length === 2) {
    return `M ${pts[0].px} ${pts[0].py} L ${pts[1].px} ${pts[1].py}`;
  }

  let d = `M ${pts[0].px.toFixed(2)} ${pts[0].py.toFixed(2)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];

    const cp1x = p1.px + (p2.px - p0.px) / 6;
    const cp1y = p1.py + (p2.py - p0.py) / 6;
    const cp2x = p2.px - (p3.px - p1.px) / 6;
    const cp2y = p2.py - (p3.py - p1.py) / 6;

    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.px.toFixed(2)} ${p2.py.toFixed(2)}`;
  }
  return d;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const SVG_WIDTH = 800;
const SVG_HEIGHT = 520;
const MARGIN = { top: 64, right: 36, bottom: 72, left: 82 };
const PLOT_W = SVG_WIDTH - MARGIN.left - MARGIN.right;
const PLOT_H = SVG_HEIGHT - MARGIN.top - MARGIN.bottom;

export default function LabGraphPlotterTool() {
  const { stagedText, consumeStagedData } = useFileHandoff();

  const initialParsed = useMemo(
    () => (stagedText ? parseDelimitedReadings(stagedText) : null),
    [stagedText]
  );

  const [rows, setRows] = useState<DataRow[]>(() =>
    initialParsed && initialParsed.rows.length > 0
      ? initialParsed.rows
      : OHMS_LAW_PRESET.points.map(([x, y]) => makeRow(x, y))
  );
  const [title, setTitle] = useState(() =>
    initialParsed && initialParsed.rows.length > 0
      ? "Experimental Lab Data"
      : OHMS_LAW_PRESET.title
  );
  const [xLabel, setXLabel] = useState(
    () => initialParsed?.detectedXLabel ?? OHMS_LAW_PRESET.xLabel
  );
  const [xUnit, setXUnit] = useState(() =>
    initialParsed && initialParsed.rows.length > 0 ? "" : OHMS_LAW_PRESET.xUnit
  );
  const [yLabel, setYLabel] = useState(
    () => initialParsed?.detectedYLabel ?? OHMS_LAW_PRESET.yLabel
  );
  const [yUnit, setYUnit] = useState(() =>
    initialParsed && initialParsed.rows.length > 0 ? "" : OHMS_LAW_PRESET.yUnit
  );
  const [plotMode, setPlotMode] = useState<PlotMode>(OHMS_LAW_PRESET.mode);
  const [showGrid, setShowGrid] = useState(true);
  const [showTrendline, setShowTrendline] = useState(true);
  const [showEquationBox, setShowEquationBox] = useState(true);
  const [pasteDrawerOpen, setPasteDrawerOpen] = useState(false);
  const [pasteBuffer, setPasteBuffer] = useState("");
  const [importNotice, setImportNotice] = useState<string | null>(null);

  const svgRef = useRef<SVGSVGElement>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);

  const applyCsvText = useCallback((raw: string, sourceLabel: string) => {
    const parsed = parseDelimitedReadings(raw);
    if (parsed.rows.length === 0) {
      setImportNotice(
        "No numeric X, Y pairs found. Make sure each row has at least two numeric columns."
      );
      return;
    }
    setRows(parsed.rows);
    if (parsed.detectedXLabel) setXLabel(parsed.detectedXLabel);
    if (parsed.detectedYLabel) setYLabel(parsed.detectedYLabel);
    setImportNotice(
      `Loaded ${parsed.rows.length} readings from ${sourceLabel}.`
    );
  }, []);

  useEffect(() => {
    const staged = consumeStagedData();
    if (staged.text) return;
    const csvFile = staged.files.find(
      (file) =>
        file.type === "text/csv" ||
        file.type === "text/plain" ||
        /\.(csv|tsv|txt)$/i.test(file.name)
    );
    if (!csvFile) return;

    let cancelled = false;
    void csvFile
      .text()
      .then((content) => {
        if (!cancelled) {
          applyCsvText(content, csvFile.name);
        }
      })
      .catch(() => {
        // Ignore unreadable file
      });
    return () => {
      cancelled = true;
    };
  }, [consumeStagedData, applyCsvText]);

  const numericPoints = useMemo<NumericPoint[]>(() => {
    const pts: NumericPoint[] = [];
    for (const row of rows) {
      if (row.x.trim() === "" || row.y.trim() === "") continue;
      const x = Number(row.x);
      const y = Number(row.y);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        pts.push({ x, y });
      }
    }
    return pts;
  }, [rows]);

  const sortedPoints = useMemo(
    () => [...numericPoints].sort((a, b) => a.x - b.x),
    [numericPoints]
  );

  const regression = useMemo(
    () => computeLinearRegression(numericPoints),
    [numericPoints]
  );

  const chartGeometry = useMemo(() => {
    if (sortedPoints.length === 0) {
      return {
        xAxis: computeNiceAxis(0, 10),
        yAxis: computeNiceAxis(0, 10),
        mappedPoints: [] as Array<{ x: number; y: number; px: number; py: number }>,
        trendCoords: null as { x1: number; y1: number; x2: number; y2: number } | null,
      };
    }

    const xs = sortedPoints.map((p) => p.x);
    const ys = sortedPoints.map((p) => p.y);
    const xAxis = computeNiceAxis(Math.min(...xs), Math.max(...xs));
    const yAxis = computeNiceAxis(Math.min(...ys), Math.max(...ys));

    const mapX = (val: number) =>
      MARGIN.left + ((val - xAxis.min) / (xAxis.max - xAxis.min)) * PLOT_W;
    const mapY = (val: number) =>
      MARGIN.top + PLOT_H - ((val - yAxis.min) / (yAxis.max - yAxis.min)) * PLOT_H;

    const mappedPoints = sortedPoints.map((pt) => ({
      ...pt,
      px: mapX(pt.x),
      py: mapY(pt.y),
    }));

    let trendCoords: { x1: number; y1: number; x2: number; y2: number } | null =
      null;
    if (regression) {
      const rx1 = sortedPoints[0].x;
      const rx2 = sortedPoints[sortedPoints.length - 1].x;
      const ry1 = regression.slope * rx1 + regression.intercept;
      const ry2 = regression.slope * rx2 + regression.intercept;
      trendCoords = {
        x1: mapX(rx1),
        y1: mapY(ry1),
        x2: mapX(rx2),
        y2: mapY(ry2),
      };
    }

    return { xAxis, yAxis, mappedPoints, trendCoords };
  }, [sortedPoints, regression]);

  const loadPreset = (preset: DatasetPreset, notice?: string) => {
    setRows(preset.points.map(([x, y]) => makeRow(x, y)));
    setTitle(preset.title);
    setXLabel(preset.xLabel);
    setXUnit(preset.xUnit);
    setYLabel(preset.yLabel);
    setYUnit(preset.yUnit);
    setPlotMode(preset.mode);
    setShowTrendline(preset.showTrendline);
    setShowEquationBox(true);
    setImportNotice(notice ?? null);
  };

  const handleRowChange = (id: string, field: "x" | "y", value: string) => {
    setRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, [field]: value } : row))
    );
  };

  const handleTablePaste = (event: React.ClipboardEvent<HTMLDivElement>) => {
    const text = event.clipboardData.getData("text/plain");
    if (text && (text.includes("\n") || text.includes("\t") || text.includes(","))) {
      const parsed = parseDelimitedReadings(text);
      if (parsed.rows.length >= 2) {
        event.preventDefault();
        setRows(parsed.rows);
        if (parsed.detectedXLabel) setXLabel(parsed.detectedXLabel);
        if (parsed.detectedYLabel) setYLabel(parsed.detectedYLabel);
        setImportNotice(`Pasted ${parsed.rows.length} readings from clipboard.`);
      }
    }
  };

  const serializeStandaloneSvg = (): string | null => {
    const svgEl = svgRef.current;
    if (!svgEl) return null;
    const serializer = new XMLSerializer();
    let source = serializer.serializeToString(svgEl);
    if (!source.includes('xmlns="http://www.w3.org/2000/svg"')) {
      source = source.replace(
        "<svg",
        '<svg xmlns="http://www.w3.org/2000/svg"'
      );
    }
    return `<?xml version="1.0" encoding="UTF-8"?>\n${source}`;
  };

  const handleDownloadSvg = () => {
    const svgMarkup = serializeStandaloneSvg();
    if (!svgMarkup) return;
    const slugTitle =
      title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "")
        .slice(0, 40) || "lab-graph";
    downloadBlob(
      new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" }),
      `${slugTitle}.svg`
    );
  };

  const handleDownloadPng = () => {
    const svgMarkup = serializeStandaloneSvg();
    if (!svgMarkup) return;

    const svgBlob = new Blob([svgMarkup], {
      type: "image/svg+xml;charset=utf-8",
    });
    const url = URL.createObjectURL(svgBlob);
    const img = new window.Image();

    img.onload = () => {
      const scale = 3;
      const canvas = document.createElement("canvas");
      canvas.width = SVG_WIDTH * scale;
      canvas.height = SVG_HEIGHT * scale;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0, SVG_WIDTH, SVG_HEIGHT);
      }
      URL.revokeObjectURL(url);
      canvas.toBlob((blob) => {
        if (!blob) return;
        const slugTitle =
          title
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/(^-|-$)/g, "")
            .slice(0, 40) || "lab-graph";
        downloadBlob(blob, `${slugTitle}-print.png`);
      }, "image/png");
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const xAxisFullLabel = xUnit.trim() ? `${xLabel} (${xUnit.trim()})` : xLabel;
  const yAxisFullLabel = yUnit.trim() ? `${yLabel} (${yUnit.trim()})` : yLabel;
  const shouldDrawTrendline =
    (showTrendline || plotMode === "scatter-fit") &&
    chartGeometry.trendCoords !== null &&
    regression !== null;

  const polylineString = chartGeometry.mappedPoints
    .map((p) => `${p.px.toFixed(2)},${p.py.toFixed(2)}`)
    .join(" ");
  const smoothPathString = buildSmoothSvgPath(chartGeometry.mappedPoints);

  return (
    <div className="space-y-6">
      <input
        ref={csvInputRef}
        type="file"
        accept=".csv,.tsv,.txt,text/csv,text/plain"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) {
            void file.text().then((content) => applyCsvText(content, file.name));
          }
          event.target.value = "";
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Enter X–Y readings, import CSV, or test with sample experimental data.
        </p>
        <button
          type="button"
          onClick={() =>
            loadPreset(
              OHMS_LAW_PRESET,
              "Loaded sample Ohm's Law calibration dataset (9 points) with linear fit."
            )
          }
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-50"
        >
          <Sparkles className="h-3.5 w-3.5 text-amber-500" />
          Load Sample Lab Data
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 px-3.5 py-2.5 dark:border-zinc-800 dark:bg-zinc-900/60">
          <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            Linear Fit Equation
          </div>
          <div className="mt-1 truncate font-mono text-xs font-semibold text-zinc-950 tabular-nums sm:text-sm dark:text-zinc-50">
            {regression ? regression.equation : "Need 2+ points"}
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 px-3.5 py-2.5 dark:border-zinc-800 dark:bg-zinc-900/60">
          <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            Slope (m)
          </div>
          <div className="mt-1 font-mono text-sm font-semibold text-zinc-950 tabular-nums dark:text-zinc-50">
            {regression ? formatNumber(regression.slope) : "—"}
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 px-3.5 py-2.5 dark:border-zinc-800 dark:bg-zinc-900/60">
          <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            Y-Intercept (c)
          </div>
          <div className="mt-1 font-mono text-sm font-semibold text-zinc-950 tabular-nums dark:text-zinc-50">
            {regression ? formatNumber(regression.intercept) : "—"}
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 px-3.5 py-2.5 dark:border-zinc-800 dark:bg-zinc-900/60">
          <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            R² Goodness of Fit
          </div>
          <div className="mt-1 font-mono text-sm font-semibold text-emerald-600 tabular-nums dark:text-emerald-400">
            {regression ? regression.rSquared.toFixed(4) : "—"}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold tracking-wider text-zinc-400 uppercase dark:text-zinc-500">
              Readings (<span className="font-mono tabular-nums">{numericPoints.length}</span> valid)
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => loadPreset(OHMS_LAW_PRESET)}
                className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                Ohm&apos;s Law
              </button>
              <button
                type="button"
                onClick={() => loadPreset(RC_CHARGING_PRESET)}
                className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                RC Charging
              </button>
              <button
                type="button"
                onClick={() => csvInputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <Upload className="h-3 w-3" />
                CSV
              </button>
              <button
                type="button"
                onClick={() => setPasteDrawerOpen((prev) => !prev)}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <ClipboardPaste className="h-3 w-3" />
                Paste
              </button>
            </div>
          </div>

          {importNotice ? (
            <p className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
              {importNotice}
            </p>
          ) : null}

          {pasteDrawerOpen ? (
            <div className="space-y-2 rounded-xl border border-zinc-200 bg-zinc-50/80 p-3 dark:border-zinc-800 dark:bg-zinc-950/60">
              <label
                htmlFor="lab-paste-csv"
                className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
              >
                Paste tab- or comma-separated X, Y columns (e.g. from Excel)
              </label>
              <textarea
                id="lab-paste-csv"
                rows={4}
                value={pasteBuffer}
                onChange={(event) => setPasteBuffer(event.target.value)}
                placeholder={"0, 0\n1, 2.1\n2, 4.3\n3, 6.2"}
                className="w-full rounded-lg border border-zinc-200 bg-white p-2.5 font-mono text-base text-zinc-900 focus:outline-none sm:text-sm dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPasteDrawerOpen(false)}
                  className="rounded-lg border border-zinc-200 bg-white px-3 py-1 text-xs font-medium text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    applyCsvText(pasteBuffer, "pasted values");
                    setPasteBuffer("");
                    setPasteDrawerOpen(false);
                  }}
                  className="rounded-lg bg-zinc-950 px-3 py-1 text-xs font-semibold text-white dark:bg-zinc-100 dark:text-zinc-950"
                >
                  Apply Readings
                </button>
              </div>
            </div>
          ) : null}

          <div
            onPaste={handleTablePaste}
            className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950/60"
          >
            <div className="grid grid-cols-12 border-b border-zinc-200 bg-zinc-50 px-3 py-2 text-[11px] font-semibold text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-400">
              <span className="col-span-2">#</span>
              <span className="col-span-4 truncate">
                X ({xUnit.trim() || xLabel || "X"})
              </span>
              <span className="col-span-4 truncate">
                Y ({yUnit.trim() || yLabel || "Y"})
              </span>
              <span className="col-span-2 text-right">Del</span>
            </div>

            <div className="max-h-64 divide-y divide-zinc-100 overflow-y-auto dark:divide-zinc-800/80">
              {rows.map((row, index) => (
                <div
                  key={row.id}
                  className="grid grid-cols-12 items-center gap-2 px-3 py-1.5"
                >
                  <span className="col-span-2 font-mono text-[11px] text-zinc-400 tabular-nums">
                    {index + 1}
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    aria-label={`Row ${index + 1} X value`}
                    value={row.x}
                    onChange={(event) =>
                      handleRowChange(row.id, "x", event.target.value)
                    }
                    className="col-span-4 min-h-[42px] rounded-md border border-zinc-200 bg-zinc-50/50 px-2 py-1 font-mono text-base text-zinc-900 tabular-nums focus:border-zinc-400 focus:bg-white focus:outline-none sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                  <input
                    type="text"
                    inputMode="decimal"
                    aria-label={`Row ${index + 1} Y value`}
                    value={row.y}
                    onChange={(event) =>
                      handleRowChange(row.id, "y", event.target.value)
                    }
                    className="col-span-4 min-h-[42px] rounded-md border border-zinc-200 bg-zinc-50/50 px-2 py-1 font-mono text-base text-zinc-900 tabular-nums focus:border-zinc-400 focus:bg-white focus:outline-none sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                  <div className="col-span-2 flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        setRows((prev) =>
                          prev.length > 1
                            ? prev.filter((r) => r.id !== row.id)
                            : prev
                        )
                      }
                      aria-label={`Remove row ${index + 1}`}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-red-50 hover:text-red-600 sm:h-8 sm:w-8 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between border-t border-zinc-200 bg-zinc-50/70 px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900/50">
              <button
                type="button"
                onClick={() => setRows((prev) => [...prev, makeRow("", "")])}
                className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-800 hover:text-zinc-950 dark:text-zinc-200 dark:hover:text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Row
              </button>
              <button
                type="button"
                onClick={() => setRows([makeRow("", ""), makeRow("", "")])}
                className="text-xs font-medium text-zinc-500 hover:text-red-600 dark:text-zinc-400 dark:hover:text-red-400"
              >
                Clear Table
              </button>
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50/60 p-4 dark:border-zinc-800 dark:bg-zinc-900/40">
            <div>
              <label
                htmlFor="lab-graph-title"
                className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
              >
                Graph Title
              </label>
              <input
                id="lab-graph-title"
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-base text-zinc-950 focus:border-zinc-400 focus:outline-none sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label
                  htmlFor="lab-x-label"
                  className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
                >
                  X-Axis Label
                </label>
                <input
                  id="lab-x-label"
                  type="text"
                  value={xLabel}
                  onChange={(event) => setXLabel(event.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-base text-zinc-950 focus:border-zinc-400 focus:outline-none sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>
              <div>
                <label
                  htmlFor="lab-x-unit"
                  className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
                >
                  X Unit
                </label>
                <input
                  id="lab-x-unit"
                  type="text"
                  value={xUnit}
                  onChange={(event) => setXUnit(event.target.value)}
                  placeholder="V"
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 font-mono text-base text-zinc-950 focus:border-zinc-400 focus:outline-none sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label
                  htmlFor="lab-y-label"
                  className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
                >
                  Y-Axis Label
                </label>
                <input
                  id="lab-y-label"
                  type="text"
                  value={yLabel}
                  onChange={(event) => setYLabel(event.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-base text-zinc-950 focus:border-zinc-400 focus:outline-none sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>
              <div>
                <label
                  htmlFor="lab-y-unit"
                  className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
                >
                  Y Unit
                </label>
                <input
                  id="lab-y-unit"
                  type="text"
                  value={yUnit}
                  onChange={(event) => setYUnit(event.target.value)}
                  placeholder="mA"
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 font-mono text-base text-zinc-950 focus:border-zinc-400 focus:outline-none sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>
            </div>

            <div className="space-y-1.5 pt-1">
              <span className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                Plot Mode
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: "scatter-fit", label: "Scatter + Fit" },
                    { id: "smooth-curve", label: "Smooth" },
                    { id: "line-markers", label: "Line + Pts" },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setPlotMode(mode.id)}
                    className={cn(
                      "min-h-[38px] rounded-lg border px-2 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors",
                      plotMode === mode.id
                        ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                        : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
                    )}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-2 pt-1 text-xs text-zinc-700 dark:text-zinc-300">
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={showGrid}
                  onChange={(event) => setShowGrid(event.target.checked)}
                  className="h-4 w-4 accent-zinc-900 dark:accent-zinc-100"
                />
                Gridlines
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={showTrendline}
                  onChange={(event) => setShowTrendline(event.target.checked)}
                  className="h-4 w-4 accent-zinc-900 dark:accent-zinc-100"
                />
                Linear Trendline
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={showEquationBox}
                  onChange={(event) => setShowEquationBox(event.target.checked)}
                  className="h-4 w-4 accent-zinc-900 dark:accent-zinc-100"
                />
                Equation Box
              </label>
            </div>
          </div>
        </div>

        <div className="space-y-4 lg:col-span-8">
          <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white p-3 shadow-xs dark:border-zinc-700">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
              className="h-auto w-full select-none"
              role="img"
              aria-label={title || "Lab Record Graph"}
              style={{
                fontFamily:
                  "ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif",
              }}
            >
              <rect
                x={0}
                y={0}
                width={SVG_WIDTH}
                height={SVG_HEIGHT}
                fill="#ffffff"
              />

              {/* Title */}
              <text
                x={SVG_WIDTH / 2}
                y={34}
                textAnchor="middle"
                fill="#09090b"
                fontSize={17}
                fontWeight={700}
              >
                {title || "Lab Experiment Graph"}
              </text>

              {/* Plot Area Border & Gridlines */}
              {showGrid ? (
                <g>
                  {chartGeometry.xAxis.ticks.map((tick) => {
                    const x =
                      MARGIN.left +
                      ((tick - chartGeometry.xAxis.min) /
                        (chartGeometry.xAxis.max - chartGeometry.xAxis.min)) *
                        PLOT_W;
                    return (
                      <line
                        key={`gx-${tick}`}
                        x1={x}
                        y1={MARGIN.top}
                        x2={x}
                        y2={MARGIN.top + PLOT_H}
                        stroke="#e4e4e7"
                        strokeWidth={1}
                      />
                    );
                  })}
                  {chartGeometry.yAxis.ticks.map((tick) => {
                    const y =
                      MARGIN.top +
                      PLOT_H -
                      ((tick - chartGeometry.yAxis.min) /
                        (chartGeometry.yAxis.max - chartGeometry.yAxis.min)) *
                        PLOT_H;
                    return (
                      <line
                        key={`gy-${tick}`}
                        x1={MARGIN.left}
                        y1={y}
                        x2={MARGIN.left + PLOT_W}
                        y2={y}
                        stroke="#e4e4e7"
                        strokeWidth={1}
                      />
                    );
                  })}
                </g>
              ) : null}

              <rect
                x={MARGIN.left}
                y={MARGIN.top}
                width={PLOT_W}
                height={PLOT_H}
                fill="none"
                stroke="#18181b"
                strokeWidth={1.5}
              />

              {/* X-Axis Ticks & Numbers */}
              {chartGeometry.xAxis.ticks.map((tick) => {
                const x =
                  MARGIN.left +
                  ((tick - chartGeometry.xAxis.min) /
                    (chartGeometry.xAxis.max - chartGeometry.xAxis.min)) *
                    PLOT_W;
                return (
                  <g key={`xt-${tick}`}>
                    <line
                      x1={x}
                      y1={MARGIN.top + PLOT_H}
                      x2={x}
                      y2={MARGIN.top + PLOT_H + 6}
                      stroke="#18181b"
                      strokeWidth={1.25}
                    />
                    <text
                      x={x}
                      y={MARGIN.top + PLOT_H + 22}
                      textAnchor="middle"
                      fill="#27272a"
                      fontSize={12}
                    >
                      {formatNumber(tick)}
                    </text>
                  </g>
                );
              })}

              {/* Y-Axis Ticks & Numbers */}
              {chartGeometry.yAxis.ticks.map((tick) => {
                const y =
                  MARGIN.top +
                  PLOT_H -
                  ((tick - chartGeometry.yAxis.min) /
                    (chartGeometry.yAxis.max - chartGeometry.yAxis.min)) *
                    PLOT_H;
                return (
                  <g key={`yt-${tick}`}>
                    <line
                      x1={MARGIN.left - 6}
                      y1={y}
                      x2={MARGIN.left}
                      y2={y}
                      stroke="#18181b"
                      strokeWidth={1.25}
                    />
                    <text
                      x={MARGIN.left - 11}
                      y={y + 4}
                      textAnchor="end"
                      fill="#27272a"
                      fontSize={12}
                    >
                      {formatNumber(tick)}
                    </text>
                  </g>
                );
              })}

              {/* Axis Labels */}
              <text
                x={MARGIN.left + PLOT_W / 2}
                y={SVG_HEIGHT - 18}
                textAnchor="middle"
                fill="#09090b"
                fontSize={14}
                fontWeight={600}
              >
                {xAxisFullLabel}
              </text>
              <text
                x={24}
                y={MARGIN.top + PLOT_H / 2}
                textAnchor="middle"
                fill="#09090b"
                fontSize={14}
                fontWeight={600}
                transform={`rotate(-90 24 ${MARGIN.top + PLOT_H / 2})`}
              >
                {yAxisFullLabel}
              </text>

              {/* Clip Plot Content */}
              <defs>
                <clipPath id="lab-plot-clip">
                  <rect
                    x={MARGIN.left}
                    y={MARGIN.top}
                    width={PLOT_W}
                    height={PLOT_H}
                  />
                </clipPath>
              </defs>

              <g clipPath="url(#lab-plot-clip)">
                {/* Smooth Curve or Line */}
                {plotMode === "smooth-curve" &&
                chartGeometry.mappedPoints.length >= 2 ? (
                  <path
                    d={smoothPathString}
                    fill="none"
                    stroke="#2563eb"
                    strokeWidth={2.4}
                  />
                ) : null}

                {plotMode === "line-markers" &&
                chartGeometry.mappedPoints.length >= 2 ? (
                  <polyline
                    points={polylineString}
                    fill="none"
                    stroke="#2563eb"
                    strokeWidth={2.2}
                  />
                ) : null}

                {/* Regression Trendline */}
                {shouldDrawTrendline && chartGeometry.trendCoords ? (
                  <line
                    x1={chartGeometry.trendCoords.x1}
                    y1={chartGeometry.trendCoords.y1}
                    x2={chartGeometry.trendCoords.x2}
                    y2={chartGeometry.trendCoords.y2}
                    stroke="#dc2626"
                    strokeWidth={2}
                    strokeDasharray={
                      plotMode === "scatter-fit" ? undefined : "6 4"
                    }
                  />
                ) : null}

                {/* Data Point Markers */}
                {chartGeometry.mappedPoints.map((pt, idx) => (
                  <circle
                    key={`pt-${idx}`}
                    cx={pt.px}
                    cy={pt.py}
                    r={4.8}
                    fill="#1d4ed8"
                    stroke="#ffffff"
                    strokeWidth={1.6}
                  />
                ))}
              </g>

              {/* Regression Overlay Box */}
              {showEquationBox && regression ? (
                <g transform={`translate(${MARGIN.left + 14}, ${MARGIN.top + 14})`}>
                  <rect
                    x={0}
                    y={0}
                    width={220}
                    height={52}
                    rx={6}
                    fill="#ffffff"
                    fillOpacity={0.94}
                    stroke="#d4d4d8"
                    strokeWidth={1}
                  />
                  <line
                    x1={12}
                    y1={19}
                    x2={28}
                    y2={19}
                    stroke="#dc2626"
                    strokeWidth={2}
                    strokeDasharray={
                      plotMode === "scatter-fit" ? undefined : "4 3"
                    }
                  />
                  <text
                    x={36}
                    y={23}
                    fill="#18181b"
                    fontSize={12}
                    fontWeight={600}
                  >
                    {regression.equation}
                  </text>
                  <text
                    x={36}
                    y={41}
                    fill="#52525b"
                    fontSize={11.5}
                  >
                    R² = {regression.rSquared.toFixed(4)}  (n = {numericPoints.length})
                  </text>
                </g>
              ) : null}
            </svg>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-900/50">
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Exports crisp 2400×1560 white-background PNG ready for printed lab
              records.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadPng}
                disabled={numericPoints.length === 0}
                className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
              >
                <Download className="h-3.5 w-3.5" />
                Download High-DPI PNG
              </button>
              <button
                type="button"
                onClick={handleDownloadSvg}
                disabled={numericPoints.length === 0}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-800 transition-colors hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                <FileCode2 className="h-3.5 w-3.5" />
                Download SVG
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
