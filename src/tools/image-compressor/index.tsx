"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import JSZip from "jszip";
import {
  Archive,
  CheckCircle2,
  Download,
  ImageDown,
  Loader2,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
} from "lucide-react";
import { useFileHandoff } from "@/context/FileHandoffContext";
import { cn } from "@/lib/utils";

type OutputFormat = "image/webp" | "image/jpeg" | "image/png";

interface FormatOption {
  mime: OutputFormat;
  label: string;
  ext: string;
  hint: string;
  lossy: boolean;
}

interface SourceItem {
  id: string;
  file: File;
  previewUrl: string;
}

interface CompressedResult {
  blob: Blob;
  sizeBytes: number;
  originalWidth: number;
  originalHeight: number;
  outputWidth: number;
  outputHeight: number;
  outputName: string;
  format: OutputFormat;
}

const FORMAT_OPTIONS: readonly FormatOption[] = [
  {
    mime: "image/webp",
    label: "WebP",
    ext: "webp",
    hint: "Smallest size · modern web",
    lossy: true,
  },
  {
    mime: "image/jpeg",
    label: "JPEG",
    ext: "jpg",
    hint: "Universal · photos",
    lossy: true,
  },
  {
    mime: "image/png",
    label: "PNG",
    ext: "png",
    hint: "Lossless · transparency",
    lossy: false,
  },
];

const NO_LIMIT_PX = 4096;
const ACCEPTED_IMAGE_REGEX = /\.(jpe?g|png|webp|gif|bmp|avif)$/i;

let itemIdCounter = 0;

function createItemId(): string {
  itemIdCounter += 1;
  return `img-${Date.now()}-${itemIdCounter}`;
}

function isSupportedImageFile(file: File): boolean {
  return (
    file.type.startsWith("image/") || ACCEPTED_IMAGE_REGEX.test(file.name)
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function getFileStem(name: string): string {
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return name || "image";
  return name.slice(0, dot);
}

function getExtensionForMime(mime: OutputFormat): string {
  const match = FORMAT_OPTIONS.find((option) => option.mime === mime);
  return match?.ext ?? "webp";
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode image"));
    img.src = src;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: OutputFormat,
  quality?: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Canvas export failed"));
          return;
        }
        resolve(blob);
      },
      mime,
      mime === "image/png" ? undefined : quality
    );
  });
}

