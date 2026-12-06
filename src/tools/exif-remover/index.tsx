"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Download,
  FileWarning,
  Loader2,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import { useFileHandoff } from "@/context/FileHandoffContext";
import { cn } from "@/lib/utils";

type CleanFormatChoice = "auto" | "image/jpeg" | "image/png" | "image/webp";
type ExportMime = "image/jpeg" | "image/png" | "image/webp";

interface ExtractedTag {
  label: string;
  value: string;
  sensitive?: boolean;
}

interface MetadataReport {
  detectedSignature: string;
  hasExif: boolean;
  hasGps: boolean;
  hasXmp: boolean;
  hasIptc: boolean;
  hasCommentsOrText: boolean;
  hasIccProfile: boolean;
  exifTagCount: number;
  gpsTagCount: number;
  gpsSummary: string | null;
  segmentsFound: string[];
  tags: ExtractedTag[];
}

interface LoadedImageState {
  file: File;
  url: string;
  width: number;
  height: number;
  report: MetadataReport;
}

interface CleanedOutputState {
  blob: Blob;
  mime: ExportMime;
  filename: string;
  sizeBytes: number;
  verifiedReport: MetadataReport;
}

const ACCEPTED_IMAGE_REGEX = /\.(jpe?g|png|webp|gif|bmp|avif)$/i;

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

function resolveExportMime(
  choice: CleanFormatChoice,
  sourceFile: File
): ExportMime {
  if (choice !== "auto") return choice;
  if (sourceFile.type === "image/jpeg" || /\.jpe?g$/i.test(sourceFile.name)) {
    return "image/jpeg";
  }
  if (sourceFile.type === "image/webp" || /\.webp$/i.test(sourceFile.name)) {
    return "image/webp";
  }
  return "image/png";
}

function getExtensionForMime(mime: ExportMime): string {
  if (mime === "image/jpeg") return "jpg";
  if (mime === "image/webp") return "webp";
  return "png";
}

function readAsciiBytes(
  bytes: Uint8Array,
  start: number,
  length: number
): string {
  const end = Math.min(bytes.length, start + Math.max(0, length));
  let out = "";
  for (let i = start; i < end; i++) {
    const code = bytes[i];
    if (code === 0) break;
    if (code >= 32 && code <= 126) {
      out += String.fromCharCode(code);
    }
  }
  return out.trim();
}

function bytesMatchAscii(
  bytes: Uint8Array,
  offset: number,
  expected: string
): boolean {
  if (offset < 0 || offset + expected.length > bytes.length) return false;
  for (let i = 0; i < expected.length; i++) {
    if (bytes[offset + i] !== expected.charCodeAt(i)) return false;
  }
  return true;
}

function readTiffAscii(
  bytes: Uint8Array,
  view: DataView,
  tiffStart: number,
  maxEnd: number,
  entryOffset: number,
  count: number,
  littleEndian: boolean
): string {
  if (count <= 0) return "";
  const safeCount = Math.min(count, 256);
  if (count <= 4) {
    return readAsciiBytes(bytes, entryOffset + 8, safeCount);
  }
  const valueRel = view.getUint32(entryOffset + 8, littleEndian);
  const absOffset = tiffStart + valueRel;
  if (absOffset < tiffStart || absOffset >= maxEnd) return "";
  return readAsciiBytes(
    bytes,
    absOffset,
    Math.min(safeCount, maxEnd - absOffset)
  );
}

function readTiffRationals(
  view: DataView,
  tiffStart: number,
  maxEnd: number,
  entryOffset: number,
  count: number,
  littleEndian: boolean
): number[] {
  if (count <= 0 || count > 8) return [];
  const valueRel = view.getUint32(entryOffset + 8, littleEndian);
  const absOffset = tiffStart + valueRel;
  if (absOffset < tiffStart || absOffset + count * 8 > maxEnd) return [];

  const values: number[] = [];
  for (let i = 0; i < count; i++) {
    const num = view.getUint32(absOffset + i * 8, littleEndian);
    const den = view.getUint32(absOffset + i * 8 + 4, littleEndian);
    values.push(den === 0 ? 0 : num / den);
  }
  return values;
}

function dmsToDecimal(dms: number[]): number | null {
  if (dms.length < 3) return null;
  const [deg, min, sec] = dms;
  if (!Number.isFinite(deg) || !Number.isFinite(min) || !Number.isFinite(sec)) {
    return null;
  }
  return deg + min / 60 + sec / 3600;
}

interface TiffScanResult {
  exifTagCount: number;
  hasGps: boolean;
  gpsTagCount: number;
  gpsSummary: string | null;
  tags: ExtractedTag[];
}

