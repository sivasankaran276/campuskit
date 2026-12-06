"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  Gauge,
  Loader2,
  Minimize2,
  SlidersHorizontal,
  Trash2,
  Upload,
} from "lucide-react";
import { PDFDocument } from "pdf-lib";
import { NextToolChain } from "@/components/NextToolChain";
import { useFileHandoff } from "@/context/FileHandoffContext";
import { cn } from "@/lib/utils";

type CompressionMode = "preset" | "target";
type CompressionPreset = "light" | "recommended" | "extreme";
type SizeUnit = "KB" | "MB";

interface LoadedPdfState {
  file: File;
  bytes: Uint8Array;
  pageCount: number;
}

interface CompressionProfile {
  scale: number;
  quality: number;
}

interface CompressionResult {
  bytes: Uint8Array;
  originalBytes: number;
  compressedBytes: number;
  savedPercent: number;
  isSmaller: boolean;
  usedScale: number;
  usedQuality: number;
  passesRun: number;
  targetBytes: number | null;
  metTarget: boolean | null;
}

const PRESETS: Record<
  CompressionPreset,
  {
    title: string;
    subtitle: string;
    description: string;
    profile: CompressionProfile;
  }
> = {
  light: {
    title: "Light",
    subtitle: "High Quality",
    description: "Sharp text & diagrams (1.8x · 85% JPEG). Best for print or grades.",
    profile: { scale: 1.8, quality: 0.85 },
  },
  recommended: {
    title: "Recommended",
    subtitle: "Balanced",
    description: "Great readability & strong size reduction (1.35x · 72% JPEG).",
    profile: { scale: 1.35, quality: 0.72 },
  },
  extreme: {
    title: "Extreme",
    subtitle: "Max Compression",
    description: "Smallest possible file (1.0x · 50% JPEG) for strict portal caps.",
    profile: { scale: 1.0, quality: 0.5 },
  },
};

const TARGET_LADDER: CompressionProfile[] = [
  { scale: 1.75, quality: 0.84 },
  { scale: 1.5, quality: 0.78 },
  { scale: 1.3, quality: 0.7 },
  { scale: 1.15, quality: 0.62 },
  { scale: 1.0, quality: 0.52 },
  { scale: 0.88, quality: 0.44 },
  { scale: 0.75, quality: 0.36 },
  { scale: 0.65, quality: 0.28 },
  { scale: 0.55, quality: 0.2 },
];

