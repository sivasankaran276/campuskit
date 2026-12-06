"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Download,
  FilePlus2,
  FileStack,
  FileText,
  Loader2,
  Trash2,
  Upload,
} from "lucide-react";
import { PDFDocument } from "pdf-lib";
import { NextToolChain } from "@/components/NextToolChain";
import { useFileHandoff } from "@/context/FileHandoffContext";
import { cn } from "@/lib/utils";

interface PdfQueueItem {
  id: string;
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

function makeItemId(index: number): string {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 8)}`;
}

async function inspectPdfFile(
  file: File,
  index: number
): Promise<PdfQueueItem> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: false });
  return {
    id: makeItemId(index),
    file,
    bytes,
    pageCount: doc.getPageCount(),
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

export default function PdfMergeTool() {
  const { consumeStagedData } = useFileHandoff();

  const [items, setItems] = useState<PdfQueueItem[]>([]);
  const [outputName, setOutputName] = useState("merged-document.pdf");
  const [isDragging, setIsDragging] = useState(false);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [isMerging, setIsMerging] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastMergedInfo, setLastMergedInfo] = useState<{
    pages: number;
    sizeBytes: number;
    file: File;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const ingestPdfFiles = useCallback(async (incoming: FileList | File[]) => {
    const candidates = Array.from(incoming).filter(isPdfFile);
    if (candidates.length === 0) return;

    setIsLoadingFiles(true);
    setErrorMessage(null);
    setLastMergedInfo(null);

    const loaded: PdfQueueItem[] = [];
    const failedNames: string[] = [];

    for (let i = 0; i < candidates.length; i++) {
      try {
        const item = await inspectPdfFile(candidates[i], i);
        loaded.push(item);
      } catch {
        failedNames.push(candidates[i].name);
      }
    }

    if (loaded.length > 0) {
      setItems((prev) => [...prev, ...loaded]);
    }
    if (failedNames.length > 0) {
      setErrorMessage(
        `Could not read ${failedNames.join(", ")}. Ensure the PDF is not password-protected or corrupted.`
      );
    }
    setIsLoadingFiles(false);
  }, []);

  useEffect(() => {
    const staged = consumeStagedData();
    const stagedPdfs = staged.files.filter(isPdfFile);
    if (stagedPdfs.length === 0) return;

    let cancelled = false;
    void Promise.allSettled(
      stagedPdfs.map((file, idx) => inspectPdfFile(file, idx))
    ).then((results) => {
      if (cancelled) return;
      const loaded: PdfQueueItem[] = [];
      let failedCount = 0;
      for (const result of results) {
        if (result.status === "fulfilled") {
          loaded.push(result.value);
        } else {
          failedCount += 1;
        }
      }
      if (loaded.length > 0) {
        setItems((prev) => [...prev, ...loaded]);
      }
      if (failedCount > 0) {
        setErrorMessage(
          `Skipped ${failedCount} staged PDF${failedCount === 1 ? "" : "s"} that could not be decoded (encrypted or invalid).`
        );
      }
    });

    return () => {
      cancelled = true;
    };
  }, [consumeStagedData]);

  const totalPages = useMemo(
    () => items.reduce((sum, item) => sum + item.pageCount, 0),
    [items]
  );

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
    setLastMergedInfo(null);
  };

  const removeItem = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
    setLastMergedInfo(null);
  };

  const handleClearAll = () => {
    setItems([]);
    setErrorMessage(null);
    setLastMergedInfo(null);
  };

  const handleMergeAndDownload = async () => {
    if (items.length === 0) return;
    setIsMerging(true);
    setErrorMessage(null);

    try {
      const mergedPdf = await PDFDocument.create();
      for (const item of items) {
        const sourceDoc = await PDFDocument.load(item.bytes);
        const copiedPages = await mergedPdf.copyPages(
          sourceDoc,
          sourceDoc.getPageIndices()
        );
        for (const page of copiedPages) {
          mergedPdf.addPage(page);
        }
      }

      const mergedBytes = await mergedPdf.save();
      const safeName = outputName.trim() || "merged-document.pdf";
      downloadPdfBytes(mergedBytes, safeName);
      setLastMergedInfo({
        pages: mergedPdf.getPageCount(),
        sizeBytes: mergedBytes.byteLength,
        file: bytesToPdfFile(mergedBytes, safeName),
      });
    } catch {
      setErrorMessage(
        "Failed to merge these PDFs. Please verify that none of the files are locked or damaged."
      );
    } finally {
      setIsMerging(false);
    }
  };

  return (
    <div className="space-y-6">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(event) => {
          if (event.target.files) {
            void ingestPdfFiles(event.target.files);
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
              void ingestPdfFiles(event.dataTransfer.files);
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
            <FileStack className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-zinc-950 dark:text-zinc-50">
            Drop multiple PDF files to combine them
          </h2>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
            Merge cover sheets, lab records, lecture notes, and certificates in
            exact order — processed 100% in your browser with zero uploads.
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
            {isLoadingFiles ? "Reading PDFs…" : "Select PDF Files"}
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="rounded-lg bg-zinc-900 px-2.5 py-1 font-mono text-xs font-semibold text-white dark:bg-zinc-100 dark:text-zinc-950">
                {items.length} {items.length === 1 ? "PDF" : "PDFs"}
              </span>
              <span className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 font-mono text-xs font-medium text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
                {totalPages} {totalPages === 1 ? "page" : "pages"} total
              </span>
              <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                {formatBytes(totalInputBytes)}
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
                  <FilePlus2 className="h-3.5 w-3.5" />
                )}
                Add PDFs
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
                void ingestPdfFiles(event.dataTransfer.files);
              }
            }}
            className={cn(
              "space-y-2 rounded-xl border p-2.5 transition-colors",
              isDragging
                ? "border-emerald-500 bg-emerald-50/40 dark:border-emerald-400 dark:bg-emerald-950/20"
                : "border-zinc-200/80 bg-zinc-50/50 dark:border-zinc-800 dark:bg-zinc-950/40"
            )}
          >
            {items.map((item, index) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white px-3.5 py-3 dark:border-zinc-800 dark:bg-zinc-900/70"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300">
                    <FileText className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-semibold text-zinc-400">
                        #{index + 1}
                      </span>
                      <p className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                        {item.file.name}
                      </p>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                      <span className="font-mono font-medium text-zinc-700 dark:text-zinc-300">
                        {item.pageCount}{" "}
                        {item.pageCount === 1 ? "page" : "pages"}
                      </span>
                      <span>·</span>
                      <span className="font-mono">
                        {formatBytes(item.file.size)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => moveItem(index, -1)}
                    disabled={index === 0}
                    aria-label={`Move ${item.file.name} up`}
                    title="Move up"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 transition-colors hover:bg-zinc-50 hover:text-zinc-950 disabled:cursor-not-allowed disabled:opacity-35 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveItem(index, 1)}
                    disabled={index === items.length - 1}
                    aria-label={`Move ${item.file.name} down`}
                    title="Move down"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 transition-colors hover:bg-zinc-50 hover:text-zinc-950 disabled:cursor-not-allowed disabled:opacity-35 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    aria-label={`Remove ${item.file.name}`}
                    title="Remove file"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-500 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400 dark:hover:border-red-900/60 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-4 sm:flex-row sm:items-end sm:justify-between dark:border-zinc-800 dark:bg-zinc-900/50">
            <div className="w-full sm:max-w-xs">
              <label
                htmlFor="pdf-merge-filename"
                className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
              >
                Output File Name
              </label>
              <input
                id="pdf-merge-filename"
                type="text"
                value={outputName}
                onChange={(event) => setOutputName(event.target.value)}
                placeholder="merged-document.pdf"
                className="mt-1 w-full rounded-lg border border-zinc-200 bg-zinc-50/70 px-3 py-2 font-mono text-xs text-zinc-900 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </div>

            <button
              type="button"
              onClick={handleMergeAndDownload}
              disabled={isMerging || items.length === 0}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-zinc-950 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              {isMerging ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Merging PDFs…
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" />
                  Merge &amp; Download ({totalPages}{" "}
                  {totalPages === 1 ? "Page" : "Pages"})
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {errorMessage ? (
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
          {errorMessage}
        </p>
      ) : null}

      {lastMergedInfo ? (
        <div className="space-y-3">
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs font-medium text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            Merged {lastMergedInfo.pages}{" "}
            {lastMergedInfo.pages === 1 ? "page" : "pages"} (
            {formatBytes(lastMergedInfo.sizeBytes)}) and started download.
          </div>
          <NextToolChain
            file={lastMergedInfo.file}
            targets={[
              { slug: "pdf-compress", label: "Compress this PDF" },
              {
                slug: "pdf-watermark-numbers",
                label: "Add Page Numbers / Watermark",
              },
              { slug: "pdf-to-image", label: "PDF to Images" },
            ]}
          />
        </div>
      ) : null}
    </div>
  );
}