function parseTiffBlock(
  bytes: Uint8Array,
  view: DataView,
  tiffStart: number,
  maxEnd: number
): TiffScanResult {
  const empty: TiffScanResult = {
    exifTagCount: 0,
    hasGps: false,
    gpsTagCount: 0,
    gpsSummary: null,
    tags: [],
  };

  if (tiffStart < 0 || tiffStart + 8 > maxEnd) return empty;

  const byteOrder = view.getUint16(tiffStart, false);
  const littleEndian = byteOrder === 0x4949;
  const bigEndian = byteOrder === 0x4d4d;
  if (!littleEndian && !bigEndian) return empty;

  const magic = view.getUint16(tiffStart + 2, littleEndian);
  if (magic !== 42) return empty;

  const ifd0Rel = view.getUint32(tiffStart + 4, littleEndian);
  const ifd0Offset = tiffStart + ifd0Rel;
  if (ifd0Offset + 2 > maxEnd) return empty;

  const tags: ExtractedTag[] = [];
  let exifTagCount = 0;
  let hasGps = false;
  let gpsTagCount = 0;
  let exifIfdOffset: number | null = null;
  let gpsIfdOffset: number | null = null;

  const addTag = (label: string, value: string, sensitive = false) => {
    const cleaned = value.trim();
    if (!cleaned) return;
    if (!tags.some((item) => item.label === label)) {
      tags.push({ label, value: cleaned, sensitive });
    }
  };

  const ifd0Entries = Math.min(view.getUint16(ifd0Offset, littleEndian), 200);
  exifTagCount += ifd0Entries;

  for (let i = 0; i < ifd0Entries; i++) {
    const entryOffset = ifd0Offset + 2 + i * 12;
    if (entryOffset + 12 > maxEnd) break;

    const tag = view.getUint16(entryOffset, littleEndian);
    const type = view.getUint16(entryOffset + 2, littleEndian);
    const count = view.getUint32(entryOffset + 4, littleEndian);

    if (tag === 0x010f && type === 2) {
      addTag(
        "Camera Make",
        readTiffAscii(bytes, view, tiffStart, maxEnd, entryOffset, count, littleEndian)
      );
    } else if (tag === 0x0110 && type === 2) {
      addTag(
        "Camera Model",
        readTiffAscii(bytes, view, tiffStart, maxEnd, entryOffset, count, littleEndian)
      );
    } else if (tag === 0x0131 && type === 2) {
      addTag(
        "Software",
        readTiffAscii(bytes, view, tiffStart, maxEnd, entryOffset, count, littleEndian)
      );
    } else if (tag === 0x0132 && type === 2) {
      addTag(
        "Modified Date",
        readTiffAscii(bytes, view, tiffStart, maxEnd, entryOffset, count, littleEndian)
      );
    } else if (tag === 0x013b && type === 2) {
      addTag(
        "Artist / Author",
        readTiffAscii(bytes, view, tiffStart, maxEnd, entryOffset, count, littleEndian),
        true
      );
    } else if (tag === 0x8298 && type === 2) {
      addTag(
        "Copyright",
        readTiffAscii(bytes, view, tiffStart, maxEnd, entryOffset, count, littleEndian)
      );
    } else if (tag === 0x0112 && type === 3) {
      const orientation = view.getUint16(entryOffset + 8, littleEndian);
      addTag("Orientation", `EXIF #${orientation}`);
    } else if (tag === 0x8769) {
      const ptr = view.getUint32(entryOffset + 8, littleEndian);
      if (ptr > 0 && tiffStart + ptr + 2 <= maxEnd) {
        exifIfdOffset = tiffStart + ptr;
      }
    } else if (tag === 0x8825) {
      hasGps = true;
      const ptr = view.getUint32(entryOffset + 8, littleEndian);
      if (ptr > 0 && tiffStart + ptr + 2 <= maxEnd) {
        gpsIfdOffset = tiffStart + ptr;
      }
    }
  }

  // Parse Exif sub-IFD
  if (exifIfdOffset !== null && exifIfdOffset + 2 <= maxEnd) {
    const subEntries = Math.min(view.getUint16(exifIfdOffset, littleEndian), 200);
    exifTagCount += subEntries;
    for (let i = 0; i < subEntries; i++) {
      const entryOffset = exifIfdOffset + 2 + i * 12;
      if (entryOffset + 12 > maxEnd) break;

      const tag = view.getUint16(entryOffset, littleEndian);
      const type = view.getUint16(entryOffset + 2, littleEndian);
      const count = view.getUint32(entryOffset + 4, littleEndian);

      if (tag === 0x9003 && type === 2) {
        addTag(
          "Capture Timestamp",
          readTiffAscii(bytes, view, tiffStart, maxEnd, entryOffset, count, littleEndian),
          true
        );
      } else if (tag === 0xa434 && type === 2) {
        addTag(
          "Lens Model",
          readTiffAscii(bytes, view, tiffStart, maxEnd, entryOffset, count, littleEndian)
        );
      } else if (tag === 0xa431 && type === 2) {
        addTag(
          "Device Serial",
          readTiffAscii(bytes, view, tiffStart, maxEnd, entryOffset, count, littleEndian),
          true
        );
      }
    }
  }

  // Parse GPS sub-IFD
  let gpsSummary: string | null = null;
  if (gpsIfdOffset !== null && gpsIfdOffset + 2 <= maxEnd) {
    const gpsEntries = Math.min(view.getUint16(gpsIfdOffset, littleEndian), 64);
    gpsTagCount = gpsEntries;
    let latRef = "";
    let lonRef = "";
    let latVal: number | null = null;
    let lonVal: number | null = null;

    for (let i = 0; i < gpsEntries; i++) {
      const entryOffset = gpsIfdOffset + 2 + i * 12;
      if (entryOffset + 12 > maxEnd) break;

      const tag = view.getUint16(entryOffset, littleEndian);
      const type = view.getUint16(entryOffset + 2, littleEndian);
      const count = view.getUint32(entryOffset + 4, littleEndian);

      if (tag === 0x0001 && type === 2) {
        latRef = readTiffAscii(bytes, view, tiffStart, maxEnd, entryOffset, count, littleEndian);
      } else if (tag === 0x0002 && type === 5) {
        latVal = dmsToDecimal(
          readTiffRationals(view, tiffStart, maxEnd, entryOffset, count, littleEndian)
        );
      } else if (tag === 0x0003 && type === 2) {
        lonRef = readTiffAscii(bytes, view, tiffStart, maxEnd, entryOffset, count, littleEndian);
      } else if (tag === 0x0004 && type === 5) {
        lonVal = dmsToDecimal(
          readTiffRationals(view, tiffStart, maxEnd, entryOffset, count, littleEndian)
        );
      }
    }

    if (latVal !== null && lonVal !== null) {
      const latDir = latRef.toUpperCase() === "S" ? "S" : "N";
      const lonDir = lonRef.toUpperCase() === "W" ? "W" : "E";
      gpsSummary = `${latVal.toFixed(4)}° ${latDir}, ${lonVal.toFixed(4)}° ${lonDir}`;
      addTag("GPS Coordinates", gpsSummary, true);
    } else if (gpsEntries > 0) {
      gpsSummary = `GPS IFD detected (${gpsEntries} tags)`;
      addTag("GPS Header", gpsSummary, true);
    }
  }

  return {
    exifTagCount,
    hasGps,
    gpsTagCount,
    gpsSummary,
    tags,
  };
}

