"use client";

import { useState, useSyncExternalStore } from "react";
import {
  CheckCircle2,
  Download,
  Loader2,
  RotateCcw,
} from "lucide-react";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { cn } from "@/lib/utils";

type DocumentType =
  | "Lab Record"
  | "Assignment"
  | "Mini Project"
  | "Seminar Report";

interface SavedProfileDefaults {
  collegeName: string;
  department: string;
  studentName: string;
  rollNumber: string;
  semester: string;
}

const DOCUMENT_TYPES: readonly DocumentType[] = [
  "Lab Record",
  "Assignment",
  "Mini Project",
  "Seminar Report",
];

const STORAGE_KEY = "campuskit:cover-page-defaults:v1";

const DEFAULT_PROFILE: SavedProfileDefaults = {
  collegeName: "National Institute of Technology",
  department: "Department of Computer Science & Engineering",
  studentName: "Aarav Sharma",
  rollNumber: "22CS048",
  semester: "Semester V · 3rd Year",
};

let profileCache: SavedProfileDefaults | null = null;
const profileListeners = new Set<() => void>();

function readProfileFromStorage(): SavedProfileDefaults {
  if (typeof window === "undefined") return DEFAULT_PROFILE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PROFILE;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return DEFAULT_PROFILE;
    const rec = parsed as Record<string, unknown>;
    return {
      collegeName:
        typeof rec.collegeName === "string"
          ? rec.collegeName
          : DEFAULT_PROFILE.collegeName,
      department:
        typeof rec.department === "string"
          ? rec.department
          : DEFAULT_PROFILE.department,
      studentName:
        typeof rec.studentName === "string"
          ? rec.studentName
          : DEFAULT_PROFILE.studentName,
      rollNumber:
        typeof rec.rollNumber === "string"
          ? rec.rollNumber
          : DEFAULT_PROFILE.rollNumber,
      semester:
        typeof rec.semester === "string"
          ? rec.semester
          : DEFAULT_PROFILE.semester,
    };
  } catch {
    return DEFAULT_PROFILE;
  }
}

function getProfileSnapshot(): SavedProfileDefaults {
  if (profileCache === null) {
    profileCache = readProfileFromStorage();
  }
  return profileCache;
}

function getServerProfileSnapshot(): SavedProfileDefaults {
  return DEFAULT_PROFILE;
}

function emitProfileChange() {
  for (const listener of profileListeners) {
    listener();
  }
}

function updateProfileStore(
  updater: (current: SavedProfileDefaults) => SavedProfileDefaults
) {
  const next = updater(getProfileSnapshot());
  profileCache = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  emitProfileChange();
}

function subscribeProfile(listener: () => void) {
  profileListeners.add(listener);
  const handleStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) {
      profileCache = readProfileFromStorage();
      emitProfileChange();
    }
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", handleStorage);
  }
  return () => {
    profileListeners.delete(listener);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", handleStorage);
    }
  };
}

function sanitizeWinAnsi(input: string): string {
  return input
    .replaceAll("·", " - ")
    .replaceAll("—", "-")
    .replaceAll("–", "-")
    .replaceAll("’", "'")
    .replaceAll("“", '"')
    .replaceAll("”", '"')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "")
    .trim();
}

