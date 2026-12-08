"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  ClipboardCheck,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Presentation,
  RotateCcw,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { ToolIcon } from "@/components/ToolIcon";
import { useFileHandoff } from "@/context/FileHandoffContext";
import { CATEGORY_VISUALS } from "@/lib/categoryStyles";
import { cn } from "@/lib/utils";
import { getToolBySlug, TOOLS } from "@/registry/tools";
import type { ToolDefinition } from "@/registry/types";

type DetectedKind =
  | "PDF"
  | "Image"
  | "CSV"
  | "JSON"
  | "Markdown"
  | "Text"
  | "Office"
  | "File";

type OfficeGroup = "word" | "powerpoint" | "excel";

interface OfficeDetection {
  group: OfficeGroup;
  badge: string;
}

interface DroppedPayload {
  files: File[];
  text: string | null;
  fromClipboard?: boolean;
}

interface DetectionResult {
  kind: DetectedKind;
  badgeLabel: string;
  mimeTypes: string[];
  summary: string;
  office: OfficeDetection | null;
}

const FILE_TYPE_PILLS = ["PDF", "JPG/PNG", "CSV", "MD", "JSON"] as const;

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
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

const MIME_ALIAS_MAP: Record<string, string> = {
  "text/x-markdown": "text/markdown",
  "text/md": "text/markdown",
  "image/jpg": "image/jpeg",
  "text/json": "application/json",
};

const OFFICE_EXTENSION_MAP: Record<string, OfficeDetection> = {
  doc: { group: "word", badge: "DOC" },
  docx: { group: "word", badge: "DOCX" },
  ppt: { group: "powerpoint", badge: "PPT" },
  pptx: { group: "powerpoint", badge: "PPTX" },
  xls: { group: "excel", badge: "XLS" },
  xlsx: { group: "excel", badge: "XLSX" },
};

const OFFICE_NEXT_TOOL_SLUGS: Record<OfficeGroup, readonly string[]> = {
  word: [
    "pdf-compress",
    "pdf-merge",
    "pdf-watermark-numbers",
    "assignment-pipeline",
  ],
  powerpoint: [
    "pdf-compress",
    "pdf-merge",
    "pdf-watermark-numbers",
    "assignment-pipeline",
    "viva-prep-generator",
  ],
  excel: ["lab-graph-plotter", "pdf-compress", "pdf-merge"],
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

function detectOfficeFile(file: File, inferredMime: string): OfficeDetection | null {
  const ext = getFileExtension(file.name);
  if (ext === "csv") return null;

  if (ext && OFFICE_EXTENSION_MAP[ext]) {
    return OFFICE_EXTENSION_MAP[ext];
  }

  if (inferredMime === "application/msword") {
    return { group: "word", badge: "DOC" };
  }
  if (inferredMime.startsWith("application/vnd.openxmlformats-officedocument.wordprocessingml")) {
    return { group: "word", badge: "DOCX" };
  }
  if (inferredMime === "application/vnd.ms-powerpoint") {
    return { group: "powerpoint", badge: "PPT" };
  }
  if (inferredMime.startsWith("application/vnd.openxmlformats-officedocument.presentationml")) {
    return { group: "powerpoint", badge: "PPTX" };
  }
  if (inferredMime === "application/vnd.ms-excel") {
    return { group: "excel", badge: "XLS" };
  }
  if (inferredMime.startsWith("application/vnd.openxmlformats-officedocument.spreadsheetml")) {
    return { group: "excel", badge: "XLSX" };
  }
  if (inferredMime.startsWith("application/vnd.openxmlformats-officedocument.")) {
    return { group: "word", badge: "OFFICE" };
  }

  return null;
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
    const fileMimes = payload.files.map((file) => ({
      file,
      mime: inferMimeType(file),
    }));
    const mimeTypes = Array.from(new Set(fileMimes.map((entry) => entry.mime)));
    const totalBytes = payload.files.reduce((sum, file) => sum + file.size, 0);
    const summary =
      payload.files.length === 1
        ? `${payload.files[0].name} (${formatFileSize(payload.files[0].size)})`
        : `${payload.files.length} files (${formatFileSize(totalBytes)} total)`;

    let detectedOffice: OfficeDetection | null = null;
    for (const entry of fileMimes) {
      const office = detectOfficeFile(entry.file, entry.mime);
      if (office) {
        detectedOffice = office;
        break;
      }
    }

    if (detectedOffice) {
      return {
        kind: "Office",
        badgeLabel: detectedOffice.badge,
        mimeTypes,
        summary,
        office: detectedOffice,
      };
    }

    const primaryKind = classifyMime(mimeTypes[0]);
    return {
      kind: primaryKind,
      badgeLabel: primaryKind,
      mimeTypes,
      summary,
      office: null,
    };
  }

  const text = payload.text ?? "";
  const jsonDetected = isLikelyJson(text);
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const textKind: DetectedKind = jsonDetected ? "JSON" : "Text";
  return {
    kind: textKind,
    badgeLabel: textKind,
    mimeTypes: jsonDetected ? ["application/json", "text/plain"] : ["text/plain"],
    summary: `${words.toLocaleString()} ${words === 1 ? "word" : "words"} · ${text.length.toLocaleString()} chars pasted`,
    office: null,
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
    target.isContentEditable ||
    target.closest("[contenteditable='true'], [contenteditable='']") !== null
  );
}