function inspectImageBuffer(buffer: ArrayBuffer): MetadataReport {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  const report: MetadataReport = {
    detectedSignature: "Unknown binary",
    hasExif: false,
    hasGps: false,
    hasXmp: false,
    hasIptc: false,
    hasCommentsOrText: false,
    hasIccProfile: false,
    exifTagCount: 0,
    gpsTagCount: 0,
    gpsSummary: null,
    segmentsFound: [],
    tags: [],
  };

  const addSegment = (name: string) => {
    if (!report.segmentsFound.includes(name)) {
      report.segmentsFound.push(name);
    }
  };

  const mergeTiff = (res: TiffScanResult) => {
    report.exifTagCount += res.exifTagCount;
    if (res.hasGps) report.hasGps = true;
    report.gpsTagCount += res.gpsTagCount;
    if (res.gpsSummary && !report.gpsSummary) {
      report.gpsSummary = res.gpsSummary;
    }
    for (const tag of res.tags) {
      if (!report.tags.some((item) => item.label === tag.label)) {
        report.tags.push(tag);
      }
    }
  };

  // 1. JPEG binary scanner (SOI 0xFFD8)
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    report.detectedSignature = "JPEG (SOI 0xFFD8)";
    let offset = 2;

    while (offset + 2 <= bytes.length) {
      while (offset < bytes.length && bytes[offset] !== 0xff) {
        offset += 1;
      }
      while (offset + 1 < bytes.length && bytes[offset + 1] === 0xff) {
        offset += 1;
      }
      if (offset + 2 > bytes.length) break;

      const marker = bytes[offset + 1];
      // SOS (Start of Scan) or EOI (End of Image)
      if (marker === 0xda || marker === 0xd9) break;

      // Standalone markers without length
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        offset += 2;
        continue;
      }

      if (offset + 4 > bytes.length) break;
      const segLength = view.getUint16(offset + 2, false);
      if (segLength < 2) break;

      const payloadStart = offset + 4;
      const payloadEnd = Math.min(bytes.length, offset + 2 + segLength);

      if (marker === 0xe1) {
        // APP1: EXIF or XMP
        if (
          payloadStart + 6 <= payloadEnd &&
          bytesMatchAscii(bytes, payloadStart, "Exif") &&
          bytes[payloadStart + 4] === 0 &&
          bytes[payloadStart + 5] === 0
        ) {
          report.hasExif = true;
          addSegment("APP1 · EXIF");
          mergeTiff(parseTiffBlock(bytes, view, payloadStart + 6, payloadEnd));
        } else if (
          bytesMatchAscii(bytes, payloadStart, "http://ns.adobe.com/xap/1.0/")
        ) {
          report.hasXmp = true;
          addSegment("APP1 · XMP");
        } else {
          addSegment("APP1");
        }
      } else if (marker === 0xed) {
        report.hasIptc = true;
        addSegment("APP13 · IPTC");
      } else if (marker === 0xfe) {
        report.hasCommentsOrText = true;
        addSegment("COM · Comment");
        const comment = readAsciiBytes(
          bytes,
          payloadStart,
          Math.min(120, payloadEnd - payloadStart)
        );
        if (comment) {
          report.tags.push({ label: "JPEG Comment", value: comment });
        }
      } else if (
        marker === 0xe2 &&
        bytesMatchAscii(bytes, payloadStart, "ICC_PROFILE")
      ) {
        report.hasIccProfile = true;
        addSegment("APP2 · ICC Profile");
      }

      offset += 2 + segLength;
    }

    return report;
  }

  // 2. PNG chunk scanner
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    report.detectedSignature = "PNG (89 50 4E 47)";
    let offset = 8;

    while (offset + 12 <= bytes.length) {
      const chunkLen = view.getUint32(offset, false);
      const chunkType = readAsciiBytes(bytes, offset + 4, 4);
      const dataStart = offset + 8;
      const dataEnd = Math.min(bytes.length, dataStart + chunkLen);

      if (chunkType === "eXIf") {
        report.hasExif = true;
        addSegment("PNG · eXIf");
        mergeTiff(parseTiffBlock(bytes, view, dataStart, dataEnd));
      } else if (
        chunkType === "tEXt" ||
        chunkType === "iTXt" ||
        chunkType === "zTXt"
      ) {
        report.hasCommentsOrText = true;
        addSegment(`PNG · ${chunkType}`);
        const key = readAsciiBytes(bytes, dataStart, Math.min(64, chunkLen));
        if (key && report.tags.length < 16) {
          const valStart = dataStart + key.length + 1;
          const preview =
            chunkType === "tEXt" && valStart < dataEnd
              ? readAsciiBytes(
                  bytes,
                  valStart,
                  Math.min(100, dataEnd - valStart)
                )
              : `${chunkLen} bytes`;
          report.tags.push({
            label: `PNG ${chunkType}: ${key}`,
            value: preview || `${chunkLen} bytes`,
          });
        }
      } else if (chunkType === "iCCP") {
        report.hasIccProfile = true;
        addSegment("PNG · iCCP");
      } else if (chunkType === "IEND") {
        break;
      }

      offset += 12 + chunkLen;
    }

    return report;
  }

  // 3. WebP RIFF scanner
  if (
    bytes.length >= 12 &&
    bytesMatchAscii(bytes, 0, "RIFF") &&
    bytesMatchAscii(bytes, 8, "WEBP")
  ) {
    report.detectedSignature = "WebP (RIFF/WEBP)";
    let offset = 12;

    while (offset + 8 <= bytes.length) {
      const chunkType = readAsciiBytes(bytes, offset, 4);
      const chunkLen = view.getUint32(offset + 4, true);
      const dataStart = offset + 8;
      const dataEnd = Math.min(bytes.length, dataStart + chunkLen);

      if (chunkType === "EXIF") {
        report.hasExif = true;
        addSegment("WebP · EXIF");
        const tiffStart =
          bytesMatchAscii(bytes, dataStart, "Exif") &&
          bytes[dataStart + 4] === 0 &&
          bytes[dataStart + 5] === 0
            ? dataStart + 6
            : dataStart;
        mergeTiff(parseTiffBlock(bytes, view, tiffStart, dataEnd));
      } else if (chunkType === "XMP") {
        report.hasXmp = true;
        addSegment("WebP · XMP");
      } else if (chunkType === "ICCP") {
        report.hasIccProfile = true;
        addSegment("WebP · ICCP");
      }

      offset += 8 + chunkLen + (chunkLen % 2);
    }

    return report;
  }

  if (bytesMatchAscii(bytes, 0, "GIF8")) {
    report.detectedSignature = "GIF";
  } else if (bytesMatchAscii(bytes, 0, "BM")) {
    report.detectedSignature = "BMP";
  }

  return report;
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
  mime: ExportMime,
  quality?: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Canvas re-encoding failed"));
          return;
        }
        resolve(blob);
      },
      mime,
      mime === "image/png" ? undefined : quality
    );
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

