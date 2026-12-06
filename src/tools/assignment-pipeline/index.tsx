"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Download,
  FilePlus2,
  Loader2,
  RotateCw,
  ScanLine,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { useFileHandoff } from "@/context/FileHandoffContext";
import { cn } from "@/lib/utils";

type RotationAngle = 0 | 90 | 180 | 270;
type SizeCapOption = "1mb" | "2mb" | "5mb" | "original";

interface PageItem {
  id: string;
  file: File;
  previewUrl: string;
  rotation: RotationAngle;
}

interface GeneratedPdfResult {
  bytes: Uint8Array;
  sizeBytes: number;
  pageCount: number;
  qualityUsed: number;
  maxDimensionUsed: number;
  metTargetCap: boolean;
}

const SIZE_CAP_CONFIG: Record<
  SizeCapOption,
  { label: string; maxBytes: number | null; badge: string }
> = {
  "1mb": { label: "Under 1 MB", maxBytes: 1024 * 1024, badge: "1.00 MB" },
  "2mb": { label: "Under 2 MB", maxBytes: 2 * 1024 * 1024, badge: "2.00 MB" },
  "5mb": { label: "Under 5 MB", maxBytes: 5 * 1024 * 1024, badge: "5.00 MB" },
  original: { label: "Original Quality", maxBytes: null, badge: "No cap" },
};

const A4_WIDTH_PT = 595.28;
const A4_HEIGHT_PT = 841.89;
const PAGE_MARGIN_X = 28;
const PAGE_MARGIN_TOP = 28;
const PAGE_MARGIN_BOTTOM_NO_FOOTER = 28;
const PAGE_MARGIN_BOTTOM_WITH_FOOTER = 54;

const ACCEPTED_IMAGE_REGEX = /\.(jpe?g|png|webp)$/i;