function normalizePastedFile(file: File, index: number): File {
  const trimmedName = file.name.trim();
  const rawType = file.type.trim().toLowerCase();
  const isImage = rawType.startsWith("image/");
  const isGenericScreenshot =
    isImage &&
    (trimmedName === "" ||
      /^image(\.[a-z0-9]+)?$/i.test(trimmedName) ||
      /^blob$/i.test(trimmedName));

  if (isGenericScreenshot) {
    const ext =
      rawType === "image/jpeg"
        ? "jpg"
        : rawType === "image/webp"
          ? "webp"
          : rawType === "image/gif"
            ? "gif"
            : "png";
    const baseName =
      index === 0 ? "pasted-screenshot" : `pasted-screenshot-${index + 1}`;
    return new File([file], `${baseName}.${ext}`, {
      type: rawType || "image/png",
      lastModified: file.lastModified || Date.now(),
    });
  }

  if (trimmedName === "") {
    return new File(
      [file],
      index === 0 ? "pasted-screenshot.png" : `pasted-file-${index + 1}`,
      {
        type: rawType || "image/png",
        lastModified: file.lastModified || Date.now(),
      }
    );
  }

  return file;
}

function DetectedKindIcon({
  kind,
  officeGroup,
}: {
  kind: DetectedKind;
  officeGroup?: OfficeGroup;
}) {
  if (kind === "Office") {
    if (officeGroup === "powerpoint") {
      return <Presentation className="h-4 w-4" />;
    }
    if (officeGroup === "excel") {
      return <FileSpreadsheet className="h-4 w-4" />;
    }
    return <FileText className="h-4 w-4" />;
  }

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

function OfficeExportTip({ group }: { group: OfficeGroup }) {
  if (group === "word") {
    return (
      <>
        In Word, Google Docs, or WPS: click{" "}
        <strong className="font-semibold text-foreground">
          File → Save As / Download → PDF
        </strong>{" "}
        to preserve exact fonts, tables, and equations.
      </>
    );
  }

  if (group === "powerpoint") {
    return (
      <>
        In PowerPoint or Google Slides: click{" "}
        <strong className="font-semibold text-foreground">
          File → Export / Download → PDF
        </strong>{" "}
        to keep diagrams, themes, and animations intact.
      </>
    );
  }

  return (
    <>
      Export as{" "}
      <strong className="font-semibold text-foreground">PDF</strong> to
      compress/merge, or{" "}
      <strong className="font-semibold text-foreground">Save as CSV</strong> to
      plot directly in Lab Graph Plotter.
    </>
  );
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

      const rawPastedFiles: File[] = [];
      if (clipboard.files && clipboard.files.length > 0) {
        rawPastedFiles.push(...Array.from(clipboard.files));
      } else if (clipboard.items && clipboard.items.length > 0) {
        for (const item of Array.from(clipboard.items)) {
          if (item.kind === "file") {
            const file = item.getAsFile();
            if (file) rawPastedFiles.push(file);
          }
        }
      }

      if (rawPastedFiles.length > 0) {
        event.preventDefault();
        const normalizedFiles = rawPastedFiles.map((file, idx) =>
          normalizePastedFile(file, idx)
        );
        setPayload({
          files: normalizedFiles,
          text: null,
          fromClipboard: true,
        });
        return;
      }

      const pastedText = clipboard.getData("text/plain");
      if (pastedText && pastedText.trim().length > 0) {
        event.preventDefault();
        setPayload({
          files: [],
          text: pastedText,
          fromClipboard: true,
        });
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

  const officeNextStepTools = useMemo(() => {
    if (!detection?.office) return [];
    return OFFICE_NEXT_TOOL_SLUGS[detection.office.group]
      .map((slug) => getToolBySlug(slug))
      .filter((tool): tool is ToolDefinition => Boolean(tool));
  }, [detection]);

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
    <div aria-label="Universal Drop Zone">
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

      {/* Elevated outer workbench card */}
      <div
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={cn(
          "relative rounded-2xl border bg-surface p-2 shadow-xs transition-all duration-200",
          isDragging
            ? "scale-[1.006] border-accent shadow-md ring-2 ring-accent/20"
            : "border-border hover:border-border-strong"
        )}
      >
        {/* Inner recessed dashed drop bay */}
        <div
          className={cn(
            "relative rounded-xl border border-dashed shadow-inner transition-all duration-200",
            isDragging
              ? "scale-[0.996] border-accent bg-accent-soft"
              : payload
                ? "border-border bg-background/45"
                : "border-border-strong/90 bg-background/55 hover:border-foreground/25"
          )}
        >
          {!payload ? (
            <div className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-6 sm:py-5">
              {/* Desktop drag-and-drop workbench prompt */}
              <div className="hidden items-center gap-3.5 sm:flex">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-foreground shadow-2xs">
                  <Upload className="h-4 w-4 text-accent" />
                </div>
                <div className="min-w-0 text-left">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold tracking-tight text-foreground">
                      Drop a file or paste text to launch a matching tool
                    </span>
                    <kbd className="hidden rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground shadow-2xs sm:inline-block">
                      Ctrl V
                    </kbd>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {FILE_TYPE_PILLS.map((label) => (
                      <span
                        key={label}
                        className="rounded-md border border-border bg-surface px-2 py-0.5 font-mono text-[10px] font-medium tracking-wide text-muted-foreground shadow-2xs"
                      >
                        {label}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Touch-first primary button on mobile, crisp action button on desktop */}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-foreground shadow-xs transition-all hover:opacity-92 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface sm:h-9 sm:min-h-0 sm:w-auto sm:gap-1.5 sm:rounded-lg"
              >
                <Upload className="h-3.5 w-3.5 shrink-0" />
                <span className="sm:hidden">
                  Tap to Pick File (PDF / Image / CSV)
                </span>
                <span className="hidden sm:inline">Choose File</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4 p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-accent/25 bg-accent-soft text-accent">
                    <DetectedKindIcon
                      kind={detection?.kind ?? "File"}
                      officeGroup={detection?.office?.group}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center rounded border border-accent/25 bg-accent-soft px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-accent uppercase">
                        {detection?.badgeLabel}
                      </span>
                      {payload.fromClipboard ? (
                        <span
                          role="status"
                          className="inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-400/12 dark:text-emerald-300"
                        >
                          <ClipboardCheck className="h-3 w-3 shrink-0" />
                          Pasted from clipboard
                        </span>
                      ) : null}
                      <span className="truncate font-mono text-xs font-medium text-foreground">
                        {detection?.summary}
                      </span>
                    </div>
                    {payload.text ? (
                      <p className="mt-1.5 line-clamp-1 max-w-2xl rounded-md border border-border bg-surface px-2.5 py-1 font-mono text-[11px] text-muted-foreground">
                        {payload.text.trim()}
                      </p>
                    ) : null}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Clear
                </button>
              </div>

              {detection?.office ? (
                <div className="space-y-4 rounded-xl border border-border bg-surface p-4">
                  <div className="space-y-2">
                    <div className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
                      <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <p>
                        CampusKit never uploads your files to a conversion
                        server, so Office layouts stay private and pixel-perfect
                        when exported locally.
                      </p>
                    </div>

                    <div className="rounded-lg border border-border bg-background/60 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
                      <OfficeExportTip group={detection.office.group} />
                    </div>
                  </div>

                  {officeNextStepTools.length > 0 ? (
                    <div className="space-y-2">
                      <p className="font-mono text-[10px] font-medium tracking-wider text-muted-foreground uppercase">
                        Next steps once exported
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {officeNextStepTools.map((tool) => {
                          const visual = CATEGORY_VISUALS[tool.category];
                          return (
                            <Link
                              key={tool.slug}
                              href={`/tools/${tool.slug}`}
                              className="group inline-flex items-center gap-2.5 rounded-xl border border-border bg-background/50 py-2 pr-3 pl-2.5 text-left text-xs font-medium text-foreground shadow-2xs transition-all hover:-translate-y-0.5 hover:border-accent/50 hover:bg-surface hover:shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                            >
                              <span
                                className={cn(
                                  "flex h-7 w-7 shrink-0 items-center justify-center rounded-md border",
                                  visual.iconTileClass
                                )}
                              >
                                <ToolIcon
                                  iconName={tool.iconName}
                                  className="h-3.5 w-3.5"
                                />
                              </span>
                              <span className="truncate">{tool.title}</span>
                              <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-accent" />
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : matchingTools.length > 0 ? (
                <div className="space-y-2">
                  <p className="font-mono text-[10px] font-medium tracking-wider text-muted-foreground uppercase">
                    Matched local tools ({matchingTools.length})
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {matchingTools.map((tool) => {
                      const visual = CATEGORY_VISUALS[tool.category];
                      return (
                        <button
                          key={tool.slug}
                          type="button"
                          onClick={() => handleOpenTool(tool)}
                          className="group inline-flex items-center gap-2.5 rounded-xl border border-border bg-surface py-2 pr-3 pl-2.5 text-left text-xs font-medium text-foreground shadow-2xs transition-all hover:-translate-y-0.5 hover:border-accent/50 hover:shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          <span
                            className={cn(
                              "flex h-7 w-7 shrink-0 items-center justify-center rounded-md border",
                              visual.iconTileClass
                            )}
                          >
                            <ToolIcon
                              iconName={tool.iconName}
                              className="h-3.5 w-3.5"
                            />
                          </span>
                          <span className="truncate">{tool.title}</span>
                          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-accent" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-border bg-surface px-3.5 py-2.5 text-xs text-muted-foreground">
                  No direct tool matched{" "}
                  <span className="font-mono font-medium text-foreground">
                    {detection?.badgeLabel}
                  </span>{" "}
                  ({detection?.mimeTypes.join(", ")}). Browse the workbench
                  below or drop a PDF, image, CSV, Markdown, or JSON file.
                </div>
              )}
            </div>
          )}

          {isDragging ? (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-xl bg-accent-soft/95 backdrop-blur-[1px]">
              <div className="flex items-center gap-2 rounded-full border border-accent/40 bg-surface px-4 py-2 text-xs font-semibold text-accent shadow-sm">
                <Upload className="h-3.5 w-3.5" />
                Release to match local tools
              </div>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-3 pt-2 pb-0.5 font-mono text-[11px] text-muted-foreground">
          <span className="hidden sm:inline">
            Drop files or press Ctrl+V to paste a screenshot
          </span>
          <span className="text-[10px] text-muted-foreground/85 sm:hidden">
            100% local · auto-matches the right tool
          </span>
          <span className="hidden text-[10px] text-muted-foreground/75 sm:inline">
            Processed 100% locally in your browser
          </span>
        </div>
      </div>
    </div>
  );
}
