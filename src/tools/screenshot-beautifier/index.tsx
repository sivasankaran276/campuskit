"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ClipboardCopy,
  ClipboardPaste,
  Download,
  Frame,
  Loader2,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { useFileHandoff } from "@/context/FileHandoffContext";
import { cn } from "@/lib/utils";

type AspectPresetId = "auto" | "16:9" | "1:1" | "4:3" | "linkedin";
type FrameTheme = "light" | "dark";

interface AspectPreset {
  id: AspectPresetId;
  label: string;
  sublabel: string;
  width: number | null;
  height: number | null;
}

interface BackgroundPreset {
  id: string;
  label: string;
  kind: "gradient" | "solid";
  angle?: number;
  stops: readonly string[];
  css: string;
}

interface SourceImage {
  file: File;
  url: string;
  img: HTMLImageElement;
  width: number;
  height: number;
}

interface RenderSpec {
  logicalWidth: number;
  logicalHeight: number;
  exportWidth: number;
  exportHeight: number;
  cardX: number;
  cardY: number;
  cardW: number;
  cardH: number;
  barH: number;
  drawImgW: number;
  drawImgH: number;
}

const DPI_SCALE = 2;

const ASPECT_PRESETS: readonly AspectPreset[] = [
  { id: "auto", label: "Auto", sublabel: "Fit image", width: null, height: null },
  { id: "16:9", label: "16:9", sublabel: "1280×720", width: 1280, height: 720 },
  { id: "1:1", label: "1:1", sublabel: "1080×1080", width: 1080, height: 1080 },
  { id: "4:3", label: "4:3", sublabel: "1200×900", width: 1200, height: 900 },
  {
    id: "linkedin",
    label: "LinkedIn",
    sublabel: "1200×627",
    width: 1200,
    height: 627,
  },
];

const BACKGROUND_PRESETS: readonly BackgroundPreset[] = [
  {
    id: "aurora",
    label: "Aurora",
    kind: "gradient",
    angle: 135,
    stops: ["#0ea5e9", "#6366f1", "#a855f7"],
    css: "linear-gradient(135deg, #0ea5e9 0%, #6366f1 52%, #a855f7 100%)",
  },
  {
    id: "sunset",
    label: "Sunset",
    kind: "gradient",
    angle: 135,
    stops: ["#f97316", "#ec4899", "#8b5cf6"],
    css: "linear-gradient(135deg, #f97316 0%, #ec4899 52%, #8b5cf6 100%)",
  },
  {
    id: "emerald-mist",
    label: "Emerald",
    kind: "gradient",
    angle: 135,
    stops: ["#10b981", "#06b6d4", "#3b82f6"],
    css: "linear-gradient(135deg, #10b981 0%, #06b6d4 52%, #3b82f6 100%)",
  },
  {
    id: "peach-glow",
    label: "Peach",
    kind: "gradient",
    angle: 135,
    stops: ["#fde68a", "#fca5a5", "#f472b6"],
    css: "linear-gradient(135deg, #fde68a 0%, #fca5a5 52%, #f472b6 100%)",
  },
  {
    id: "midnight",
    label: "Midnight",
    kind: "gradient",
    angle: 135,
    stops: ["#0f172a", "#1e293b", "#334155"],
    css: "linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #334155 100%)",
  },
  {
    id: "lavender",
    label: "Lavender",
    kind: "gradient",
    angle: 135,
    stops: ["#c4b5fd", "#e9d5ff", "#fbcfe8"],
    css: "linear-gradient(135deg, #c4b5fd 0%, #e9d5ff 50%, #fbcfe8 100%)",
  },
  {
    id: "obsidian-neon",
    label: "Obsidian",
    kind: "gradient",
    angle: 135,
    stops: ["#18181b", "#312e81", "#0f766e"],
    css: "linear-gradient(135deg, #18181b 0%, #312e81 55%, #0f766e 100%)",
  },
  {
    id: "silver",
    label: "Silver",
    kind: "gradient",
    angle: 135,
    stops: ["#f4f4f5", "#e4e4e7", "#d4d4d8"],
    css: "linear-gradient(135deg, #f4f4f5 0%, #e4e4e7 50%, #d4d4d8 100%)",
  },
  {
    id: "solid-white",
    label: "White",
    kind: "solid",
    stops: ["#ffffff"],
    css: "#ffffff",
  },
  {
    id: "solid-zinc",
    label: "Soft Gray",
    kind: "solid",
    stops: ["#f4f4f5"],
    css: "#f4f4f5",
  },
  {
    id: "solid-charcoal",
    label: "Charcoal",
    kind: "solid",
    stops: ["#18181b"],
    css: "#18181b",
  },
  {
    id: "solid-slate",
    label: "Deep Navy",
    kind: "solid",
    stops: ["#0f172a"],
    css: "#0f172a",
  },
];

