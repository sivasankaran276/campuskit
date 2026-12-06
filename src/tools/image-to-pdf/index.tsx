"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Download,
  ImagePlus,
  Images,
  Loader2,
  RotateCw,
  Trash2,
  Upload,
} from "lucide-react";
import { PDFDocument } from "pdf-lib";
import { NextToolChain } from "@/components/NextToolChain";
import { useFileHandoff } from "@/context/FileHandoffContext";
import { cn } from "@/lib/utils";

type RotationAngle = 0 | 90 | 180 | 270;
type PageSizePreset = "a4" | "letter" | "fit";
type PageOrientation = "auto" | "portrait" | "landscape";
type PageMarginPreset = "none" | "small" | "big";

interface ImageQueueItem {
  id: string;
  file: File;
  previewUrl: string;
  width: number;
  height: number;
  rotation: RotationAngle;
}

const PAGE_DIMENSIONS: Record<
  Exclude<PageSizePreset, "fit">,
  { width: number; height: number; label: string }
> = {
  a4: { width: 595.28, height: 841.89, label: "A4 (210 × 297 mm)" },
  letter: { width: 612, height: 792, label: "US Letter (8.5 × 11 in)" },
};

const MARGIN_POINTS: Record<PageMarginPreset, number> = {
  none: 0,
  small: 20,
  big: 44,
};

function isSupportedImageFile(file: File): boolean {
  const mime = file.type.toLowerCase();
  if (
    mime === "image/jpeg" ||
    mime === "image/jpg" ||
    mime === "image/png" ||
    mime === "image/webp"
  ) {
    return true;
  }
  return /\.(jpe?g|png|webp)$/i.test(file.name);
}

function isJpegFile(file: File): boolean {
  const mime = file.type.toLowerCase();
  return (
    mime === "image/jpeg" ||
    mime === "image/jpg" ||
    /\.jpe?g$/i.test(file.name)
  );
}