function isSupportedImageFile(file: File): boolean {
  return (
    file.type === "image/jpeg" ||
    file.type === "image/png" ||
    file.type === "image/webp" ||
    ACCEPTED_IMAGE_REGEX.test(file.name)
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function sanitizeWinAnsi(input: string): string {
  return input
    .replaceAll("·", " - ")
    .replaceAll("—", "-")
    .replaceAll("–", "-")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "")
    .trim();
}

function createPageItem(file: File, index: number): PageItem {
  const uniquePart =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 8)}`;
  return {
    id: uniquePart,
    file,
    previewUrl: URL.createObjectURL(file),
    rotation: 0,
  };
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Failed to decode image"));
    img.src = src;
  });
}

function applyScanEnhance(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;
  const totalPixels = w * h;
  const histogram = new Uint32Array(256);

  for (let i = 0; i < data.length; i += 4) {
    const lum = Math.round(
      0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
    );
    histogram[lum] += 1;
  }

  let acc = 0;
  let whitePoint = 225;
  let blackPoint = 35;
  const whiteTarget = totalPixels * 0.9;
  const blackTarget = totalPixels * 0.02;
  let foundBlack = false;

  for (let i = 0; i < 256; i++) {
    acc += histogram[i];
    if (!foundBlack && acc >= blackTarget) {
      blackPoint = Math.min(i, 95);
      foundBlack = true;
    }
    if (acc >= whiteTarget) {
      whitePoint = Math.max(i, blackPoint + 50);
      break;
    }
  }

  const effectiveWhite = Math.max(blackPoint + 40, whitePoint * 0.95);
  const range = Math.max(1, effectiveWhite - blackPoint);

  for (let i = 0; i < data.length; i += 4) {
    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    let normalized = (lum - blackPoint) / range;
    normalized = Math.max(0, Math.min(1, normalized));

    let boosted: number;
    if (normalized > 0.78) {
      boosted = 1;
    } else if (normalized < 0.26) {
      boosted = Math.pow(normalized / 0.26, 1.35) * 0.2;
    } else {
      const t = (normalized - 0.26) / 0.52;
      boosted = 0.2 + Math.pow(t, 0.85) * 0.8;
    }

    const value = Math.round(Math.max(0, Math.min(255, boosted * 255)));
    data[i] = value;
    data[i + 1] = value;
    data[i + 2] = value;
    data[i + 3] = 255;
  }

  ctx.putImageData(imageData, 0, 0);
}

function renderImageToCanvas(
  img: HTMLImageElement,
  rotation: RotationAngle,
  maxDimension: number,
  scanEnhance: boolean
): HTMLCanvasElement {
  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;
  const isRotated90 = rotation === 90 || rotation === 270;

  const orientedW = isRotated90 ? naturalH : naturalW;
  const orientedH = isRotated90 ? naturalW : naturalH;

  const scale = Math.min(1, maxDimension / Math.max(orientedW, orientedH));
  const outW = Math.max(1, Math.round(orientedW * scale));
  const outH = Math.max(1, Math.round(orientedH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d", { willReadFrequently: scanEnhance });
  if (!ctx) return canvas;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, outW, outH);

  ctx.save();
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate((rotation * Math.PI) / 180);

  const drawW = isRotated90 ? outH : outW;
  const drawH = isRotated90 ? outW : outH;
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  if (scanEnhance) {
    applyScanEnhance(ctx, outW, outH);
  }

  return canvas;
}

function canvasToJpegBytes(
  canvas: HTMLCanvasElement,
  quality: number
): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Failed to encode JPEG"));
          return;
        }
        void blob
          .arrayBuffer()
          .then((buffer) => resolve(new Uint8Array(buffer)))
          .catch(reject);
      },
      "image/jpeg",
      quality
    );
  });
}

async function assemblePdf(
  decodedImages: Array<{ img: HTMLImageElement; rotation: RotationAngle }>,
  options: {
    maxDimension: number;
    quality: number;
    scanEnhance: boolean;
    studentName: string;
    rollNumber: string;
    subject: string;
    showPageNumbers: boolean;
  }
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const footerParts = [
    sanitizeWinAnsi(options.studentName),
    sanitizeWinAnsi(options.rollNumber),
    sanitizeWinAnsi(options.subject),
  ].filter(Boolean);
  const hasFooter = footerParts.length > 0 || options.showPageNumbers;
  const bottomMargin = hasFooter
    ? PAGE_MARGIN_BOTTOM_WITH_FOOTER
    : PAGE_MARGIN_BOTTOM_NO_FOOTER;

  const usableWidth = A4_WIDTH_PT - PAGE_MARGIN_X * 2;
  const usableHeight = A4_HEIGHT_PT - PAGE_MARGIN_TOP - bottomMargin;
  const totalPages = decodedImages.length;

  for (let idx = 0; idx < totalPages; idx++) {
    const { img, rotation } = decodedImages[idx];
    const canvas = renderImageToCanvas(
      img,
      rotation,
      options.maxDimension,
      options.scanEnhance
    );
    const jpegBytes = await canvasToJpegBytes(canvas, options.quality);
    const embeddedImage = await pdfDoc.embedJpg(jpegBytes);

    const page = pdfDoc.addPage([A4_WIDTH_PT, A4_HEIGHT_PT]);
    page.drawRectangle({
      x: 0,
      y: 0,
      width: A4_WIDTH_PT,
      height: A4_HEIGHT_PT,
      color: rgb(1, 1, 1),
    });

    const scale = Math.min(
      usableWidth / embeddedImage.width,
      usableHeight / embeddedImage.height
    );
    const drawW = embeddedImage.width * scale;
    const drawH = embeddedImage.height * scale;
    const drawX = PAGE_MARGIN_X + (usableWidth - drawW) / 2;
    const drawY = bottomMargin + (usableHeight - drawH) / 2;

    page.drawImage(embeddedImage, {
      x: drawX,
      y: drawY,
      width: drawW,
      height: drawH,
    });

    if (hasFooter) {
      const ruleY = 40;
      page.drawLine({
        start: { x: PAGE_MARGIN_X, y: ruleY },
        end: { x: A4_WIDTH_PT - PAGE_MARGIN_X, y: ruleY },
        thickness: 0.6,
        color: rgb(0.84, 0.84, 0.87),
      });

      const footerY = 23;
      const fontSize = 9;
      const pageLabel = options.showPageNumbers
        ? `Page ${idx + 1} of ${totalPages}`
        : "";
      const pageLabelWidth = pageLabel
        ? fontBold.widthOfTextAtSize(pageLabel, fontSize)
        : 0;

      if (footerParts.length > 0) {
        const leftTextRaw = footerParts.join("  |  ");
        const maxLeftWidth =
          usableWidth - (pageLabelWidth > 0 ? pageLabelWidth + 16 : 0);
        let leftText = leftTextRaw;
        while (
          leftText.length > 4 &&
          fontRegular.widthOfTextAtSize(leftText, fontSize) > maxLeftWidth
        ) {
          leftText = `${leftText.slice(0, -4)}...`;
        }

        page.drawText(leftText, {
          x: PAGE_MARGIN_X,
          y: footerY,
          size: fontSize,
          font: fontRegular,
          color: rgb(0.28, 0.28, 0.32),
        });
      }

      if (pageLabel) {
        page.drawText(pageLabel, {
          x: A4_WIDTH_PT - PAGE_MARGIN_X - pageLabelWidth,
          y: footerY,
          size: fontSize,
          font: fontBold,
          color: rgb(0.18, 0.18, 0.22),
        });
      }
    }
  }

  return pdfDoc.save();
}

export default function AssignmentPipelineTool() {
  const { stagedFiles, consumeStagedData } = useFileHandoff();

  const [pages, setPages] = useState<PageItem[]>(() =>
    stagedFiles
      .filter(isSupportedImageFile)
      .map((file, index) => createPageItem(file, index))
  );
  const [scanEnhance, setScanEnhance] = useState(true);
  const [studentName, setStudentName] = useState("");
  const [rollNumber, setRollNumber] = useState("");
  const [subject, setSubject] = useState("");
  const [showPageNumbers, setShowPageNumbers] = useState(true);
  const [sizeCap, setSizeCap] = useState<SizeCapOption>("2mb");
  const [isDragging, setIsDragging] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [generatedPdf, setGeneratedPdf] = useState<GeneratedPdfResult | null>(
    null
  );

  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const urlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    consumeStagedData();
  }, [consumeStagedData]);

  useEffect(() => {
    const tracked = urlsRef.current;
    for (const page of pages) {
      tracked.add(page.previewUrl);
    }
  }, [pages]);

  useEffect(() => {
    const tracked = urlsRef.current;
    return () => {
      for (const url of tracked) {
        URL.revokeObjectURL(url);
      }
      tracked.clear();
    };
  }, []);

  const firstPage = pages[0] ?? null;
  const firstPageId = firstPage?.id ?? null;
  const firstPageUrl = firstPage?.previewUrl ?? null;
  const firstPageRotation = firstPage?.rotation ?? 0;

  useEffect(() => {
    if (!firstPageUrl || !previewCanvasRef.current) return;
    let cancelled = false;
    const canvasEl = previewCanvasRef.current;

    void loadHtmlImage(firstPageUrl)
      .then((img) => {
        if (cancelled) return;
        const rendered = renderImageToCanvas(
          img,
          firstPageRotation,
          640,
          scanEnhance
        );
        canvasEl.width = rendered.width;
        canvasEl.height = rendered.height;
        const ctx = canvasEl.getContext("2d");
        if (ctx) {
          ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
          ctx.drawImage(rendered, 0, 0);
        }
      })
      .catch(() => {
        // Ignore preview decode errors
      });

    return () => {
      cancelled = true;
    };
  }, [firstPageId, firstPageUrl, firstPageRotation, scanEnhance]);

  const invalidatePdf = useCallback(() => {
    setGeneratedPdf(null);
    setErrorMessage(null);
  }, []);

  const addFiles = useCallback(
    (incoming: FileList | File[]) => {
      const valid = Array.from(incoming).filter(isSupportedImageFile);
      if (valid.length === 0) return;
      setPages((prev) => [
        ...prev,
        ...valid.map((file, idx) => createPageItem(file, prev.length + idx)),
      ]);
      invalidatePdf();
    },
    [invalidatePdf]
  );

  const movePage = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= pages.length) return;
    setPages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
    invalidatePdf();
  };

  const rotatePage = (id: string) => {
    setPages((prev) =>
      prev.map((page) =>
        page.id === id
          ? { ...page, rotation: ((page.rotation + 90) % 360) as RotationAngle }
          : page
      )
    );
    invalidatePdf();
  };

  const deletePage = (id: string) => {
    setPages((prev) => {
      const toRemove = prev.find((page) => page.id === id);
      if (toRemove) {
        URL.revokeObjectURL(toRemove.previewUrl);
        urlsRef.current.delete(toRemove.previewUrl);
      }
      return prev.filter((page) => page.id !== id);
    });
    invalidatePdf();
  };

  const clearAllPages = () => {
    for (const page of pages) {
      URL.revokeObjectURL(page.previewUrl);
      urlsRef.current.delete(page.previewUrl);
    }
    setPages([]);
    invalidatePdf();
  };

  const footerPreviewText = useMemo(() => {
    return [studentName.trim(), rollNumber.trim(), subject.trim()]
      .filter(Boolean)
      .join("  |  ");
  }, [studentName, rollNumber, subject]);

  const handleGeneratePdf = async () => {
    if (pages.length === 0) return;
    setIsGenerating(true);
    setErrorMessage(null);
    setGeneratedPdf(null);

    try {
      setStatusMessage("Loading page images locally…");
      const decodedImages = await Promise.all(
        pages.map(async (page) => ({
          img: await loadHtmlImage(page.previewUrl),
          rotation: page.rotation,
        }))
      );

      const capBytes = SIZE_CAP_CONFIG[sizeCap].maxBytes;
      const compressionSteps: Array<{ maxDimension: number; quality: number }> =
        capBytes === null
          ? [{ maxDimension: 2200, quality: 0.92 }]
          : [
              { maxDimension: 1800, quality: 0.85 },
              { maxDimension: 1600, quality: 0.76 },
              { maxDimension: 1400, quality: 0.66 },
              { maxDimension: 1200, quality: 0.56 },
              { maxDimension: 1050, quality: 0.46 },
              { maxDimension: 920, quality: 0.36 },
              { maxDimension: 780, quality: 0.28 },
              { maxDimension: 660, quality: 0.22 },
            ];

      let bestBytes: Uint8Array | null = null;
      let usedQuality = compressionSteps[0].quality;
      let usedDimension = compressionSteps[0].maxDimension;
      let metTarget = capBytes === null;

      for (let i = 0; i < compressionSteps.length; i++) {
        const step = compressionSteps[i];
        setStatusMessage(
          capBytes === null
            ? "Building A4 PDF at original quality…"
            : `Optimizing PDF (${i + 1}/${compressionSteps.length}) to fit ${SIZE_CAP_CONFIG[sizeCap].label}…`
        );

        const pdfBytes = await assemblePdf(decodedImages, {
          maxDimension: step.maxDimension,
          quality: step.quality,
          scanEnhance,
          studentName,
          rollNumber,
          subject,
          showPageNumbers,
        });

        bestBytes = pdfBytes;
        usedQuality = step.quality;
        usedDimension = step.maxDimension;

        if (capBytes === null || pdfBytes.byteLength <= capBytes) {
          metTarget = true;
          break;
        }
      }

      if (bestBytes) {
        setGeneratedPdf({
          bytes: bestBytes,
          sizeBytes: bestBytes.byteLength,
          pageCount: pages.length,
          qualityUsed: usedQuality,
          maxDimensionUsed: usedDimension,
          metTargetCap: metTarget,
        });
      }
    } catch {
      setErrorMessage(
        "Could not build the PDF. Make sure all uploaded files are valid JPEG, PNG, or WebP images."
      );
    } finally {
      setIsGenerating(false);
      setStatusMessage(null);
    }
  };

  const handleDownloadPdf = () => {
    if (!generatedPdf) return;
    const fileParts = [
      "Assignment",
      rollNumber.trim().replace(/[^A-Za-z0-9_-]+/g, ""),
      subject.trim().replace(/[^A-Za-z0-9_-]+/g, "").slice(0, 24),
    ].filter(Boolean);
    const filename =
      fileParts.length > 1
        ? `${fileParts.join("_")}.pdf`
        : "assignment-submission-pack.pdf";

    const arrayBuffer = generatedPdf.bytes.buffer.slice(
      generatedPdf.bytes.byteOffset,
      generatedPdf.bytes.byteOffset + generatedPdf.bytes.byteLength
    ) as ArrayBuffer;
    const blob = new Blob([arrayBuffer], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="space-y-6">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(event) => {
          if (event.target.files) {
            addFiles(event.target.files);
          }
          event.target.value = "";
        }}
      />

      {pages.length === 0 ? (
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
              addFiles(event.dataTransfer.files);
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
            <ScanLine className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-zinc-950 dark:text-zinc-50">
            Drop photos of your handwritten assignment pages
          </h2>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
            Upload multiple JPEG, PNG, or WebP photos. Reorder, rotate, apply
            crisp B&amp;W scan enhancement, stamp your Roll No., and export an
            A4 PDF under your portal limit.
          </p>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-zinc-950 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
          >
            <Upload className="h-4 w-4" />
            Select Page Photos
          </button>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                  Pages ({pages.length})
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Arrange page order and rotate sideways phone photos before
                  exporting.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-700 dark:hover:bg-zinc-800"
                >
                  <FilePlus2 className="h-3.5 w-3.5" />
                  Add Pages
                </button>
                <button
                  type="button"
                  onClick={clearAllPages}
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
                  addFiles(event.dataTransfer.files);
                }
              }}
              className={cn(
                "space-y-2.5 rounded-xl border p-2.5 transition-colors",
                isDragging
                  ? "border-emerald-500 bg-emerald-50/40 dark:border-emerald-400 dark:bg-emerald-950/20"
                  : "border-zinc-200/80 bg-zinc-50/50 dark:border-zinc-800 dark:bg-zinc-950/40"
              )}
            >
              {pages.map((page, index) => (
                <div
                  key={page.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white p-2.5 dark:border-zinc-800 dark:bg-zinc-900/70"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="relative flex h-14 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-zinc-200 bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950">
                      <Image
                        src={page.previewUrl}
                        alt={`Page ${index + 1} preview`}
                        width={44}
                        height={56}
                        unoptimized
                        style={{ transform: `rotate(${page.rotation}deg)` }}
                        className="h-full w-full object-contain transition-transform"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white dark:bg-zinc-100 dark:text-zinc-950">
                          Page {index + 1}
                        </span>
                        {page.rotation !== 0 ? (
                          <span className="font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
                            {page.rotation}°
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1 truncate text-xs font-medium text-zinc-800 dark:text-zinc-200">
                        {page.file.name}
                      </p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        {formatBytes(page.file.size)}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => movePage(index, -1)}
                      disabled={index === 0}
                      aria-label={`Move page ${index + 1} up`}
                      title="Move up"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 transition-colors hover:bg-zinc-50 hover:text-zinc-950 disabled:cursor-not-allowed disabled:opacity-35 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => movePage(index, 1)}
                      disabled={index === pages.length - 1}
                      aria-label={`Move page ${index + 1} down`}
                      title="Move down"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 transition-colors hover:bg-zinc-50 hover:text-zinc-950 disabled:cursor-not-allowed disabled:opacity-35 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => rotatePage(page.id)}
                      aria-label={`Rotate page ${index + 1} 90 degrees`}
                      title="Rotate 90°"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 transition-colors hover:bg-zinc-50 hover:text-zinc-950 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deletePage(page.id)}
                      aria-label={`Delete page ${index + 1}`}
                      title="Delete page"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-500 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400 dark:hover:border-red-900/60 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-4 rounded-xl border border-zinc-200 bg-zinc-50/60 p-4 dark:border-zinc-800 dark:bg-zinc-900/40">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    <Sparkles className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    Scan Enhance Filter
                  </div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Grayscale + paper white-point boost to remove dim shadows.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={scanEnhance}
                  onClick={() => {
                    setScanEnhance((prev) => !prev);
                    invalidatePdf();
                  }}
                  className={cn(
                    "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors",
                    scanEnhance
                      ? "bg-emerald-600 dark:bg-emerald-500"
                      : "bg-zinc-300 dark:bg-zinc-700"
                  )}
                >
                  <span
                    className={cn(
                      "inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform",
                      scanEnhance ? "translate-x-6" : "translate-x-1"
                    )}
                  />
                </button>
              </div>

              <div className="h-px bg-zinc-200/80 dark:bg-zinc-800" />

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    Optional Footer Stamp
                  </span>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    <input
                      type="checkbox"
                      checked={showPageNumbers}
                      onChange={(event) => {
                        setShowPageNumbers(event.target.checked);
                        invalidatePdf();
                      }}
                      className="h-3.5 w-3.5 rounded border-zinc-300 accent-zinc-900 dark:accent-zinc-100"
                    />
                    Page X of Y
                  </label>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="assign-student-name"
                      className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
                    >
                      Student Name
                    </label>
                    <input
                      id="assign-student-name"
                      type="text"
                      value={studentName}
                      onChange={(event) => {
                        setStudentName(event.target.value);
                        invalidatePdf();
                      }}
                      placeholder="e.g. Aarav Sharma"
                      className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-600"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="assign-roll-no"
                      className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
                    >
                      Register / Roll No.
                    </label>
                    <input
                      id="assign-roll-no"
                      type="text"
                      value={rollNumber}
                      onChange={(event) => {
                        setRollNumber(event.target.value);
                        invalidatePdf();
                      }}
                      placeholder="e.g. 22CS048"
                      className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-600"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="assign-subject"
                      className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
                    >
                      Subject Code / Name
                    </label>
                    <input
                      id="assign-subject"
                      type="text"
                      value={subject}
                      onChange={(event) => {
                        setSubject(event.target.value);
                        invalidatePdf();
                      }}
                      placeholder="e.g. CS302 OS"
                      className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-600"
                    />
                  </div>
                </div>
              </div>

              <div className="h-px bg-zinc-200/80 dark:bg-zinc-800" />

              <div className="space-y-2">
                <span className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Target File Size Cap
                </span>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(Object.keys(SIZE_CAP_CONFIG) as SizeCapOption[]).map(
                    (option) => {
                      const active = sizeCap === option;
                      return (
                        <button
                          key={option}
                          type="button"
                          onClick={() => {
                            setSizeCap(option);
                            invalidatePdf();
                          }}
                          className={cn(
                            "rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors",
                            active
                              ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                              : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:border-zinc-700"
                          )}
                        >
                          {SIZE_CAP_CONFIG[option].label}
                        </button>
                      );
                    }
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-4 lg:col-span-5">
            <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 dark:border-zinc-800 dark:bg-zinc-950/60">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Live Preview — Page 1 (A4)
                </span>
                <span className="rounded-md bg-zinc-200/80 px-2 py-0.5 text-[10px] font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                  {scanEnhance ? "Scan Enhanced" : "Original Color"}
                </span>
              </div>

              <div className="mt-3 mx-auto flex aspect-[210/297] w-full max-w-[320px] flex-col justify-between overflow-hidden rounded-lg border border-zinc-200 bg-white p-3 shadow-sm dark:border-zinc-700">
                <div className="flex flex-1 items-center justify-center overflow-hidden">
                  <canvas
                    ref={previewCanvasRef}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>

                {footerPreviewText || showPageNumbers ? (
                  <div className="mt-2 flex items-center justify-between gap-2 border-t border-zinc-200 pt-1.5 text-[9px] text-zinc-600">
                    <span className="truncate">
                      {footerPreviewText || "\u00A0"}
                    </span>
                    {showPageNumbers ? (
                      <span className="shrink-0 font-semibold text-zinc-800">
                        Page 1 of {pages.length}
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>

            <div className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/50">
              <button
                type="button"
                onClick={handleGeneratePdf}
                disabled={isGenerating}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-950 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {statusMessage ?? "Building A4 PDF…"}
                  </>
                ) : (
                  <>
                    <ScanLine className="h-4 w-4" />
                    Build Submission A4 PDF
                  </>
                )}
              </button>

              {errorMessage ? (
                <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
                  {errorMessage}
                </p>
              ) : null}

              {generatedPdf ? (
                <div className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50/80 p-3.5 dark:border-zinc-800 dark:bg-zinc-950/60">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold",
                        generatedPdf.metTargetCap
                          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                          : "bg-amber-50 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300"
                      )}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Final Size: {formatBytes(generatedPdf.sizeBytes)}
                    </span>
                    <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                      {generatedPdf.pageCount}{" "}
                      {generatedPdf.pageCount === 1 ? "page" : "pages"} ·{" "}
                      {Math.round(generatedPdf.qualityUsed * 100)}% JPEG
                    </span>
                  </div>

                  {!generatedPdf.metTargetCap ? (
                    <p className="text-[11px] leading-relaxed text-amber-800 dark:text-amber-300">
                      This PDF has many pages, so even at compact compression it
                      reached {formatBytes(generatedPdf.sizeBytes)} (above{" "}
                      {SIZE_CAP_CONFIG[sizeCap].badge}). Consider selecting a
                      higher cap or splitting into two packs.
                    </p>
                  ) : null}

                  <button
                    type="button"
                    onClick={handleDownloadPdf}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 dark:bg-emerald-500 dark:text-zinc-950 dark:hover:bg-emerald-400"
                  >
                    <Download className="h-4 w-4" />
                    Download A4 PDF ({formatBytes(generatedPdf.sizeBytes)})
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