function hasAnyPrivacyMetadata(report: MetadataReport): boolean {
  return (
    report.hasExif ||
    report.hasGps ||
    report.hasXmp ||
    report.hasIptc ||
    report.hasCommentsOrText
  );
}

export default function ExifRemoverTool() {
  const { stagedFiles, consumeStagedData } = useFileHandoff();
  const initialStagedFile = useMemo(
    () => stagedFiles.find(isSupportedImageFile) ?? null,
    [stagedFiles]
  );

  const [pendingFile, setPendingFile] = useState<File | null>(
    () => initialStagedFile
  );
  const [loaded, setLoaded] = useState<LoadedImageState | null>(null);
  const [cleaned, setCleaned] = useState<CleanedOutputState | null>(null);

  const [formatChoice, setFormatChoice] = useState<CleanFormatChoice>("auto");
  const [quality, setQuality] = useState<number>(95);

  const [inspecting, setInspecting] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const ownedUrlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    consumeStagedData();
  }, [consumeStagedData]);

  useEffect(() => {
    const tracked = ownedUrlsRef.current;
    if (loaded?.url) tracked.add(loaded.url);
  }, [loaded]);

  useEffect(() => {
    const tracked = ownedUrlsRef.current;
    return () => {
      for (const url of tracked) {
        URL.revokeObjectURL(url);
      }
      tracked.clear();
    };
  }, []);

  // Inspect selected file locally via ArrayBuffer + Image dimensions
  useEffect(() => {
    if (!pendingFile) return;
    let cancelled = false;

    const timer = window.setTimeout(() => {
      setInspecting(true);
      setError(null);
      setCleaned(null);

      const url = URL.createObjectURL(pendingFile);
      ownedUrlsRef.current.add(url);

      void Promise.all([pendingFile.arrayBuffer(), loadHtmlImage(url)])
        .then(([buffer, img]) => {
          if (cancelled) {
            URL.revokeObjectURL(url);
            ownedUrlsRef.current.delete(url);
            return;
          }
          const report = inspectImageBuffer(buffer);
          setLoaded((prev) => {
            if (prev) {
              URL.revokeObjectURL(prev.url);
              ownedUrlsRef.current.delete(prev.url);
            }
            return {
              file: pendingFile,
              url,
              width: img.naturalWidth || img.width,
              height: img.naturalHeight || img.height,
              report,
            };
          });
        })
        .catch(() => {
          URL.revokeObjectURL(url);
          ownedUrlsRef.current.delete(url);
          if (!cancelled) {
            setError(
              "Could not read this image. Please try a JPEG, PNG, or WebP file."
            );
          }
        })
        .finally(() => {
          if (!cancelled) setInspecting(false);
        });
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [pendingFile]);

  // Re-encode cleanly via Canvas whenever loaded image or output settings change
  useEffect(() => {
    if (!loaded) return;
    let cancelled = false;

    const timer = window.setTimeout(() => {
      setCleaning(true);

      void loadHtmlImage(loaded.url)
        .then(async (img) => {
          if (cancelled) return;
          const mime = resolveExportMime(formatChoice, loaded.file);
          const canvas = document.createElement("canvas");
          canvas.width = loaded.width;
          canvas.height = loaded.height;
          const ctx = canvas.getContext("2d");
          if (!ctx) throw new Error("2D canvas unavailable");

          if (mime === "image/jpeg") {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, canvas.width, canvas.height);
          }

          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const blob = await canvasToBlob(canvas, mime, quality / 100);
          const verifiedBuffer = await blob.arrayBuffer();
          const verifiedReport = inspectImageBuffer(verifiedBuffer);

          if (cancelled) return;

          const ext = getExtensionForMime(mime);
          const filename = `${getFileStem(loaded.file.name)}-clean.${ext}`;

          setCleaned({
            blob,
            mime,
            filename,
            sizeBytes: blob.size,
            verifiedReport,
          });
        })
        .catch(() => {
          // Handled via empty cleaned state
        })
        .finally(() => {
          if (!cancelled) setCleaning(false);
        });
    }, 60);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [loaded, formatChoice, quality]);

  const handleSelectFile = useCallback((file: File | null | undefined) => {
    if (!file || !isSupportedImageFile(file)) return;
    setPendingFile(file);
  }, []);

  const handleClear = () => {
    if (loaded) {
      URL.revokeObjectURL(loaded.url);
      ownedUrlsRef.current.delete(loaded.url);
    }
    setPendingFile(null);
    setLoaded(null);
    setCleaned(null);
    setError(null);
  };

  const resolvedMime = loaded
    ? resolveExportMime(formatChoice, loaded.file)
    : "image/jpeg";
  const isLosslessOutput = resolvedMime === "image/png";
  const privacyRiskFound = loaded ? hasAnyPrivacyMetadata(loaded.report) : false;
  const verifiedClean = cleaned
    ? !hasAnyPrivacyMetadata(cleaned.verifiedReport)
    : false;

  return (
    <div className="space-y-6">
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,image/bmp"
        className="hidden"
        onChange={(event) => {
          handleSelectFile(event.target.files?.[0]);
          event.target.value = "";
        }}
      />

      {error ? (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      ) : null}

      {!loaded ? (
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
            {inspecting ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <ShieldCheck className="h-5 w-5" />
            )}
          </div>
          <h2 className="mt-4 text-base font-semibold text-zinc-950 dark:text-zinc-50">
            Inspect &amp; strip hidden EXIF / GPS metadata
          </h2>
          <p className="mt-1 max-w-md text-xs text-zinc-500 dark:text-zinc-400">
            Scans JPEG APP1/EXIF headers, GPS location tags, XMP/IPTC blocks,
            and PNG text chunks locally — then re-encodes a clean copy via
            Canvas.
          </p>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-zinc-950 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
          >
            <Upload className="h-4 w-4" />
            Choose Image to Inspect
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Privacy Alert Banner */}
          <div
            className={cn(
              "flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between",
              loaded.report.hasGps
                ? "border-red-200 bg-red-50/80 dark:border-red-900/70 dark:bg-red-950/40"
                : privacyRiskFound
                  ? "border-amber-200 bg-amber-50/80 dark:border-amber-900/70 dark:bg-amber-950/40"
                  : "border-emerald-200 bg-emerald-50/80 dark:border-emerald-900/70 dark:bg-emerald-950/40"
            )}
          >
            <div className="flex items-start gap-3">
              <div
                className={cn(
                  "mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                  loaded.report.hasGps
                    ? "bg-red-100 text-red-700 dark:bg-red-900/60 dark:text-red-300"
                    : privacyRiskFound
                      ? "bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-300"
                      : "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300"
                )}
              >
                {loaded.report.hasGps ? (
                  <MapPin className="h-4.5 w-4.5" />
                ) : privacyRiskFound ? (
                  <ShieldAlert className="h-4.5 w-4.5" />
                ) : (
                  <ShieldCheck className="h-4.5 w-4.5" />
                )}
              </div>
              <div className="space-y-0.5">
                <h2
                  className={cn(
                    "text-sm font-semibold",
                    loaded.report.hasGps
                      ? "text-red-900 dark:text-red-200"
                      : privacyRiskFound
                        ? "text-amber-950 dark:text-amber-200"
                        : "text-emerald-900 dark:text-emerald-200"
                  )}
                >
                  {loaded.report.hasGps
                    ? "GPS Location & EXIF Metadata Found"
                    : privacyRiskFound
                      ? "Embedded Metadata Headers Detected"
                      : "No EXIF, GPS, or Text Metadata Found"}
                </h2>
                <p
                  className={cn(
                    "text-xs leading-relaxed",
                    loaded.report.hasGps
                      ? "text-red-800/90 dark:text-red-300/90"
                      : privacyRiskFound
                        ? "text-amber-900/90 dark:text-amber-300/90"
                        : "text-emerald-800/90 dark:text-emerald-300/90"
                  )}
                >
                  {loaded.report.hasGps
                    ? "This photo contains GPS coordinates that can reveal where it was taken. Download the re-encoded copy below to remove all location and camera tags."
                    : privacyRiskFound
                      ? "Camera, software, or embedded header segments are present. Re-encoding via Canvas strips all metadata blocks cleanly."
                      : "No EXIF/APP1 or GPS headers were detected in this file. You can still download a freshly re-encoded copy for extra peace of mind."}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                Replace
              </button>
              <button
                type="button"
                onClick={handleClear}
                aria-label="Remove image"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-500 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Left: Preview + Basic Properties */}
            <div className="space-y-4 lg:col-span-5">
              <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 dark:border-zinc-800 dark:bg-zinc-950/60">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    {loaded.file.name}
                  </span>
                  <span className="shrink-0 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                    {formatBytes(loaded.file.size)}
                  </span>
                </div>

                <div className="mt-3 flex h-56 items-center justify-center overflow-hidden rounded-lg border border-zinc-200 bg-zinc-100 p-2 dark:border-zinc-800 dark:bg-zinc-900">
                  <Image
                    src={loaded.url}
                    alt={loaded.file.name}
                    width={420}
                    height={224}
                    unoptimized
                    className="max-h-full w-auto rounded object-contain"
                  />
                </div>

                <dl className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-lg border border-zinc-200/80 bg-white p-2.5 dark:border-zinc-800 dark:bg-zinc-900/70">
                    <dt className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      Dimensions
                    </dt>
                    <dd className="mt-0.5 font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                      {loaded.width} × {loaded.height} px
                    </dd>
                  </div>
                  <div className="rounded-lg border border-zinc-200/80 bg-white p-2.5 dark:border-zinc-800 dark:bg-zinc-900/70">
                    <dt className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      MIME Type
                    </dt>
                    <dd className="mt-0.5 truncate font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                      {loaded.file.type || "unknown"}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-zinc-200/80 bg-white p-2.5 dark:border-zinc-800 dark:bg-zinc-900/70">
                    <dt className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      Original Size
                    </dt>
                    <dd className="mt-0.5 font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                      {formatBytes(loaded.file.size)}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-zinc-200/80 bg-white p-2.5 dark:border-zinc-800 dark:bg-zinc-900/70">
                    <dt className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      File Signature
                    </dt>
                    <dd className="mt-0.5 truncate font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                      {loaded.report.detectedSignature}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>

            {/* Right: Header Flags, Extracted Tags & Strip Action */}
            <div className="space-y-4 lg:col-span-7">
              {/* Header Scanner Flags */}
              <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/40">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
                    Binary Header Scan
                  </span>
                  {loaded.report.segmentsFound.length > 0 ? (
                    <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                      {loaded.report.segmentsFound.join(" · ")}
                    </span>
                  ) : null}
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div
                    className={cn(
                      "rounded-xl border p-2.5",
                      loaded.report.hasExif
                        ? "border-amber-200 bg-amber-50/70 dark:border-amber-900/70 dark:bg-amber-950/40"
                        : "border-zinc-200 bg-zinc-50/70 dark:border-zinc-800 dark:bg-zinc-950/60"
                    )}
                  >
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                      <Camera className="h-3.5 w-3.5" />
                      EXIF / APP1
                    </div>
                    <div
                      className={cn(
                        "mt-1 text-xs font-semibold",
                        loaded.report.hasExif
                          ? "text-amber-800 dark:text-amber-300"
                          : "text-emerald-700 dark:text-emerald-400"
                      )}
                    >
                      {loaded.report.hasExif
                        ? `Present (${loaded.report.exifTagCount || "Header"})`
                        : "Not found"}
                    </div>
                  </div>

                  <div
                    className={cn(
                      "rounded-xl border p-2.5",
                      loaded.report.hasGps
                        ? "border-red-200 bg-red-50/70 dark:border-red-900/70 dark:bg-red-950/40"
                        : "border-zinc-200 bg-zinc-50/70 dark:border-zinc-800 dark:bg-zinc-950/60"
                    )}
                  >
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                      <MapPin className="h-3.5 w-3.5" />
                      GPS Tags
                    </div>
                    <div
                      className={cn(
                        "mt-1 text-xs font-semibold",
                        loaded.report.hasGps
                          ? "text-red-700 dark:text-red-300"
                          : "text-emerald-700 dark:text-emerald-400"
                      )}
                    >
                      {loaded.report.hasGps ? "Detected!" : "None"}
                    </div>
                  </div>

                  <div
                    className={cn(
                      "rounded-xl border p-2.5",
                      loaded.report.hasXmp || loaded.report.hasIptc
                        ? "border-amber-200 bg-amber-50/70 dark:border-amber-900/70 dark:bg-amber-950/40"
                        : "border-zinc-200 bg-zinc-50/70 dark:border-zinc-800 dark:bg-zinc-950/60"
                    )}
                  >
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                      <FileWarning className="h-3.5 w-3.5" />
                      XMP / IPTC
                    </div>
                    <div
                      className={cn(
                        "mt-1 text-xs font-semibold",
                        loaded.report.hasXmp || loaded.report.hasIptc
                          ? "text-amber-800 dark:text-amber-300"
                          : "text-emerald-700 dark:text-emerald-400"
                      )}
                    >
                      {loaded.report.hasXmp && loaded.report.hasIptc
                        ? "XMP + IPTC"
                        : loaded.report.hasXmp
                          ? "XMP found"
                          : loaded.report.hasIptc
                            ? "IPTC found"
                            : "None"}
                    </div>
                  </div>

                  <div
                    className={cn(
                      "rounded-xl border p-2.5",
                      loaded.report.hasCommentsOrText
                        ? "border-amber-200 bg-amber-50/70 dark:border-amber-900/70 dark:bg-amber-950/40"
                        : "border-zinc-200 bg-zinc-50/70 dark:border-zinc-800 dark:bg-zinc-950/60"
                    )}
                  >
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                      <FileWarning className="h-3.5 w-3.5" />
                      Text Chunks
                    </div>
                    <div
                      className={cn(
                        "mt-1 text-xs font-semibold",
                        loaded.report.hasCommentsOrText
                          ? "text-amber-800 dark:text-amber-300"
                          : "text-emerald-700 dark:text-emerald-400"
                      )}
                    >
                      {loaded.report.hasCommentsOrText ? "Detected" : "None"}
                    </div>
                  </div>
                </div>

                {/* Extracted Metadata Tags Table */}
                {loaded.report.tags.length > 0 ? (
                  <div className="mt-4 overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800">
                    <div className="border-b border-zinc-200 bg-zinc-50 px-3 py-2 text-[11px] font-semibold text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950/70 dark:text-zinc-400">
                      Parsed Metadata Fields ({loaded.report.tags.length})
                    </div>
                    <div className="divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
                      {loaded.report.tags.map((tag) => (
                        <div
                          key={`${tag.label}-${tag.value}`}
                          className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                        >
                          <span className="shrink-0 font-medium text-zinc-600 dark:text-zinc-400">
                            {tag.label}
                          </span>
                          <span
                            className={cn(
                              "truncate font-mono text-[11px]",
                              tag.sensitive
                                ? "font-semibold text-red-700 dark:text-red-300"
                                : "text-zinc-900 dark:text-zinc-100"
                            )}
                          >
                            {tag.value}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
                    No readable camera, GPS, author, or text metadata fields
                    were parsed from the file headers.
                  </p>
                )}
              </div>

              {/* Clean Re-encode Controls & One-Click Download */}
              <div className="space-y-4 rounded-xl border border-zinc-200 bg-zinc-50/80 p-4 dark:border-zinc-800 dark:bg-zinc-950/60">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                    Clean Canvas Re-Encode
                  </span>
                  {cleaning ? (
                    <span className="inline-flex items-center gap-1.5 text-xs text-zinc-500">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Stripping metadata…
                    </span>
                  ) : cleaned && verifiedClean ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:border-emerald-900/70 dark:bg-emerald-950/70 dark:text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Verified Clean · 0 EXIF · 0 GPS
                    </span>
                  ) : null}
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <span className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                      Output Format
                    </span>
                    <div className="grid grid-cols-4 gap-1.5">
                      {(
                        [
                          { id: "auto", label: "Match" },
                          { id: "image/jpeg", label: "JPEG" },
                          { id: "image/png", label: "PNG" },
                          { id: "image/webp", label: "WebP" },
                        ] as const
                      ).map((opt) => {
                        const active = formatChoice === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setFormatChoice(opt.id)}
                            className={cn(
                              "rounded-lg border px-2 py-1.5 text-xs font-semibold transition-colors",
                              active
                                ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                                : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
                            )}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px]">
                      <label
                        htmlFor="exif-clean-quality"
                        className="font-medium text-zinc-500 dark:text-zinc-400"
                      >
                        Re-encode Quality
                      </label>
                      <span className="font-mono text-zinc-600 dark:text-zinc-300">
                        {isLosslessOutput ? "Lossless" : `${quality}%`}
                      </span>
                    </div>
                    <input
                      id="exif-clean-quality"
                      type="range"
                      min={60}
                      max={100}
                      step={1}
                      disabled={isLosslessOutput}
                      value={quality}
                      onChange={(event) =>
                        setQuality(Number(event.target.value))
                      }
                      className="mt-2 w-full accent-zinc-950 disabled:cursor-not-allowed disabled:opacity-40 dark:accent-zinc-100"
                    />
                  </div>
                </div>

                {cleaned ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                    <span className="font-mono">{cleaned.filename}</span>
                    <span className="font-mono">
                      {formatBytes(loaded.file.size)} →{" "}
                      <strong className="text-zinc-800 dark:text-zinc-200">
                        {formatBytes(cleaned.sizeBytes)}
                      </strong>
                    </span>
                  </div>
                ) : null}

                <button
                  type="button"
                  disabled={!cleaned || cleaning}
                  onClick={() => {
                    if (!cleaned) return;
                    triggerBlobDownload(cleaned.blob, cleaned.filename);
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-950 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
                >
                  <Download className="h-4 w-4" />
                  Strip Metadata &amp; Download Clean Image
                  {cleaned ? ` (${formatBytes(cleaned.sizeBytes)})` : ""}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
