"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Download,
  Hash,
  Loader2,
  Stamp,
  Trash2,
  Upload,
} from "lucide-react";
import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";
import { useFileHandoff } from "@/context/FileHandoffContext";
import { cn } from "@/lib/utils";

type ActiveTab = "numbers" | "watermark";

type GridRow = "top" | "middle" | "bottom";
type GridCol = "left" | "center" | "right";
type PositionKey = `${GridRow}-${GridCol}`;

type NumberFormat = "plain" | "slash" | "of";
type WatermarkRotation = -45 | 0 | 45;
type WatermarkLayout = "center" | "tiled";

interface PagePreviewData {
  pageNumber: number;
  imageUrl: string;
  widthPt: number;
  heightPt: number;
}

interface LoadedPdfState {
  file: File;
  bytes: Uint8Array;
  pageCount: number;
  previews: PagePreviewData[];
}

interface ColorSwatch {
  id: string;
  label: string;
  hex: string;
  rgb: [number, number, number];
}

const COLOR_SWATCHES: ColorSwatch[] = [
  { id: "slate", label: "Slate", hex: "#64748b", rgb: [100 / 255, 116 / 255, 139 / 255] },
  { id: "red", label: "Crimson", hex: "#dc2626", rgb: [220 / 255, 38 / 255, 38 / 255] },
  { id: "blue", label: "Royal Blue", hex: "#2563eb", rgb: [37 / 255, 99 / 255, 235 / 255] },
  { id: "emerald", label: "Emerald", hex: "#059669", rgb: [5 / 255, 150 / 255, 105 / 255] },
  { id: "charcoal", label: "Charcoal", hex: "#18181b", rgb: [24 / 255, 24 / 255, 27 / 255] },
];

const POSITION_GRID: Array<{ key: PositionKey; label: string }> = [
  { key: "top-left", label: "Top Left" },
  { key: "top-center", label: "Top Center" },
  { key: "top-right", label: "Top Right" },
  { key: "middle-left", label: "Middle Left" },
  { key: "middle-center", label: "Middle Center" },
  { key: "middle-right", label: "Middle Right" },
  { key: "bottom-left", label: "Bottom Left" },
  { key: "bottom-center", label: "Bottom Center" },
  { key: "bottom-right", label: "Bottom Right" },
];

const WATERMARK_PRESETS = ["DRAFT", "CONFIDENTIAL", "SAMPLE", "DO NOT COPY"];

function isPdfFile(file: File): boolean {
  return file.type === "application/pdf" || /\.pdf$/i.test(file.name);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function sanitizeWinAnsi(input: string): string {
  return input
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "")
    .trim();
}

function formatPageNumberLabel(
  displayNumber: number,
  displayTotal: number,
  format: NumberFormat
): string {
  switch (format) {
    case "plain":
      return `${displayNumber}`;
    case "slash":
      return `${displayNumber} / ${displayTotal}`;
    case "of":
      return `Page ${displayNumber} of ${displayTotal}`;
  }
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

async function loadPdfWithPreviews(file: File): Promise<LoadedPdfState> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  // Verify pdf-lib can open this document before rendering previews
  const checkDoc = await PDFDocument.load(bytes, { ignoreEncryption: false });
  const pageCount = checkDoc.getPageCount();

  const pdfjsLib = await import("pdfjs-dist");
  pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const loadingTask = pdfjsLib.getDocument({ data: bytes.slice() });
  try {
    const pdfDoc = await loadingTask.promise;
    const previewPages = pageCount >= 2 ? [1, 2] : [1];
    const previews: PagePreviewData[] = [];

    for (const pageNum of previewPages) {
      const page = await pdfDoc.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const scale = Math.min(2, 640 / Math.max(1, baseViewport.width));
      const renderViewport = page.getViewport({ scale });

      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(renderViewport.width));
      canvas.height = Math.max(1, Math.round(renderViewport.height));
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }

      await page.render({ canvas, viewport: renderViewport }).promise;
      const imageUrl = canvas.toDataURL("image/jpeg", 0.88);
      page.cleanup();

      previews.push({
        pageNumber: pageNum,
        imageUrl,
        widthPt: baseViewport.width,
        heightPt: baseViewport.height,
      });
    }

    return {
      file,
      bytes,
      pageCount,
      previews,
    };
  } finally {
    await loadingTask.destroy();
  }
}