const ACCEPTED_IMAGE_REGEX = /\.(jpe?g|png|webp|gif|bmp|avif)$/i;

function isSupportedImageFile(file: File): boolean {
  return (
    file.type.startsWith("image/") || ACCEPTED_IMAGE_REGEX.test(file.name)
  );
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode image"));
    img.src = src;
  });
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
) {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function computeRenderSpec(
  imgW: number,
  imgH: number,
  aspectId: AspectPresetId,
  padding: number,
  showWindowFrame: boolean
): RenderSpec {
  const preset =
    ASPECT_PRESETS.find((item) => item.id === aspectId) ?? ASPECT_PRESETS[0];

  if (preset.width === null || preset.height === null) {
    // Auto mode: normalize logical scale so sliders stay visually consistent
    let logicalImgW = Math.min(Math.max(imgW, 560), 1280);
    let logicalImgH = Math.round(logicalImgW * (imgH / imgW));
    if (logicalImgH > 1800) {
      logicalImgH = 1800;
      logicalImgW = Math.max(240, Math.round(logicalImgH * (imgW / imgH)));
    }

    const barH = showWindowFrame ? 36 : 0;
    const logicalWidth = logicalImgW + padding * 2;
    const logicalHeight = logicalImgH + barH + padding * 2;

    return {
      logicalWidth,
      logicalHeight,
      exportWidth: logicalWidth * DPI_SCALE,
      exportHeight: logicalHeight * DPI_SCALE,
      cardX: padding,
      cardY: padding,
      cardW: logicalImgW,
      cardH: logicalImgH + barH,
      barH,
      drawImgW: logicalImgW,
      drawImgH: logicalImgH,
    };
  }

  const logicalWidth = preset.width;
  const logicalHeight = preset.height;
  const effectivePad = Math.min(
    padding,
    Math.floor(Math.min(logicalWidth, logicalHeight) * 0.34)
  );
  const availW = Math.max(80, logicalWidth - effectivePad * 2);
  const availH = Math.max(80, logicalHeight - effectivePad * 2);
  const barH = showWindowFrame ? 34 : 0;
  const availImgH = Math.max(40, availH - barH);

  const scale = Math.min(availW / imgW, availImgH / imgH);
  const drawImgW = Math.max(40, Math.round(imgW * scale));
  const drawImgH = Math.max(40, Math.round(imgH * scale));
  const cardW = drawImgW;
  const cardH = drawImgH + barH;
  const cardX = Math.round((logicalWidth - cardW) / 2);
  const cardY = Math.round((logicalHeight - cardH) / 2);

  return {
    logicalWidth,
    logicalHeight,
    exportWidth: logicalWidth * DPI_SCALE,
    exportHeight: logicalHeight * DPI_SCALE,
    cardX,
    cardY,
    cardW,
    cardH,
    barH,
    drawImgW,
    drawImgH,
  };
}

function drawBeautifiedScreenshot(
  canvas: HTMLCanvasElement,
  source: SourceImage,
  spec: RenderSpec,
  options: {
    background: BackgroundPreset | { kind: "solid"; stops: readonly string[] };
    borderRadius: number;
    shadowIntensity: number;
    showWindowFrame: boolean;
    frameTheme: FrameTheme;
    windowTitle: string;
  }
) {
  canvas.width = spec.exportWidth;
  canvas.height = spec.exportHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.save();
  ctx.scale(DPI_SCALE, DPI_SCALE);

  const { logicalWidth: w, logicalHeight: h } = spec;

  // 1. Background fill
  if (
    options.background.kind === "gradient" &&
    options.background.stops.length > 1
  ) {
    const angleDeg =
      "angle" in options.background && options.background.angle !== undefined
        ? options.background.angle
        : 135;
    const rad = ((angleDeg - 90) * Math.PI) / 180;
    const cx = w / 2;
    const cy = h / 2;
    const halfDiag = Math.hypot(w, h) / 2;
    const x0 = cx - Math.cos(rad) * halfDiag;
    const y0 = cy - Math.sin(rad) * halfDiag;
    const x1 = cx + Math.cos(rad) * halfDiag;
    const y1 = cy + Math.sin(rad) * halfDiag;

    const grad = ctx.createLinearGradient(x0, y0, x1, y1);
    const stops = options.background.stops;
    stops.forEach((color, idx) => {
      grad.addColorStop(idx / Math.max(1, stops.length - 1), color);
    });
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle soft highlight overlay for depth
    const glow = ctx.createRadialGradient(
      w * 0.22,
      h * 0.18,
      0,
      w * 0.22,
      h * 0.18,
      Math.max(w, h) * 0.7
    );
    glow.addColorStop(0, "rgba(255, 255, 255, 0.16)");
    glow.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
  } else {
    ctx.fillStyle = options.background.stops[0] ?? "#18181b";
    ctx.fillRect(0, 0, w, h);
  }

  // 2. Layered drop shadow
  const { cardX, cardY, cardW, cardH, barH, drawImgW, drawImgH } = spec;
  const radius = options.borderRadius;

  if (options.shadowIntensity > 0) {
    const t = options.shadowIntensity / 100;

    // Wide ambient shadow
    ctx.save();
    ctx.shadowColor = `rgba(0, 0, 0, ${(0.18 + t * 0.34).toFixed(3)})`;
    ctx.shadowBlur = Math.round(18 + t * 62);
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = Math.round(8 + t * 26);
    ctx.fillStyle = options.frameTheme === "dark" ? "#18181b" : "#ffffff";
    roundedRectPath(ctx, cardX, cardY, cardW, cardH, radius);
    ctx.fill();
    ctx.restore();

    // Tighter contact shadow
    ctx.save();
    ctx.shadowColor = `rgba(0, 0, 0, ${(0.1 + t * 0.22).toFixed(3)})`;
    ctx.shadowBlur = Math.round(6 + t * 18);
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = Math.round(2 + t * 8);
    ctx.fillStyle = options.frameTheme === "dark" ? "#18181b" : "#ffffff";
    roundedRectPath(ctx, cardX, cardY, cardW, cardH, radius);
    ctx.fill();
    ctx.restore();
  }

  // 3. Clipped window card
  ctx.save();
  roundedRectPath(ctx, cardX, cardY, cardW, cardH, radius);
  ctx.clip();

  // Fill card base behind transparent screenshots
  ctx.fillStyle = options.frameTheme === "dark" ? "#18181b" : "#ffffff";
  ctx.fillRect(cardX, cardY, cardW, cardH);

  // Optional macOS window frame bar
  if (options.showWindowFrame && barH > 0) {
    const isDarkBar = options.frameTheme === "dark";
    ctx.fillStyle = isDarkBar ? "#27272a" : "#f4f4f5";
    ctx.fillRect(cardX, cardY, cardW, barH);

    // Bottom hairline divider
    ctx.fillStyle = isDarkBar ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.08)";
    ctx.fillRect(cardX, cardY + barH - 1, cardW, 1);

    // Traffic light buttons
    const dotY = cardY + barH / 2;
    const dotRadius = 5.5;
    const dotStartX = cardX + 18;
    const dotGap = 19;
    const dots = [
      { fill: "#ff5f56", stroke: "#e0443e" },
      { fill: "#ffbd2e", stroke: "#dea123" },
      { fill: "#27c93f", stroke: "#1aab29" },
    ];

    dots.forEach((dot, idx) => {
      const cx = dotStartX + idx * dotGap;
      ctx.beginPath();
      ctx.arc(cx, dotY, dotRadius, 0, Math.PI * 2);
      ctx.fillStyle = dot.fill;
      ctx.fill();
      ctx.lineWidth = 0.75;
      ctx.strokeStyle = dot.stroke;
      ctx.stroke();
    });

    const trimmedTitle = options.windowTitle.trim();
    if (trimmedTitle) {
      ctx.font =
        '500 12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillStyle = isDarkBar ? "#a1a1aa" : "#71717a";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(trimmedTitle, cardX + cardW / 2, dotY, Math.max(60, cardW - 150));
    }
  }

  // Draw crisp screenshot
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source.img, cardX, cardY + barH, drawImgW, drawImgH);
  ctx.restore();

  // 4. Crisp outer hairline border
  ctx.save();
  roundedRectPath(ctx, cardX + 0.5, cardY + 0.5, cardW - 1, cardH - 1, radius);
  ctx.lineWidth = 1;
  ctx.strokeStyle =
    options.frameTheme === "dark"
      ? "rgba(255, 255, 255, 0.16)"
      : "rgba(0, 0, 0, 0.1)";
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("PNG export failed"));
        return;
      }
      resolve(blob);
    }, "image/png");
  });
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