async function compressSingleImage(
  item: SourceItem,
  format: OutputFormat,
  qualityPercent: number,
  maxWidth: number,
  maxHeight: number
): Promise<CompressedResult> {
  const img = await loadHtmlImage(item.previewUrl);
  const originalWidth = img.naturalWidth || img.width;
  const originalHeight = img.naturalHeight || img.height;

  const widthScale =
    maxWidth < NO_LIMIT_PX && originalWidth > maxWidth
      ? maxWidth / originalWidth
      : 1;
  const heightScale =
    maxHeight < NO_LIMIT_PX && originalHeight > maxHeight
      ? maxHeight / originalHeight
      : 1;
  const scale = Math.min(1, widthScale, heightScale);

  const outputWidth = Math.max(1, Math.round(originalWidth * scale));
  const outputHeight = Math.max(1, Math.round(originalHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = outputWidth;
  canvas.height = outputHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("2D canvas context unavailable");
  }

  if (format === "image/jpeg") {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, outputWidth, outputHeight);
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, outputWidth, outputHeight);

  const quality = Math.max(0.05, Math.min(1, qualityPercent / 100));
  const blob = await canvasToBlob(canvas, format, quality);
  const ext = getExtensionForMime(format);
  const outputName = `${getFileStem(item.file.name)}.${ext}`;

  return {
    blob,
    sizeBytes: blob.size,
    originalWidth,
    originalHeight,
    outputWidth,
    outputHeight,
    outputName,
    format,
  };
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

function computeSavingsPercent(originalBytes: number, outputBytes: number): number {
  if (originalBytes <= 0) return 0;
  return Math.round(((originalBytes - outputBytes) / originalBytes) * 100);
}

export default function ImageCompressorTool() {
  const { stagedFiles, consumeStagedData } = useFileHandoff();
  const initialFiles = useMemo(
    () => stagedFiles.filter(isSupportedImageFile),
    [stagedFiles]
  );

  const [items, setItems] = useState<SourceItem[]>(() =>
    initialFiles.map((file) => ({
      id: createItemId(),
      file,
      previewUrl: URL.createObjectURL(file),
    }))
  );
  const [results, setResults] = useState<Record<string, CompressedResult>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [outputFormat, setOutputFormat] = useState<OutputFormat>("image/webp");
  const [quality, setQuality] = useState(82);
  const [maxWidth, setMaxWidth] = useState(NO_LIMIT_PX);
  const [maxHeight, setMaxHeight] = useState(NO_LIMIT_PX);

  const [isProcessing, setIsProcessing] = useState(false);
  const [isZipping, setIsZipping] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const ownedUrlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    consumeStagedData();
  }, [consumeStagedData]);

  useEffect(() => {
    const tracked = ownedUrlsRef.current;
    for (const item of items) {
      tracked.add(item.previewUrl);
    }
  }, [items]);

  useEffect(() => {
    const tracked = ownedUrlsRef.current;
    return () => {
      for (const url of tracked) {
        URL.revokeObjectURL(url);
      }
      tracked.clear();
    };
  }, []);

  const addFiles = useCallback((fileList: FileList | File[] | null) => {
    if (!fileList) return;
    const valid = Array.from(fileList).filter(isSupportedImageFile);
    if (valid.length === 0) return;

    const nextItems: SourceItem[] = valid.map((file) => ({
      id: createItemId(),
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setItems((prev) => [...prev, ...nextItems]);
  }, []);

  const removeItem = useCallback((id: string) => {
    setItems((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
        ownedUrlsRef.current.delete(target.previewUrl);
      }
      return prev.filter((item) => item.id !== id);
    });
    setResults((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setErrors((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const clearAll = useCallback(() => {
    setItems((prev) => {
      for (const item of prev) {
        URL.revokeObjectURL(item.previewUrl);
        ownedUrlsRef.current.delete(item.previewUrl);
      }
      return [];
    });
    setResults({});
    setErrors({});
  }, []);

  const resetSettings = useCallback(() => {
    setOutputFormat("image/webp");
    setQuality(82);
    setMaxWidth(NO_LIMIT_PX);
    setMaxHeight(NO_LIMIT_PX);
  }, []);

  // Debounced batch compression whenever files or settings change
  useEffect(() => {
    if (items.length === 0) return;
    let cancelled = false;

    const timer = window.setTimeout(() => {
      setIsProcessing(true);

      void Promise.all(
        items.map(async (item) => {
          try {
            const compressed = await compressSingleImage(
              item,
              outputFormat,
              quality,
              maxWidth,
              maxHeight
            );
            return { id: item.id, result: compressed, error: null };
          } catch {
            return {
              id: item.id,
              result: null,
              error: "Could not compress this image.",
            };
          }
        })
      ).then((settled) => {
        if (cancelled) return;
        const nextResults: Record<string, CompressedResult> = {};
        const nextErrors: Record<string, string> = {};

        for (const entry of settled) {
          if (entry.result) {
            nextResults[entry.id] = entry.result;
          } else if (entry.error) {
            nextErrors[entry.id] = entry.error;
          }
        }

        setResults(nextResults);
        setErrors(nextErrors);
        setIsProcessing(false);
      });
    }, 100);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [items, outputFormat, quality, maxWidth, maxHeight]);

  const summary = useMemo(() => {
    let totalOriginal = 0;
    let totalCompressed = 0;
    let readyCount = 0;

    for (const item of items) {
      totalOriginal += item.file.size;
      const res = results[item.id];
      if (res) {
        totalCompressed += res.sizeBytes;
        readyCount += 1;
      }
    }

    return {
      totalOriginal,
      totalCompressed,
      readyCount,
      savedPercent: computeSavingsPercent(totalOriginal, totalCompressed),
    };
  }, [items, results]);

  const handleDownloadZip = useCallback(async () => {
    const readyEntries = items
      .map((item) => ({ item, result: results[item.id] }))
      .filter(
        (entry): entry is { item: SourceItem; result: CompressedResult } =>
          Boolean(entry.result)
      );

    if (readyEntries.length === 0) return;

    setIsZipping(true);
    try {
      const zip = new JSZip();
      const usedNames = new Map<string, number>();

      for (const { result } of readyEntries) {
        const baseName = result.outputName;
        const seen = usedNames.get(baseName) ?? 0;
        usedNames.set(baseName, seen + 1);

        let zipFilename = baseName;
        if (seen > 0) {
          const dot = baseName.lastIndexOf(".");
          const stem = dot > 0 ? baseName.slice(0, dot) : baseName;
          const ext = dot > 0 ? baseName.slice(dot) : "";
          zipFilename = `${stem}-${seen + 1}${ext}`;
        }

        zip.file(zipFilename, result.blob);
      }

      const zipBlob = await zip.generateAsync({ type: "blob" });
      const extLabel = getExtensionForMime(outputFormat);
      triggerBlobDownload(
        zipBlob,
        `campuskit-compressed-${extLabel}-${readyEntries.length}-files.zip`
      );
    } finally {
      setIsZipping(false);
    }
  }, [items, results, outputFormat]);

  const isLossless = outputFormat === "image/png";

  return (
    <div className="space-y-6">
      <input
        ref={inputRef}
        type="file"
        multiple
        accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif"
        className="hidden"
        onChange={(event) => {
          addFiles(event.target.files);
          event.target.value = "";
        }}
      />

      {/* Settings Panel */}
      <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 dark:border-zinc-800 dark:bg-zinc-950/60">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
            Compression &amp; Format Controls
          </span>
          <button
            type="button"
            onClick={resetSettings}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-600 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <RotateCcw className="h-3 w-3" />
            Reset
          </button>
        </div>

        <div className="mt-4 grid gap-5 lg:grid-cols-12">
          {/* Format Selector */}
          <div className="space-y-2 lg:col-span-5">
            <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Output Format
            </span>
            <div className="grid grid-cols-3 gap-2">
              {FORMAT_OPTIONS.map((option) => {
                const active = outputFormat === option.mime;
                return (
                  <button
                    key={option.mime}
                    type="button"
                    onClick={() => setOutputFormat(option.mime)}
                    className={cn(
                      "rounded-xl border p-2.5 text-left transition-all",
                      active
                        ? "border-zinc-950 bg-zinc-950 text-white shadow-2xs dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                        : "border-zinc-200 bg-white text-zinc-800 hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-700"
                    )}
                  >
                    <div className="text-xs font-semibold">{option.label}</div>
                    <div
                      className={cn(
                        "mt-0.5 text-[10px] leading-tight",
                        active
                          ? "text-zinc-300 dark:text-zinc-600"
                          : "text-zinc-500 dark:text-zinc-400"
                      )}
                    >
                      {option.hint}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sliders */}
          <div className="grid gap-4 sm:grid-cols-3 lg:col-span-7">
            <div>
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="compress-quality"
                  className="font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Quality
                </label>
                <span className="font-mono text-zinc-500 dark:text-zinc-400">
                  {isLossless ? "Lossless" : `${quality}%`}
                </span>
              </div>
              <input
                id="compress-quality"
                type="range"
                min={10}
                max={100}
                step={1}
                disabled={isLossless}
                value={quality}
                onChange={(event) => setQuality(Number(event.target.value))}
                className="mt-2 w-full accent-zinc-950 disabled:cursor-not-allowed disabled:opacity-40 dark:accent-zinc-100"
              />
              <p className="mt-1 text-[11px] text-zinc-400 dark:text-zinc-500">
                {isLossless
                  ? "PNG uses lossless encoding."
                  : "75–85% balances sharpness & size."}
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="compress-max-width"
                  className="font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Max Width
                </label>
                <span className="font-mono text-zinc-500 dark:text-zinc-400">
                  {maxWidth >= NO_LIMIT_PX ? "No limit" : `${maxWidth} px`}
                </span>
              </div>
              <input
                id="compress-max-width"
                type="range"
                min={320}
                max={NO_LIMIT_PX}
                step={64}
                value={maxWidth}
                onChange={(event) => setMaxWidth(Number(event.target.value))}
                className="mt-2 w-full accent-zinc-950 dark:accent-zinc-100"
              />
              <p className="mt-1 text-[11px] text-zinc-400 dark:text-zinc-500">
                Never upscales smaller images.
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="compress-max-height"
                  className="font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Max Height
                </label>
                <span className="font-mono text-zinc-500 dark:text-zinc-400">
                  {maxHeight >= NO_LIMIT_PX ? "No limit" : `${maxHeight} px`}
                </span>
              </div>
              <input
                id="compress-max-height"
                type="range"
                min={320}
                max={NO_LIMIT_PX}
                step={64}
                value={maxHeight}
                onChange={(event) => setMaxHeight(Number(event.target.value))}
                className="mt-2 w-full accent-zinc-950 dark:accent-zinc-100"
              />
              <p className="mt-1 text-[11px] text-zinc-400 dark:text-zinc-500">
                Preserves aspect ratio cleanly.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Dropzone or Batch Workspace */}
      {items.length === 0 ? (
        <div
          onDragOver={(event) => {
            event.preventDefault();
            if (!isDragging) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setIsDragging(false);
            addFiles(event.dataTransfer.files);
          }}
          className={cn(
            "flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-14 text-center transition-colors",
            isDragging
              ? "border-emerald-500 bg-emerald-50/60 dark:border-emerald-400 dark:bg-emerald-950/25"
              : "border-zinc-300 bg-zinc-50/50 hover:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-950/40 dark:hover:border-zinc-700"
          )}
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-zinc-200 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
            <ImageDown className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-zinc-950 dark:text-zinc-50">
            Drop images to compress &amp; convert
          </h2>
          <p className="mt-1 max-w-md text-xs text-zinc-500 dark:text-zinc-400">
            Batch-convert PNG, JPEG, or WebP right in your browser with live
            size savings and one-click ZIP download.
          </p>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-zinc-950 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
          >
            <Upload className="h-4 w-4" />
            Choose Images
          </button>
        </div>
      ) : (
        <div
          onDragOver={(event) => {
            event.preventDefault();
            if (!isDragging) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setIsDragging(false);
            addFiles(event.dataTransfer.files);
          }}
          className={cn(
            "space-y-4 rounded-2xl transition-colors",
            isDragging &&
              "ring-2 ring-emerald-500/70 ring-offset-2 ring-offset-white dark:ring-offset-zinc-950"
          )}
        >
          {/* Batch Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900/50">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                {items.length} {items.length === 1 ? "image" : "images"}
              </span>
              {isProcessing ? (
                <span className="inline-flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Compressing…
                </span>
              ) : summary.readyCount > 0 ? (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono text-zinc-500 dark:text-zinc-400">
                    {formatBytes(summary.totalOriginal)} →{" "}
                    <strong className="font-semibold text-zinc-900 dark:text-zinc-100">
                      {formatBytes(summary.totalCompressed)}
                    </strong>
                  </span>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold",
                      summary.savedPercent > 0
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/70 dark:bg-emerald-950/70 dark:text-emerald-300"
                        : "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/70 dark:text-amber-300"
                    )}
                  >
                    {summary.savedPercent > 0 ? (
                      <>
                        <CheckCircle2 className="h-3 w-3" />
                        {summary.savedPercent}% saved
                      </>
                    ) : summary.savedPercent === 0 ? (
                      "0% change"
                    ) : (
                      `+${Math.abs(summary.savedPercent)}% larger`
                    )}
                  </span>
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Add More
              </button>
              <button
                type="button"
                onClick={clearAll}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:border-red-900/60 dark:hover:bg-red-950/40 dark:hover:text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear All
              </button>
              <button
                type="button"
                disabled={
                  isProcessing || isZipping || summary.readyCount === 0
                }
                onClick={() => void handleDownloadZip()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
              >
                {isZipping ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Archive className="h-3.5 w-3.5" />
                )}
                Download All as ZIP
              </button>
            </div>
          </div>

          {/* Per-File List */}
          <div className="space-y-2.5">
            {items.map((item) => {
              const result = results[item.id];
              const errorMsg = errors[item.id];
              const savedPercent = result
                ? computeSavingsPercent(item.file.size, result.sizeBytes)
                : null;
              const resized =
                result &&
                (result.originalWidth !== result.outputWidth ||
                  result.originalHeight !== result.outputHeight);

              return (
                <div
                  key={item.id}
                  className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-3 transition-colors hover:border-zinc-300 sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800 dark:bg-zinc-900/40 dark:hover:border-zinc-700"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-zinc-200 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950">
                      <Image
                        src={item.previewUrl}
                        alt={item.file.name}
                        width={56}
                        height={56}
                        unoptimized
                        className="h-full w-full object-cover"
                      />
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="truncate text-sm font-medium text-zinc-950 dark:text-zinc-50">
                        {result ? result.outputName : item.file.name}
                      </div>

                      {errorMsg ? (
                        <p className="text-xs text-red-600 dark:text-red-400">
                          {errorMsg}
                        </p>
                      ) : result ? (
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                          <span className="inline-flex items-center rounded-md bg-zinc-100 px-1.5 py-0.5 font-mono text-[11px] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                            {formatBytes(item.file.size)}
                          </span>
                          <span className="text-zinc-400">→</span>
                          <span className="inline-flex items-center rounded-md bg-zinc-900 px-1.5 py-0.5 font-mono text-[11px] font-medium text-white dark:bg-zinc-100 dark:text-zinc-950">
                            {formatBytes(result.sizeBytes)}
                          </span>

                          {savedPercent !== null ? (
                            <span
                              className={cn(
                                "inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold",
                                savedPercent > 0
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/70 dark:bg-emerald-950/70 dark:text-emerald-300"
                                  : "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/70 dark:text-amber-300"
                              )}
                            >
                              {savedPercent > 0
                                ? `-${savedPercent}% saved`
                                : savedPercent === 0
                                  ? "0%"
                                  : `+${Math.abs(savedPercent)}%`}
                            </span>
                          ) : null}

                          <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500">
                            {resized
                              ? `${result.originalWidth}×${result.originalHeight} → ${result.outputWidth}×${result.outputHeight}`
                              : `${result.outputWidth}×${result.outputHeight} px`}
                          </span>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
                          <Loader2 className="h-3 w-3 animate-spin" />
                          Processing…
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={!result || isProcessing}
                      onClick={() => {
                        if (!result) return;
                        triggerBlobDownload(result.blob, result.outputName);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-900 transition-colors hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </button>
                    <button
                      type="button"
                      onClick={() => removeItem(item.id)}
                      aria-label={`Remove ${item.file.name}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-500 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400 dark:hover:border-red-900/60 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <p className="text-center text-[11px] text-zinc-400 dark:text-zinc-500">
            Tip: Drop additional images anywhere on the list above to append
            them to the batch.
          </p>
        </div>
      )}
    </div>
  );
}
