"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  IdCard,
  Loader2,
  PenTool,
  RotateCcw,
  Trash2,
  Upload,
} from "lucide-react";
import { useFileHandoff } from "@/context/FileHandoffContext";
import { cn } from "@/lib/utils";

type ActiveTab = "photo" | "signature";
type PhotoPresetId =
  | "gate-nptel-photo"
  | "gate-nptel-signature"
  | "passport"
  | "college-erp"
  | "custom";
type SignatureTargetId =
  | "gate-nptel"
  | "10-20"
  | "20-50"
  | "transparent-png";

interface PhotoPreset {
  id: PhotoPresetId;
  label: string;
  sublabel: string;
  width: number;
  height: number;
  minKB: number;
  maxKB: number;
}

interface CompressionOutput {
  blob: Blob;
  previewUrl: string;
  sizeBytes: number;
  quality: number | null;
  status: "matched" | "below-min" | "above-max" | "png";
  width: number;
  height: number;
}

const PHOTO_PRESETS: readonly PhotoPreset[] = [
  {
    id: "gate-nptel-photo",
    label: "GATE / NPTEL Photo",
    sublabel: "200×230 px · ≤ 200 KB · JPG",
    width: 200,
    height: 230,
    minKB: 5,
    maxKB: 200,
  },
  {
    id: "gate-nptel-signature",
    label: "GATE / NPTEL Signature",
    sublabel: "560×160 px · ≤ 80 KB · JPG",
    width: 560,
    height: 160,
    minKB: 4,
    maxKB: 80,
  },
  {
    id: "passport",
    label: "Passport 35×45 mm",
    sublabel: "413×531 px · ≤ 100 KB · JPG",
    width: 413,
    height: 531,
    minKB: 10,
    maxKB: 100,
  },
  {
    id: "college-erp",
    label: "College ERP Avatar",
    sublabel: "300×300 px · ≤ 50 KB · JPG",
    width: 300,
    height: 300,
    minKB: 5,
    maxKB: 50,
  },
  {
    id: "custom",
    label: "Custom",
    sublabel: "Set W×H & KB range",
    width: 480,
    height: 640,
    minKB: 20,
    maxKB: 50,
  },
];

const SIGNATURE_TARGETS: ReadonlyArray<{
  id: SignatureTargetId;
  label: string;
  sublabel: string;
  minKB: number;
  maxKB: number;
  transparent: boolean;
  fixedWidth?: number;
  fixedHeight?: number;
}> = [
  {
    id: "gate-nptel",
    label: "GATE / NPTEL",
    sublabel: "560×160 · ≤ 80 KB JPG",
    minKB: 4,
    maxKB: 80,
    transparent: false,
    fixedWidth: 560,
    fixedHeight: 160,
  },
  {
    id: "10-20",
    label: "10–20 KB",
    sublabel: "Exam Portal JPEG",
    minKB: 10,
    maxKB: 20,
    transparent: false,
  },
  {
    id: "20-50",
    label: "20–50 KB",
    sublabel: "University JPEG",
    minKB: 20,
    maxKB: 50,
    transparent: false,
  },
  {
    id: "transparent-png",
    label: "Transparent PNG",
    sublabel: "No background",
    minKB: 0,
    maxKB: 0,
    transparent: true,
  },
];

const ACCEPTED_IMAGE_REGEX = /\.(jpe?g|png|webp)$/i;

function isSupportedImageFile(file: File): boolean {
  return (
    file.type === "image/jpeg" ||
    file.type === "image/png" ||
    file.type === "image/webp" ||
    ACCEPTED_IMAGE_REGEX.test(file.name)
  );
}

function formatKB(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load image"));
    img.src = src;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: "image/jpeg" | "image/png",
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
      mimeType,
      quality
    );
  });
}

async function compressCanvasToJpegWindow(
  canvas: HTMLCanvasElement,
  minKB: number,
  maxKB: number
): Promise<Omit<CompressionOutput, "previewUrl">> {
  const minBytes = Math.max(1024, Math.round(minKB * 1024));
  const maxBytes = Math.max(minBytes, Math.round(maxKB * 1024));

  const highBlob = await canvasToBlob(canvas, "image/jpeg", 0.98);
  if (highBlob.size <= maxBytes) {
    if (highBlob.size >= minBytes) {
      return {
        blob: highBlob,
        sizeBytes: highBlob.size,
        quality: 0.98,
        status: "matched",
        width: canvas.width,
        height: canvas.height,
      };
    }
    const maxBlob = await canvasToBlob(canvas, "image/jpeg", 1.0);
    return {
      blob: maxBlob,
      sizeBytes: maxBlob.size,
      quality: 1.0,
      status: maxBlob.size >= minBytes && maxBlob.size <= maxBytes ? "matched" : "below-min",
      width: canvas.width,
      height: canvas.height,
    };
  }

  const lowBlob = await canvasToBlob(canvas, "image/jpeg", 0.05);
  if (lowBlob.size > maxBytes) {
    return {
      blob: lowBlob,
      sizeBytes: lowBlob.size,
      quality: 0.05,
      status: "above-max",
      width: canvas.width,
      height: canvas.height,
    };
  }

  let lo = 0.05;
  let hi = 0.98;
  let bestBlob = lowBlob;
  let bestQuality = 0.05;
  let bestInsideRange = lowBlob.size >= minBytes && lowBlob.size <= maxBytes;

  for (let i = 0; i < 11; i++) {
    const mid = (lo + hi) / 2;
    const candidate = await canvasToBlob(canvas, "image/jpeg", mid);

    if (candidate.size > maxBytes) {
      hi = mid;
    } else {
      lo = mid;
      const inRange = candidate.size >= minBytes;
      if (inRange || !bestInsideRange) {
        bestBlob = candidate;
        bestQuality = mid;
        bestInsideRange = inRange;
      }
    }
  }

  const status: CompressionOutput["status"] =
    bestBlob.size >= minBytes && bestBlob.size <= maxBytes
      ? "matched"
      : bestBlob.size < minBytes
        ? "below-min"
        : "above-max";

  return {
    blob: bestBlob,
    sizeBytes: bestBlob.size,
    quality: bestQuality,
    status,
    width: canvas.width,
    height: canvas.height,
  };
}