function isPdfFile(file: File): boolean {
  return file.type === "application/pdf" || /\.pdf$/i.test(file.name);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function bytesToPdfFile(bytes: Uint8Array, filename: string): File {
  const arrayBuffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;
  const normalizedName = filename.endsWith(".pdf")
    ? filename
    : `${filename}.pdf`;
  return new File([arrayBuffer], normalizedName, {
    type: "application/pdf",
  });
}

function downloadPdfBytes(bytes: Uint8Array, filename: string) {
  const arrayBuffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;
  const blob = new Blob([arrayBuffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename.endsWith(".pdf") ? filename : `${filename}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function canvasToJpegBytes(
  canvas: HTMLCanvasElement,
  quality: number
): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("JPEG encoding failed."));
          return;
        }
        void blob.arrayBuffer().then((buf) => resolve(new Uint8Array(buf)));
      },
      "image/jpeg",
      Math.min(1, Math.max(0.1, quality))
    );
  });
}

async function inspectPdf(file: File): Promise<LoadedPdfState> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: false });
  return {
    file,
    bytes,
    pageCount: doc.getPageCount(),
  };
}

type PdfJsDocument = Awaited<
  ReturnType<(typeof import("pdfjs-dist"))["getDocument"]>["promise"]
>;

interface CompressionCandidate {
  bytes: Uint8Array;
  profile: CompressionProfile;
}

async function rasterizePdfWithProfile(
  pdfDoc: PdfJsDocument,
  profile: CompressionProfile,
  onPageProgress?: (page: number, total: number) => void
): Promise<Uint8Array> {
  const outDoc = await PDFDocument.create();
  const total = pdfDoc.numPages;

  for (let pageNum = 1; pageNum <= total; pageNum++) {
    onPageProgress?.(pageNum, total);
    const page = await pdfDoc.getPage(pageNum);
    const baseViewport = page.getViewport({ scale: 1 });
    const renderViewport = page.getViewport({ scale: profile.scale });

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(renderViewport.width));
    canvas.height = Math.max(1, Math.round(renderViewport.height));
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    await page.render({ canvas, viewport: renderViewport }).promise;
    const jpegBytes = await canvasToJpegBytes(canvas, profile.quality);
    page.cleanup();

    const embedded = await outDoc.embedJpg(jpegBytes);
    const outPage = outDoc.addPage([baseViewport.width, baseViewport.height]);
    outPage.drawImage(embedded, {
      x: 0,
      y: 0,
      width: baseViewport.width,
      height: baseViewport.height,
    });
  }

  return outDoc.save({ useObjectStreams: true });
}

export default function PdfCompressTool() {
  const { consumeStagedData } = useFileHandoff();

  const [loadedPdf, setLoadedPdf] = useState<LoadedPdfState | null>(null);
  const [mode, setMode] = useState<CompressionMode>("preset");
  const [preset, setPreset] = useState<CompressionPreset>("recommended");
  const [targetValue, setTargetValue] = useState<string>("500");
  const [targetUnit, setTargetUnit] = useState<SizeUnit>("KB");

  const [isDragging, setIsDragging] = useState(false);
  const [isLoadingFile, setIsLoadingFile] = useState(false);
  const [isCompressing, setIsCompressing] = useState(false);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [result, setResult] = useState<CompressionResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadPdfFile = useCallback(async (file: File) => {
    if (!isPdfFile(file)) {
      setErrorMessage("Please select a valid PDF document.");
      return;
    }

    setIsLoadingFile(true);
    setErrorMessage(null);
    setResult(null);

    try {
      const inspected = await inspectPdf(file);
      setLoadedPdf(inspected);
    } catch {
      setErrorMessage(
        "Could not read this PDF. Ensure it is not password-protected or corrupted."
      );
      setLoadedPdf(null);
    } finally {
      setIsLoadingFile(false);
    }
  }, []);

  useEffect(() => {
    const staged = consumeStagedData();
    const stagedPdf = staged.files.find(isPdfFile);
    if (!stagedPdf) return;

    let cancelled = false;
    void inspectPdf(stagedPdf)
      .then((inspected) => {
        if (cancelled) return;
        setLoadedPdf(inspected);
      })
      .catch(() => {
        if (!cancelled) {
          setErrorMessage("Could not load the staged PDF file.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [consumeStagedData]);

  const parsedTargetBytes = useMemo(() => {
    const num = Number.parseFloat(targetValue);
    if (!Number.isFinite(num) || num <= 0) return null;
    const multiplier = targetUnit === "MB" ? 1024 * 1024 : 1024;
    return Math.round(num * multiplier);
  }, [targetValue, targetUnit]);

  const baseFileStem = useMemo(() => {
    if (!loadedPdf) return "document";
    return loadedPdf.file.name.replace(/\.pdf$/i, "") || "document";
  }, [loadedPdf]);

  const compressedFile = useMemo(() => {
    if (!result) return null;
    return bytesToPdfFile(result.bytes, `${baseFileStem}-compressed.pdf`);
  }, [result, baseFileStem]);

  const handleReset = () => {
    setLoadedPdf(null);
    setResult(null);
    setErrorMessage(null);
    setProgressText(null);
  };

  const handleCompress = async () => {
    if (!loadedPdf || isCompressing) return;

    if (mode === "target" && (!parsedTargetBytes || parsedTargetBytes < 10 * 1024)) {
      setErrorMessage("Enter a target file size of at least 10 KB.");
      return;
    }

    setIsCompressing(true);
    setErrorMessage(null);
    setResult(null);
    setProgressText("Initializing PDF engine…");

    const pdfjsLib = await import("pdfjs-dist");
    pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

    const loadingTask = pdfjsLib.getDocument({ data: loadedPdf.bytes.slice() });

    try {
      const pdfDoc = await loadingTask.promise;
      const originalBytes = loadedPdf.bytes.byteLength;

      if (mode === "preset") {
        const profile = PRESETS[preset].profile;
        const compressedBytes = await rasterizePdfWithProfile(
          pdfDoc,
          profile,
          (page, total) => {
            setProgressText(
              `Compressing page ${page} of ${total} (${PRESETS[preset].title})…`
            );
          }
        );

        const outSize = compressedBytes.byteLength;
        const savedPercent =
          originalBytes > 0
            ? ((originalBytes - outSize) / originalBytes) * 100
            : 0;

        setResult({
          bytes: compressedBytes,
          originalBytes,
          compressedBytes: outSize,
          savedPercent,
          isSmaller: outSize < originalBytes,
          usedScale: profile.scale,
          usedQuality: profile.quality,
          passesRun: 1,
          targetBytes: null,
          metTarget: null,
        });
      } else {
        const targetBytes = parsedTargetBytes!;
        const bytesPerPage = targetBytes / Math.max(1, pdfDoc.numPages);

        // Pick an educated starting index on the quality ladder.
        let idx = 1;
        if (bytesPerPage > 180 * 1024) idx = 0;
        else if (bytesPerPage > 110 * 1024) idx = 1;
        else if (bytesPerPage > 75 * 1024) idx = 2;
        else if (bytesPerPage > 45 * 1024) idx = 3;
        else if (bytesPerPage > 28 * 1024) idx = 4;
        else idx = 5;

        let passes = 0;
        const tracker: {
          bestUnderTarget: CompressionCandidate | null;
          smallestOverall: CompressionCandidate | null;
        } = {
          bestUnderTarget: null,
          smallestOverall: null,
        };

        const runPass = async (profile: CompressionProfile) => {
          passes += 1;
          const out = await rasterizePdfWithProfile(
            pdfDoc,
            profile,
            (page, total) => {
              setProgressText(
                `Pass ${passes}: ${profile.scale.toFixed(2)}x @ ${Math.round(profile.quality * 100)}% · Page ${page}/${total}…`
              );
            }
          );
          if (
            !tracker.smallestOverall ||
            out.byteLength < tracker.smallestOverall.bytes.byteLength
          ) {
            tracker.smallestOverall = { bytes: out, profile };
          }
          if (out.byteLength <= targetBytes) {
            if (
              !tracker.bestUnderTarget ||
              profile.scale > tracker.bestUnderTarget.profile.scale ||
              (profile.scale === tracker.bestUnderTarget.profile.scale &&
                profile.quality > tracker.bestUnderTarget.profile.quality)
            ) {
              tracker.bestUnderTarget = { bytes: out, profile };
            }
          }
          return out;
        };

        const firstOut = await runPass(TARGET_LADDER[idx]);

        if (firstOut.byteLength <= targetBytes) {
          // Try stepping up quality while staying under the target cap.
          for (let up = idx - 1; up >= 0 && passes < 5; up--) {
            const candidate = await runPass(TARGET_LADDER[up]);
            if (candidate.byteLength > targetBytes) {
              break;
            }
          }
        } else {
          // Step down until we fit under the target size.
          for (let down = idx + 1; down < TARGET_LADDER.length; down++) {
            const candidate = await runPass(TARGET_LADDER[down]);
            if (candidate.byteLength <= targetBytes) {
              break;
            }
          }
        }

        const chosen = tracker.bestUnderTarget ?? tracker.smallestOverall;
        if (!chosen) {
          throw new Error("Compression produced no output.");
        }

        const outSize = chosen.bytes.byteLength;
        const savedPercent =
          originalBytes > 0
            ? ((originalBytes - outSize) / originalBytes) * 100
            : 0;

        setResult({
          bytes: chosen.bytes,
          originalBytes,
          compressedBytes: outSize,
          savedPercent,
          isSmaller: outSize < originalBytes,
          usedScale: chosen.profile.scale,
          usedQuality: chosen.profile.quality,
          passesRun: passes,
          targetBytes,
          metTarget: outSize <= targetBytes,
        });
      }
    } catch {
      setErrorMessage(
        "Failed to compress this PDF. Verify that the file is a valid, unencrypted PDF."
      );
    } finally {
      await loadingTask.destroy();
      setIsCompressing(false);
      setProgressText(null);
    }
  };

  return (
    <div className="space-y-6">
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) {
            void loadPdfFile(file);
          }
          event.target.value = "";
        }}
      />

      {!loadedPdf ? (
        <div
          onDragOver={(event) => {
            event.preventDefault();
            if (!isDragging) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setIsDragging(false);
            const file = event.dataTransfer.files?.[0];
            if (file) {
              void loadPdfFile(file);
            }
          }}
          className={cn(
            "flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-colors",
            isDragging
              ? "border-emerald-500 bg-emerald-50/60 dark:border-emerald-400 dark:bg-emerald-950/25"
              : "border-zinc-300 bg-zinc-50/50 hover:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-950/40 dark:hover:border-zinc-700"
          )}
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-zinc-200 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
            {isLoadingFile ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Minimize2 className="h-5 w-5" />
            )}
          </div>
          <h2 className="mt-4 text-base font-semibold text-zinc-950 dark:text-zinc-50">
            {isLoadingFile
              ? "Reading PDF…"
              : "Drop a PDF to shrink its file size locally"}
          </h2>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
            Choose Light, Recommended, or Extreme compression — or dial in an
            exact KB / MB target cap for Moodle, Canvas, or scholarship portals.
          </p>
          <button
            type="button"
            disabled={isLoadingFile}
            onClick={() => fileInputRef.current?.click()}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-zinc-950 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
          >
            <Upload className="h-4 w-4" />
            Choose PDF File
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50/70 px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950/60">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
                <FileText className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                  {loadedPdf.file.name}
                </p>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-xs text-zinc-500 dark:text-zinc-400">
                  <span>
                    {loadedPdf.pageCount}{" "}
                    {loadedPdf.pageCount === 1 ? "page" : "pages"}
                  </span>
                  <span>·</span>
                  <span>Original: {formatBytes(loadedPdf.bytes.byteLength)}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isCompressing}
                onClick={() => fileInputRef.current?.click()}
                className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                Replace PDF
              </button>
              <button
                type="button"
                disabled={isCompressing}
                onClick={handleReset}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-red-900/60 dark:hover:bg-red-950/50 dark:hover:text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setMode("preset")}
              className={cn(
                "inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors",
                mode === "preset"
                  ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                  : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-900"
              )}
            >
              <Gauge className="h-3.5 w-3.5" />
              Compression Presets
            </button>
            <button
              type="button"
              onClick={() => setMode("target")}
              className={cn(
                "inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors",
                mode === "target"
                  ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                  : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-900"
              )}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Target File Size (KB / MB)
            </button>
          </div>

          {mode === "preset" ? (
            <div className="grid gap-3 md:grid-cols-3">
              {(["light", "recommended", "extreme"] as const).map((key) => {
                const item = PRESETS[key];
                const active = preset === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setPreset(key)}
                    className={cn(
                      "flex flex-col items-start rounded-xl border p-4 text-left transition-all",
                      active
                        ? "border-zinc-950 bg-zinc-50 shadow-xs ring-1 ring-zinc-950 dark:border-zinc-100 dark:bg-zinc-900 dark:ring-zinc-100"
                        : "border-zinc-200 bg-white hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-950/60 dark:hover:border-zinc-700"
                    )}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                        {item.title}
                      </span>
                      <span
                        className={cn(
                          "rounded-md px-2 py-0.5 text-[10px] font-semibold",
                          active
                            ? "bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950"
                            : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400"
                        )}
                      >
                        {item.subtitle}
                      </span>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                      {item.description}
                    </p>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-4 rounded-xl border border-zinc-200 bg-zinc-50/60 p-4 dark:border-zinc-800 dark:bg-zinc-950/50">
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="pdf-compress-target"
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Maximum Target File Size
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="pdf-compress-target"
                      type="number"
                      min={10}
                      step="any"
                      value={targetValue}
                      onChange={(event) => setTargetValue(event.target.value)}
                      className="w-36 rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                    />
                    <div className="grid grid-cols-2 gap-1 rounded-lg border border-zinc-200 bg-white p-1 dark:border-zinc-800 dark:bg-zinc-900">
                      {(["KB", "MB"] as const).map((unit) => (
                        <button
                          key={unit}
                          type="button"
                          onClick={() => setTargetUnit(unit)}
                          className={cn(
                            "rounded-md px-3 py-1 font-mono text-xs font-semibold transition-colors",
                            targetUnit === unit
                              ? "bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950"
                              : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
                          )}
                        >
                          {unit}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    Portal caps:
                  </span>
                  {(
                    [
                      { value: "200", unit: "KB", label: "200 KB (Portal Form)" },
                      { value: "500", unit: "KB", label: "500 KB (Resume)" },
                      { value: "1", unit: "MB", label: "1 MB (Assignment)" },
                      { value: "2", unit: "MB", label: "2 MB (LMS Cap)" },
                      { value: "5", unit: "MB", label: "5 MB (Lab Record)" },
                    ] as const
                  ).map((chip) => {
                    const isActive =
                      targetValue === chip.value && targetUnit === chip.unit;
                    return (
                      <button
                        key={chip.label}
                        type="button"
                        onClick={() => {
                          setTargetValue(chip.value);
                          setTargetUnit(chip.unit);
                        }}
                        className={cn(
                          "rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors",
                          isActive
                            ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                            : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                        )}
                      >
                        {chip.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                CampusKit will automatically tune render scale and JPEG quality
                across passes to stay under{" "}
                <span className="font-mono font-semibold text-zinc-800 dark:text-zinc-200">
                  {parsedTargetBytes ? formatBytes(parsedTargetBytes) : "your target"}
                </span>{" "}
                at the highest readable quality.
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-zinc-500 dark:text-zinc-400">
              {progressText ??
                "Pages are optimized locally via pdf.js + Canvas + pdf-lib."}
            </span>
            <button
              type="button"
              onClick={handleCompress}
              disabled={isCompressing}
              className="inline-flex items-center gap-2 rounded-xl bg-zinc-950 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              {isCompressing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Compressing…
                </>
              ) : (
                <>
                  <Minimize2 className="h-4 w-4" />
                  Compress PDF
                </>
              )}
            </button>
          </div>

          {result ? (
            <div className="space-y-4 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/50">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-zinc-200/80 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-950/60">
                  <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    Original Size
                  </span>
                  <p className="mt-1 font-mono text-base font-semibold text-zinc-950 dark:text-zinc-50">
                    {formatBytes(result.originalBytes)}
                  </p>
                </div>

                <div className="rounded-lg border border-zinc-200/80 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-950/60">
                  <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    Compressed Size
                  </span>
                  <p className="mt-1 font-mono text-base font-semibold text-zinc-950 dark:text-zinc-50">
                    {formatBytes(result.compressedBytes)}
                  </p>
                </div>

                <div
                  className={cn(
                    "rounded-lg border p-3",
                    result.isSmaller
                      ? "border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/60 dark:bg-emerald-950/40"
                      : "border-amber-200 bg-amber-50/70 dark:border-amber-900/60 dark:bg-amber-950/40"
                  )}
                >
                  <span className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                    Size Reduction
                  </span>
                  <p
                    className={cn(
                      "mt-1 font-mono text-base font-semibold",
                      result.isSmaller
                        ? "text-emerald-700 dark:text-emerald-300"
                        : "text-amber-700 dark:text-amber-300"
                    )}
                  >
                    {result.isSmaller
                      ? `${result.savedPercent.toFixed(1)}% saved`
                      : `+${Math.abs(result.savedPercent).toFixed(1)}% larger`}
                  </p>
                </div>
              </div>

              {!result.isSmaller ? (
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs leading-relaxed text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <div>
                    <p className="font-semibold">
                      Output is not smaller than the original PDF
                    </p>
                    <p className="mt-0.5">
                      This is common on small text-only or vector PDFs, which
                      are already tightly stored. Try{" "}
                      <span className="font-semibold">Extreme</span> compression
                      or keep your original file ({formatBytes(result.originalBytes)}).
                    </p>
                  </div>
                </div>
              ) : null}

              {result.targetBytes !== null ? (
                <div
                  className={cn(
                    "flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium",
                    result.metTarget
                      ? "border-emerald-200 bg-emerald-50/70 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                      : "border-amber-200 bg-amber-50/70 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
                  )}
                >
                  {result.metTarget ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                  )}
                  {result.metTarget
                    ? `Fits under your ${formatBytes(result.targetBytes)} target in ${result.passesRun} ${result.passesRun === 1 ? "pass" : "passes"} (${result.usedScale.toFixed(2)}x scale · ${Math.round(result.usedQuality * 100)}% JPEG).`
                    : `Smallest achievable output was ${formatBytes(result.compressedBytes)} after ${result.passesRun} passes (target was ${formatBytes(result.targetBytes)}).`}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-100 pt-3 dark:border-zinc-800">
                <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                  Settings used: {result.usedScale.toFixed(2)}x scale ·{" "}
                  {Math.round(result.usedQuality * 100)}% JPEG quality
                </span>

                <div className="flex flex-wrap items-center gap-2">
                  {!result.isSmaller ? (
                    <button
                      type="button"
                      onClick={() =>
                        downloadPdfBytes(loadedPdf.bytes, loadedPdf.file.name)
                      }
                      className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-semibold text-zinc-800 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download Original ({formatBytes(result.originalBytes)})
                    </button>
                  ) : null}

                  <button
                    type="button"
                    onClick={() =>
                      downloadPdfBytes(
                        result.bytes,
                        `${baseFileStem}-compressed.pdf`
                      )
                    }
                    className="inline-flex items-center gap-2 rounded-xl bg-zinc-950 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download Compressed PDF ({formatBytes(result.compressedBytes)})
                  </button>
                </div>
              </div>

              <NextToolChain
                file={compressedFile}
                targets={[
                  {
                    slug: "pdf-watermark-numbers",
                    label: "Add Page Numbers / Watermark",
                  },
                  { slug: "pdf-merge", label: "Merge PDF" },
                ]}
              />
            </div>
          ) : null}
        </div>
      )}

      {errorMessage ? (
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
          {errorMessage}
        </p>
      ) : null}
    </div>
  );
}
