"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import JSZip from "jszip";
import {
  Check,
  CheckCircle2,
  Download,
  FileImage,
  FolderArchive,
  Loader2,
  Trash2,
  Upload,
} from "lucide-react";
import { useFileHandoff } from "@/context/FileHandoffContext";
import { cn } from "@/lib/utils";

type OutputFormat = "jpg" | "png";
type ResolutionScale = 1 | 2 | 3;

interface RenderedPageThumb {
  pageNumber: number; // 1-based
  thumbnailUrl: string;
  baseWidth: number;
  baseHeight: number;
  selected: boolean;
}

interface LoadedPdfState {
  file: File;
  bytes: Uint8Array;
  pageCount: number;
}

const SCALE_OPTIONS: { value: ResolutionScale; label: string; hint: string }[] =
  [
    { value: 1, label: "1x Standard", hint: "72 DPI · Fast & compact" },
    { value: 2, label: "2x Crisp", hint: "144 DPI · Best for slides" },
    { value: 3, label: "3x Print HD", hint: "216 DPI · Sharp print" },
  ];

function isPdfFile(file: File): boolean {
  return file.type === "application/pdf" || /\.pdf$/i.test(file.name);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  format: OutputFormat,
  qualityPercent: number
): Promise<Blob> {
  const mime = format === "png" ? "image/png" : "image/jpeg";
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Could not encode page image."));
          return;
        }
        resolve(blob);
      },
      mime,
      format === "jpg" ? Math.min(1, Math.max(0.1, qualityPercent / 100)) : undefined
    );
  });
}

async function renderThumbnails(
  bytes: Uint8Array,
  onProgress?: (current: number, total: number) => void
): Promise<RenderedPageThumb[]> {
  const pdfjsLib = await import("pdfjs-dist");
  pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const loadingTask = pdfjsLib.getDocument({ data: bytes.slice() });
  try {
    const pdfDoc = await loadingTask.promise;
    const total = pdfDoc.numPages;
    const items: RenderedPageThumb[] = [];

    for (let pageNum = 1; pageNum <= total; pageNum++) {
      onProgress?.(pageNum, total);
      const page = await pdfDoc.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const scale = Math.min(1.2, 240 / Math.max(1, baseViewport.width));
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }

      await page.render({ canvas, viewport }).promise;
      const thumbnailUrl = canvas.toDataURL("image/jpeg", 0.8);
      page.cleanup();

      items.push({
        pageNumber: pageNum,
        thumbnailUrl,
        baseWidth: Math.round(baseViewport.width),
        baseHeight: Math.round(baseViewport.height),
        selected: true,
      });
    }

    return items;
  } finally {
    await loadingTask.destroy();
  }
}

async function renderPagesToBlobs(
  bytes: Uint8Array,
  pageNumbers: number[],
  scale: ResolutionScale,
  format: OutputFormat,
  qualityPercent: number,
  onProgress?: (index: number, total: number, pageNum: number) => void
): Promise<Array<{ pageNumber: number; blob: Blob }>> {
  const pdfjsLib = await import("pdfjs-dist");
  pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const loadingTask = pdfjsLib.getDocument({ data: bytes.slice() });
  try {
    const pdfDoc = await loadingTask.promise;
    const results: Array<{ pageNumber: number; blob: Blob }> = [];

    for (let i = 0; i < pageNumbers.length; i++) {
      const pageNum = pageNumbers[i];
      onProgress?.(i + 1, pageNumbers.length, pageNum);
      const page = await pdfDoc.getPage(pageNum);
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }

      await page.render({ canvas, viewport }).promise;
      const blob = await canvasToBlob(canvas, format, qualityPercent);
      page.cleanup();
      results.push({ pageNumber: pageNum, blob });
    }

    return results;
  } finally {
    await loadingTask.destroy();
  }
}

