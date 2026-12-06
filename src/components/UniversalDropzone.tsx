"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ClipboardPaste,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  RotateCcw,
  Sparkles,
  Upload,
} from "lucide-react";
import { ToolIcon } from "@/components/ToolIcon";
import { useFileHandoff } from "@/context/FileHandoffContext";
import { cn } from "@/lib/utils";
import { TOOLS } from "@/registry/tools";
import type { ToolDefinition } from "@/registry/types";

type DetectedKind =
  | "PDF"
  | "Image"
  | "CSV"
  | "JSON"
  | "Markdown"
  | "Text"
  | "File";

interface DroppedPayload {
  files: File[];
  text: string | null;
}

interface DetectionResult {
  kind: DetectedKind;
  mimeTypes: string[];
  summary: string;
}

const EXTENSION_MIME_MAP: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  svg: "image/svg+xml",
  avif: "image/avif",
  bmp: "image/bmp",
  csv: "text/csv",
  json: "application/json",
  txt: "text/plain",
  md: "text/markdown",
  markdown: "text/markdown",
  log: "text/plain",
};

const MIME_ALIAS_MAP: Record<string, string> = {
  "text/x-markdown": "text/markdown",
  "text/md": "text/markdown",
  "image/jpg": "image/jpeg",
  "text/json": "application/json",
};

function getFileExtension(filename: string): string {
  const lastDot = filename.lastIndexOf(".");
  if (lastDot <= 0 || lastDot === filename.length - 1) return "";
  return filename.slice(lastDot + 1).toLowerCase();
}

function inferMimeType(file: File): string {
  const ext = getFileExtension(file.name);
  const extMime = ext ? EXTENSION_MIME_MAP[ext] : undefined;
  const rawType = file.type.trim().toLowerCase();

  // Windows browsers often leave file.type empty, report octet-stream,
  // or report Excel's MIME type for .csv files.
  if (
    !rawType ||
    rawType === "application/octet-stream" ||
    (ext === "csv" && rawType === "application/vnd.ms-excel")
  ) {
    return extMime ?? "application/octet-stream";
  }

  // Prefer the canonical extension MIME when Windows associates .md/.json/.csv with text/plain.
  if (
    rawType === "text/plain" &&
    extMime &&
    (extMime === "text/markdown" ||
      extMime === "application/json" ||
      extMime === "text/csv")
  ) {
    return extMime;
  }

  return MIME_ALIAS_MAP[rawType] ?? rawType;
}

function classifyMime(mime: string): DetectedKind {
  if (mime === "application/pdf") return "PDF";
  if (mime.startsWith("image/")) return "Image";
  if (mime === "text/csv") return "CSV";
  if (mime === "application/json") return "JSON";
  if (mime === "text/markdown") return "Markdown";
  if (mime.startsWith("text/")) return "Text";
  return "File";
}

