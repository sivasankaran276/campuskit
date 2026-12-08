"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  GraduationCap,
  Plus,
  RotateCcw,
  Sparkles,
  Target,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/utils";

type ActiveTab = "sgpa" | "whatif";

interface GradePreset {
  code: string;
  display: string;
  label: string;
  points: number;
}

interface CourseRow {
  id: string;
  name: string;
  credits: number;
  gradeCode: string;
  gradePoints: number;
}

const GRADE_SCALE: readonly GradePreset[] = [
  { code: "S/O", display: "S / O", label: "S / O (Outstanding)", points: 10 },
  { code: "A+/A", display: "A+ / A", label: "A+ / A (Excellent)", points: 9 },
  { code: "A/B", display: "A / B", label: "A / B (Very Good)", points: 8 },
  { code: "B+/C", display: "B+ / C", label: "B+ / C (Good)", points: 7 },
  { code: "B/D", display: "B / D", label: "B / D (Above Average)", points: 6 },
  { code: "C/E", display: "C / E", label: "C / E (Average)", points: 5 },
  { code: "F", display: "F", label: "F (Fail / Backlog)", points: 0 },
];

const LEGACY_GRADE_CODE_MAP: Record<string, string> = {
  "A+": "A+/A",
  A: "A/B",
  "B+": "B+/C",
  B: "B/D",
  C: "C/E",
};

const VALID_GRADE_CODES = new Set<string>([
  ...GRADE_SCALE.map((item) => item.code),
  "CUSTOM",
]);

const QUICK_CGPA_TARGETS = [7.5, 8.0, 8.5, 9.0, 9.5] as const;

const SAMPLE_COURSES: CourseRow[] = [
  {
    id: "sample-1",
    name: "Data Structures & Algorithms",
    credits: 4,
    gradeCode: "S/O",
    gradePoints: 10,
  },
  {
    id: "sample-2",
    name: "Operating Systems",
    credits: 4,
    gradeCode: "A+/A",
    gradePoints: 9,
  },
  {
    id: "sample-3",
    name: "Database Management Systems",
    credits: 3,
    gradeCode: "A/B",
    gradePoints: 8,
  },
  {
    id: "sample-4",
    name: "Computer Networks Lab",
    credits: 2,
    gradeCode: "S/O",
    gradePoints: 10,
  },
];

const STORAGE_KEY = "campuskit:cgpa-sgpa-courses";
const SERVER_COURSES: CourseRow[] = [];
let clientCoursesCache: CourseRow[] | null = null;
const courseListeners = new Set<() => void>();

function clampGradePoints(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(10, Math.round(value * 100) / 100));
}

function clampCredits(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(30, Math.round(value * 10) / 10));
}

function findGradeCodeForPoints(points: number): string {
  const match = GRADE_SCALE.find((item) => item.points === points);
  return match ? match.code : "CUSTOM";
}

function migrateGradeCode(rawCode: unknown, gradePoints: number): string {
  if (typeof rawCode !== "string") {
    return findGradeCodeForPoints(gradePoints);
  }
  const trimmed = rawCode.trim();
  if (!trimmed) {
    return findGradeCodeForPoints(gradePoints);
  }
  if (trimmed in LEGACY_GRADE_CODE_MAP) {
    return LEGACY_GRADE_CODE_MAP[trimmed];
  }
  if (VALID_GRADE_CODES.has(trimmed)) {
    return trimmed;
  }
  return findGradeCodeForPoints(gradePoints);
}

function sanitizeCourses(raw: unknown): CourseRow[] {
  if (!Array.isArray(raw)) return [];
  const valid: CourseRow[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const id = typeof record.id === "string" ? record.id : "";
    const name = typeof record.name === "string" ? record.name : "";
    const credits =
      typeof record.credits === "number" ? clampCredits(record.credits) : 3;
    const gradePoints =
      typeof record.gradePoints === "number"
        ? clampGradePoints(record.gradePoints)
        : 8;
    const gradeCode = migrateGradeCode(record.gradeCode, gradePoints);
    if (id) {
      valid.push({ id, name, credits, gradeCode, gradePoints });
    }
  }
  return valid;
}

function readCoursesFromStorage(): CourseRow[] {
  if (typeof window === "undefined") return SERVER_COURSES;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) {
      return SAMPLE_COURSES;
    }
    return sanitizeCourses(JSON.parse(raw));
  } catch {
    return SAMPLE_COURSES;
  }
}