function drawFramedPhoto(
  img: HTMLImageElement,
  targetWidth: number,
  targetHeight: number,
  zoom: number,
  offsetXPercent: number,
  offsetYPercent: number
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, targetWidth, targetHeight);

  const imgW = img.naturalWidth || img.width;
  const imgH = img.naturalHeight || img.height;

  const baseScale = Math.max(targetWidth / imgW, targetHeight / imgH);
  const drawW = imgW * baseScale * zoom;
  const drawH = imgH * baseScale * zoom;

  const extraX = Math.max(0, (drawW - targetWidth) / 2);
  const extraY = Math.max(0, (drawH - targetHeight) / 2);

  const dx =
    (targetWidth - drawW) / 2 + (offsetXPercent / 100) * Math.max(extraX, targetWidth * 0.25);
  const dy =
    (targetHeight - drawH) / 2 + (offsetYPercent / 100) * Math.max(extraY, targetHeight * 0.25);

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, dx, dy, drawW, drawH);

  return canvas;
}

function renderCleanedSignatureCanvas(
  img: HTMLImageElement,
  threshold: number,
  inkDarkness: number,
  transparentBg: boolean,
  autoTrim: boolean,
  maxWidth: number
): HTMLCanvasElement {
  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;
  const scale = Math.min(1, maxWidth / Math.max(naturalW, naturalH));
  const w = Math.max(1, Math.round(naturalW * scale));
  const h = Math.max(1, Math.round(naturalH * scale));

  const workCanvas = document.createElement("canvas");
  workCanvas.width = w;
  workCanvas.height = h;
  const ctx = workCanvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return workCanvas;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;

  const feather = 22;
  const lowCut = Math.max(10, threshold - feather);
  const darknessFactor = 1 - (inkDarkness / 100) * 0.88;

  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;

      if (lum >= threshold) {
        if (transparentBg) {
          data[idx] = 255;
          data[idx + 1] = 255;
          data[idx + 2] = 255;
          data[idx + 3] = 0;
        } else {
          data[idx] = 255;
          data[idx + 1] = 255;
          data[idx + 2] = 255;
          data[idx + 3] = 255;
        }
      } else {
        const inkStrength =
          lum <= lowCut
            ? 1
            : Math.max(0, Math.min(1, (threshold - lum) / (threshold - lowCut)));

        if (inkStrength > 0.12) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }

        const darkenedR = Math.round(r * darknessFactor);
        const darkenedG = Math.round(g * darknessFactor);
        const darkenedB = Math.round(b * darknessFactor);

        if (transparentBg) {
          data[idx] = darkenedR;
          data[idx + 1] = darkenedG;
          data[idx + 2] = darkenedB;
          data[idx + 3] = Math.round(inkStrength * 255);
        } else {
          data[idx] = Math.round(255 * (1 - inkStrength) + darkenedR * inkStrength);
          data[idx + 1] = Math.round(255 * (1 - inkStrength) + darkenedG * inkStrength);
          data[idx + 2] = Math.round(255 * (1 - inkStrength) + darkenedB * inkStrength);
          data[idx + 3] = 255;
        }
      }
    }
  }

  ctx.putImageData(imageData, 0, 0);

  if (!autoTrim || maxX < minX || maxY < minY) {
    return workCanvas;
  }

  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;
  const padX = Math.max(12, Math.round(cropW * 0.08));
  const padY = Math.max(10, Math.round(cropH * 0.14));

  const trimmedCanvas = document.createElement("canvas");
  trimmedCanvas.width = cropW + padX * 2;
  trimmedCanvas.height = cropH + padY * 2;
  const trimCtx = trimmedCanvas.getContext("2d");
  if (!trimCtx) return workCanvas;

  if (!transparentBg) {
    trimCtx.fillStyle = "#ffffff";
    trimCtx.fillRect(0, 0, trimmedCanvas.width, trimmedCanvas.height);
  }
  trimCtx.drawImage(
    workCanvas,
    minX,
    minY,
    cropW,
    cropH,
    padX,
    padY,
    cropW,
    cropH
  );

  return trimmedCanvas;
}