function isPngFile(file: File): boolean {
  return file.type.toLowerCase() === "image/png" || /\.png$/i.test(file.name);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function makeItemId(index: number): string {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 8)}`;
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Image decode failed"));
    img.src = src;
  });
}

async function inspectImageFile(
  file: File,
  index: number
): Promise<ImageQueueItem> {
  const previewUrl = URL.createObjectURL(file);
  try {
    const img = await loadHtmlImage(previewUrl);
    return {
      id: makeItemId(index),
      file,
      previewUrl,
      width: Math.max(1, img.naturalWidth),
      height: Math.max(1, img.naturalHeight),
      rotation: 0,
    };
  } catch (error) {
    URL.revokeObjectURL(previewUrl);
    throw error;
  }
}

function canvasToBytes(
  canvas: HTMLCanvasElement,
  mimeType: "image/jpeg" | "image/png",
  quality: number
): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Canvas encoding failed"));
          return;
        }
        void blob.arrayBuffer().then((buf) => resolve(new Uint8Array(buf)));
      },
      mimeType,
      mimeType === "image/jpeg" ? quality : undefined
    );
  });
}

async function prepareImageForPdf(
  item: ImageQueueItem,
  qualityPercent: number
): Promise<{
  bytes: Uint8Array;
  format: "jpg" | "png";
  width: number;
  height: number;
}> {
  const isRotated = item.rotation !== 0;
  const isLossless = qualityPercent >= 100;

  // Fast path: untouched JPEG or PNG at 100% quality can be embedded directly.
  if (!isRotated && isLossless && (isJpegFile(item.file) || isPngFile(item.file))) {
    const buffer = await item.file.arrayBuffer();
    return {
      bytes: new Uint8Array(buffer),
      format: isPngFile(item.file) ? "png" : "jpg",
      width: item.width,
      height: item.height,
    };
  }

  const img = await loadHtmlImage(item.previewUrl);
  const swapDims = item.rotation === 90 || item.rotation === 270;
  const outWidth = swapDims ? img.naturalHeight : img.naturalWidth;
  const outHeight = swapDims ? img.naturalWidth : img.naturalHeight;

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, outWidth);
  canvas.height = Math.max(1, outHeight);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not initialize 2D canvas context.");
  }

  const usePng = isLossless && !isJpegFile(item.file);
  if (!usePng) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((item.rotation * Math.PI) / 180);
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  ctx.restore();

  const bytes = await canvasToBytes(
    canvas,
    usePng ? "image/png" : "image/jpeg",
    Math.min(1, Math.max(0.1, qualityPercent / 100))
  );

  return {
    bytes,
    format: usePng ? "png" : "jpg",
    width: canvas.width,
    height: canvas.height,
  };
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

export default function ImageToPdfTool() {
  const { consumeStagedData } = useFileHandoff();

  const [items, setItems] = useState<ImageQueueItem[]>([]);
  const [pageSize, setPageSize] = useState<PageSizePreset>("a4");
  const [orientation, setOrientation] = useState<PageOrientation>("auto");
  const [margin, setMargin] = useState<PageMarginPreset>("small");
  const [quality, setQuality] = useState<number>(88);
  const [outputName, setOutputName] = useState("images-to-pdf.pdf");

  const [isDragging, setIsDragging] = useState(false);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [isBuilding, setIsBuilding] = useState(false);
  const [buildProgress, setBuildProgress] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<{
    pages: number;
    sizeBytes: number;
    file: File;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeUrlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const urlSet = activeUrlsRef.current;
    return () => {
      urlSet.forEach((url) => URL.revokeObjectURL(url));
      urlSet.clear();
    };
  }, []);

  const ingestImages = useCallback(async (incoming: FileList | File[]) => {
    const candidates = Array.from(incoming).filter(isSupportedImageFile);
    if (candidates.length === 0) {
      setErrorMessage(
        "Please choose JPG, PNG, or WebP image files."
      );
      return;
    }

    setIsLoadingFiles(true);
    setErrorMessage(null);
    setLastResult(null);

    const loaded: ImageQueueItem[] = [];
    const failedNames: string[] = [];

    for (let i = 0; i < candidates.length; i++) {
      try {
        const inspected = await inspectImageFile(candidates[i], i);
        activeUrlsRef.current.add(inspected.previewUrl);
        loaded.push(inspected);
      } catch {
        failedNames.push(candidates[i].name);
      }
    }

    if (loaded.length > 0) {
      setItems((prev) => [...prev, ...loaded]);
    }
    if (failedNames.length > 0) {
      setErrorMessage(
        `Could not decode ${failedNames.join(", ")}. Ensure the file is a valid JPG, PNG, or WebP image.`
      );
    }
    setIsLoadingFiles(false);
  }, []);

  useEffect(() => {
    const staged = consumeStagedData();
    const stagedImages = staged.files.filter(isSupportedImageFile);
    if (stagedImages.length === 0) return;

    let cancelled = false;
    void Promise.allSettled(
      stagedImages.map((file, idx) => inspectImageFile(file, idx))
    ).then((results) => {
      const loaded: ImageQueueItem[] = [];
      let failedCount = 0;

      for (const result of results) {
        if (result.status === "fulfilled") {
          if (cancelled) {
            URL.revokeObjectURL(result.value.previewUrl);
          } else {
            activeUrlsRef.current.add(result.value.previewUrl);
            loaded.push(result.value);
          }
        } else {
          failedCount += 1;
        }
      }

      if (cancelled) return;
      if (loaded.length > 0) {
        setItems((prev) => [...prev, ...loaded]);
      }
      if (failedCount > 0) {
        setErrorMessage(
          `Skipped ${failedCount} staged ${failedCount === 1 ? "image" : "images"} that could not be decoded.`
        );
      }
    });

    return () => {
      cancelled = true;
    };
  }, [consumeStagedData]);

  const totalInputBytes = useMemo(
    () => items.reduce((sum, item) => sum + item.file.size, 0),
    [items]
  );

  const moveItem = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    setItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
    setLastResult(null);
  };

  const rotateItem = (id: string) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              rotation: ((item.rotation + 90) % 360) as RotationAngle,
            }
          : item
      )
    );
    setLastResult(null);
  };

  const removeItem = (id: string) => {
    setItems((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
        activeUrlsRef.current.delete(target.previewUrl);
      }
      return prev.filter((item) => item.id !== id);
    });
    setLastResult(null);
  };

  const handleClearAll = () => {
    items.forEach((item) => {
      URL.revokeObjectURL(item.previewUrl);
      activeUrlsRef.current.delete(item.previewUrl);
    });
    setItems([]);
    setErrorMessage(null);
    setLastResult(null);
  };

  const handleBuildPdf = async () => {
    if (items.length === 0) return;
    setIsBuilding(true);
    setErrorMessage(null);
    setLastResult(null);

    try {
      const pdfDoc = await PDFDocument.create();
      const marginPt = MARGIN_POINTS[margin];

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        setBuildProgress(`Processing image ${i + 1} of ${items.length}…`);

        const prepared = await prepareImageForPdf(item, quality);
        const embedded =
          prepared.format === "png"
            ? await pdfDoc.embedPng(prepared.bytes)
            : await pdfDoc.embedJpg(prepared.bytes);

        let pageWidth: number;
        let pageHeight: number;

        if (pageSize === "fit") {
          // Map CSS pixels at 96 DPI -> 72 DPI PDF points
          const ptPerPx = 72 / 96;
          pageWidth = prepared.width * ptPerPx + marginPt * 2;
          pageHeight = prepared.height * ptPerPx + marginPt * 2;
        } else {
          const base = PAGE_DIMENSIONS[pageSize];
          const isLandscape =
            orientation === "landscape" ||
            (orientation === "auto" && prepared.width > prepared.height);
          pageWidth = isLandscape ? base.height : base.width;
          pageHeight = isLandscape ? base.width : base.height;
        }

        const page = pdfDoc.addPage([pageWidth, pageHeight]);
        const availWidth = Math.max(1, pageWidth - marginPt * 2);
        const availHeight = Math.max(1, pageHeight - marginPt * 2);

        const scale = Math.min(
          availWidth / prepared.width,
          availHeight / prepared.height
        );
        const drawWidth = prepared.width * scale;
        const drawHeight = prepared.height * scale;
        const x = (pageWidth - drawWidth) / 2;
        const y = (pageHeight - drawHeight) / 2;

        page.drawImage(embedded, {
          x,
          y,
          width: drawWidth,
          height: drawHeight,
        });
      }

      setBuildProgress("Saving PDF…");
      const pdfBytes = await pdfDoc.save();
      const safeName = outputName.trim() || "images-to-pdf.pdf";
      downloadPdfBytes(pdfBytes, safeName);

      setLastResult({
        pages: pdfDoc.getPageCount(),
        sizeBytes: pdfBytes.byteLength,
        file: bytesToPdfFile(pdfBytes, safeName),
      });
    } catch {
      setErrorMessage(
        "Failed to generate the PDF. Please check that all selected images are valid and try again."
      );
    } finally {
      setIsBuilding(false);
      setBuildProgress(null);
    }
  };

  return (
    <div className="space-y-6">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
        className="hidden"
        onChange={(event) => {
          if (event.target.files) {
            void ingestImages(event.target.files);
          }
          event.target.value = "";
        }}
      />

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
            if (event.dataTransfer.files) {
              void ingestImages(event.dataTransfer.files);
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
            <Images className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-zinc-950 dark:text-zinc-50">
            Drop JPG, PNG, or WebP images to build a PDF
          </h2>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
            Reorder pages, rotate sideways photos, pick A4 / US Letter / Fit to
            Image, set margins and compression quality — 100% locally in your
            browser.
          </p>
          <button
            type="button"
            disabled={isLoadingFiles}
            onClick={() => fileInputRef.current?.click()}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-zinc-950 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
          >
            {isLoadingFiles ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Upload className="h-4 w-4" />
            )}
            {isLoadingFiles ? "Loading images…" : "Select Images"}
          </button>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-lg bg-zinc-900 px-2.5 py-1 font-mono text-xs font-semibold text-white dark:bg-zinc-100 dark:text-zinc-950">
                  {items.length} {items.length === 1 ? "Image" : "Images"}
                </span>
                <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                  {formatBytes(totalInputBytes)} total
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isLoadingFiles}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-700 dark:hover:bg-zinc-800"
                >
                  {isLoadingFiles ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ImagePlus className="h-3.5 w-3.5" />
                  )}
                  Add Images
                </button>
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-red-900/60 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear All
                </button>
              </div>
            </div>

            <div
              onDragOver={(event) => {
                event.preventDefault();
                if (!isDragging) setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setIsDragging(false);
                if (event.dataTransfer.files) {
                  void ingestImages(event.dataTransfer.files);
                }
              }}
              className={cn(
                "grid grid-cols-1 gap-3 rounded-xl border p-3 transition-colors sm:grid-cols-2",
                isDragging
                  ? "border-emerald-500 bg-emerald-50/40 dark:border-emerald-400 dark:bg-emerald-950/20"
                  : "border-zinc-200/80 bg-zinc-50/50 dark:border-zinc-800 dark:bg-zinc-950/40"
              )}
            >
              {items.map((item, index) => {
                const effectiveW =
                  item.rotation === 90 || item.rotation === 270
                    ? item.height
                    : item.width;
                const effectiveH =
                  item.rotation === 90 || item.rotation === 270
                    ? item.width
                    : item.height;

                return (
                  <div
                    key={item.id}
                    className="flex flex-col rounded-xl border border-zinc-200 bg-white p-3 transition-colors dark:border-zinc-800 dark:bg-zinc-900/70"
                  >
                    <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg border border-zinc-200/80 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950">
                      <Image
                        src={item.previewUrl}
                        alt={item.file.name}
                        width={240}
                        height={180}
                        unoptimized
                        style={{ transform: `rotate(${item.rotation}deg)` }}
                        className="max-h-full max-w-full object-contain transition-transform duration-200"
                      />
                      <span className="absolute top-2 left-2 rounded-md bg-zinc-950/80 px-2 py-0.5 font-mono text-[10px] font-semibold text-white">
                        Page {index + 1}
                      </span>
                      {item.rotation !== 0 ? (
                        <span className="absolute top-2 right-2 rounded-md bg-white/90 px-1.5 py-0.5 font-mono text-[10px] font-medium text-zinc-700 shadow-2xs dark:bg-zinc-900/90 dark:text-zinc-300">
                          {item.rotation}°
                        </span>
                      ) : null}
                    </div>

                    <div className="mt-2.5 min-w-0">
                      <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        {item.file.name}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                        {effectiveW}×{effectiveH}px · {formatBytes(item.file.size)}
                      </p>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-1.5 border-t border-zinc-100 pt-2.5 dark:border-zinc-800/80">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => moveItem(index, -1)}
                          disabled={index === 0}
                          aria-label={`Move ${item.file.name} up`}
                          title="Move up"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 transition-colors hover:bg-zinc-50 hover:text-zinc-950 disabled:cursor-not-allowed disabled:opacity-35 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveItem(index, 1)}
                          disabled={index === items.length - 1}
                          aria-label={`Move ${item.file.name} down`}
                          title="Move down"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 transition-colors hover:bg-zinc-50 hover:text-zinc-950 disabled:cursor-not-allowed disabled:opacity-35 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => rotateItem(item.id)}
                          aria-label={`Rotate ${item.file.name} 90 degrees`}
                          title="Rotate 90° clockwise"
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2 text-[11px] font-medium text-zinc-600 transition-colors hover:bg-zinc-50 hover:text-zinc-950 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800"
                        >
                          <RotateCw className="h-3 w-3" />
                          90°
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => removeItem(item.id)}
                        aria-label={`Remove ${item.file.name}`}
                        title="Remove image"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-500 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400 dark:hover:border-red-900/60 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <aside className="space-y-4 rounded-xl border border-zinc-200 bg-zinc-50/60 p-4 lg:sticky lg:top-20 lg:self-start dark:border-zinc-800 dark:bg-zinc-950/50">
            <h3 className="text-xs font-semibold tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
              PDF Layout Options
            </h3>

            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Page Size
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: "a4", label: "A4" },
                    { id: "letter", label: "US Letter" },
                    { id: "fit", label: "Fit Image" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPageSize(opt.id)}
                    className={cn(
                      "rounded-lg border px-2 py-2 text-xs font-medium transition-colors",
                      pageSize === opt.id
                        ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                        : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {pageSize !== "fit" ? (
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {PAGE_DIMENSIONS[pageSize].label}
                </p>
              ) : (
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Each page matches its image aspect ratio.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Orientation
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: "auto", label: "Auto" },
                    { id: "portrait", label: "Portrait" },
                    { id: "landscape", label: "Landscape" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={pageSize === "fit"}
                    onClick={() => setOrientation(opt.id)}
                    className={cn(
                      "rounded-lg border px-2 py-2 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45",
                      orientation === opt.id && pageSize !== "fit"
                        ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                        : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Margins
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: "none", label: "None" },
                    { id: "small", label: "Small" },
                    { id: "big", label: "Big" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMargin(opt.id)}
                    className={cn(
                      "rounded-lg border px-2 py-2 text-xs font-medium transition-colors",
                      margin === opt.id
                        ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                        : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="img2pdf-quality"
                  className="font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Image Quality
                </label>
                <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                  {quality}%
                </span>
              </div>
              <input
                id="img2pdf-quality"
                type="range"
                min={40}
                max={100}
                step={2}
                value={quality}
                onChange={(event) => setQuality(Number(event.target.value))}
                className="w-full accent-zinc-950 dark:accent-zinc-100"
              />
              <div className="flex justify-between text-[10px] text-zinc-400">
                <span>Smaller PDF</span>
                <span>Original / Crisp</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="img2pdf-filename"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Output File Name
              </label>
              <input
                id="img2pdf-filename"
                type="text"
                value={outputName}
                onChange={(event) => setOutputName(event.target.value)}
                placeholder="images-to-pdf.pdf"
                className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-xs text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>

            <button
              type="button"
              onClick={handleBuildPdf}
              disabled={isBuilding || items.length === 0}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-950 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              {isBuilding ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {buildProgress ?? "Creating PDF…"}
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" />
                  Convert &amp; Download PDF
                </>
              )}
            </button>
          </aside>
        </div>
      )}

      {errorMessage ? (
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
          {errorMessage}
        </p>
      ) : null}

      {lastResult ? (
        <div className="space-y-3">
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs font-medium text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            Created a {lastResult.pages}-page PDF ({formatBytes(lastResult.sizeBytes)}) and started download.
          </div>
          <NextToolChain
            file={lastResult.file}
            targets={[
              { slug: "pdf-compress", label: "Compress this PDF" },
              {
                slug: "pdf-watermark-numbers",
                label: "Add Page Numbers / Watermark",
              },
              { slug: "pdf-merge", label: "Merge with another PDF" },
            ]}
          />
        </div>
      ) : null}
    </div>
  );
}