export default function PdfToImageTool() {
  const { consumeStagedData } = useFileHandoff();

  const [loadedPdf, setLoadedPdf] = useState<LoadedPdfState | null>(null);
  const [pages, setPages] = useState<RenderedPageThumb[]>([]);
  const [format, setFormat] = useState<OutputFormat>("jpg");
  const [quality, setQuality] = useState<number>(90);
  const [scale, setScale] = useState<ResolutionScale>(2);

  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [loadProgress, setLoadProgress] = useState<string | null>(null);
  const [downloadingPage, setDownloadingPage] = useState<number | null>(null);
  const [isExportingZip, setIsExportingZip] = useState(false);
  const [exportProgress, setExportProgress] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadPdfFile = useCallback(async (file: File) => {
    if (!isPdfFile(file)) {
      setErrorMessage("Please select a valid PDF document.");
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);
    setStatusNotice(null);
    setLoadProgress("Reading PDF locally…");

    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const rendered = await renderThumbnails(bytes, (curr, total) => {
        setLoadProgress(`Rendering preview ${curr} of ${total}…`);
      });

      setLoadedPdf({ file, bytes, pageCount: rendered.length });
      setPages(rendered);
    } catch {
      setErrorMessage(
        "Could not open this PDF. Ensure it is not password-protected or corrupted."
      );
      setLoadedPdf(null);
      setPages([]);
    } finally {
      setIsLoading(false);
      setLoadProgress(null);
    }
  }, []);

  useEffect(() => {
    const staged = consumeStagedData();
    const stagedPdf = staged.files.find(isPdfFile);
    if (!stagedPdf) return;

    let cancelled = false;
    void stagedPdf
      .arrayBuffer()
      .then(async (buffer) => {
        if (cancelled) return;
        const bytes = new Uint8Array(buffer);
        const rendered = await renderThumbnails(bytes);
        if (cancelled) return;
        setLoadedPdf({
          file: stagedPdf,
          bytes,
          pageCount: rendered.length,
        });
        setPages(rendered);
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

  const selectedPages = useMemo(
    () => pages.filter((p) => p.selected),
    [pages]
  );

  const baseFileStem = useMemo(() => {
    if (!loadedPdf) return "document";
    return loadedPdf.file.name.replace(/\.pdf$/i, "") || "document";
  }, [loadedPdf]);

  const togglePage = (pageNumber: number) => {
    setPages((prev) =>
      prev.map((page) =>
        page.pageNumber === pageNumber
          ? { ...page, selected: !page.selected }
          : page
      )
    );
    setStatusNotice(null);
  };

  const selectAll = () => {
    setPages((prev) => prev.map((page) => ({ ...page, selected: true })));
  };

  const clearSelection = () => {
    setPages((prev) => prev.map((page) => ({ ...page, selected: false })));
  };

  const handleReset = () => {
    setLoadedPdf(null);
    setPages([]);
    setErrorMessage(null);
    setStatusNotice(null);
  };

  const handleDownloadSinglePage = async (pageNumber: number) => {
    if (!loadedPdf || downloadingPage !== null || isExportingZip) return;
    setDownloadingPage(pageNumber);
    setErrorMessage(null);
    setStatusNotice(null);

    try {
      const [result] = await renderPagesToBlobs(
        loadedPdf.bytes,
        [pageNumber],
        scale,
        format,
        quality
      );
      if (!result) {
        throw new Error("Empty render result");
      }
      const padWidth = Math.max(2, String(loadedPdf.pageCount).length);
      const padded = String(pageNumber).padStart(padWidth, "0");
      const filename = `${baseFileStem}-page-${padded}.${format}`;
      triggerBlobDownload(result.blob, filename);
      setStatusNotice(
        `Saved Page ${pageNumber} as ${format.toUpperCase()} (${formatBytes(result.blob.size)}).`
      );
    } catch {
      setErrorMessage(`Failed to export page ${pageNumber}.`);
    } finally {
      setDownloadingPage(null);
    }
  };

  const handleDownloadZip = async () => {
    if (!loadedPdf || selectedPages.length === 0 || isExportingZip) return;
    setIsExportingZip(true);
    setErrorMessage(null);
    setStatusNotice(null);

    try {
      const targetPages = selectedPages.map((p) => p.pageNumber);
      const rendered = await renderPagesToBlobs(
        loadedPdf.bytes,
        targetPages,
        scale,
        format,
        quality,
        (idx, total, pageNum) => {
          setExportProgress(`Rendering page ${pageNum} (${idx}/${total})…`);
        }
      );

      setExportProgress("Packaging ZIP archive…");
      const zip = new JSZip();
      const padWidth = Math.max(2, String(loadedPdf.pageCount).length);

      for (const item of rendered) {
        const padded = String(item.pageNumber).padStart(padWidth, "0");
        zip.file(`${baseFileStem}-page-${padded}.${format}`, item.blob);
      }

      const zipBlob = await zip.generateAsync({ type: "blob" });
      triggerBlobDownload(zipBlob, `${baseFileStem}-${format}-pages.zip`);
      setStatusNotice(
        `Exported ${rendered.length} ${rendered.length === 1 ? "page" : "pages"} as ${format.toUpperCase()} in a ZIP archive (${formatBytes(zipBlob.size)}).`
      );
    } catch {
      setErrorMessage("Could not generate the ZIP archive of page images.");
    } finally {
      setIsExportingZip(false);
      setExportProgress(null);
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
            {isLoading ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <FileImage className="h-5 w-5" />
            )}
          </div>
          <h2 className="mt-4 text-base font-semibold text-zinc-950 dark:text-zinc-50">
            {isLoading
              ? loadProgress ?? "Rendering PDF pages…"
              : "Drop a PDF to export pages as JPG or PNG images"}
          </h2>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
            Pick individual pages or grab the whole document at 1x, 2x, or 3x
            Print HD resolution — download one image or all selected in a ZIP.
          </p>
          <button
            type="button"
            disabled={isLoading}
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
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="truncate text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                {loadedPdf.file.name}
              </span>
              <span className="rounded-md bg-zinc-200/80 px-2 py-0.5 font-mono text-[11px] font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                {selectedPages.length} of {loadedPdf.pageCount} selected
              </span>
              <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                {formatBytes(loadedPdf.file.size)}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                Replace PDF
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-red-900/60 dark:hover:bg-red-950/50 dark:hover:text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear
              </button>
            </div>
          </div>

          <div className="grid gap-4 rounded-xl border border-zinc-200 bg-white p-4 md:grid-cols-3 dark:border-zinc-800 dark:bg-zinc-900/40">
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Output Format
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: "jpg", label: "JPG (Smaller)" },
                    { id: "png", label: "PNG (Lossless)" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFormat(opt.id)}
                    className={cn(
                      "rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors",
                      format === opt.id
                        ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                        : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Resolution Scale
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {SCALE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setScale(opt.value)}
                    title={opt.hint}
                    className={cn(
                      "rounded-lg border px-2 py-2 text-xs font-medium transition-colors",
                      scale === opt.value
                        ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                        : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {SCALE_OPTIONS.find((o) => o.value === scale)?.hint}
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="pdf2img-quality"
                  className={cn(
                    "font-medium",
                    format === "jpg"
                      ? "text-zinc-600 dark:text-zinc-400"
                      : "text-zinc-400 dark:text-zinc-600"
                  )}
                >
                  JPG Quality
                </label>
                <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                  {format === "jpg" ? `${quality}%` : "Lossless"}
                </span>
              </div>
              <input
                id="pdf2img-quality"
                type="range"
                min={50}
                max={100}
                step={2}
                disabled={format !== "jpg"}
                value={quality}
                onChange={(event) => setQuality(Number(event.target.value))}
                className="w-full accent-zinc-950 disabled:opacity-40 dark:accent-zinc-100"
              />
              <div className="flex justify-between text-[10px] text-zinc-400">
                <span>Compact</span>
                <span>Maximum detail</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={selectAll}
                className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                Select All
              </button>
              <button
                type="button"
                onClick={clearSelection}
                className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                Clear Selection
              </button>
            </div>

            <button
              type="button"
              disabled={
                selectedPages.length === 0 ||
                isExportingZip ||
                downloadingPage !== null
              }
              onClick={handleDownloadZip}
              className="inline-flex items-center gap-2 rounded-xl bg-zinc-950 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              {isExportingZip ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {exportProgress ?? "Building ZIP…"}
                </>
              ) : (
                <>
                  <FolderArchive className="h-4 w-4" />
                  Download Selected as ZIP ({selectedPages.length})
                </>
              )}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {pages.map((page) => {
              const outW = Math.round(page.baseWidth * scale);
              const outH = Math.round(page.baseHeight * scale);
              const isBusy = downloadingPage === page.pageNumber;

              return (
                <div
                  key={page.pageNumber}
                  onClick={() => togglePage(page.pageNumber)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      togglePage(page.pageNumber);
                    }
                  }}
                  aria-pressed={page.selected}
                  className={cn(
                    "group relative flex cursor-pointer flex-col rounded-xl border p-2.5 transition-all select-none",
                    page.selected
                      ? "border-zinc-950 bg-white shadow-xs ring-1 ring-zinc-950 dark:border-zinc-100 dark:bg-zinc-900 dark:ring-zinc-100"
                      : "border-zinc-200 bg-zinc-50/70 opacity-65 hover:opacity-100 dark:border-zinc-800 dark:bg-zinc-950/50"
                  )}
                >
                  <div className="relative flex aspect-[3/4] items-center justify-center overflow-hidden rounded-lg border border-zinc-200/80 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950">
                    <Image
                      src={page.thumbnailUrl}
                      alt={`Page ${page.pageNumber}`}
                      width={180}
                      height={240}
                      unoptimized
                      className="max-h-full max-w-full object-contain"
                    />

                    <span
                      className={cn(
                        "absolute top-2 left-2 flex h-5 w-5 items-center justify-center rounded-full border text-[10px] transition-colors",
                        page.selected
                          ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                          : "border-zinc-300 bg-white/90 text-transparent dark:border-zinc-700 dark:bg-zinc-900/90"
                      )}
                    >
                      <Check className="h-3 w-3" />
                    </span>
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-1">
                    <div className="min-w-0">
                      <span className="block font-mono text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        Page {page.pageNumber}
                      </span>
                      <span className="block font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
                        {outW}×{outH}px
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={isExportingZip || downloadingPage !== null}
                      onClick={(event) => {
                        event.stopPropagation();
                        void handleDownloadSinglePage(page.pageNumber);
                      }}
                      aria-label={`Download page ${page.pageNumber} as ${format.toUpperCase()}`}
                      title={`Download Page ${page.pageNumber} (.${format})`}
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {errorMessage ? (
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
          {errorMessage}
        </p>
      ) : null}

      {statusNotice ? (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs font-medium text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {statusNotice}
        </div>
      ) : null}
    </div>
  );
}