function getCoursesSnapshot(): CourseRow[] {
  if (clientCoursesCache === null) {
    clientCoursesCache = readCoursesFromStorage();
  }
  return clientCoursesCache;
}

function getServerCoursesSnapshot(): CourseRow[] {
  return SERVER_COURSES;
}

function emitCoursesChange() {
  for (const listener of courseListeners) {
    listener();
  }
}

function updateCoursesStore(updater: (current: CourseRow[]) => CourseRow[]) {
  const current = getCoursesSnapshot();
  const next = updater(current);
  clientCoursesCache = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  emitCoursesChange();
}

function subscribeCourses(listener: () => void) {
  courseListeners.add(listener);
  const handleStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) {
      clientCoursesCache = readCoursesFromStorage();
      emitCoursesChange();
    }
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", handleStorage);
  }
  return () => {
    courseListeners.delete(listener);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", handleStorage);
    }
  };
}

function createRowId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `course-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function SgpaGauge({ sgpa, hasCredits }: { sgpa: number; hasCredits: boolean }) {
  const radius = 56;
  const stroke = 10;
  const normalizedRadius = radius - stroke / 2;
  const circumference = normalizedRadius * 2 * Math.PI;
  const clamped = hasCredits ? Math.max(0, Math.min(10, sgpa)) : 0;
  const strokeDashoffset = circumference - (clamped / 10) * circumference;

  const strokeClass = !hasCredits
    ? "stroke-zinc-300 dark:stroke-zinc-700"
    : sgpa >= 8.5
      ? "stroke-emerald-500 dark:stroke-emerald-400"
      : sgpa >= 7.0
        ? "stroke-blue-500 dark:stroke-blue-400"
        : sgpa >= 5.5
          ? "stroke-amber-500 dark:stroke-amber-400"
          : "stroke-red-500 dark:stroke-red-400";

  return (
    <div className="relative flex h-32 w-32 shrink-0 items-center justify-center">
      <svg
        width={radius * 2}
        height={radius * 2}
        viewBox={`0 0 ${radius * 2} ${radius * 2}`}
        className="-rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={radius}
          cy={radius}
          r={normalizedRadius}
          fill="transparent"
          strokeWidth={stroke}
          className="stroke-zinc-200/90 dark:stroke-zinc-800"
        />
        <circle
          cx={radius}
          cy={radius}
          r={normalizedRadius}
          fill="transparent"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          style={{ strokeDashoffset }}
          className={cn("transition-[stroke-dashoffset] duration-300", strokeClass)}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-mono text-2xl font-bold tracking-tight text-zinc-950 tabular-nums dark:text-zinc-50">
          {hasCredits ? sgpa.toFixed(2) : "—"}
        </span>
        <span className="mt-0.5 text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
          out of 10.0
        </span>
      </div>
    </div>
  );
}

export default function CgpaWhatIfSimulatorTool() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("sgpa");

  // --- Tab 1: Persisted SGPA Builder ---
  const courses = useSyncExternalStore(
    subscribeCourses,
    getCoursesSnapshot,
    getServerCoursesSnapshot
  );

  const [newName, setNewName] = useState("");
  const [newCredits, setNewCredits] = useState(4);
  const [newGradeCode, setNewGradeCode] = useState("A+/A");
  const [newGradePoints, setNewGradePoints] = useState(9);

  // --- Tab 2: CGPA What-If Target Simulator ---
  const [currentCgpa, setCurrentCgpa] = useState(7.85);
  const [completedCredits, setCompletedCredits] = useState(80);
  const [remainingCredits, setRemainingCredits] = useState(40);
  const [targetCgpa, setTargetCgpa] = useState(8.5);

  const sgpaSummary = useMemo(() => {
    let totalCredits = 0;
    let weightedPoints = 0;
    let failedCount = 0;

    for (const course of courses) {
      totalCredits += course.credits;
      weightedPoints += course.credits * course.gradePoints;
      if (course.gradePoints === 0 && course.credits > 0) {
        failedCount += 1;
      }
    }

    const sgpa = totalCredits > 0 ? weightedPoints / totalCredits : 0;
    return {
      totalCredits,
      weightedPoints,
      sgpa,
      failedCount,
    };
  }, [courses]);

  const whatIf = useMemo(() => {
    const safeCurrent = Math.max(0, Math.min(10, currentCgpa || 0));
    const safeCompleted = Math.max(0, completedCredits || 0);
    const safeRemaining = Math.max(0, remainingCredits || 0);
    const safeTarget = Math.max(0, Math.min(10, targetCgpa || 0));
    const totalCredits = safeCompleted + safeRemaining;

    if (safeRemaining <= 0) {
      return {
        status: "no-remaining" as const,
        requiredSgpa: null,
        maxAchievableCgpa: safeCurrent,
        minPossibleCgpa: safeCurrent,
        totalCredits,
        gapFromMax: safeTarget - safeCurrent,
      };
    }

    const currentPoints = safeCurrent * safeCompleted;
    const maxAchievableCgpa = (currentPoints + 10 * safeRemaining) / totalCredits;
    const minPossibleCgpa = currentPoints / totalCredits;
    const requiredSgpa =
      (safeTarget * totalCredits - currentPoints) / safeRemaining;

    let status: "achieved" | "comfortable" | "challenging" | "tight" | "impossible";
    if (requiredSgpa <= 0) {
      status = "achieved";
    } else if (requiredSgpa <= 8.0) {
      status = "comfortable";
    } else if (requiredSgpa <= 9.2) {
      status = "challenging";
    } else if (requiredSgpa <= 10.0) {
      status = "tight";
    } else {
      status = "impossible";
    }

    return {
      status,
      requiredSgpa,
      maxAchievableCgpa,
      minPossibleCgpa,
      totalCredits,
      gapFromMax: Math.max(0, safeTarget - maxAchievableCgpa),
    };
  }, [currentCgpa, completedCredits, remainingCredits, targetCgpa]);

  const handleAddCourse = useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const trimmed = newName.trim() || `Subject ${courses.length + 1}`;
      const credits = clampCredits(newCredits);
      const gradePoints = clampGradePoints(newGradePoints);
      const gradeCode =
        newGradeCode === "CUSTOM"
          ? findGradeCodeForPoints(gradePoints)
          : newGradeCode;

      updateCoursesStore((prev) => [
        ...prev,
        {
          id: createRowId(),
          name: trimmed,
          credits,
          gradeCode,
          gradePoints,
        },
      ]);
      setNewName("");
    },
    [newName, newCredits, newGradeCode, newGradePoints, courses.length]
  );

  const handleUpdateCourse = (
    id: string,
    patch: Partial<Omit<CourseRow, "id">>
  ) => {
    updateCoursesStore((prev) =>
      prev.map((row) => (row.id === id ? { ...row, ...patch } : row))
    );
  };

  const handleDeleteCourse = (id: string) => {
    updateCoursesStore((prev) => prev.filter((row) => row.id !== id));
  };

  const handleClearCourses = () => {
    updateCoursesStore(() => []);
  };

  const handleLoadSample = () => {
    updateCoursesStore(() =>
      SAMPLE_COURSES.map((row) => ({ ...row, id: createRowId() }))
    );
  };

  return (
    <div className="space-y-6">
      {/* Tab Bar */}
      <div
        role="tablist"
        aria-label="CGPA and SGPA tools"
        className="no-scrollbar inline-flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto whitespace-nowrap rounded-xl border border-zinc-200 bg-zinc-100/80 p-1 dark:border-zinc-800 dark:bg-zinc-900"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "sgpa"}
          onClick={() => setActiveTab("sgpa")}
          className={cn(
            "inline-flex shrink-0 items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap transition-all sm:text-sm",
            activeTab === "sgpa"
              ? "bg-white text-zinc-950 shadow-2xs dark:bg-zinc-800 dark:text-zinc-50"
              : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
          )}
        >
          <Calculator className="h-4 w-4 shrink-0" />
          SGPA Builder
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "whatif"}
          onClick={() => setActiveTab("whatif")}
          className={cn(
            "inline-flex shrink-0 items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap transition-all sm:text-sm",
            activeTab === "whatif"
              ? "bg-white text-zinc-950 shadow-2xs dark:bg-zinc-800 dark:text-zinc-50"
              : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
          )}
        >
          <Target className="h-4 w-4 shrink-0" />
          CGPA What-If Simulator
        </button>
      </div>

      {activeTab === "sgpa" ? (
        <div className="space-y-6">
          {/* Live SGPA Summary Card */}
          <div className="grid gap-5 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-5 md:grid-cols-12 dark:border-zinc-800 dark:bg-zinc-950/60">
            <div className="flex flex-col items-center gap-5 sm:flex-row md:col-span-7">
              <SgpaGauge
                sgpa={sgpaSummary.sgpa}
                hasCredits={sgpaSummary.totalCredits > 0}
              />
              <div className="space-y-2 text-center sm:text-left">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
                  <GraduationCap className="h-3.5 w-3.5" />
                  10-Point University Scale · Saved Locally
                </span>
                <h2 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                  {sgpaSummary.totalCredits > 0 ? (
                    <>
                      Current Semester SGPA:{" "}
                      <span className="font-mono tabular-nums">
                        {sgpaSummary.sgpa.toFixed(2)}
                      </span>
                    </>
                  ) : (
                    "Add your subjects to calculate SGPA"
                  )}
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {sgpaSummary.totalCredits > 0 ? (
                    <>
                      Approx.{" "}
                      <span className="font-mono tabular-nums">
                        {(sgpaSummary.sgpa * 9.5).toFixed(1)}%
                      </span>{" "}
                      (×9.5) or{" "}
                      <span className="font-mono tabular-nums">
                        {(sgpaSummary.sgpa * 10).toFixed(1)}%
                      </span>{" "}
                      (×10) depending on your university formula.
                    </>
                  ) : (
                    "Customize credits and exact grade points for any Indian university grading rubric."
                  )}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 self-center md:col-span-5">
              <div className="rounded-xl border border-zinc-200/80 bg-white p-3 text-center dark:border-zinc-800 dark:bg-zinc-900/70">
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Total Credits
                </div>
                <div className="mt-1 font-mono text-lg font-bold text-zinc-950 tabular-nums dark:text-zinc-50">
                  {sgpaSummary.totalCredits}
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200/80 bg-white p-3 text-center dark:border-zinc-800 dark:bg-zinc-900/70">
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Grade Points
                </div>
                <div className="mt-1 font-mono text-lg font-bold text-zinc-950 tabular-nums dark:text-zinc-50">
                  {sgpaSummary.weightedPoints.toFixed(1)}
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200/80 bg-white p-3 text-center dark:border-zinc-800 dark:bg-zinc-900/70">
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Subjects
                </div>
                <div className="mt-1 font-mono text-lg font-bold text-zinc-950 tabular-nums dark:text-zinc-50">
                  {courses.length}
                </div>
              </div>
            </div>
          </div>

          {/* Add Subject Form */}
          <form
            onSubmit={handleAddCourse}
            className="grid gap-3 rounded-2xl border border-zinc-200 bg-white p-4 sm:grid-cols-12 dark:border-zinc-800 dark:bg-zinc-900/40"
          >
            <div className="sm:col-span-4">
              <label
                htmlFor="sgpa-subj-name"
                className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
              >
                Subject Name
              </label>
              <input
                id="sgpa-subj-name"
                type="text"
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
                placeholder="e.g. Algorithms"
                className="mt-1 min-h-[42px] w-full rounded-lg border border-zinc-200 bg-zinc-50/70 px-3 py-1.5 text-base text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-400 focus:bg-white focus:outline-none sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </div>

            <div className="grid grid-cols-3 gap-2 sm:col-span-5">
              <div>
                <label
                  htmlFor="sgpa-subj-credits"
                  className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
                >
                  Credits
                </label>
                <input
                  id="sgpa-subj-credits"
                  type="number"
                  min={0}
                  max={30}
                  step={0.5}
                  value={newCredits}
                  onChange={(event) =>
                    setNewCredits(clampCredits(Number(event.target.value)))
                  }
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-zinc-200 bg-zinc-50/70 px-2.5 py-1.5 font-mono text-base text-zinc-950 tabular-nums sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>

              <div>
                <label
                  htmlFor="sgpa-subj-grade"
                  className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
                >
                  Grade
                </label>
                <select
                  id="sgpa-subj-grade"
                  value={newGradeCode}
                  onChange={(event) => {
                    const code = event.target.value;
                    setNewGradeCode(code);
                    const preset = GRADE_SCALE.find((g) => g.code === code);
                    if (preset) {
                      setNewGradePoints(preset.points);
                    }
                  }}
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-zinc-200 bg-zinc-50/70 px-2 py-1.5 text-base font-medium text-zinc-950 sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  {GRADE_SCALE.map((grade) => (
                    <option key={grade.code} value={grade.code}>
                      {grade.display} ({grade.points})
                    </option>
                  ))}
                  <option value="CUSTOM">Custom</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="sgpa-subj-points"
                  className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
                >
                  Points (0–10)
                </label>
                <input
                  id="sgpa-subj-points"
                  type="number"
                  min={0}
                  max={10}
                  step={0.5}
                  value={newGradePoints}
                  onChange={(event) => {
                    const pts = clampGradePoints(Number(event.target.value));
                    setNewGradePoints(pts);
                    setNewGradeCode(findGradeCodeForPoints(pts));
                  }}
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-zinc-200 bg-zinc-50/70 px-2.5 py-1.5 font-mono text-base text-zinc-950 tabular-nums sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>
            </div>

            <div className="flex items-end sm:col-span-3">
              <button
                type="submit"
                className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg bg-zinc-950 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 sm:min-h-[38px] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Subject
              </button>
            </div>
          </form>

          {/* Subject List */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold tracking-wider text-zinc-400 uppercase dark:text-zinc-500">
                Semester Subjects ({courses.length})
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleLoadSample}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-600 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <Sparkles className="h-3 w-3" />
                  Load Sample
                </button>
                {courses.length > 0 ? (
                  <button
                    type="button"
                    onClick={handleClearCourses}
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400"
                  >
                    <Trash2 className="h-3 w-3" />
                    Clear All
                  </button>
                ) : null}
              </div>
            </div>

            {courses.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-zinc-300 bg-zinc-50/50 px-6 py-10 text-center dark:border-zinc-800 dark:bg-zinc-950/40">
                <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                  No subjects added yet.
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  Use the form above to add courses, or load a sample semester.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="hidden px-3 text-[11px] font-semibold tracking-wider text-zinc-400 uppercase sm:grid sm:grid-cols-12 sm:gap-2.5 dark:text-zinc-500">
                  <span className="sm:col-span-5">Subject</span>
                  <div className="grid grid-cols-3 gap-2 sm:col-span-5">
                    <span>Credits</span>
                    <span>Grade</span>
                    <span>Points</span>
                  </div>
                  <span className="text-right sm:col-span-2">Weighted</span>
                </div>

                {courses.map((course) => (
                  <div
                    key={course.id}
                    className="space-y-2.5 rounded-xl border border-zinc-200 bg-white p-3 sm:grid sm:grid-cols-12 sm:items-center sm:gap-2.5 sm:space-y-0 dark:border-zinc-800 dark:bg-zinc-900/40"
                  >
                    {/* Mobile Row 1: Subject Name + Weighted Pts + Delete (flattens to col-span-5 on sm+) */}
                    <div className="flex items-center gap-2 sm:contents">
                      <div className="min-w-0 flex-1 sm:col-span-5">
                        <input
                          type="text"
                          aria-label="Subject name"
                          value={course.name}
                          onChange={(event) =>
                            handleUpdateCourse(course.id, {
                              name: event.target.value,
                            })
                          }
                          className="min-h-[42px] w-full rounded-lg border border-zinc-200/70 bg-zinc-50/40 px-2.5 py-1 text-base font-medium text-zinc-950 transition-colors hover:border-zinc-200 focus:border-zinc-400 focus:bg-zinc-50 focus:outline-none sm:min-h-[38px] sm:border-transparent sm:bg-transparent sm:px-2 sm:text-sm dark:border-zinc-800/70 dark:bg-zinc-950/40 dark:text-zinc-50 dark:sm:border-transparent dark:sm:bg-transparent dark:hover:border-zinc-800 dark:focus:bg-zinc-950"
                        />
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5 sm:hidden">
                        <span className="rounded-md bg-zinc-100 px-2 py-1 font-mono text-xs font-semibold text-zinc-600 tabular-nums dark:bg-zinc-800 dark:text-zinc-300">
                          {(course.credits * course.gradePoints).toFixed(1)} pts
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDeleteCourse(course.id)}
                          aria-label={`Remove ${course.name}`}
                          className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-500 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* Mobile Row 2: Compact 3-column Credits / Grade / Points */}
                    <div className="grid grid-cols-3 gap-2 sm:col-span-5">
                      <div>
                        <span className="mb-1 block text-[10px] font-medium text-zinc-400 sm:hidden">
                          Credits
                        </span>
                        <input
                          type="number"
                          aria-label={`${course.name} credits`}
                          min={0}
                          max={30}
                          step={0.5}
                          value={course.credits}
                          onChange={(event) =>
                            handleUpdateCourse(course.id, {
                              credits: clampCredits(Number(event.target.value)),
                            })
                          }
                          className="min-h-[42px] w-full rounded-lg border border-zinc-200 bg-zinc-50/70 px-2.5 py-1 font-mono text-base text-zinc-900 tabular-nums sm:min-h-[38px] sm:px-2 sm:text-sm dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                        />
                      </div>

                      <div>
                        <span className="mb-1 block text-[10px] font-medium text-zinc-400 sm:hidden">
                          Grade
                        </span>
                        <select
                          aria-label={`${course.name} grade`}
                          value={course.gradeCode}
                          onChange={(event) => {
                            const code = event.target.value;
                            const preset = GRADE_SCALE.find(
                              (g) => g.code === code
                            );
                            handleUpdateCourse(course.id, {
                              gradeCode: code,
                              ...(preset ? { gradePoints: preset.points } : {}),
                            });
                          }}
                          className="min-h-[42px] w-full rounded-lg border border-zinc-200 bg-zinc-50/70 px-2 py-1 text-base font-medium text-zinc-900 sm:min-h-[38px] sm:px-1.5 sm:text-sm dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                        >
                          {GRADE_SCALE.map((grade) => (
                            <option key={grade.code} value={grade.code}>
                              {grade.display}
                            </option>
                          ))}
                          <option value="CUSTOM">Custom</option>
                        </select>
                      </div>

                      <div>
                        <span className="mb-1 block text-[10px] font-medium text-zinc-400 sm:hidden">
                          Points
                        </span>
                        <input
                          type="number"
                          aria-label={`${course.name} grade points`}
                          min={0}
                          max={10}
                          step={0.5}
                          value={course.gradePoints}
                          onChange={(event) => {
                            const pts = clampGradePoints(
                              Number(event.target.value)
                            );
                            handleUpdateCourse(course.id, {
                              gradePoints: pts,
                              gradeCode: findGradeCodeForPoints(pts),
                            });
                          }}
                          className="min-h-[42px] w-full rounded-lg border border-zinc-200 bg-zinc-50/70 px-2.5 py-1 font-mono text-base text-zinc-900 tabular-nums sm:min-h-[38px] sm:px-2 sm:text-sm dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                        />
                      </div>
                    </div>

                    {/* Desktop Weighted Points + Delete */}
                    <div className="hidden items-center justify-end gap-2 sm:col-span-2 sm:flex">
                      <span className="font-mono text-xs font-semibold text-zinc-500 tabular-nums dark:text-zinc-400">
                        {(course.credits * course.gradePoints).toFixed(1)} pts
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteCourse(course.id)}
                        aria-label={`Remove ${course.name}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-500 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Quick Grade Reference Pills */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
              <span className="font-medium">Scale:</span>
              {GRADE_SCALE.map((grade) => (
                <span
                  key={grade.code}
                  className="rounded-md border border-zinc-200/80 bg-zinc-50 px-2 py-0.5 font-mono dark:border-zinc-800 dark:bg-zinc-900"
                >
                  {grade.display} = {grade.points}
                </span>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left: Simulator Controls */}
          <div className="space-y-5 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-5 lg:col-span-6 dark:border-zinc-800 dark:bg-zinc-950/60">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                Your Academic Standing
              </h2>
              <button
                type="button"
                onClick={() => {
                  setCurrentCgpa(7.85);
                  setCompletedCredits(80);
                  setRemainingCredits(40);
                  setTargetCgpa(8.5);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-600 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="sim-current-cgpa"
                  className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                >
                  Current CGPA
                </label>
                  <input
                    id="sim-current-cgpa"
                    type="number"
                    min={0}
                    max={10}
                    step={0.01}
                    value={currentCgpa}
                    onChange={(event) =>
                      setCurrentCgpa(clampGradePoints(Number(event.target.value)))
                    }
                    className="mt-1.5 min-h-[42px] w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 font-mono text-base font-semibold text-zinc-950 tabular-nums focus:border-zinc-400 focus:outline-none sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50"
                  />
                </div>

                <div>
                  <label
                    htmlFor="sim-completed-credits"
                    className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                  >
                    Completed Credits
                  </label>
                  <input
                    id="sim-completed-credits"
                    type="number"
                    min={0}
                    max={400}
                    step={1}
                    value={completedCredits}
                    onChange={(event) =>
                      setCompletedCredits(
                        Math.max(0, Math.min(400, Number(event.target.value) || 0))
                      )
                    }
                    className="mt-1.5 min-h-[42px] w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 font-mono text-base font-semibold text-zinc-950 tabular-nums focus:border-zinc-400 focus:outline-none sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50"
                  />
                </div>

                <div>
                  <label
                    htmlFor="sim-remaining-credits"
                    className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                  >
                    Remaining Credits
                  </label>
                  <input
                    id="sim-remaining-credits"
                    type="number"
                    min={0}
                    max={400}
                    step={1}
                    value={remainingCredits}
                    onChange={(event) =>
                      setRemainingCredits(
                        Math.max(0, Math.min(400, Number(event.target.value) || 0))
                      )
                    }
                    className="mt-1.5 min-h-[42px] w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 font-mono text-base font-semibold text-zinc-950 tabular-nums focus:border-zinc-400 focus:outline-none sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50"
                  />
                </div>
              </div>

              {/* Interactive Target Graduation CGPA Slider */}
              <div className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/50">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="sim-target-slider"
                    className="text-xs font-semibold text-zinc-800 dark:text-zinc-200"
                  >
                    Target Graduation CGPA
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      aria-label="Target graduation CGPA value"
                      min={0}
                      max={10}
                      step={0.05}
                      value={targetCgpa}
                      onChange={(event) =>
                        setTargetCgpa(
                          clampGradePoints(Number(event.target.value))
                        )
                      }
                      className="min-h-[42px] w-24 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-right font-mono text-base font-bold text-zinc-950 tabular-nums sm:min-h-[38px] sm:w-20 sm:text-sm dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50"
                    />
                  </div>
                </div>

                <input
                  id="sim-target-slider"
                  type="range"
                  min={5}
                  max={10}
                  step={0.05}
                  value={Math.max(5, Math.min(10, targetCgpa))}
                  onChange={(event) => setTargetCgpa(Number(event.target.value))}
                  className="w-full accent-zinc-950 dark:accent-zinc-100"
                />

                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  {QUICK_CGPA_TARGETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setTargetCgpa(preset)}
                      className={cn(
                        "rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold tabular-nums transition-colors",
                        Math.abs(targetCgpa - preset) < 0.005
                          ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                          : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
                      )}
                    >
                      {preset.toFixed(1)}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Right on Desktop, Prominent First on Mobile: Live Result & Feasibility Verdict */}
            <div className="order-first flex flex-col justify-between space-y-5 rounded-2xl border border-zinc-200 bg-white p-5 lg:order-last lg:col-span-6 dark:border-zinc-800 dark:bg-zinc-900/40">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold tracking-wider text-zinc-400 uppercase dark:text-zinc-500">
                  Required Remaining Average
                </span>

                {whatIf.status === "no-remaining" ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                    Enter Remaining Credits
                  </span>
                ) : whatIf.status === "impossible" ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700 dark:border-red-900/70 dark:bg-red-950/70 dark:text-red-300">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Impossible (&gt; 10.0)
                  </span>
                ) : whatIf.status === "tight" ||
                  whatIf.status === "challenging" ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/70 dark:text-amber-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {whatIf.status === "tight"
                      ? "Achievable · Very Tight"
                      : "Achievable · Challenging"}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:border-emerald-900/70 dark:bg-emerald-950/70 dark:text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {whatIf.status === "achieved"
                      ? "Target Already Secured"
                      : "Achievable · Comfortable"}
                  </span>
                )}
              </div>

              <div className="flex items-baseline gap-2.5">
                <span
                  className={cn(
                    "font-mono text-4xl font-bold tracking-tight tabular-nums sm:text-5xl",
                    whatIf.status === "impossible"
                      ? "text-red-600 dark:text-red-400"
                      : whatIf.status === "tight" ||
                          whatIf.status === "challenging"
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-emerald-600 dark:text-emerald-400"
                  )}
                >
                  {whatIf.requiredSgpa === null
                    ? "—"
                    : Math.max(0, whatIf.requiredSgpa).toFixed(2)}
                </span>
                <span className="text-sm font-medium text-zinc-500 dark:text-zinc-400">
                  SGPA needed across {remainingCredits} remaining credits
                </span>
              </div>

              <p className="text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                {whatIf.status === "no-remaining"
                  ? "Add your remaining graduation credits to calculate the required future SGPA."
                  : whatIf.status === "impossible"
                    ? `To graduate with ${targetCgpa.toFixed(2)} CGPA, you would need an average SGPA of ${whatIf.requiredSgpa?.toFixed(2)} (exceeds the 10.00 ceiling). Even a perfect 10.00 across all ${remainingCredits} remaining credits caps your final CGPA at ${whatIf.maxAchievableCgpa.toFixed(2)}.`
                    : whatIf.status === "achieved"
                      ? `Your current ${currentCgpa.toFixed(2)} CGPA already puts you ahead of ${targetCgpa.toFixed(2)} — simply passing your remaining ${remainingCredits} credits keeps you above target.`
                      : whatIf.status === "tight"
                        ? `You need ${whatIf.requiredSgpa?.toFixed(2)} SGPA across the remaining ${remainingCredits} credits — almost entirely S / O (10) and A+ / A (9) grades with zero slip-ups.`
                        : `Averaging ${whatIf.requiredSgpa?.toFixed(2)} SGPA over your remaining ${remainingCredits} credits will lift your final graduation CGPA to ${targetCgpa.toFixed(2)}.`}
              </p>

              {whatIf.status === "impossible" ? (
                <button
                  type="button"
                  onClick={() =>
                    setTargetCgpa(
                      Math.floor(whatIf.maxAchievableCgpa * 100) / 100
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
                >
                  <Target className="h-3.5 w-3.5" />
                  Set Target to Max Achievable (
                  {whatIf.maxAchievableCgpa.toFixed(2)})
                </button>
              ) : null}

              {/* Visual Progress Gauge (0 - 10 scale) */}
              <div className="space-y-1.5 pt-2">
                <div className="flex justify-between font-mono text-[11px] text-zinc-500 tabular-nums dark:text-zinc-400">
                  <span>Current: {currentCgpa.toFixed(2)}</span>
                  <span>
                    Max Possible: {whatIf.maxAchievableCgpa.toFixed(2)}
                  </span>
                </div>
                <div className="relative h-3 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                  {/* Max achievable range */}
                  <div
                    style={{
                      width: `${Math.min(100, (whatIf.maxAchievableCgpa / 10) * 100)}%`,
                    }}
                    className="absolute inset-y-0 left-0 rounded-full bg-emerald-200 dark:bg-emerald-950"
                  />
                  {/* Current CGPA fill */}
                  <div
                    style={{
                      width: `${Math.min(100, (currentCgpa / 10) * 100)}%`,
                    }}
                    className="absolute inset-y-0 left-0 rounded-full bg-zinc-900 dark:bg-zinc-100"
                  />
                  {/* Target marker */}
                  <div
                    style={{
                      left: `${Math.min(99, Math.max(1, (targetCgpa / 10) * 100))}%`,
                    }}
                    title={`Target ${targetCgpa.toFixed(2)}`}
                    className={cn(
                      "absolute inset-y-0 w-1 -translate-x-1/2",
                      whatIf.status === "impossible"
                        ? "bg-red-500"
                        : "bg-emerald-500"
                    )}
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 border-t border-zinc-200/80 pt-4 text-center dark:border-zinc-800">
              <div className="rounded-xl bg-zinc-50 px-2.5 py-2 dark:bg-zinc-950/60">
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Total Credits
                </div>
                <div className="mt-0.5 font-mono text-sm font-semibold text-zinc-900 tabular-nums dark:text-zinc-100">
                  {whatIf.totalCredits}
                </div>
              </div>
              <div className="rounded-xl bg-zinc-50 px-2.5 py-2 dark:bg-zinc-950/60">
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Max CGPA
                </div>
                <div className="mt-0.5 font-mono text-sm font-semibold text-emerald-600 tabular-nums dark:text-emerald-400">
                  {whatIf.maxAchievableCgpa.toFixed(2)}
                </div>
              </div>
              <div className="rounded-xl bg-zinc-50 px-2.5 py-2 dark:bg-zinc-950/60">
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  CGPA Lift
                </div>
                <div className="mt-0.5 font-mono text-sm font-semibold text-zinc-900 tabular-nums dark:text-zinc-100">
                  {targetCgpa - currentCgpa >= 0 ? "+" : ""}
                  {(targetCgpa - currentCgpa).toFixed(2)}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
