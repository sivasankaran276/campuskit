"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import JSZip from "jszip";
import {
  Check,
  CheckCircle2,
  Download,
  FolderArchive,
  Loader2,
  RotateCw,
  Scissors,
  Trash2,
  Upload,
} from "lucide-react";
import { PDFDocument, degrees } from "pdf-lib";
import { useFileHandoff } from "@/context/FileHandoffContext";
import { cn } from "@/lib/utils";

type RotationAngle = 0 | 90 | 180 | 270;

interface SplitPageItem {
  pageNumber: number; // 1-based
  thumbnailUrl: string;
  selected: boolean;
  rotation: RotationAngle;
}

interface LoadedPdfState {
  file: File;
  bytes: Uint8Array;
  pageCount: number;
}

function isPdfFile(file: File): boolean {
  return file.type === "application/pdf" || /\.pdf$/i.test(file.name);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function parsePageRangeInput(
  input: string,
  maxPage: number
): { pages: Set<number>; error: string | null } {
  const trimmed = input.trim();
  if (!trimmed) {
    return { pages: new Set(), error: "Enter a range like 1-3, 5, 8." };
  }

  const pages = new Set<number>();
  const tokens = trimmed.split(",").map((part) => part.trim()).filter(Boolean);

  for (const token of tokens) {
    if (/^\d+$/.test(token)) {
      const n = Number(token);
      if (n < 1 || n > maxPage) {
        return {
          pages: new Set(),
          error: `Page ${n} is out of bounds (this PDF has ${maxPage} ${maxPage === 1 ? "page" : "pages"}).`,
        };
      }
      pages.add(n);
    } else if (/^\d+\s*-\s*\d+$/.test(token)) {
      const [startRaw, endRaw] = token.split("-").map((s) => Number(s.trim()));
      const start = Math.min(startRaw, endRaw);
      const end = Math.max(startRaw, endRaw);
      if (start < 1 || end > maxPage) {
        return {
          pages: new Set(),
          error: `Range ${start}-${end} is out of bounds (1–${maxPage}).`,
        };
      }
      for (let p = start; p <= end; p++) {
        pages.add(p);
      }
    } else {
      return {
        pages: new Set(),
        error: `Invalid segment "${token}". Use numbers and hyphens like 1-3, 5.`,
      };
    }
  }

  return { pages, error: null };
}

async function renderPdfThumbnails(
  bytes: Uint8Array,
  onProgress?: (current: number, total: number) => void
): Promise<SplitPageItem[]> {
  const pdfjsLib = await import("pdfjs-dist");
  pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  // Pass a copy because pdf.js worker may transfer the underlying ArrayBuffer
  const dataCopy = bytes.slice();
  const loadingTask = pdfjsLib.getDocument({ data: dataCopy });

  try {
    const pdfDoc = await loadingTask.promise;
    const total = pdfDoc.numPages;
    const items: SplitPageItem[] = [];

    for (let pageNum = 1; pageNum <= total; pageNum++) {
      onProgress?.(pageNum, total);
      const page = await pdfDoc.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const targetWidth = 240;
      const scale = Math.min(1.2, targetWidth / Math.max(1, baseViewport.width));
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));

      await page.render({ canvas, viewport }).promise;
      const thumbnailUrl = canvas.toDataURL("image/jpeg", 0.78);
      page.cleanup();

      items.push({
        pageNumber: pageNum,
        thumbnailUrl,
        selected: true,
        rotation: 0,
      });
    }

    return items;
  } finally {
    await loadingTask.destroy();
  }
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