function isLikelyJson(text: string): boolean {
  const trimmed = text.trim();
  if (
    !(trimmed.startsWith("{") && trimmed.endsWith("}")) &&
    !(trimmed.startsWith("[") && trimmed.endsWith("]"))
  ) {
    return false;
  }
  try {
    JSON.parse(trimmed);
    return true;
  } catch {
    return false;
  }
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function detectPayload(payload: DroppedPayload): DetectionResult {
  if (payload.files.length > 0) {
    const mimeTypes = Array.from(new Set(payload.files.map(inferMimeType)));
    const primaryKind = classifyMime(mimeTypes[0]);
    const totalBytes = payload.files.reduce((sum, file) => sum + file.size, 0);
    const summary =
      payload.files.length === 1
        ? `${payload.files[0].name} (${formatFileSize(payload.files[0].size)})`
        : `${payload.files.length} files (${formatFileSize(totalBytes)} total)`;
    return { kind: primaryKind, mimeTypes, summary };
  }

  const text = payload.text ?? "";
  const jsonDetected = isLikelyJson(text);
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  return {
    kind: jsonDetected ? "JSON" : "Text",
    mimeTypes: jsonDetected ? ["application/json", "text/plain"] : ["text/plain"],
    summary: `${words.toLocaleString()} ${words === 1 ? "word" : "words"} · ${text.length.toLocaleString()} chars pasted`,
  };
}

function mimeMatchesPattern(mime: string, pattern: string): boolean {
  const normalizedPattern = pattern.toLowerCase();
  if (normalizedPattern === "*/*") return true;
  if (normalizedPattern.endsWith("/*")) {
    const prefix = normalizedPattern.slice(0, -1);
    return mime.startsWith(prefix);
  }
  return mime === normalizedPattern;
}

function findMatchingTools(mimeTypes: string[]): ToolDefinition[] {
  const scored = TOOLS.flatMap((tool, index) => {
    const matchIndex = tool.acceptedMimeTypes.findIndex((accepted) =>
      mimeTypes.some((mime) => mimeMatchesPattern(mime, accepted))
    );
    if (matchIndex === -1) return [];
    return [{ tool, matchIndex, index }];
  });

  scored.sort((a, b) => a.matchIndex - b.matchIndex || a.index - b.index);
  return scored.map((entry) => entry.tool);
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

function DetectedKindIcon({ kind }: { kind: DetectedKind }) {
  switch (kind) {
    case "Image":
      return <ImageIcon className="h-4 w-4" />;
    case "CSV":
      return <FileSpreadsheet className="h-4 w-4" />;
    case "JSON":
    case "Markdown":
      return <FileCode2 className="h-4 w-4" />;
    default:
      return <FileText className="h-4 w-4" />;
  }
}

export function UniversalDropzone() {
  const router = useRouter();
  const { setStagedData } = useFileHandoff();
  const [payload, setPayload] = useState<DroppedPayload | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragCounterRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFilesSelected = useCallback((fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setPayload({ files, text: null });
  }, []);

  useEffect(() => {
    const handleGlobalPaste = (event: ClipboardEvent) => {
      if (isEditableTarget(document.activeElement) || isEditableTarget(event.target)) {
        return;
      }

      const clipboard = event.clipboardData;
      if (!clipboard) return;

      const pastedFiles: File[] = [];
      if (clipboard.files && clipboard.files.length > 0) {
        pastedFiles.push(...Array.from(clipboard.files));
      } else if (clipboard.items && clipboard.items.length > 0) {
        for (const item of Array.from(clipboard.items)) {
          if (item.kind === "file") {
            const file = item.getAsFile();
            if (file) pastedFiles.push(file);
          }
        }
      }

      if (pastedFiles.length > 0) {
        event.preventDefault();
        setPayload({ files: pastedFiles, text: null });
        return;
      }

      const pastedText = clipboard.getData("text/plain");
      if (pastedText && pastedText.trim().length > 0) {
        event.preventDefault();
        setPayload({ files: [], text: pastedText });
      }
    };

    window.addEventListener("paste", handleGlobalPaste);
    return () => window.removeEventListener("paste", handleGlobalPaste);
  }, []);

  const detection = useMemo(
    () => (payload ? detectPayload(payload) : null),
    [payload]
  );

  const matchingTools = useMemo(
    () => (detection ? findMatchingTools(detection.mimeTypes) : []),
    [detection]
  );

  const handleOpenTool = (tool: ToolDefinition) => {
    if (!payload) return;
    setStagedData({
      files: payload.files,
      text: payload.text,
    });
    router.push(`/tools/${tool.slug}`);
  };

  const handleReset = () => {
    setPayload(null);
  };

  const handleDragEnter = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragCounterRef.current += 1;
    setIsDragging(true);
  };

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
  };

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragCounterRef.current = 0;
    setIsDragging(false);

    if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
      handleFilesSelected(event.dataTransfer.files);
      return;
    }

    const droppedText = event.dataTransfer.getData("text/plain");
    if (droppedText && droppedText.trim().length > 0) {
      setPayload({ files: [], text: droppedText });
    }
  };

  return (
    <section aria-label="Universal Drop Zone">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(event) => {
          if (event.target.files) {
            handleFilesSelected(event.target.files);
          }
          event.target.value = "";
        }}
      />

      <div
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={cn(
          "relative rounded-2xl border-2 border-dashed transition-all",
          isDragging
            ? "border-emerald-500 bg-emerald-50/70 shadow-sm dark:border-emerald-400 dark:bg-emerald-950/30"
            : payload
              ? "border-zinc-300 bg-white shadow-xs dark:border-zinc-700 dark:bg-zinc-900/50"
              : "border-zinc-300/90 bg-white hover:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900/40 dark:hover:border-zinc-700"
        )}
      >
        {!payload ? (
          <div className="flex flex-col items-center justify-center px-6 py-10 text-center sm:py-12">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-zinc-200 bg-zinc-50 text-zinc-800 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
              <Upload className="h-5 w-5" />
            </div>

            <h2 className="mt-4 text-base font-semibold tracking-tight text-zinc-950 sm:text-lg dark:text-zinc-50">
              Drop any file or paste text to jump straight into a tool
            </h2>
            <p className="mt-1.5 max-w-lg text-sm text-zinc-500 dark:text-zinc-400">
              PDFs, images, Markdown, CSV, JSON, or plain text — CampusKit
              detects what you dropped and pre-loads matching local tools
              automatically.
            </p>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-xl bg-zinc-950 px-4 py-2.5 text-sm font-medium text-white shadow-2xs transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
              >
                <Upload className="h-4 w-4" />
                Choose File
              </button>

              <span className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs font-medium text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
                <ClipboardPaste className="h-3.5 w-3.5 text-zinc-400 dark:text-zinc-500" />
                Or press
                <kbd className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300">
                  Ctrl V
                </kbd>
                anywhere
              </span>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-1.5 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
              {["PDF", "Images", "Markdown", "CSV", "JSON", "Plain Text"].map(
                (label) => (
                <span
                  key={label}
                  className="rounded-md bg-zinc-100/90 px-2 py-0.5 text-zinc-600 dark:bg-zinc-800/70 dark:text-zinc-400"
                >
                  {label}
                </span>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-5 p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/70 dark:bg-emerald-950/60 dark:text-emerald-300">
                  <DetectedKindIcon kind={detection?.kind ?? "File"} />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
                      <Sparkles className="h-3 w-3" />
                      Detected {detection?.kind}
                    </span>
                    <span className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      {detection?.summary}
                    </span>
                  </div>
                  {payload.text ? (
                    <p className="mt-1.5 line-clamp-2 max-w-2xl rounded-lg border border-zinc-200/80 bg-zinc-50 px-3 py-1.5 font-mono text-xs text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
                      {payload.text.trim()}
                    </p>
                  ) : null}
                </div>
              </div>

              <button
                type="button"
                onClick={handleReset}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:bg-zinc-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset / Drop something else
              </button>
            </div>

            {matchingTools.length > 0 ? (
              <div className="space-y-2.5">
                <p className="text-xs font-semibold tracking-wider text-zinc-400 uppercase dark:text-zinc-500">
                  Open with a matching local tool
                </p>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {matchingTools.map((tool) => (
                    <button
                      key={tool.slug}
                      type="button"
                      onClick={() => handleOpenTool(tool)}
                      className="group flex items-start justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 text-left transition-all hover:border-zinc-900 hover:bg-white hover:shadow-xs dark:border-zinc-800 dark:bg-zinc-900/70 dark:hover:border-zinc-400 dark:hover:bg-zinc-900"
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100">
                          <ToolIcon
                            iconName={tool.iconName}
                            className="h-4 w-4"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                            {tool.title}
                          </div>
                          <p className="mt-0.5 line-clamp-2 text-xs text-zinc-500 dark:text-zinc-400">
                            {tool.shortDescription}
                          </p>
                        </div>
                      </div>
                      <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-zinc-400 transition-transform group-hover:translate-x-0.5 group-hover:text-zinc-950 dark:text-zinc-500 dark:group-hover:text-zinc-100" />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-amber-200/80 bg-amber-50/60 px-4 py-3.5 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                No specialized tool is installed for{" "}
                <span className="font-semibold">{detection?.kind}</span> files
                yet ({detection?.mimeTypes.join(", ")}). Drop a plain-text file
                or paste text to try an available utility, or browse the
                directory below.
              </div>
            )}
          </div>
        )}

        {isDragging ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-2xl bg-emerald-50/90 backdrop-blur-[1px] dark:bg-emerald-950/85">
            <div className="flex items-center gap-2 rounded-full border border-emerald-300 bg-white px-4 py-2 text-sm font-semibold text-emerald-700 shadow-sm dark:border-emerald-700 dark:bg-zinc-950 dark:text-emerald-300">
              <Upload className="h-4 w-4" />
              Release to detect matching tools
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