function fitCanvasIntoBox(
  source: HTMLCanvasElement,
  targetWidth: number,
  targetHeight: number
): HTMLCanvasElement {
  const out = document.createElement("canvas");
  out.width = targetWidth;
  out.height = targetHeight;
  const ctx = out.getContext("2d");
  if (!ctx) return out;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, targetWidth, targetHeight);

  const padX = Math.round(targetWidth * 0.04);
  const padY = Math.round(targetHeight * 0.08);
  const availW = Math.max(1, targetWidth - padX * 2);
  const availH = Math.max(1, targetHeight - padY * 2);
  const scale = Math.min(availW / source.width, availH / source.height);
  const drawW = Math.max(1, Math.round(source.width * scale));
  const drawH = Math.max(1, Math.round(source.height * scale));
  const dx = Math.round((targetWidth - drawW) / 2);
  const dy = Math.round((targetHeight - drawH) / 2);

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, dx, dy, drawW, drawH);
  return out;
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

export default function PortalUploadFixerTool() {
  const { stagedFiles, consumeStagedData } = useFileHandoff();
  const initialImageFile = useMemo(
    () => stagedFiles.find(isSupportedImageFile) ?? null,
    [stagedFiles]
  );

  const [activeTab, setActiveTab] = useState<ActiveTab>("photo");

  // --- Tab 1: Passport Photo state ---
  const [photoSource, setPhotoSource] = useState<{
    file: File;
    url: string;
  } | null>(() =>
    initialImageFile
      ? { file: initialImageFile, url: URL.createObjectURL(initialImageFile) }
      : null
  );
  const [photoPresetId, setPhotoPresetId] =
    useState<PhotoPresetId>("gate-nptel-photo");
  const [customWidth, setCustomWidth] = useState(200);
  const [customHeight, setCustomHeight] = useState(230);
  const [customMinKB, setCustomMinKB] = useState(5);
  const [customMaxKB, setCustomMaxKB] = useState(200);
  const [zoom, setZoom] = useState(1);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [photoOutput, setPhotoOutput] = useState<CompressionOutput | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoDragging, setPhotoDragging] = useState(false);

  // --- Tab 2: Signature Cleaner state ---
  const [sigSource, setSigSource] = useState<{
    file: File;
    url: string;
  } | null>(null);
  const [bgThreshold, setBgThreshold] = useState(185);
  const [inkDarkness, setInkDarkness] = useState(60);
  const [autoTrim, setAutoTrim] = useState(true);
  const [sigTarget, setSigTarget] = useState<SignatureTargetId>("gate-nptel");
  const [sigOutput, setSigOutput] = useState<CompressionOutput | null>(null);
  const [sigBusy, setSigBusy] = useState(false);
  const [sigDragging, setSigDragging] = useState(false);

  const photoInputRef = useRef<HTMLInputElement>(null);
  const sigInputRef = useRef<HTMLInputElement>(null);
  const photoPreviewCanvasRef = useRef<HTMLCanvasElement>(null);
  const ownedUrlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    consumeStagedData();
  }, [consumeStagedData]);

  useEffect(() => {
    const tracked = ownedUrlsRef.current;
    if (photoSource?.url) tracked.add(photoSource.url);
    if (sigSource?.url) tracked.add(sigSource.url);
    if (photoOutput?.previewUrl) tracked.add(photoOutput.previewUrl);
    if (sigOutput?.previewUrl) tracked.add(sigOutput.previewUrl);
  }, [photoSource, sigSource, photoOutput, sigOutput]);

  useEffect(() => {
    const tracked = ownedUrlsRef.current;
    return () => {
      for (const url of tracked) {
        URL.revokeObjectURL(url);
      }
      tracked.clear();
    };
  }, []);

  const activePhotoSpec = useMemo(() => {
    if (photoPresetId === "custom") {
      const width = Math.max(60, Math.min(2400, Math.round(customWidth || 480)));
      const height = Math.max(60, Math.min(2400, Math.round(customHeight || 640)));
      const minKB = Math.max(1, Math.min(4000, customMinKB || 20));
      const maxKB = Math.max(minKB, Math.min(5000, customMaxKB || 50));
      return { width, height, minKB, maxKB };
    }
    const found =
      PHOTO_PRESETS.find((preset) => preset.id === photoPresetId) ??
      PHOTO_PRESETS[0];
    return {
      width: found.width,
      height: found.height,
      minKB: found.minKB,
      maxKB: found.maxKB,
    };
  }, [photoPresetId, customWidth, customHeight, customMinKB, customMaxKB]);

  const handleSelectPhotoFile = useCallback((file: File | undefined) => {
    if (!file || !isSupportedImageFile(file)) return;
    setPhotoSource((prev) => {
      if (prev) {
        URL.revokeObjectURL(prev.url);
        ownedUrlsRef.current.delete(prev.url);
      }
      return { file, url: URL.createObjectURL(file) };
    });
    setZoom(1);
    setOffsetX(0);
    setOffsetY(0);
  }, []);

  const handleClearPhoto = () => {
    if (photoSource) {
      URL.revokeObjectURL(photoSource.url);
      ownedUrlsRef.current.delete(photoSource.url);
    }
    if (photoOutput) {
      URL.revokeObjectURL(photoOutput.previewUrl);
      ownedUrlsRef.current.delete(photoOutput.previewUrl);
    }
    setPhotoSource(null);
    setPhotoOutput(null);
  };

  const handleSelectSigFile = useCallback((file: File | undefined) => {
    if (!file || !isSupportedImageFile(file)) return;
    setSigSource((prev) => {
      if (prev) {
        URL.revokeObjectURL(prev.url);
        ownedUrlsRef.current.delete(prev.url);
      }
      return { file, url: URL.createObjectURL(file) };
    });
  }, []);

  const handleClearSig = () => {
    if (sigSource) {
      URL.revokeObjectURL(sigSource.url);
      ownedUrlsRef.current.delete(sigSource.url);
    }
    if (sigOutput) {
      URL.revokeObjectURL(sigOutput.previewUrl);
      ownedUrlsRef.current.delete(sigOutput.previewUrl);
    }
    setSigSource(null);
    setSigOutput(null);
  };

  // Live framed photo preview + debounced binary-search JPEG compression
  useEffect(() => {
    if (!photoSource) return;
    let cancelled = false;

    const timer = window.setTimeout(() => {
      setPhotoBusy(true);
      void loadHtmlImage(photoSource.url)
        .then(async (img) => {
          if (cancelled) return;
          const framedCanvas = drawFramedPhoto(
            img,
            activePhotoSpec.width,
            activePhotoSpec.height,
            zoom,
            offsetX,
            offsetY
          );

          const previewEl = photoPreviewCanvasRef.current;
          if (previewEl) {
            previewEl.width = framedCanvas.width;
            previewEl.height = framedCanvas.height;
            const ctx = previewEl.getContext("2d");
            if (ctx) {
              ctx.clearRect(0, 0, previewEl.width, previewEl.height);
              ctx.drawImage(framedCanvas, 0, 0);
            }
          }

          const compressed = await compressCanvasToJpegWindow(
            framedCanvas,
            activePhotoSpec.minKB,
            activePhotoSpec.maxKB
          );
          if (cancelled) return;

          const previewUrl = URL.createObjectURL(compressed.blob);
          setPhotoOutput((prev) => {
            if (prev) {
              URL.revokeObjectURL(prev.previewUrl);
              ownedUrlsRef.current.delete(prev.previewUrl);
            }
            return { ...compressed, previewUrl };
          });
        })
        .catch(() => {
          // Ignore image decode errors
        })
        .finally(() => {
          if (!cancelled) setPhotoBusy(false);
        });
    }, 80);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [photoSource, activePhotoSpec, zoom, offsetX, offsetY]);

  // Live signature cleaning + target compression
  useEffect(() => {
    if (!sigSource) return;
    let cancelled = false;

    const targetSpec =
      SIGNATURE_TARGETS.find((item) => item.id === sigTarget) ??
      SIGNATURE_TARGETS[0];

    const timer = window.setTimeout(() => {
      setSigBusy(true);
      void loadHtmlImage(sigSource.url)
        .then(async (img) => {
          if (cancelled) return;

          if (targetSpec.transparent) {
            const cleanCanvas = renderCleanedSignatureCanvas(
              img,
              bgThreshold,
              inkDarkness,
              true,
              autoTrim,
              900
            );
            const blob = await canvasToBlob(cleanCanvas, "image/png");
            if (cancelled) return;
            const previewUrl = URL.createObjectURL(blob);
            setSigOutput((prev) => {
              if (prev) {
                URL.revokeObjectURL(prev.previewUrl);
                ownedUrlsRef.current.delete(prev.previewUrl);
              }
              return {
                blob,
                previewUrl,
                sizeBytes: blob.size,
                quality: null,
                status: "png",
                width: cleanCanvas.width,
                height: cleanCanvas.height,
              };
            });
            return;
          }

          if (targetSpec.fixedWidth && targetSpec.fixedHeight) {
            const cleanCanvas = renderCleanedSignatureCanvas(
              img,
              bgThreshold,
              inkDarkness,
              false,
              autoTrim,
              Math.max(targetSpec.fixedWidth, targetSpec.fixedHeight) * 2
            );
            const fittedCanvas = fitCanvasIntoBox(
              cleanCanvas,
              targetSpec.fixedWidth,
              targetSpec.fixedHeight
            );
            const attempt = await compressCanvasToJpegWindow(
              fittedCanvas,
              targetSpec.minKB,
              targetSpec.maxKB
            );
            if (cancelled) return;
            const previewUrl = URL.createObjectURL(attempt.blob);
            setSigOutput((prev) => {
              if (prev) {
                URL.revokeObjectURL(prev.previewUrl);
                ownedUrlsRef.current.delete(prev.previewUrl);
              }
              return { ...attempt, previewUrl };
            });
            return;
          }

          const maxWidths = [700, 520, 400, 320];
          let chosen: Omit<CompressionOutput, "previewUrl"> | null = null;
          for (const maxW of maxWidths) {
            const cleanCanvas = renderCleanedSignatureCanvas(
              img,
              bgThreshold,
              inkDarkness,
              false,
              autoTrim,
              maxW
            );
            const attempt = await compressCanvasToJpegWindow(
              cleanCanvas,
              targetSpec.minKB,
              targetSpec.maxKB
            );
            chosen = attempt;
            if (attempt.status === "matched" || attempt.status === "below-min") {
              break;
            }
          }

          if (cancelled || !chosen) return;
          const previewUrl = URL.createObjectURL(chosen.blob);
          setSigOutput((prev) => {
            if (prev) {
              URL.revokeObjectURL(prev.previewUrl);
              ownedUrlsRef.current.delete(prev.previewUrl);
            }
            return { ...chosen, previewUrl };
          });
        })
        .catch(() => {
          // Ignore image decode errors
        })
        .finally(() => {
          if (!cancelled) setSigBusy(false);
        });
    }, 90);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [sigSource, bgThreshold, inkDarkness, autoTrim, sigTarget]);

  const handleSelectPhotoPreset = (preset: PhotoPreset) => {
    setPhotoPresetId(preset.id);
    if (preset.id !== "custom") {
      setCustomWidth(preset.width);
      setCustomHeight(preset.height);
      setCustomMinKB(preset.minKB);
      setCustomMaxKB(preset.maxKB);
    }
  };

  return (
    <div className="space-y-6">
      <div
        role="tablist"
        aria-label="Portal Upload Fixer modes"
        className="inline-flex rounded-xl border border-zinc-200 bg-zinc-100/80 p-1 dark:border-zinc-800 dark:bg-zinc-900"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "photo"}
          onClick={() => setActiveTab("photo")}
          className={cn(
            "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-all sm:text-sm",
            activeTab === "photo"
              ? "bg-white text-zinc-950 shadow-2xs dark:bg-zinc-800 dark:text-zinc-50"
              : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
          )}
        >
          <IdCard className="h-4 w-4" />
          Passport Photo Fixer
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "signature"}
          onClick={() => setActiveTab("signature")}
          className={cn(
            "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-all sm:text-sm",
            activeTab === "signature"
              ? "bg-white text-zinc-950 shadow-2xs dark:bg-zinc-800 dark:text-zinc-50"
              : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
          )}
        >
          <PenTool className="h-4 w-4" />
          Signature Cleaner
        </button>
      </div>

      {activeTab === "photo" ? (
        <div className="space-y-6">
          <input
            ref={photoInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(event) => {
              handleSelectPhotoFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />

          <div className="space-y-2.5">
            <span className="block text-xs font-semibold tracking-wider text-zinc-400 uppercase dark:text-zinc-500">
              Portal Presets
            </span>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
              {PHOTO_PRESETS.map((preset) => {
                const active = photoPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPhotoPreset(preset)}
                    className={cn(
                      "rounded-xl border p-3 text-left transition-all",
                      active
                        ? "border-zinc-950 bg-zinc-950 text-white shadow-2xs dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                        : "border-zinc-200 bg-white text-zinc-800 hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-200 dark:hover:border-zinc-700"
                    )}
                  >
                    <div className="text-xs font-semibold">{preset.label}</div>
                    <div
                      className={cn(
                        "mt-0.5 font-mono text-[11px]",
                        active
                          ? "text-zinc-300 dark:text-zinc-600"
                          : "text-zinc-500 dark:text-zinc-400"
                      )}
                    >
                      {preset.sublabel}
                    </div>
                  </button>
                );
              })}
            </div>

            {photoPresetId === "custom" ? (
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5 sm:grid-cols-4 dark:border-zinc-800 dark:bg-zinc-900/50">
                <div>
                  <label
                    htmlFor="custom-photo-w"
                    className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
                  >
                    Width (px)
                  </label>
                  <input
                    id="custom-photo-w"
                    type="number"
                    min={60}
                    max={2400}
                    value={customWidth}
                    onChange={(event) =>
                      setCustomWidth(Number(event.target.value))
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 font-mono text-xs text-zinc-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="custom-photo-h"
                    className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
                  >
                    Height (px)
                  </label>
                  <input
                    id="custom-photo-h"
                    type="number"
                    min={60}
                    max={2400}
                    value={customHeight}
                    onChange={(event) =>
                      setCustomHeight(Number(event.target.value))
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 font-mono text-xs text-zinc-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="custom-photo-min"
                    className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
                  >
                    Min KB
                  </label>
                  <input
                    id="custom-photo-min"
                    type="number"
                    min={1}
                    max={4000}
                    value={customMinKB}
                    onChange={(event) =>
                      setCustomMinKB(Number(event.target.value))
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 font-mono text-xs text-zinc-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="custom-photo-max"
                    className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
                  >
                    Max KB
                  </label>
                  <input
                    id="custom-photo-max"
                    type="number"
                    min={1}
                    max={5000}
                    value={customMaxKB}
                    onChange={(event) =>
                      setCustomMaxKB(Number(event.target.value))
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 font-mono text-xs text-zinc-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                </div>
              </div>
            ) : null}
          </div>

          {!photoSource ? (
            <div
              onDragOver={(event) => {
                event.preventDefault();
                if (!photoDragging) setPhotoDragging(true);
              }}
              onDragLeave={() => setPhotoDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setPhotoDragging(false);
                handleSelectPhotoFile(event.dataTransfer.files?.[0]);
              }}
              className={cn(
                "flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-colors",
                photoDragging
                  ? "border-emerald-500 bg-emerald-50/60 dark:border-emerald-400 dark:bg-emerald-950/25"
                  : "border-zinc-300 bg-zinc-50/50 hover:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-950/40 dark:hover:border-zinc-700"
              )}
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-zinc-200 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
                <IdCard className="h-5 w-5" />
              </div>
              <h2 className="mt-4 text-base font-semibold text-zinc-950 dark:text-zinc-50">
                Upload your passport or portrait photo
              </h2>
              <p className="mt-1 max-w-md text-xs text-zinc-500 dark:text-zinc-400">
                Frame your face cleanly with Zoom &amp; X/Y controls, and
                CampusKit binary-searches JPEG quality to land right inside{" "}
                {activePhotoSpec.minKB}–{activePhotoSpec.maxKB} KB.
              </p>
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-zinc-950 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
              >
                <Upload className="h-4 w-4" />
                Choose Photo
              </button>
            </div>
          ) : (
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-6">
                <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 dark:border-zinc-800 dark:bg-zinc-950/60">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                      Exact Output Frame
                    </span>
                    <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                      {activePhotoSpec.width} × {activePhotoSpec.height} px
                    </span>
                  </div>

                  <div className="mt-4 flex justify-center">
                    <div
                      style={{
                        aspectRatio: `${activePhotoSpec.width} / ${activePhotoSpec.height}`,
                      }}
                      className={cn(
                        "relative w-full overflow-hidden rounded-xl border-2 border-zinc-300 bg-white shadow-sm dark:border-zinc-700",
                        activePhotoSpec.width > activePhotoSpec.height
                          ? "max-w-[360px]"
                          : "max-w-[260px]"
                      )}
                    >
                      <canvas
                        ref={photoPreviewCanvasRef}
                        className="h-full w-full object-contain"
                      />
                      <div className="pointer-events-none absolute inset-0 border border-dashed border-zinc-950/15" />
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-5 lg:col-span-6">
                <div className="space-y-4 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/40">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                      Framing &amp; Alignment
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setZoom(1);
                          setOffsetX(0);
                          setOffsetY(0);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-600 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Reset
                      </button>
                      <button
                        type="button"
                        onClick={() => photoInputRef.current?.click()}
                        className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-600 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800"
                      >
                        Replace
                      </button>
                      <button
                        type="button"
                        onClick={handleClearPhoto}
                        aria-label="Remove photo"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-500 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <div className="flex justify-between text-xs">
                        <label
                          htmlFor="photo-zoom"
                          className="font-medium text-zinc-700 dark:text-zinc-300"
                        >
                          Zoom
                        </label>
                        <span className="font-mono text-zinc-500 dark:text-zinc-400">
                          {zoom.toFixed(2)}×
                        </span>
                      </div>
                      <input
                        id="photo-zoom"
                        type="range"
                        min={1}
                        max={3}
                        step={0.02}
                        value={zoom}
                        onChange={(event) =>
                          setZoom(Number(event.target.value))
                        }
                        className="mt-1.5 w-full accent-zinc-950 dark:accent-zinc-100"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-xs">
                        <label
                          htmlFor="photo-offset-x"
                          className="font-medium text-zinc-700 dark:text-zinc-300"
                        >
                          Horizontal Position (X)
                        </label>
                        <span className="font-mono text-zinc-500 dark:text-zinc-400">
                          {offsetX > 0 ? `+${offsetX}%` : `${offsetX}%`}
                        </span>
                      </div>
                      <input
                        id="photo-offset-x"
                        type="range"
                        min={-100}
                        max={100}
                        step={1}
                        value={offsetX}
                        onChange={(event) =>
                          setOffsetX(Number(event.target.value))
                        }
                        className="mt-1.5 w-full accent-zinc-950 dark:accent-zinc-100"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-xs">
                        <label
                          htmlFor="photo-offset-y"
                          className="font-medium text-zinc-700 dark:text-zinc-300"
                        >
                          Vertical Position (Y)
                        </label>
                        <span className="font-mono text-zinc-500 dark:text-zinc-400">
                          {offsetY > 0 ? `+${offsetY}%` : `${offsetY}%`}
                        </span>
                      </div>
                      <input
                        id="photo-offset-y"
                        type="range"
                        min={-100}
                        max={100}
                        step={1}
                        value={offsetY}
                        onChange={(event) =>
                          setOffsetY(Number(event.target.value))
                        }
                        className="mt-1.5 w-full accent-zinc-950 dark:accent-zinc-100"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50/80 p-4 dark:border-zinc-800 dark:bg-zinc-950/60">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                      Target Window: {activePhotoSpec.minKB}–
                      {activePhotoSpec.maxKB} KB
                    </span>
                    {photoBusy ? (
                      <span className="inline-flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Optimizing…
                      </span>
                    ) : photoOutput ? (
                      photoOutput.status === "matched" ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:border-emerald-900/70 dark:bg-emerald-950/70 dark:text-emerald-300">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Matched: {formatKB(photoOutput.sizeBytes)}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/70 dark:text-amber-300">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          {formatKB(photoOutput.sizeBytes)}
                        </span>
                      )
                    ) : null}
                  </div>

                  {photoOutput && photoOutput.status === "below-min" ? (
                    <p className="text-xs leading-relaxed text-amber-800 dark:text-amber-300">
                      Even at 100% JPEG quality, this simple image compresses to{" "}
                      {formatKB(photoOutput.sizeBytes)} (below{" "}
                      {activePhotoSpec.minKB} KB). Increase dimensions slightly
                      in Custom mode or adjust zoom to include more detail.
                    </p>
                  ) : null}

                  {photoOutput && photoOutput.status === "above-max" ? (
                    <p className="text-xs leading-relaxed text-amber-800 dark:text-amber-300">
                      Even at the lowest JPEG quality, this image is{" "}
                      {formatKB(photoOutput.sizeBytes)} (above{" "}
                      {activePhotoSpec.maxKB} KB) at {activePhotoSpec.width}×
                      {activePhotoSpec.height}. Try a smaller resolution in
                      Custom mode.
                    </p>
                  ) : null}

                  {photoOutput ? (
                    <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                      <span>
                        Output: {photoOutput.width}×{photoOutput.height} JPEG
                      </span>
                      {photoOutput.quality !== null ? (
                        <span className="font-mono">
                          Quality {Math.round(photoOutput.quality * 100)}%
                        </span>
                      ) : null}
                    </div>
                  ) : null}

                  <button
                    type="button"
                    disabled={!photoOutput || photoBusy}
                    onClick={() => {
                      if (!photoOutput) return;
                      triggerBlobDownload(
                        photoOutput.blob,
                        `portal-photo-${photoOutput.width}x${photoOutput.height}.jpg`
                      );
                    }}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-950 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
                  >
                    <Download className="h-4 w-4" />
                    Download Fixed Photo
                    {photoOutput ? ` (${formatKB(photoOutput.sizeBytes)})` : ""}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          <input
            ref={sigInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(event) => {
              handleSelectSigFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />

          {!sigSource ? (
            <div
              onDragOver={(event) => {
                event.preventDefault();
                if (!sigDragging) setSigDragging(true);
              }}
              onDragLeave={() => setSigDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setSigDragging(false);
                handleSelectSigFile(event.dataTransfer.files?.[0]);
              }}
              className={cn(
                "flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-colors",
                sigDragging
                  ? "border-emerald-500 bg-emerald-50/60 dark:border-emerald-400 dark:bg-emerald-950/25"
                  : "border-zinc-300 bg-zinc-50/50 hover:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-950/40 dark:hover:border-zinc-700"
              )}
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-zinc-200 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
                <PenTool className="h-5 w-5" />
              </div>
              <h2 className="mt-4 text-base font-semibold text-zinc-950 dark:text-zinc-50">
                Upload a photo of your handwritten signature
              </h2>
              <p className="mt-1 max-w-md text-xs text-zinc-500 dark:text-zinc-400">
                Turns yellow or shadowed paper backgrounds into pure white or a
                transparent PNG while keeping ink strokes sharp and compact.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => sigInputRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-xl bg-zinc-950 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
                >
                  <Upload className="h-4 w-4" />
                  Choose Signature Photo
                </button>
                {photoSource ? (
                  <button
                    type="button"
                    onClick={() => handleSelectSigFile(photoSource.file)}
                    className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  >
                    Use Uploaded Image
                  </button>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 dark:border-zinc-800 dark:bg-zinc-950/60">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                      Original Photo
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => sigInputRef.current?.click()}
                        className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-600 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
                      >
                        Replace
                      </button>
                      <button
                        type="button"
                        onClick={handleClearSig}
                        aria-label="Remove signature photo"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-500 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-3 flex h-44 items-center justify-center overflow-hidden rounded-lg border border-zinc-200 bg-zinc-100 p-2 dark:border-zinc-800 dark:bg-zinc-900">
                    <Image
                      src={sigSource.url}
                      alt="Original signature photo"
                      width={360}
                      height={160}
                      unoptimized
                      className="max-h-full w-auto object-contain"
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 dark:border-zinc-800 dark:bg-zinc-950/60">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      Cleaned Output
                    </span>
                    {sigBusy ? (
                      <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        Cleaning…
                      </span>
                    ) : sigOutput ? (
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                          sigOutput.status === "matched" ||
                            sigOutput.status === "png"
                            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                            : "bg-amber-50 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300"
                        )}
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        {sigOutput.status === "png"
                          ? `PNG · ${formatKB(sigOutput.sizeBytes)}`
                          : sigOutput.status === "matched"
                            ? `Matched: ${formatKB(sigOutput.sizeBytes)}`
                            : formatKB(sigOutput.sizeBytes)}
                      </span>
                    ) : null}
                  </div>
                  <div
                    className={cn(
                      "mt-3 flex h-44 items-center justify-center overflow-hidden rounded-lg border border-zinc-200 p-2 dark:border-zinc-700",
                      sigTarget === "transparent-png"
                        ? "bg-[repeating-conic-gradient(#e4e4e7_0%_25%,#ffffff_0%_50%)] bg-[length:16px_16px]"
                        : "bg-white"
                    )}
                  >
                    {sigOutput ? (
                      <Image
                        src={sigOutput.previewUrl}
                        alt="Cleaned signature preview"
                        width={360}
                        height={160}
                        unoptimized
                        className="max-h-full w-auto object-contain"
                      />
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="grid gap-5 rounded-xl border border-zinc-200 bg-white p-4 md:grid-cols-2 dark:border-zinc-800 dark:bg-zinc-900/40">
                <div className="space-y-4">
                  <div>
                    <div className="flex justify-between text-xs">
                      <label
                        htmlFor="sig-threshold"
                        className="font-medium text-zinc-700 dark:text-zinc-300"
                      >
                        Background Threshold
                      </label>
                      <span className="font-mono text-zinc-500 dark:text-zinc-400">
                        {bgThreshold}
                      </span>
                    </div>
                    <input
                      id="sig-threshold"
                      type="range"
                      min={100}
                      max={245}
                      step={1}
                      value={bgThreshold}
                      onChange={(event) =>
                        setBgThreshold(Number(event.target.value))
                      }
                      className="mt-1.5 w-full accent-zinc-950 dark:accent-zinc-100"
                    />
                    <p className="mt-0.5 text-[11px] text-zinc-400 dark:text-zinc-500">
                      Lower values remove darker paper shadows; higher values
                      preserve faint pen strokes.
                    </p>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs">
                      <label
                        htmlFor="sig-darkness"
                        className="font-medium text-zinc-700 dark:text-zinc-300"
                      >
                        Ink Darkness
                      </label>
                      <span className="font-mono text-zinc-500 dark:text-zinc-400">
                        {inkDarkness}%
                      </span>
                    </div>
                    <input
                      id="sig-darkness"
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={inkDarkness}
                      onChange={(event) =>
                        setInkDarkness(Number(event.target.value))
                      }
                      className="mt-1.5 w-full accent-zinc-950 dark:accent-zinc-100"
                    />
                  </div>

                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    <input
                      type="checkbox"
                      checked={autoTrim}
                      onChange={(event) => setAutoTrim(event.target.checked)}
                      className="h-3.5 w-3.5 rounded border-zinc-300 accent-zinc-900 dark:accent-zinc-100"
                    />
                    Auto-trim empty paper margins around signature
                  </label>
                </div>

                <div className="flex flex-col justify-between space-y-4">
                  <div className="space-y-2">
                    <span className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                      Output Preset
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      {SIGNATURE_TARGETS.map((target) => {
                        const active = sigTarget === target.id;
                        return (
                          <button
                            key={target.id}
                            type="button"
                            onClick={() => setSigTarget(target.id)}
                            className={cn(
                              "rounded-xl border p-2.5 text-left transition-colors",
                              active
                                ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                                : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
                            )}
                          >
                            <div className="text-xs font-semibold">
                              {target.label}
                            </div>
                            <div
                              className={cn(
                                "mt-0.5 text-[10px]",
                                active
                                  ? "text-zinc-300 dark:text-zinc-600"
                                  : "text-zinc-500 dark:text-zinc-400"
                              )}
                            >
                              {target.sublabel}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {sigOutput &&
                  (sigOutput.status === "below-min" ||
                    sigOutput.status === "above-max") ? (
                    <p className="text-[11px] leading-relaxed text-amber-800 dark:text-amber-300">
                      {sigOutput.status === "below-min"
                        ? `Crisp white signatures compress very tightly (${formatKB(sigOutput.sizeBytes)}). Uncheck auto-trim or raise resolution if a portal strictly enforces a minimum KB floor.`
                        : `Output reached ${formatKB(sigOutput.sizeBytes)}. Try lowering Background Threshold slightly to reduce background noise.`}
                    </p>
                  ) : null}

                  <button
                    type="button"
                    disabled={!sigOutput || sigBusy}
                    onClick={() => {
                      if (!sigOutput) return;
                      const ext =
                        sigTarget === "transparent-png" ? "png" : "jpg";
                      triggerBlobDownload(
                        sigOutput.blob,
                        `cleaned-signature-${sigOutput.width}x${sigOutput.height}.${ext}`
                      );
                    }}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-950 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
                  >
                    <Download className="h-4 w-4" />
                    Download Cleaned Signature
                    {sigOutput ? ` (${formatKB(sigOutput.sizeBytes)})` : ""}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