export default function PdfSplitTool() {
  const { consumeStagedData } = useFileHandoff();

  const [loadedPdf, setLoadedPdf] = useState<LoadedPdfState | null>(null);
  const [pages, setPages] = useState<SplitPageItem[]>([]);
  const [rangeInput, setRangeInput] = useState("");
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [loadProgress, setLoadProgress] = useState<string | null>(null);
  const [exportingMode, setExportingMode] = useState<"pdf" | "zip" | null>(
    null
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadPdfFile = useCallback(async (file: File) => {
    if (!isPdfFile(file)) return;
    setIsLoading(true);
    setErrorMessage(null);
    setStatusNotice(null);
    setRangeError(null);
    setLoadProgress("Reading PDF locally…");

    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const rendered = await renderPdfThumbnails(bytes, (curr, total) => {
        setLoadProgress(`Rendering page ${curr} of ${total}…`);
      });

      setLoadedPdf({
        file,
        bytes,
        pageCount: rendered.length,
      });
      setPages(rendered);
      setRangeInput(rendered.length > 0 ? `1-${rendered.length}` : "");
    } catch {
      setErrorMessage(
        "Could not open this PDF. Ensure it is a valid, non-encrypted PDF document."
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
        const rendered = await renderPdfThumbnails(bytes);
        if (cancelled) return;
        setLoadedPdf({
          file: stagedPdf,
          bytes,
          pageCount: rendered.length,
        });
        setPages(rendered);
        setRangeInput(rendered.length > 0 ? `1-${rendered.length}` : "");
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
    () => pages.filter((page) => page.selected),
    [pages]
  );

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

  const rotatePage = (pageNumber: number) => {
    setPages((prev) =>
      prev.map((page) =>
        page.pageNumber === pageNumber
          ? {
              ...page,
              rotation: ((page.rotation + 90) % 360) as RotationAngle,
            }
          : page
      )
    );
    setStatusNotice(null);
  };

  const rotateSelectedPages = () => {
    setPages((prev) =>
      prev.map((page) =>
        page.selected
          ? {
              ...page,
              rotation: ((page.rotation + 90) % 360) as RotationAngle,
            }
          : page
      )
    );
    setStatusNotice(null);
  };

  const selectAll = () => {
    setPages((prev) => prev.map((page) => ({ ...page, selected: true })));
    setRangeError(null);
  };

  const deselectAll = () => {
    setPages((prev) => prev.map((page) => ({ ...page, selected: false })));
    setRangeError(null);
  };

  const invertSelection = () => {
    setPages((prev) =>
      prev.map((page) => ({ ...page, selected: !page.selected }))
    );
    setRangeError(null);
  };

  const handleApplyRange = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!loadedPdf) return;
    const { pages: parsedSet, error } = parsePageRangeInput(
      rangeInput,
      loadedPdf.pageCount
    );
    if (error) {
      setRangeError(error);
      return;
    }
    setRangeError(null);
    setPages((prev) =>
      prev.map((page) => ({
        ...page,
        selected: parsedSet.has(page.pageNumber),
      }))
    );
  };

  const handleClear = () => {
    setLoadedPdf(null);
    setPages([]);
    setRangeInput("");
    setRangeError(null);
    setErrorMessage(null);
    setStatusNotice(null);
  };

  const baseFileStem = useMemo(() => {
    if (!loadedPdf) return "document";
    return loadedPdf.file.name.replace(/\.pdf$/i, "") || "document";
  }, [loadedPdf]);

  const handleExportExtractedPdf = async () => {
    if (!loadedPdf || selectedPages.length === 0) return;
    setExportingMode("pdf");
    setErrorMessage(null);
    setStatusNotice(null);

    try {
      const sourceDoc = await PDFDocument.load(loadedPdf.bytes);
      const outDoc = await PDFDocument.create();
      const indices = selectedPages.map((p) => p.pageNumber - 1);
      const copiedPages = await outDoc.copyPages(sourceDoc, indices);

      copiedPages.forEach((copiedPage, idx) => {
        const addedRotation = selectedPages[idx].rotation;
        if (addedRotation !== 0) {
          const currentAngle = copiedPage.getRotation().angle;
          copiedPage.setRotation(degrees((currentAngle + addedRotation) % 360));
        }
        outDoc.addPage(copiedPage);
      });

      const outBytes = await outDoc.save();
      const arrayBuffer = outBytes.buffer.slice(
        outBytes.byteOffset,
        outBytes.byteOffset + outBytes.byteLength
      ) as ArrayBuffer;
      triggerBlobDownload(
        new Blob([arrayBuffer], { type: "application/pdf" }),
        `${baseFileStem}-extracted.pdf`
      );
      setStatusNotice(
        `Exported ${selectedPages.length} ${selectedPages.length === 1 ? "page" : "pages"} (${formatBytes(outBytes.byteLength)}) as a single PDF.`
      );
    } catch {
      setErrorMessage("Could not export the extracted PDF.");
    } finally {
      setExportingMode(null);
    }
  };

  const handleExportZip = async () => {
    if (!loadedPdf || selectedPages.length === 0) return;
    setExportingMode("zip");
    setErrorMessage(null);
    setStatusNotice(null);

    try {
      const sourceDoc = await PDFDocument.load(loadedPdf.bytes);
      const zip = new JSZip();
      const padWidth = String(loadedPdf.pageCount).length;

      for (const item of selectedPages) {
        const singleDoc = await PDFDocument.create();
        const [copiedPage] = await singleDoc.copyPages(sourceDoc, [
          item.pageNumber - 1,
        ]);
        if (item.rotation !== 0) {
          const currentAngle = copiedPage.getRotation().angle;
          copiedPage.setRotation(degrees((currentAngle + item.rotation) % 360));
        }
        singleDoc.addPage(copiedPage);
        const pageBytes = await singleDoc.save();
        const padded = String(item.pageNumber).padStart(
          Math.max(2, padWidth),
          "0"
        );
        zip.file(`${baseFileStem}-page-${padded}.pdf`, pageBytes);
      }

      const zipBlob = await zip.generateAsync({ type: "blob" });
      triggerBlobDownload(zipBlob, `${baseFileStem}-pages.zip`);
      setStatusNotice(
        `Packaged ${selectedPages.length} separate PDF ${selectedPages.length === 1 ? "file" : "files"} into a ZIP archive (${formatBytes(zipBlob.size)}).`
      );
    } catch {
      setErrorMessage("Could not create the ZIP archive.");
    } finally {
      setExportingMode(null);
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
              <Scissors className="h-5 w-5" />
            )}
          </div>
          <h2 className="mt-4 text-base font-semibold text-zinc-950 dark:text-zinc-50">
            {isLoading
              ? loadProgress ?? "Rendering PDF thumbnails…"
              : "Drop a PDF to split, extract, or rotate pages"}
          </h2>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
            Preview every page locally, select individual pages or ranges like{" "}
            <span className="font-mono">1-3, 5</span>, rotate sideways pages
            90°, and export as a new PDF or separate PDFs in a ZIP.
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
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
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
                onClick={handleClear}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-red-900/60 dark:hover:bg-red-950/50 dark:hover:text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between dark:border-zinc-800 dark:bg-zinc-900/40">
            <form
              onSubmit={handleApplyRange}
              className="flex flex-wrap items-center gap-2"
            >
              <label
                htmlFor="pdf-page-range"
                className="text-xs font-medium text-zinc-600 dark:text-zinc-400"
              >
                Page Range:
              </label>
              <input
                id="pdf-page-range"
                type="text"
                value={rangeInput}
                onChange={(event) => {
                  setRangeInput(event.target.value);
                  if (rangeError) setRangeError(null);
                }}
                placeholder="e.g. 1-3, 5"
                className="w-40 rounded-lg border border-zinc-200 bg-zinc-50/70 px-2.5 py-1.5 font-mono text-xs text-zinc-900 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
              />
              <button
                type="submit"
                className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
              >
                Apply
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={selectAll}
                className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                Select All
              </button>
              <button
                type="button"
                onClick={deselectAll}
                className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                Deselect All
              </button>
              <button
                type="button"
                onClick={invertSelection}
                className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                Invert
              </button>
              <button
                type="button"
                onClick={rotateSelectedPages}
                disabled={selectedPages.length === 0}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-40 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <RotateCw className="h-3.5 w-3.5" />
                Rotate Selected
              </button>
            </div>
          </div>

          {rangeError ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
              {rangeError}
            </p>
          ) : null}

          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {pages.map((page) => (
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
                    style={{ transform: `rotate(${page.rotation}deg)` }}
                    className="max-h-full max-w-full object-contain transition-transform duration-200"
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
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      Page {page.pageNumber}
                    </span>
                    {page.rotation !== 0 ? (
                      <span className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-[10px] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                        {page.rotation}°
                      </span>
                    ) : null}
                  </div>

                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      rotatePage(page.pageNumber);
                    }}
                    aria-label={`Rotate page ${page.pageNumber} 90 degrees`}
                    title="Rotate 90°"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 dark:border-zinc-800 dark:bg-zinc-900/50">
            <span className="text-xs text-zinc-600 dark:text-zinc-400">
              {selectedPages.length === 0
                ? "Select at least one page to export."
                : `${selectedPages.length} ${selectedPages.length === 1 ? "page" : "pages"} ready to export (rotations applied).`}
            </span>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={selectedPages.length === 0 || exportingMode !== null}
                onClick={handleExportExtractedPdf}
                className="inline-flex items-center gap-2 rounded-xl bg-zinc-950 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
              >
                {exportingMode === "pdf" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                Export Extracted PDF
              </button>

              <button
                type="button"
                disabled={selectedPages.length === 0 || exportingMode !== null}
                onClick={handleExportZip}
                className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-xs font-semibold text-zinc-900 transition-colors hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:hover:bg-zinc-800"
              >
                {exportingMode === "zip" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FolderArchive className="h-4 w-4" />
                )}
                Separate PDFs (.zip)
              </button>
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