function getTiledCenters(width: number, height: number): Array<{ cx: number; cy: number }> {
  const cols = 3;
  const rows = 4;
  const centers: Array<{ cx: number; cy: number }> = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      centers.push({
        cx: ((c + 0.5) / cols) * width,
        cy: ((r + 0.5) / rows) * height,
      });
    }
  }
  return centers;
}

export default function PdfWatermarkNumbersTool() {
  const { consumeStagedData } = useFileHandoff();

  const [loadedPdf, setLoadedPdf] = useState<LoadedPdfState | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>("numbers");
  const [previewPageIndex, setPreviewPageIndex] = useState<0 | 1>(0);

  // Page numbers state
  const [enableNumbers, setEnableNumbers] = useState(true);
  const [position, setPosition] = useState<PositionKey>("bottom-center");
  const [numberFormat, setNumberFormat] = useState<NumberFormat>("of");
  const [numberFontSize, setNumberFontSize] = useState<number>(11);
  const [numberMargin, setNumberMargin] = useState<number>(28);
  const [startNumber, setStartNumber] = useState<number>(1);
  const [skipFirstPage, setSkipFirstPage] = useState<boolean>(false);

  // Watermark state
  const [enableWatermark, setEnableWatermark] = useState(false);
  const [watermarkText, setWatermarkText] = useState<string>("DRAFT");
  const [watermarkOpacity, setWatermarkOpacity] = useState<number>(22);
  const [watermarkRotation, setWatermarkRotation] =
    useState<WatermarkRotation>(-45);
  const [watermarkFontSize, setWatermarkFontSize] = useState<number>(48);
  const [watermarkColorId, setWatermarkColorId] = useState<string>("slate");
  const [watermarkLayout, setWatermarkLayout] =
    useState<WatermarkLayout>("center");

  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadPdfFile = useCallback(async (file: File) => {
    if (!isPdfFile(file)) {
      setErrorMessage("Please choose a valid PDF file.");
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);
    setStatusNotice(null);

    try {
      const loaded = await loadPdfWithPreviews(file);
      setLoadedPdf(loaded);
      setPreviewPageIndex(0);
    } catch {
      setErrorMessage(
        "Could not open this PDF. Ensure it is not password-protected or corrupted."
      );
      setLoadedPdf(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const staged = consumeStagedData();
    const stagedPdf = staged.files.find(isPdfFile);
    if (!stagedPdf) return;

    let cancelled = false;
    void loadPdfWithPreviews(stagedPdf)
      .then((loaded) => {
        if (cancelled) return;
        setLoadedPdf(loaded);
        setPreviewPageIndex(0);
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

  const activeColor = useMemo(
    () =>
      COLOR_SWATCHES.find((swatch) => swatch.id === watermarkColorId) ??
      COLOR_SWATCHES[0],
    [watermarkColorId]
  );

  const baseFileStem = useMemo(() => {
    if (!loadedPdf) return "document";
    return loadedPdf.file.name.replace(/\.pdf$/i, "") || "document";
  }, [loadedPdf]);

  const activePreview = useMemo(() => {
    if (!loadedPdf || loadedPdf.previews.length === 0) return null;
    if (previewPageIndex === 1 && loadedPdf.previews[1]) {
      return loadedPdf.previews[1];
    }
    return loadedPdf.previews[0];
  }, [loadedPdf, previewPageIndex]);

  const handleToggleSkipFirstPage = (checked: boolean) => {
    setSkipFirstPage(checked);
    if (loadedPdf && loadedPdf.previews.length > 1) {
      setPreviewPageIndex(checked ? 1 : 0);
    }
  };

  const handleReset = () => {
    setLoadedPdf(null);
    setErrorMessage(null);
    setStatusNotice(null);
    setPreviewPageIndex(0);
  };

  const previewNumberLabel = useMemo(() => {
    if (!loadedPdf || !activePreview || !enableNumbers) return null;
    const pageIndex = activePreview.pageNumber - 1;
    if (skipFirstPage && pageIndex === 0) return null;

    const totalNumbered = skipFirstPage
      ? Math.max(1, loadedPdf.pageCount - 1)
      : loadedPdf.pageCount;
    const safeStart = Math.max(1, Math.floor(startNumber) || 1);
    const offset = skipFirstPage ? pageIndex - 1 : pageIndex;
    const displayNum = safeStart + offset;
    const displayTotal = safeStart + totalNumbered - 1;

    return formatPageNumberLabel(displayNum, displayTotal, numberFormat);
  }, [
    loadedPdf,
    activePreview,
    enableNumbers,
    skipFirstPage,
    startNumber,
    numberFormat,
  ]);

  const handleApplyAndDownload = async () => {
    if (!loadedPdf || isApplying) return;

    const cleanWatermark = sanitizeWinAnsi(watermarkText);
    const applyNumbers = enableNumbers;
    const applyWatermark = enableWatermark && cleanWatermark.length > 0;

    if (!applyNumbers && !applyWatermark) {
      setErrorMessage(
        "Enable Page Numbers or enter Watermark text before exporting."
      );
      return;
    }

    setIsApplying(true);
    setErrorMessage(null);
    setStatusNotice(null);

    try {
      const pdfDoc = await PDFDocument.load(loadedPdf.bytes);
      const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);
      const helveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

      const pages = pdfDoc.getPages();
      const totalPages = pages.length;
      const safeStart = Math.max(1, Math.floor(startNumber) || 1);
      const totalNumbered = skipFirstPage
        ? Math.max(1, totalPages - 1)
        : totalPages;
      const displayTotal = safeStart + totalNumbered - 1;

      const [rowPos, colPos] = position.split("-") as [GridRow, GridCol];
      const [r, g, b] = activeColor.rgb;
      const opacity = Math.min(1, Math.max(0.05, watermarkOpacity / 100));

      // pdf-lib degrees() rotates counter-clockwise; negate CSS clockwise angle
      const pdfRotationDeg = -watermarkRotation;
      const pdfRotationRad = (pdfRotationDeg * Math.PI) / 180;

      pages.forEach((page, pageIndex) => {
        const { width, height } = page.getSize();

        if (applyWatermark) {
          const effectiveFontSize =
            watermarkLayout === "tiled"
              ? Math.max(12, Math.round(watermarkFontSize * 0.6))
              : watermarkFontSize;
          const textWidth = helveticaBold.widthOfTextAtSize(
            cleanWatermark,
            effectiveFontSize
          );
          const textHeight = helveticaBold.heightAtSize(effectiveFontSize);

          const centers =
            watermarkLayout === "tiled"
              ? getTiledCenters(width, height)
              : [{ cx: width / 2, cy: height / 2 }];

          for (const { cx, cy } of centers) {
            const halfW = textWidth / 2;
            const baselineOffset = textHeight * 0.32;
            const dx =
              halfW * Math.cos(pdfRotationRad) -
              baselineOffset * Math.sin(pdfRotationRad);
            const dy =
              halfW * Math.sin(pdfRotationRad) +
              baselineOffset * Math.cos(pdfRotationRad);

            page.drawText(cleanWatermark, {
              x: cx - dx,
              y: cy - dy,
              size: effectiveFontSize,
              font: helveticaBold,
              color: rgb(r, g, b),
              opacity,
              rotate: degrees(pdfRotationDeg),
            });
          }
        }

        if (applyNumbers && !(skipFirstPage && pageIndex === 0)) {
          const offset = skipFirstPage ? pageIndex - 1 : pageIndex;
          const label = formatPageNumberLabel(
            safeStart + offset,
            displayTotal,
            numberFormat
          );
          const textWidth = helvetica.widthOfTextAtSize(label, numberFontSize);
          const textHeight = helvetica.heightAtSize(numberFontSize);

          let x = numberMargin;
          if (colPos === "center") {
            x = (width - textWidth) / 2;
          } else if (colPos === "right") {
            x = Math.max(numberMargin, width - numberMargin - textWidth);
          }

          let y = numberMargin;
          if (rowPos === "top") {
            y = Math.max(numberMargin, height - numberMargin - textHeight);
          } else if (rowPos === "middle") {
            y = (height - textHeight) / 2;
          }

          page.drawText(label, {
            x,
            y,
            size: numberFontSize,
            font: helvetica,
            color: rgb(0.18, 0.18, 0.2),
          });
        }
      });

      const outBytes = await pdfDoc.save();
      const suffix =
        applyNumbers && applyWatermark
          ? "numbered-watermarked"
          : applyNumbers
            ? "numbered"
            : "watermarked";
      downloadPdfBytes(outBytes, `${baseFileStem}-${suffix}.pdf`);

      const appliedParts: string[] = [];
      if (applyNumbers) appliedParts.push("page numbers");
      if (applyWatermark) appliedParts.push("watermark");

      setStatusNotice(
        `Applied ${appliedParts.join(" & ")} to ${totalPages} ${totalPages === 1 ? "page" : "pages"} (${formatBytes(outBytes.byteLength)}) and started download.`
      );
    } catch {
      setErrorMessage(
        "Failed to modify this PDF. Make sure the file is not encrypted and watermark text uses standard characters."
      );
    } finally {
      setIsApplying(false);
    }
  };

  const renderPreviewOverlay = (preview: PagePreviewData) => {
    const { widthPt, heightPt } = preview;
    const [rowPos, colPos] = position.split("-") as [GridRow, GridCol];

    const numAnchor: "start" | "middle" | "end" =
      colPos === "left" ? "start" : colPos === "center" ? "middle" : "end";
    const numX =
      colPos === "left"
        ? numberMargin
        : colPos === "center"
          ? widthPt / 2
          : widthPt - numberMargin;
    const numY =
      rowPos === "top"
        ? numberMargin + numberFontSize * 0.85
        : rowPos === "middle"
          ? heightPt / 2
          : heightPt - numberMargin;

    const cleanWatermark = sanitizeWinAnsi(watermarkText);
    const showWatermark = enableWatermark && cleanWatermark.length > 0;
    const wmFontSize =
      watermarkLayout === "tiled"
        ? Math.max(12, Math.round(watermarkFontSize * 0.6))
        : watermarkFontSize;
    const wmCenters =
      watermarkLayout === "tiled"
        ? getTiledCenters(widthPt, heightPt)
        : [{ cx: widthPt / 2, cy: heightPt / 2 }];

    return (
      <svg
        viewBox={`0 0 ${widthPt} ${heightPt}`}
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden="true"
      >
        {showWatermark
          ? wmCenters.map((pt, idx) => (
              <text
                key={idx}
                x={pt.cx}
                y={pt.cy}
                textAnchor="middle"
                dominantBaseline="central"
                fill={activeColor.hex}
                fillOpacity={watermarkOpacity / 100}
                fontSize={wmFontSize}
                fontWeight={700}
                fontFamily="Helvetica, Arial, sans-serif"
                transform={`rotate(${watermarkRotation} ${pt.cx} ${pt.cy})`}
              >
                {cleanWatermark}
              </text>
            ))
          : null}

        {previewNumberLabel ? (
          <text
            x={numX}
            y={numY}
            textAnchor={numAnchor}
            fill="#2e2e33"
            fontSize={numberFontSize}
            fontFamily="Helvetica, Arial, sans-serif"
          >
            {previewNumberLabel}
          </text>
        ) : null}
      </svg>
    );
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
              <Stamp className="h-5 w-5" />
            )}
          </div>
          <h2 className="mt-4 text-base font-semibold text-zinc-950 dark:text-zinc-50">
            {isLoading
              ? "Rendering live page preview…"
              : "Drop a PDF to add page numbers or a watermark"}
          </h2>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
            Stamp clean page numbers (with Cover Page skip) and diagonal or
            tiled watermarks with a live WYSIWYG preview — 100% client-side.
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
                {loadedPdf.pageCount}{" "}
                {loadedPdf.pageCount === 1 ? "page" : "pages"}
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

          <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
            {/* Left controls column */}
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 p-1 dark:border-zinc-800 dark:bg-zinc-950">
                <button
                  type="button"
                  onClick={() => setActiveTab("numbers")}
                  className={cn(
                    "inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors",
                    activeTab === "numbers"
                      ? "bg-white text-zinc-950 shadow-2xs dark:bg-zinc-900 dark:text-zinc-50"
                      : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                  )}
                >
                  <Hash className="h-3.5 w-3.5" />
                  Page Numbers
                  {enableNumbers ? (
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  ) : null}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("watermark")}
                  className={cn(
                    "inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors",
                    activeTab === "watermark"
                      ? "bg-white text-zinc-950 shadow-2xs dark:bg-zinc-900 dark:text-zinc-50"
                      : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                  )}
                >
                  <Stamp className="h-3.5 w-3.5" />
                  Watermark
                  {enableWatermark ? (
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  ) : null}
                </button>
              </div>

              {activeTab === "numbers" ? (
                <div className="space-y-4 rounded-xl border border-zinc-200 bg-zinc-50/50 p-4 dark:border-zinc-800 dark:bg-zinc-950/50">
                  <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-zinc-200 bg-white px-3 py-2.5 dark:border-zinc-800 dark:bg-zinc-900">
                    <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      Add Page Numbers
                    </span>
                    <input
                      type="checkbox"
                      checked={enableNumbers}
                      onChange={(event) => setEnableNumbers(event.target.checked)}
                      className="h-4 w-4 accent-zinc-950 dark:accent-zinc-100"
                    />
                  </label>

                  <div
                    className={cn(
                      "space-y-4 transition-opacity",
                      !enableNumbers && "pointer-events-none opacity-45"
                    )}
                  >
                    <div className="space-y-1.5">
                      <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Position (9-Point Grid)
                      </span>
                      <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-zinc-200 bg-white p-2 dark:border-zinc-800 dark:bg-zinc-900">
                        {POSITION_GRID.map((cell) => {
                          const active = position === cell.key;
                          return (
                            <button
                              key={cell.key}
                              type="button"
                              onClick={() => setPosition(cell.key)}
                              title={cell.label}
                              aria-label={cell.label}
                              aria-pressed={active}
                              className={cn(
                                "flex h-9 items-center justify-center rounded-lg border text-[10px] font-medium transition-colors",
                                active
                                  ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                                  : "border-zinc-200 bg-zinc-50 text-zinc-500 hover:border-zinc-300 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-800"
                              )}
                            >
                              <span
                                className={cn(
                                  "h-2 w-2 rounded-full",
                                  active
                                    ? "bg-white dark:bg-zinc-950"
                                    : "bg-zinc-400 dark:bg-zinc-600"
                                )}
                              />
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Selected:{" "}
                        <span className="font-medium text-zinc-700 dark:text-zinc-300">
                          {POSITION_GRID.find((c) => c.key === position)?.label}
                        </span>
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Number Format
                      </span>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { id: "plain", label: "1" },
                            { id: "slash", label: "1 / N" },
                            { id: "of", label: "Page 1 of N" },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setNumberFormat(opt.id)}
                            className={cn(
                              "rounded-lg border px-2 py-2 font-mono text-[11px] font-medium transition-colors",
                              numberFormat === opt.id
                                ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                                : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                            )}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <div className="flex justify-between text-xs">
                          <label
                            htmlFor="num-font-size"
                            className="font-medium text-zinc-700 dark:text-zinc-300"
                          >
                            Font Size
                          </label>
                          <span className="font-mono text-zinc-900 dark:text-zinc-100">
                            {numberFontSize}pt
                          </span>
                        </div>
                        <input
                          id="num-font-size"
                          type="range"
                          min={8}
                          max={24}
                          value={numberFontSize}
                          onChange={(e) => setNumberFontSize(Number(e.target.value))}
                          className="w-full accent-zinc-950 dark:accent-zinc-100"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex justify-between text-xs">
                          <label
                            htmlFor="num-margin"
                            className="font-medium text-zinc-700 dark:text-zinc-300"
                          >
                            Margin
                          </label>
                          <span className="font-mono text-zinc-900 dark:text-zinc-100">
                            {numberMargin}pt
                          </span>
                        </div>
                        <input
                          id="num-margin"
                          type="range"
                          min={12}
                          max={72}
                          value={numberMargin}
                          onChange={(e) => setNumberMargin(Number(e.target.value))}
                          className="w-full accent-zinc-950 dark:accent-zinc-100"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="num-start"
                        className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                      >
                        Starting Number
                      </label>
                      <input
                        id="num-start"
                        type="number"
                        min={1}
                        max={9999}
                        value={startNumber}
                        onChange={(e) =>
                          setStartNumber(Math.max(1, Number(e.target.value) || 1))
                        }
                        className="w-28 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 font-mono text-xs text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                      />
                    </div>

                    <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-zinc-200 bg-white px-3 py-2.5 dark:border-zinc-800 dark:bg-zinc-900">
                      <input
                        type="checkbox"
                        checked={skipFirstPage}
                        onChange={(e) =>
                          handleToggleSkipFirstPage(e.target.checked)
                        }
                        className="h-4 w-4 accent-zinc-950 dark:accent-zinc-100"
                      />
                      <div>
                        <span className="block text-xs font-medium text-zinc-900 dark:text-zinc-100">
                          Skip Page 1 (Cover Page)
                        </span>
                        <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
                          Start numbering from Page 2 onwards.
                        </span>
                      </div>
                    </label>
                  </div>
                </div>
              ) : (
                <div className="space-y-4 rounded-xl border border-zinc-200 bg-zinc-50/50 p-4 dark:border-zinc-800 dark:bg-zinc-950/50">
                  <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-zinc-200 bg-white px-3 py-2.5 dark:border-zinc-800 dark:bg-zinc-900">
                    <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      Add Text Watermark
                    </span>
                    <input
                      type="checkbox"
                      checked={enableWatermark}
                      onChange={(event) =>
                        setEnableWatermark(event.target.checked)
                      }
                      className="h-4 w-4 accent-zinc-950 dark:accent-zinc-100"
                    />
                  </label>

                  <div
                    className={cn(
                      "space-y-4 transition-opacity",
                      !enableWatermark && "pointer-events-none opacity-45"
                    )}
                  >
                    <div className="space-y-1.5">
                      <label
                        htmlFor="wm-text"
                        className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                      >
                        Watermark Text
                      </label>
                      <input
                        id="wm-text"
                        type="text"
                        value={watermarkText}
                        onChange={(e) => setWatermarkText(e.target.value)}
                        placeholder="DRAFT or Roll No."
                        className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                      />
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {WATERMARK_PRESETS.map((presetLabel) => (
                          <button
                            key={presetLabel}
                            type="button"
                            onClick={() => setWatermarkText(presetLabel)}
                            className="rounded-md border border-zinc-200 bg-white px-2 py-0.5 font-mono text-[10px] font-medium text-zinc-600 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800"
                          >
                            {presetLabel}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <div className="flex justify-between text-xs">
                          <label
                            htmlFor="wm-opacity"
                            className="font-medium text-zinc-700 dark:text-zinc-300"
                          >
                            Opacity
                          </label>
                          <span className="font-mono text-zinc-900 dark:text-zinc-100">
                            {watermarkOpacity}%
                          </span>
                        </div>
                        <input
                          id="wm-opacity"
                          type="range"
                          min={5}
                          max={80}
                          value={watermarkOpacity}
                          onChange={(e) =>
                            setWatermarkOpacity(Number(e.target.value))
                          }
                          className="w-full accent-zinc-950 dark:accent-zinc-100"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex justify-between text-xs">
                          <label
                            htmlFor="wm-size"
                            className="font-medium text-zinc-700 dark:text-zinc-300"
                          >
                            Font Size
                          </label>
                          <span className="font-mono text-zinc-900 dark:text-zinc-100">
                            {watermarkFontSize}pt
                          </span>
                        </div>
                        <input
                          id="wm-size"
                          type="range"
                          min={16}
                          max={96}
                          step={2}
                          value={watermarkFontSize}
                          onChange={(e) =>
                            setWatermarkFontSize(Number(e.target.value))
                          }
                          className="w-full accent-zinc-950 dark:accent-zinc-100"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Rotation
                      </span>
                      <div className="grid grid-cols-3 gap-1.5">
                        {([-45, 0, 45] as const).map((angle) => (
                          <button
                            key={angle}
                            type="button"
                            onClick={() => setWatermarkRotation(angle)}
                            className={cn(
                              "rounded-lg border px-2 py-2 font-mono text-xs font-medium transition-colors",
                              watermarkRotation === angle
                                ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                                : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                            )}
                          >
                            {angle}°
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Color
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {COLOR_SWATCHES.map((swatch) => {
                          const active = watermarkColorId === swatch.id;
                          return (
                            <button
                              key={swatch.id}
                              type="button"
                              onClick={() => setWatermarkColorId(swatch.id)}
                              aria-label={swatch.label}
                              title={swatch.label}
                              className={cn(
                                "flex h-8 w-8 items-center justify-center rounded-full border-2 transition-transform",
                                active
                                  ? "scale-110 border-zinc-950 dark:border-zinc-100"
                                  : "border-transparent hover:scale-105"
                              )}
                            >
                              <span
                                className="h-5 w-5 rounded-full"
                                style={{ backgroundColor: swatch.hex }}
                              />
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Layout
                      </span>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(
                          [
                            { id: "center", label: "Center" },
                            { id: "tiled", label: "Tiled Grid" },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setWatermarkLayout(opt.id)}
                            className={cn(
                              "rounded-lg border px-3 py-2 text-xs font-medium transition-colors",
                              watermarkLayout === opt.id
                                ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                                : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                            )}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={handleApplyAndDownload}
                disabled={isApplying || (!enableNumbers && !enableWatermark)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-950 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
              >
                {isApplying ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Applying to PDF…
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4" />
                    Apply &amp; Download PDF
                  </>
                )}
              </button>
            </div>

            {/* Right live preview column */}
            <div className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-100/70 p-4 dark:border-zinc-800 dark:bg-zinc-950/60">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
                  Live Preview
                  {activePreview ? ` · Page ${activePreview.pageNumber}` : ""}
                </span>

                {loadedPdf.previews.length > 1 ? (
                  <div className="inline-flex rounded-lg border border-zinc-200 bg-white p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
                    <button
                      type="button"
                      onClick={() => setPreviewPageIndex(0)}
                      className={cn(
                        "rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors",
                        previewPageIndex === 0
                          ? "bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950"
                          : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
                      )}
                    >
                      Page 1{skipFirstPage ? " (Cover)" : ""}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewPageIndex(1)}
                      className={cn(
                        "rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors",
                        previewPageIndex === 1
                          ? "bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950"
                          : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
                      )}
                    >
                      Page 2
                    </button>
                  </div>
                ) : null}
              </div>

              {activePreview ? (
                <div className="flex justify-center">
                  <div
                    className="relative w-full max-w-md overflow-hidden rounded-lg border border-zinc-300 bg-white shadow-sm dark:border-zinc-700"
                    style={{
                      aspectRatio: `${activePreview.widthPt} / ${activePreview.heightPt}`,
                    }}
                  >
                    <Image
                      src={activePreview.imageUrl}
                      alt={`Preview of page ${activePreview.pageNumber}`}
                      fill
                      unoptimized
                      className="object-contain"
                    />
                    {renderPreviewOverlay(activePreview)}
                  </div>
                </div>
              ) : null}

              <p className="text-center text-[11px] text-zinc-500 dark:text-zinc-400">
                {skipFirstPage && activePreview?.pageNumber === 1
                  ? "Page 1 is skipped for page numbering (Cover Page mode). Switch to Page 2 to preview page numbers."
                  : "Exact PDF-point positioning preview — what you see matches the exported PDF."}
              </p>
            </div>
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