export default function ScreenshotBeautifierTool() {
  const { stagedFiles, consumeStagedData } = useFileHandoff();
  const initialStagedFile = useMemo(
    () => stagedFiles.find(isSupportedImageFile) ?? null,
    [stagedFiles]
  );

  const [pendingFile, setPendingFile] = useState<File | null>(
    () => initialStagedFile
  );
  const [source, setSource] = useState<SourceImage | null>(null);
  const [loadingImage, setLoadingImage] = useState(false);

  const [bgPresetId, setBgPresetId] = useState<string>("aurora");
  const [customSolidColor, setCustomSolidColor] = useState<string>("#18181b");
  const [padding, setPadding] = useState<number>(64);
  const [borderRadius, setBorderRadius] = useState<number>(16);
  const [shadowIntensity, setShadowIntensity] = useState<number>(60);
  const [showWindowFrame, setShowWindowFrame] = useState<boolean>(true);
  const [frameTheme, setFrameTheme] = useState<FrameTheme>("dark");
  const [windowTitle, setWindowTitle] = useState<string>("");
  const [aspectPreset, setAspectPreset] = useState<AspectPresetId>("auto");

  const [isDragging, setIsDragging] = useState(false);
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "error">(
    "idle"
  );
  const [downloading, setDownloading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ownedUrlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    consumeStagedData();
  }, [consumeStagedData]);

  useEffect(() => {
    const tracked = ownedUrlsRef.current;
    if (source?.url) tracked.add(source.url);
  }, [source]);

  useEffect(() => {
    const tracked = ownedUrlsRef.current;
    return () => {
      for (const url of tracked) {
        URL.revokeObjectURL(url);
      }
      tracked.clear();
    };
  }, []);

  // Decode pendingFile into an HTMLImageElement
  useEffect(() => {
    if (!pendingFile) return;
    let cancelled = false;

    const timer = window.setTimeout(() => {
      setLoadingImage(true);
      const url = URL.createObjectURL(pendingFile);
      ownedUrlsRef.current.add(url);

      void loadHtmlImage(url)
        .then((img) => {
          if (cancelled) {
            URL.revokeObjectURL(url);
            ownedUrlsRef.current.delete(url);
            return;
          }
          setSource((prev) => {
            if (prev) {
              URL.revokeObjectURL(prev.url);
              ownedUrlsRef.current.delete(prev.url);
            }
            return {
              file: pendingFile,
              url,
              img,
              width: img.naturalWidth || img.width,
              height: img.naturalHeight || img.height,
            };
          });
        })
        .catch(() => {
          URL.revokeObjectURL(url);
          ownedUrlsRef.current.delete(url);
        })
        .finally(() => {
          if (!cancelled) setLoadingImage(false);
        });
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [pendingFile]);

  const handleSelectFile = useCallback((file: File | null | undefined) => {
    if (!file || !isSupportedImageFile(file)) return;
    setPendingFile(file);
  }, []);

  // Global Ctrl+V clipboard paste listener
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const items = event.clipboardData?.items;
      if (!items) return;

      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const blob = item.getAsFile();
          if (blob) {
            event.preventDefault();
            const ext = blob.type.split("/")[1] || "png";
            const file = new File([blob], `pasted-screenshot.${ext}`, {
              type: blob.type || "image/png",
            });
            handleSelectFile(file);
            return;
          }
        }
      }
    };

    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [handleSelectFile]);

  const activeBackground = useMemo(() => {
    if (bgPresetId === "custom") {
      return {
        kind: "solid" as const,
        stops: [customSolidColor] as const,
      };
    }
    return (
      BACKGROUND_PRESETS.find((preset) => preset.id === bgPresetId) ??
      BACKGROUND_PRESETS[0]
    );
  }, [bgPresetId, customSolidColor]);

  const renderSpec = useMemo(() => {
    if (!source) return null;
    return computeRenderSpec(
      source.width,
      source.height,
      aspectPreset,
      padding,
      showWindowFrame
    );
  }, [source, aspectPreset, padding, showWindowFrame]);

  // Live crisp 2x HTML5 Canvas render
  useEffect(() => {
    if (!source || !renderSpec || !canvasRef.current) return;
    drawBeautifiedScreenshot(canvasRef.current, source, renderSpec, {
      background: activeBackground,
      borderRadius,
      shadowIntensity,
      showWindowFrame,
      frameTheme,
      windowTitle,
    });
  }, [
    source,
    renderSpec,
    activeBackground,
    borderRadius,
    shadowIntensity,
    showWindowFrame,
    frameTheme,
    windowTitle,
  ]);

  const handleResetStyle = () => {
    setBgPresetId("aurora");
    setPadding(64);
    setBorderRadius(16);
    setShadowIntensity(60);
    setShowWindowFrame(true);
    setFrameTheme("dark");
    setWindowTitle("");
    setAspectPreset("auto");
  };

  const handleClear = () => {
    if (source) {
      URL.revokeObjectURL(source.url);
      ownedUrlsRef.current.delete(source.url);
    }
    setPendingFile(null);
    setSource(null);
    setCopyStatus("idle");
  };

  const handleDownloadPng = async () => {
    if (!canvasRef.current || !renderSpec) return;
    setDownloading(true);
    try {
      const blob = await canvasToPngBlob(canvasRef.current);
      const baseName = source?.file.name
        ? source.file.name.replace(/\.[^.]+$/, "")
        : "screenshot";
      triggerBlobDownload(
        blob,
        `${baseName}-beautified-${renderSpec.exportWidth}x${renderSpec.exportHeight}.png`
      );
    } finally {
      setDownloading(false);
    }
  };

  const handleCopyImage = async () => {
    if (!canvasRef.current) return;
    try {
      if (
        typeof navigator === "undefined" ||
        !navigator.clipboard?.write ||
        typeof ClipboardItem === "undefined"
      ) {
        setCopyStatus("error");
        window.setTimeout(() => setCopyStatus("idle"), 2600);
        return;
      }
      const blob = await canvasToPngBlob(canvasRef.current);
      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": blob }),
      ]);
      setCopyStatus("copied");
      window.setTimeout(() => setCopyStatus("idle"), 2200);
    } catch {
      setCopyStatus("error");
      window.setTimeout(() => setCopyStatus("idle"), 2600);
    }
  };

  return (
    <div className="space-y-6">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif"
        className="hidden"
        onChange={(event) => {
          handleSelectFile(event.target.files?.[0]);
          event.target.value = "";
        }}
      />

      {!source ? (
        <div
          onDragOver={(event) => {
            event.preventDefault();
            if (!isDragging) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setIsDragging(false);
            handleSelectFile(event.dataTransfer.files?.[0]);
          }}
          className={cn(
            "flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-16 text-center transition-colors",
            isDragging
              ? "border-emerald-500 bg-emerald-50/60 dark:border-emerald-400 dark:bg-emerald-950/25"
              : "border-zinc-300 bg-zinc-50/50 hover:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-950/40 dark:hover:border-zinc-700"
          )}
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-zinc-200 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
            {loadingImage ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Sparkles className="h-5 w-5" />
            )}
          </div>
          <h2 className="mt-4 text-base font-semibold text-zinc-950 dark:text-zinc-50">
            Drop or paste a screenshot to beautify
          </h2>
          <p className="mt-1 max-w-md text-xs text-zinc-500 dark:text-zinc-400">
            Frame project demos, GitHub README previews, and LinkedIn posts with
            curated gradients, macOS window chrome, and crisp 2× Retina PNG
            export.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-xl bg-zinc-950 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              <Upload className="h-4 w-4" />
              Choose Screenshot
            </button>
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-xs font-medium text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
              <ClipboardPaste className="h-3.5 w-3.5" />
              Press{" "}
              <kbd className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200">
                Ctrl+V
              </kbd>{" "}
              anywhere
            </span>
          </div>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Live Preview Stage */}
          <div className="space-y-4 lg:col-span-8">
            <div
              onDragOver={(event) => {
                event.preventDefault();
                if (!isDragging) setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setIsDragging(false);
                handleSelectFile(event.dataTransfer.files?.[0]);
              }}
              className={cn(
                "rounded-2xl border bg-zinc-100/80 p-4 transition-colors dark:bg-zinc-950/70",
                isDragging
                  ? "border-emerald-500 ring-2 ring-emerald-500/30"
                  : "border-zinc-200 dark:border-zinc-800"
              )}
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                    Live 2× Preview
                  </span>
                  {renderSpec ? (
                    <span className="rounded-md bg-zinc-200/80 px-2 py-0.5 font-mono text-[11px] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                      {renderSpec.exportWidth} × {renderSpec.exportHeight} px
                    </span>
                  ) : null}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-600 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    Replace
                  </button>
                  <button
                    type="button"
                    onClick={handleClear}
                    aria-label="Remove screenshot"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-500 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex min-h-[320px] items-center justify-center overflow-hidden rounded-xl border border-zinc-200/80 bg-[repeating-conic-gradient(#e4e4e7_0%_25%,#fafafa_0%_50%)] bg-[length:16px_16px] p-3 dark:border-zinc-800 dark:bg-[repeating-conic-gradient(#18181b_0%_25%,#09090b_0%_50%)]">
                <canvas
                  ref={canvasRef}
                  className="max-h-[520px] max-w-full rounded-lg object-contain shadow-sm"
                />
              </div>
            </div>

            {/* Export Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50/80 p-3.5 dark:border-zinc-800 dark:bg-zinc-950/60">
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                Source:{" "}
                <span className="font-mono text-zinc-700 dark:text-zinc-300">
                  {source.width}×{source.height}
                </span>{" "}
                · Tip: press{" "}
                <kbd className="rounded bg-zinc-200/80 px-1 py-0.5 font-mono text-[10px] text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                  Ctrl+V
                </kbd>{" "}
                to swap screenshots
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyImage()}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors",
                    copyStatus === "copied"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/70 dark:bg-emerald-950/70 dark:text-emerald-300"
                      : copyStatus === "error"
                        ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/70 dark:text-amber-300"
                        : "border-zinc-200 bg-white text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
                  )}
                >
                  {copyStatus === "copied" ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      Copied to Clipboard
                    </>
                  ) : copyStatus === "error" ? (
                    "Clipboard Blocked — Use Download"
                  ) : (
                    <>
                      <ClipboardCopy className="h-3.5 w-3.5" />
                      Copy Image
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={downloading}
                  onClick={() => void handleDownloadPng()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
                >
                  {downloading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  Download 2× PNG
                </button>
              </div>
            </div>
          </div>

          {/* Controls Sidebar */}
          <div className="space-y-4 lg:col-span-4">
            <div className="space-y-5 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/40">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                  Style Controls
                </span>
                <button
                  type="button"
                  onClick={handleResetStyle}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-600 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </button>
              </div>

              {/* Aspect Ratio Presets */}
              <div className="space-y-2">
                <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Aspect Ratio
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {ASPECT_PRESETS.map((preset) => {
                    const active = aspectPreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setAspectPreset(preset.id)}
                        className={cn(
                          "rounded-lg border px-2 py-1.5 text-left transition-colors",
                          preset.id === "linkedin" && "col-span-2",
                          active
                            ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                            : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:border-zinc-700"
                        )}
                      >
                        <div className="text-[11px] font-semibold">
                          {preset.label}
                        </div>
                        <div
                          className={cn(
                            "font-mono text-[10px]",
                            active
                              ? "text-zinc-300 dark:text-zinc-600"
                              : "text-zinc-400 dark:text-zinc-500"
                          )}
                        >
                          {preset.sublabel}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Background Swatches */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Background
                  </span>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200">
                    <span>Custom</span>
                    <input
                      type="color"
                      value={customSolidColor}
                      onChange={(event) => {
                        setCustomSolidColor(event.target.value);
                        setBgPresetId("custom");
                      }}
                      aria-label="Pick custom solid background color"
                      className="h-5 w-5 cursor-pointer rounded border border-zinc-300 bg-transparent p-0 dark:border-zinc-700"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-6 gap-2">
                  {BACKGROUND_PRESETS.map((preset) => {
                    const active = bgPresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        title={preset.label}
                        aria-label={`Background ${preset.label}`}
                        aria-pressed={active}
                        onClick={() => setBgPresetId(preset.id)}
                        style={{ background: preset.css }}
                        className={cn(
                          "h-8 w-full rounded-lg border transition-transform hover:scale-105",
                          active
                            ? "border-zinc-950 ring-2 ring-zinc-950 ring-offset-2 dark:border-zinc-100 dark:ring-zinc-100 dark:ring-offset-zinc-900"
                            : "border-zinc-300/80 dark:border-zinc-700"
                        )}
                      />
                    );
                  })}
                </div>
              </div>

              {/* Sliders */}
              <div className="space-y-3.5">
                <div>
                  <div className="flex justify-between text-xs">
                    <label
                      htmlFor="beautify-padding"
                      className="font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      Padding
                    </label>
                    <span className="font-mono text-zinc-500 dark:text-zinc-400">
                      {padding} px
                    </span>
                  </div>
                  <input
                    id="beautify-padding"
                    type="range"
                    min={0}
                    max={160}
                    step={4}
                    value={padding}
                    onChange={(event) => setPadding(Number(event.target.value))}
                    className="mt-1.5 w-full accent-zinc-950 dark:accent-zinc-100"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs">
                    <label
                      htmlFor="beautify-radius"
                      className="font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      Border Radius
                    </label>
                    <span className="font-mono text-zinc-500 dark:text-zinc-400">
                      {borderRadius} px
                    </span>
                  </div>
                  <input
                    id="beautify-radius"
                    type="range"
                    min={0}
                    max={36}
                    step={2}
                    value={borderRadius}
                    onChange={(event) =>
                      setBorderRadius(Number(event.target.value))
                    }
                    className="mt-1.5 w-full accent-zinc-950 dark:accent-zinc-100"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs">
                    <label
                      htmlFor="beautify-shadow"
                      className="font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      Drop Shadow
                    </label>
                    <span className="font-mono text-zinc-500 dark:text-zinc-400">
                      {shadowIntensity}%
                    </span>
                  </div>
                  <input
                    id="beautify-shadow"
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={shadowIntensity}
                    onChange={(event) =>
                      setShadowIntensity(Number(event.target.value))
                    }
                    className="mt-1.5 w-full accent-zinc-950 dark:accent-zinc-100"
                  />
                </div>
              </div>

              {/* macOS Window Frame Controls */}
              <div className="space-y-3 border-t border-zinc-200 pt-4 dark:border-zinc-800">
                <label className="flex cursor-pointer items-center justify-between gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Frame className="h-3.5 w-3.5 text-zinc-500" />
                    macOS Window Frame
                  </span>
                  <input
                    type="checkbox"
                    checked={showWindowFrame}
                    onChange={(event) =>
                      setShowWindowFrame(event.target.checked)
                    }
                    className="h-4 w-4 rounded border-zinc-300 accent-zinc-950 dark:accent-zinc-100"
                  />
                </label>

                {showWindowFrame ? (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-1.5">
                      {(["dark", "light"] as const).map((theme) => (
                        <button
                          key={theme}
                          type="button"
                          onClick={() => setFrameTheme(theme)}
                          className={cn(
                            "rounded-lg border px-2.5 py-1.5 text-xs font-medium capitalize transition-colors",
                            frameTheme === theme
                              ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                              : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
                          )}
                        >
                          {theme} Bar
                        </button>
                      ))}
                    </div>

                    <div>
                      <label
                        htmlFor="beautify-window-title"
                        className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
                      >
                        Window Title (optional)
                      </label>
                      <input
                        id="beautify-window-title"
                        type="text"
                        placeholder="e.g. campuskit.app"
                        value={windowTitle}
                        onChange={(event) => setWindowTitle(event.target.value)}
                        className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-600"
                      />
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