function wrapTextToLines(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string[] {
  const clean = sanitizeWinAnsi(text);
  if (!clean) return [];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function getTodayFormatted(): string {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

async function generateCoverPagePdf(data: {
  collegeName: string;
  department: string;
  docType: DocumentType;
  subject: string;
  experimentTitle: string;
  studentName: string;
  rollNumber: string;
  semester: string;
  facultyName: string;
  date: string;
}): Promise<Uint8Array> {
  const A4_W = 595.28;
  const A4_H = 841.89;
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([A4_W, A4_H]);

  const timesRegular = await pdfDoc.embedFont(StandardFonts.TimesRoman);
  const timesBold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
  const timesItalic = await pdfDoc.embedFont(StandardFonts.TimesRomanItalic);

  const inkDark = rgb(0.08, 0.09, 0.12);
  const inkMuted = rgb(0.32, 0.34, 0.38);
  const accentRule = rgb(0.16, 0.18, 0.22);
  const lightRule = rgb(0.75, 0.77, 0.8);

  // White paper background
  page.drawRectangle({
    x: 0,
    y: 0,
    width: A4_W,
    height: A4_H,
    color: rgb(1, 1, 1),
  });

  // Classic double border
  const outerMargin = 32;
  const innerMargin = 39;
  page.drawRectangle({
    x: outerMargin,
    y: outerMargin,
    width: A4_W - outerMargin * 2,
    height: A4_H - outerMargin * 2,
    borderColor: accentRule,
    borderWidth: 2.2,
  });
  page.drawRectangle({
    x: innerMargin,
    y: innerMargin,
    width: A4_W - innerMargin * 2,
    height: A4_H - innerMargin * 2,
    borderColor: accentRule,
    borderWidth: 0.75,
  });

  const contentMaxW = A4_W - 120;
  const drawCenteredLines = (
    lines: string[],
    startY: number,
    font: PDFFont,
    size: number,
    lineHeight: number,
    color = inkDark
  ): number => {
    let y = startY;
    for (const line of lines) {
      const w = font.widthOfTextAtSize(line, size);
      page.drawText(line, {
        x: (A4_W - w) / 2,
        y,
        size,
        font,
        color,
      });
      y -= lineHeight;
    }
    return y;
  };

  let cursorY = A4_H - 96;

  // College / University Name
  const collegeLines = wrapTextToLines(
    data.collegeName.toUpperCase() || "UNIVERSITY / COLLEGE NAME",
    timesBold,
    19,
    contentMaxW
  );
  cursorY = drawCenteredLines(collegeLines, cursorY, timesBold, 19, 25, inkDark);
  cursorY -= 4;

  // Department
  const deptLines = wrapTextToLines(
    data.department || "Department Name",
    timesItalic,
    13,
    contentMaxW
  );
  cursorY = drawCenteredLines(deptLines, cursorY, timesItalic, 13, 18, inkMuted);

  // Top decorative divider
  cursorY -= 12;
  page.drawLine({
    start: { x: 110, y: cursorY },
    end: { x: A4_W - 110, y: cursorY },
    thickness: 1,
    color: accentRule,
  });
  page.drawLine({
    start: { x: 160, y: cursorY - 4 },
    end: { x: A4_W - 160, y: cursorY - 4 },
    thickness: 0.5,
    color: lightRule,
  });

  // Document Type Badge
  cursorY -= 66;
  const docTypeText = sanitizeWinAnsi(data.docType).toUpperCase();
  const docTypeW = timesBold.widthOfTextAtSize(docTypeText, 12);
  const badgeW = Math.max(150, docTypeW + 38);
  const badgeH = 28;
  page.drawRectangle({
    x: (A4_W - badgeW) / 2,
    y: cursorY - 8,
    width: badgeW,
    height: badgeH,
    borderColor: accentRule,
    borderWidth: 1,
    color: rgb(0.97, 0.97, 0.98),
  });
  page.drawText(docTypeText, {
    x: (A4_W - docTypeW) / 2,
    y: cursorY + 2,
    size: 12,
    font: timesBold,
    color: inkDark,
  });

  // Experiment / Assignment Title
  cursorY -= 62;
  const titleLines = wrapTextToLines(
    data.experimentTitle || "Experiment / Assignment Title",
    timesBold,
    22,
    contentMaxW
  );
  cursorY = drawCenteredLines(titleLines, cursorY, timesBold, 22, 30, inkDark);

  // Subject Code & Title
  cursorY -= 18;
  const onLabel = "Submitted in partial fulfillment for the course";
  cursorY = drawCenteredLines(
    [onLabel],
    cursorY,
    timesItalic,
    11,
    18,
    inkMuted
  );

  const subjectLines = wrapTextToLines(
    data.subject || "Subject Code & Course Title",
    timesBold,
    14.5,
    contentMaxW
  );
  drawCenteredLines(subjectLines, cursorY - 4, timesBold, 14.5, 21, inkDark);

  // Bottom submission details grid
  const boxTopY = 278;
  page.drawLine({
    start: { x: 74, y: boxTopY },
    end: { x: A4_W - 74, y: boxTopY },
    thickness: 0.75,
    color: lightRule,
  });

  const leftColX = 78;
  const rightColX = A4_W / 2 + 18;
  const colMaxW = A4_W / 2 - 96;

  // Left Column: Submitted By
  page.drawText("SUBMITTED BY", {
    x: leftColX,
    y: boxTopY - 26,
    size: 10,
    font: timesBold,
    color: inkMuted,
  });

  const drawField = (
    x: number,
    y: number,
    label: string,
    value: string
  ): number => {
    page.drawText(label, {
      x,
      y,
      size: 9.5,
      font: timesRegular,
      color: inkMuted,
    });
    const wrapped = wrapTextToLines(value || "—", timesBold, 11.5, colMaxW);
    let nextY = y - 15;
    for (const line of wrapped.slice(0, 2)) {
      page.drawText(line, {
        x,
        y: nextY,
        size: 11.5,
        font: timesBold,
        color: inkDark,
      });
      nextY -= 15;
    }
    return nextY - 8;
  };

  let leftY = boxTopY - 48;
  leftY = drawField(leftColX, leftY, "Student Name", data.studentName);
  leftY = drawField(leftColX, leftY, "Register / Roll No.", data.rollNumber);
  drawField(leftColX, leftY, "Semester / Year", data.semester);

  // Right Column: Submitted To
  page.drawText("SUBMITTED TO", {
    x: rightColX,
    y: boxTopY - 26,
    size: 10,
    font: timesBold,
    color: inkMuted,
  });

  let rightY = boxTopY - 48;
  rightY = drawField(rightColX, rightY, "Faculty / Guide", data.facultyName);
  drawField(rightColX, rightY, "Date of Submission", data.date);

  // Signature line at bottom
  const sigY = 82;
  page.drawLine({
    start: { x: leftColX, y: sigY },
    end: { x: leftColX + 150, y: sigY },
    thickness: 0.7,
    color: lightRule,
  });
  page.drawText("Student Signature", {
    x: leftColX + 34,
    y: sigY - 14,
    size: 9,
    font: timesItalic,
    color: inkMuted,
  });

  page.drawLine({
    start: { x: A4_W - 78 - 150, y: sigY },
    end: { x: A4_W - 78, y: sigY },
    thickness: 0.7,
    color: lightRule,
  });
  page.drawText("Faculty Signature", {
    x: A4_W - 78 - 114,
    y: sigY - 14,
    size: 9,
    font: timesItalic,
    color: inkMuted,
  });

  return pdfDoc.save();
}

export default function PdfCoverPageTool() {
  const profile = useSyncExternalStore(
    subscribeProfile,
    getProfileSnapshot,
    getServerProfileSnapshot
  );

  const [docType, setDocType] = useState<DocumentType>("Lab Record");
  const [subject, setSubject] = useState(
    "CS304 · Operating Systems Laboratory"
  );
  const [experimentTitle, setExperimentTitle] = useState(
    "Experiment 4: CPU Scheduling Algorithms & Process Synchronization"
  );
  const [facultyName, setFacultyName] = useState("Dr. Meera Nair");
  const [date, setDate] = useState(() => getTodayFormatted());
  const [isExporting, setIsExporting] = useState(false);
  const [downloadedNotice, setDownloadedNotice] = useState(false);

  const updateProfileField = <K extends keyof SavedProfileDefaults>(
    key: K,
    value: SavedProfileDefaults[K]
  ) => {
    updateProfileStore((prev) => ({ ...prev, [key]: value }));
  };

  const handleResetDefaults = () => {
    updateProfileStore(() => DEFAULT_PROFILE);
  };

  const handleDownloadPdf = async () => {
    setIsExporting(true);
    setDownloadedNotice(false);
    try {
      const pdfBytes = await generateCoverPagePdf({
        collegeName: profile.collegeName,
        department: profile.department,
        docType,
        subject,
        experimentTitle,
        studentName: profile.studentName,
        rollNumber: profile.rollNumber,
        semester: profile.semester,
        facultyName,
        date,
      });

      const arrayBuffer = pdfBytes.buffer.slice(
        pdfBytes.byteOffset,
        pdfBytes.byteOffset + pdfBytes.byteLength
      ) as ArrayBuffer;
      const blob = new Blob([arrayBuffer], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);

      const safeRoll = profile.rollNumber
        .trim()
        .replace(/[^A-Za-z0-9_-]+/g, "");
      const safeType = docType.toLowerCase().replace(/\s+/g, "-");
      const filename = safeRoll
        ? `cover-page-${safeType}-${safeRoll}.pdf`
        : `cover-page-${safeType}.pdf`;

      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setDownloadedNotice(true);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="space-y-5 lg:col-span-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              Cover Page Details
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              College, department, name, roll no., and semester are remembered
              locally in your browser.
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-600 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
          >
            <RotateCcw className="h-3 w-3" />
            Reset Defaults
          </button>
        </div>

        <div className="space-y-3.5 rounded-2xl border border-zinc-200 bg-zinc-50/60 p-4 dark:border-zinc-800 dark:bg-zinc-950/50">
          <div>
            <label
              htmlFor="cover-college"
              className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
            >
              University / College Name
            </label>
            <input
              id="cover-college"
              type="text"
              value={profile.collegeName}
              onChange={(event) =>
                updateProfileField("collegeName", event.target.value)
              }
              placeholder="e.g. National Institute of Technology"
              className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-950 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
            />
          </div>

          <div>
            <label
              htmlFor="cover-department"
              className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
            >
              Department
            </label>
            <input
              id="cover-department"
              type="text"
              value={profile.department}
              onChange={(event) =>
                updateProfileField("department", event.target.value)
              }
              placeholder="e.g. Department of Computer Science & Engineering"
              className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-950 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
            />
          </div>

          <div className="space-y-1.5">
            <span className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
              Document Type
            </span>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {DOCUMENT_TYPES.map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setDocType(type)}
                  className={cn(
                    "rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors",
                    docType === type
                      ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                      : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
                  )}
                >
                  {type}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="cover-subject"
              className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
            >
              Subject Code &amp; Title
            </label>
            <input
              id="cover-subject"
              type="text"
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
              placeholder="e.g. CS304 · Operating Systems Laboratory"
              className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-950 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
            />
          </div>

          <div>
            <label
              htmlFor="cover-exp-title"
              className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
            >
              Experiment / Assignment Title
            </label>
            <textarea
              id="cover-exp-title"
              rows={2}
              value={experimentTitle}
              onChange={(event) => setExperimentTitle(event.target.value)}
              placeholder="e.g. Experiment 4: CPU Scheduling Algorithms"
              className="mt-1 w-full resize-none rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-950 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="cover-student-name"
                className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
              >
                Student Name
              </label>
              <input
                id="cover-student-name"
                type="text"
                value={profile.studentName}
                onChange={(event) =>
                  updateProfileField("studentName", event.target.value)
                }
                placeholder="Your full name"
                className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-950 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div>
              <label
                htmlFor="cover-roll"
                className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
              >
                Register / Roll No.
              </label>
              <input
                id="cover-roll"
                type="text"
                value={profile.rollNumber}
                onChange={(event) =>
                  updateProfileField("rollNumber", event.target.value)
                }
                placeholder="e.g. 22CS048"
                className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-xs text-zinc-950 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label
                htmlFor="cover-sem"
                className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
              >
                Semester / Year
              </label>
              <input
                id="cover-sem"
                type="text"
                value={profile.semester}
                onChange={(event) =>
                  updateProfileField("semester", event.target.value)
                }
                placeholder="e.g. Sem V · 3rd Year"
                className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-950 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div>
              <label
                htmlFor="cover-faculty"
                className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
              >
                Submitted To (Faculty)
              </label>
              <input
                id="cover-faculty"
                type="text"
                value={facultyName}
                onChange={(event) => setFacultyName(event.target.value)}
                placeholder="e.g. Dr. Meera Nair"
                className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-950 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div>
              <label
                htmlFor="cover-date"
                className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
              >
                Date
              </label>
              <input
                id="cover-date"
                type="text"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                placeholder="e.g. 06 December 2026"
                className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-950 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>
          </div>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            disabled={isExporting}
            onClick={handleDownloadPdf}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-950 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
          >
            {isExporting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Generating A4 PDF…
              </>
            ) : (
              <>
                <Download className="h-4 w-4" />
                Download Print-Ready A4 PDF
              </>
            )}
          </button>

          {downloadedNotice ? (
            <div className="flex items-center justify-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" />
              A4 cover page PDF downloaded.
            </div>
          ) : null}
        </div>
      </div>

      <div className="lg:col-span-6">
        <div className="rounded-2xl border border-zinc-200 bg-zinc-100/80 p-4 sm:p-5 dark:border-zinc-800 dark:bg-zinc-950/70">
          <div className="mb-3 flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
            <span className="font-semibold text-zinc-700 dark:text-zinc-300">
              Live A4 Preview
            </span>
            <span className="font-mono text-[11px]">210 × 297 mm</span>
          </div>

          <div className="mx-auto aspect-[210/297] w-full max-w-[430px] rounded-sm bg-white p-4 text-zinc-900 shadow-md">
            <div className="flex h-full w-full flex-col border-[2px] border-zinc-900 p-1">
              <div className="flex h-full w-full flex-col justify-between border border-zinc-700 px-5 py-6 font-serif">
                <div className="space-y-1.5 text-center">
                  <div className="text-[13px] font-bold tracking-wide text-zinc-950 uppercase sm:text-[15px]">
                    {profile.collegeName || "UNIVERSITY / COLLEGE NAME"}
                  </div>
                  <div className="text-[10px] italic text-zinc-600 sm:text-[11px]">
                    {profile.department || "Department Name"}
                  </div>
                  <div className="mx-auto mt-2.5 w-3/4 border-t border-zinc-800 pt-0.5">
                    <div className="mx-auto w-2/3 border-t border-zinc-300" />
                  </div>
                </div>

                <div className="my-auto space-y-4 py-4 text-center">
                  <div className="inline-block border border-zinc-800 bg-zinc-50 px-4 py-1 text-[10px] font-bold tracking-[0.14em] text-zinc-900 uppercase">
                    {docType}
                  </div>

                  <div className="px-2 text-[15px] leading-snug font-bold text-zinc-950 sm:text-[17px]">
                    {experimentTitle || "Experiment / Assignment Title"}
                  </div>

                  <div className="space-y-1">
                    <div className="text-[9.5px] italic text-zinc-500">
                      Submitted in partial fulfillment for the course
                    </div>
                    <div className="text-[11.5px] font-bold text-zinc-900 sm:text-[12.5px]">
                      {subject || "Subject Code & Course Title"}
                    </div>
                  </div>
                </div>

                <div className="space-y-5">
                  <div className="grid grid-cols-2 gap-4 border-t border-zinc-300 pt-3.5 text-left">
                    <div className="space-y-1.5">
                      <div className="text-[8.5px] font-bold tracking-wider text-zinc-500 uppercase">
                        Submitted By
                      </div>
                      <div>
                        <div className="text-[8px] text-zinc-500">
                          Student Name
                        </div>
                        <div className="text-[10px] font-bold text-zinc-950">
                          {profile.studentName || "—"}
                        </div>
                      </div>
                      <div>
                        <div className="text-[8px] text-zinc-500">
                          Register / Roll No.
                        </div>
                        <div className="text-[10px] font-bold text-zinc-950">
                          {profile.rollNumber || "—"}
                        </div>
                      </div>
                      <div>
                        <div className="text-[8px] text-zinc-500">
                          Semester / Year
                        </div>
                        <div className="text-[10px] font-bold text-zinc-950">
                          {profile.semester || "—"}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="text-[8.5px] font-bold tracking-wider text-zinc-500 uppercase">
                        Submitted To
                      </div>
                      <div>
                        <div className="text-[8px] text-zinc-500">
                          Faculty / Guide
                        </div>
                        <div className="text-[10px] font-bold text-zinc-950">
                          {facultyName || "—"}
                        </div>
                      </div>
                      <div>
                        <div className="text-[8px] text-zinc-500">
                          Date of Submission
                        </div>
                        <div className="text-[10px] font-bold text-zinc-950">
                          {date || "—"}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-8 pt-4 text-center text-[8.5px] italic text-zinc-500">
                    <div className="border-t border-zinc-300 pt-1">
                      Student Signature
                    </div>
                    <div className="border-t border-zinc-300 pt-1">
                      Faculty Signature
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
