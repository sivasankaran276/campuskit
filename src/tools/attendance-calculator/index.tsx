"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  MinusCircle,
  Plus,
  PlusCircle,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface SubjectRecord {
  id: string;
  name: string;
  attended: number;
  total: number;
  target: number;
}

interface AttendanceAnalysis {
  currentPct: number;
  status: "safe" | "close" | "danger" | "empty";
  safeBunks: number;
  classesNeeded: number;
  impossible: boolean;
  verdict: string;
  shortTag: string;
}

const STORAGE_KEY = "campuskit:attendance-subjects";
const QUICK_TARGETS = [75, 80, 85] as const;

const SERVER_SUBJECTS: SubjectRecord[] = [];
let clientSubjectsCache: SubjectRecord[] | null = null;
const subjectListeners = new Set<() => void>();

function sanitizeSubjects(raw: unknown): SubjectRecord[] {
  if (!Array.isArray(raw)) return [];
  const valid: SubjectRecord[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const id = typeof record.id === "string" ? record.id : "";
    const name = typeof record.name === "string" ? record.name.trim() : "";
    const total =
      typeof record.total === "number" && Number.isFinite(record.total)
        ? Math.max(0, Math.floor(record.total))
        : 0;
    const attended =
      typeof record.attended === "number" && Number.isFinite(record.attended)
        ? Math.max(0, Math.min(total, Math.floor(record.attended)))
        : 0;
    const target =
      typeof record.target === "number" && Number.isFinite(record.target)
        ? Math.max(1, Math.min(100, Math.round(record.target)))
        : 75;
    if (id && name) {
      valid.push({ id, name, attended, total, target });
    }
  }
  return valid;
}

function readSubjectsFromStorage(): SubjectRecord[] {
  if (typeof window === "undefined") return SERVER_SUBJECTS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return sanitizeSubjects(JSON.parse(raw));
  } catch {
    return [];
  }
}

function getSubjectsSnapshot(): SubjectRecord[] {
  if (clientSubjectsCache === null) {
    clientSubjectsCache = readSubjectsFromStorage();
  }
  return clientSubjectsCache;
}

function getServerSubjectsSnapshot(): SubjectRecord[] {
  return SERVER_SUBJECTS;
}

function emitSubjectChange() {
  for (const listener of subjectListeners) {
    listener();
  }
}

function updateSubjectsStore(
  updater: (current: SubjectRecord[]) => SubjectRecord[]
) {
  const current = getSubjectsSnapshot();
  const next = updater(current);
  clientSubjectsCache = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  emitSubjectChange();
}

function subscribeSubjects(listener: () => void) {
  subjectListeners.add(listener);
  const handleStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) {
      clientSubjectsCache = readSubjectsFromStorage();
      emitSubjectChange();
    }
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", handleStorage);
  }
  return () => {
    subjectListeners.delete(listener);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", handleStorage);
    }
  };
}

function analyzeAttendance(
  attendedRaw: number,
  totalRaw: number,
  targetRaw: number
): AttendanceAnalysis {
  const total = Math.max(0, Math.floor(totalRaw || 0));
  const attended = Math.max(0, Math.min(total, Math.floor(attendedRaw || 0)));
  const target = Math.max(1, Math.min(100, targetRaw || 75));

  if (total === 0) {
    return {
      currentPct: 0,
      status: "empty",
      safeBunks: 0,
      classesNeeded: 0,
      impossible: false,
      verdict: "Enter classes attended and total conducted classes to calculate your buffer.",
      shortTag: "No classes yet",
    };
  }

  const currentPct = (attended / total) * 100;
  const isAtOrAbove = attended * 100 >= target * total;

  if (isAtOrAbove) {
    let safeBunks = Math.max(0, Math.floor((attended * 100) / target - total));
    while (attended * 100 >= target * (total + safeBunks + 1)) {
      safeBunks += 1;
    }
    while (safeBunks > 0 && attended * 100 < target * (total + safeBunks)) {
      safeBunks -= 1;
    }

    const verdict =
      safeBunks === 0
        ? `You are right on the edge at ${currentPct.toFixed(1)}%. You can safely miss 0 more classes and stay at or above ${target}%.`
        : `You can safely miss ${safeBunks} more ${safeBunks === 1 ? "class" : "classes"} and stay at or above ${target}%.`;

    return {
      currentPct,
      status: "safe",
      safeBunks,
      classesNeeded: 0,
      impossible: false,
      verdict,
      shortTag:
        safeBunks === 0
          ? "On the edge (0 bunks)"
          : `Can miss ${safeBunks} ${safeBunks === 1 ? "class" : "classes"}`,
    };
  }

  if (target >= 100) {
    return {
      currentPct,
      status: "danger",
      safeBunks: 0,
      classesNeeded: 0,
      impossible: true,
      verdict:
        "100% attendance cannot be recovered once a class has been missed. Try a realistic target like 75% or 85%.",
      shortTag: "100% unreachable",
    };
  }

  let needed = Math.ceil((target * total - 100 * attended) / (100 - target));
  needed = Math.max(1, needed);
  while ((attended + needed) * 100 < target * (total + needed)) {
    needed += 1;
  }
  while (
    needed > 1 &&
    (attended + needed - 1) * 100 >= target * (total + needed - 1)
  ) {
    needed -= 1;
  }

  const status: AttendanceAnalysis["status"] =
    currentPct >= target - 5 ? "close" : "danger";

  return {
    currentPct,
    status,
    safeBunks: 0,
    classesNeeded: needed,
    impossible: false,
    verdict: `Attend the next ${needed} consecutive ${needed === 1 ? "class" : "classes"} (without missing any) to reach ${target}%.`,
    shortTag: `Attend next ${needed}`,
  };
}

function CircularGauge({
  percentage,
  target,
  status,
}: {
  percentage: number;
  target: number;
  status: AttendanceAnalysis["status"];
}) {
  const radius = 58;
  const stroke = 10;
  const normalizedRadius = radius - stroke / 2;
  const circumference = normalizedRadius * 2 * Math.PI;
  const clamped = Math.max(0, Math.min(100, percentage));
  const strokeDashoffset = circumference - (clamped / 100) * circumference;

  const strokeColorClass =
    status === "safe"
      ? "stroke-emerald-500 dark:stroke-emerald-400"
      : status === "close"
        ? "stroke-amber-500 dark:stroke-amber-400"
        : status === "danger"
          ? "stroke-red-500 dark:stroke-red-400"
          : "stroke-zinc-300 dark:stroke-zinc-700";

  const textColorClass =
    status === "safe"
      ? "text-emerald-600 dark:text-emerald-400"
      : status === "close"
        ? "text-amber-600 dark:text-amber-400"
        : status === "danger"
          ? "text-red-600 dark:text-red-400"
          : "text-zinc-500 dark:text-zinc-400";

  return (
    <div className="relative flex h-36 w-36 shrink-0 items-center justify-center">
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
          className={cn("transition-[stroke-dashoffset] duration-300", strokeColorClass)}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span
          className={cn(
            "font-mono text-2xl font-bold tracking-tight tabular-nums",
            textColorClass
          )}
        >
          {status === "empty" ? "—" : `${percentage.toFixed(1)}%`}
        </span>
        <span className="mt-0.5 text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
          Target {target}%
        </span>
      </div>
    </div>
  );
}

export default function AttendanceCalculatorTool() {
  const [attended, setAttended] = useState(28);
  const [total, setTotal] = useState(36);
  const [target, setTarget] = useState(75);
  const [simDeltaAttended, setSimDeltaAttended] = useState(0);
  const [simDeltaMissed, setSimDeltaMissed] = useState(0);

  const subjects = useSyncExternalStore(
    subscribeSubjects,
    getSubjectsSnapshot,
    getServerSubjectsSnapshot
  );

  const [newName, setNewName] = useState("");
  const [newAttended, setNewAttended] = useState(18);
  const [newTotal, setNewTotal] = useState(24);
  const [newTarget, setNewTarget] = useState(75);

  const effectiveAttended = attended + simDeltaAttended;
  const effectiveTotal = total + simDeltaAttended + simDeltaMissed;

  const analysis = useMemo(
    () => analyzeAttendance(effectiveAttended, effectiveTotal, target),
    [effectiveAttended, effectiveTotal, target]
  );

  const handleAttendedChange = (value: number) => {
    const safeAttended = Math.max(0, Math.floor(value || 0));
    setAttended(safeAttended);
    if (safeAttended > total) {
      setTotal(safeAttended);
    }
    setSimDeltaAttended(0);
    setSimDeltaMissed(0);
  };

  const handleTotalChange = (value: number) => {
    const safeTotal = Math.max(0, Math.floor(value || 0));
    setTotal(safeTotal);
    if (attended > safeTotal) {
      setAttended(safeTotal);
    }
    setSimDeltaAttended(0);
    setSimDeltaMissed(0);
  };

  const handleAddSubject = useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const trimmed = newName.trim();
      if (!trimmed) return;
      const safeTotal = Math.max(0, Math.floor(newTotal || 0));
      const safeAttended = Math.max(
        0,
        Math.min(safeTotal, Math.floor(newAttended || 0))
      );
      const safeTarget = Math.max(1, Math.min(100, Math.round(newTarget || 75)));
      const id =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      updateSubjectsStore((prev) => [
        ...prev,
        {
          id,
          name: trimmed,
          attended: safeAttended,
          total: safeTotal,
          target: safeTarget,
        },
      ]);
      setNewName("");
    },
    [newName, newAttended, newTotal, newTarget]
  );

  const handleUpdateSubject = (id: string, deltaAttended: number, deltaTotal: number) => {
    updateSubjectsStore((prev) =>
      prev.map((subject) =>
        subject.id === id
          ? {
              ...subject,
              attended: subject.attended + deltaAttended,
              total: subject.total + deltaTotal,
            }
          : subject
      )
    );
  };

  const handleDeleteSubject = (id: string) => {
    updateSubjectsStore((prev) => prev.filter((subject) => subject.id !== id));
  };

  const semesterSummary = useMemo(() => {
    const sumAttended = subjects.reduce((acc, s) => acc + s.attended, 0);
    const sumTotal = subjects.reduce((acc, s) => acc + s.total, 0);
    const overallPct = sumTotal > 0 ? (sumAttended / sumTotal) * 100 : 0;
    let onTrack = 0;
    let atRisk = 0;
    for (const s of subjects) {
      if (s.total === 0) continue;
      if (s.attended * 100 >= s.target * s.total) onTrack += 1;
      else atRisk += 1;
    }
    return { sumAttended, sumTotal, overallPct, onTrack, atRisk };
  }, [subjects]);

  const hasSimulation = simDeltaAttended > 0 || simDeltaMissed > 0;

  return (
    <div className="space-y-8">
      <section className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-5 lg:col-span-6 dark:border-zinc-800 dark:bg-zinc-950/60">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              Quick Calculator
            </h2>
            {hasSimulation ? (
              <button
                type="button"
                onClick={() => {
                  setSimDeltaAttended(0);
                  setSimDeltaMissed(0);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-600 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
              >
                <RotateCcw className="h-3 w-3" />
                Reset Sim
              </button>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="att-attended"
                className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
              >
                Attended Classes
              </label>
              <input
                id="att-attended"
                type="number"
                min={0}
                value={attended}
                onChange={(event) =>
                  handleAttendedChange(Number(event.target.value))
                }
                className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 font-mono text-base font-semibold text-zinc-950 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50"
              />
            </div>

            <div>
              <label
                htmlFor="att-total"
                className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
              >
                Total Conducted
              </label>
              <input
                id="att-total"
                type="number"
                min={0}
                value={total}
                onChange={(event) =>
                  handleTotalChange(Number(event.target.value))
                }
                className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 font-mono text-base font-semibold text-zinc-950 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="att-target"
                className="text-xs font-medium text-zinc-600 dark:text-zinc-400"
              >
                Target Percentage
              </label>
              <div className="flex items-center gap-1.5">
                {QUICK_TARGETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setTarget(preset)}
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold transition-colors",
                      target === preset
                        ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                        : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
                    )}
                  >
                    {preset}%
                  </button>
                ))}
              </div>
            </div>
            <input
              id="att-target"
              type="number"
              min={1}
              max={100}
              value={target}
              onChange={(event) =>
                setTarget(
                  Math.max(1, Math.min(100, Number(event.target.value) || 75))
                )
              }
              className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 font-mono text-sm font-semibold text-zinc-950 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50"
            />
          </div>

          <div className="space-y-2 pt-1">
            <span className="block text-[11px] font-semibold tracking-wider text-zinc-400 uppercase dark:text-zinc-500">
              What-If Simulator
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setSimDeltaAttended((prev) => prev + 1)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/90 px-3 py-2 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 dark:border-emerald-900/70 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-950"
              >
                <PlusCircle className="h-4 w-4" />
                +1 Attended
                {simDeltaAttended > 0 ? (
                  <span className="font-mono">({simDeltaAttended})</span>
                ) : null}
              </button>
              <button
                type="button"
                onClick={() => setSimDeltaMissed((prev) => prev + 1)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50/90 px-3 py-2 text-xs font-semibold text-red-800 transition-colors hover:bg-red-100 dark:border-red-900/70 dark:bg-red-950/60 dark:text-red-300 dark:hover:bg-red-950"
              >
                <MinusCircle className="h-4 w-4" />
                +1 Missed
                {simDeltaMissed > 0 ? (
                  <span className="font-mono">({simDeltaMissed})</span>
                ) : null}
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-5 lg:col-span-6 dark:border-zinc-800 dark:bg-zinc-900/40">
          <div className="flex flex-col items-center gap-5 sm:flex-row">
            <CircularGauge
              percentage={analysis.currentPct}
              target={target}
              status={analysis.status}
            />

            <div className="space-y-2.5 text-center sm:text-left">
              <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold",
                    analysis.status === "safe"
                      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                      : analysis.status === "close"
                        ? "bg-amber-50 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300"
                        : analysis.status === "danger"
                          ? "bg-red-50 text-red-700 dark:bg-red-950/70 dark:text-red-300"
                          : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
                  )}
                >
                  {analysis.status === "safe" ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5" />
                  )}
                  {analysis.shortTag}
                </span>

                {hasSimulation ? (
                  <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 font-mono text-[11px] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                    Simulated: {effectiveAttended}/{effectiveTotal}
                  </span>
                ) : null}
              </div>

              <p className="text-base font-semibold leading-snug text-zinc-950 dark:text-zinc-50">
                {analysis.verdict}
              </p>

              <p className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                {effectiveAttended} attended out of {effectiveTotal} conducted (
                {Math.max(0, effectiveTotal - effectiveAttended)} missed)
              </p>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-3 gap-2.5 border-t border-zinc-200/80 pt-4 text-center dark:border-zinc-800">
            <div className="rounded-xl bg-zinc-50 px-2.5 py-2 dark:bg-zinc-950/60">
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Missed
              </div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {Math.max(0, effectiveTotal - effectiveAttended)}
              </div>
            </div>
            <div className="rounded-xl bg-zinc-50 px-2.5 py-2 dark:bg-zinc-950/60">
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Safe Bunks
              </div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                {analysis.safeBunks}
              </div>
            </div>
            <div className="rounded-xl bg-zinc-50 px-2.5 py-2 dark:bg-zinc-950/60">
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Recovery
              </div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-amber-600 dark:text-amber-400">
                {analysis.impossible ? "—" : analysis.classesNeeded}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
              Multi-Subject Semester Tracker
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Saved locally in your browser. Tap + Attended or + Missed after
              every lecture.
            </p>
          </div>
          {subjects.length > 0 ? (
            <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
              {subjects.length}{" "}
              {subjects.length === 1 ? "subject" : "subjects"} tracked
            </span>
          ) : null}
        </div>

        {subjects.length > 0 ? (
          <div className="rounded-2xl border border-zinc-200 bg-zinc-50/80 p-4 dark:border-zinc-800 dark:bg-zinc-950/60">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                  Overall Semester Attendance
                </span>
                <span className="font-mono text-zinc-500 dark:text-zinc-400">
                  {semesterSummary.sumAttended}/{semesterSummary.sumTotal}{" "}
                  classes
                </span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-emerald-600 dark:text-emerald-400">
                  {semesterSummary.onTrack} on track
                </span>
                {semesterSummary.atRisk > 0 ? (
                  <span className="text-red-600 dark:text-red-400">
                    {semesterSummary.atRisk} below target
                  </span>
                ) : null}
                <span className="font-mono text-sm font-bold text-zinc-950 dark:text-zinc-50">
                  {semesterSummary.overallPct.toFixed(1)}%
                </span>
              </div>
            </div>
            <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
              <div
                style={{
                  width: `${Math.min(100, semesterSummary.overallPct)}%`,
                }}
                className={cn(
                  "h-full rounded-full transition-all duration-300",
                  semesterSummary.overallPct >= 75
                    ? "bg-emerald-500"
                    : semesterSummary.overallPct >= 70
                      ? "bg-amber-500"
                      : "bg-red-500"
                )}
              />
            </div>
          </div>
        ) : null}

        <form
          onSubmit={handleAddSubject}
          className="grid gap-3 rounded-2xl border border-zinc-200 bg-white p-4 sm:grid-cols-12 dark:border-zinc-800 dark:bg-zinc-900/40"
        >
          <div className="sm:col-span-4">
            <label
              htmlFor="subj-name"
              className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
            >
              Subject Name
            </label>
            <input
              id="subj-name"
              type="text"
              required
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              placeholder="e.g. Data Structures"
              className="mt-1 w-full rounded-lg border border-zinc-200 bg-zinc-50/70 px-3 py-1.5 text-xs text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </div>
          <div className="grid grid-cols-3 gap-2.5 sm:col-span-5">
            <div>
              <label
                htmlFor="subj-att"
                className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
              >
                Attended
              </label>
              <input
                id="subj-att"
                type="number"
                min={0}
                value={newAttended}
                onChange={(event) => {
                  const v = Math.max(0, Number(event.target.value) || 0);
                  setNewAttended(v);
                  if (v > newTotal) setNewTotal(v);
                }}
                className="mt-1 w-full rounded-lg border border-zinc-200 bg-zinc-50/70 px-2.5 py-1.5 font-mono text-xs text-zinc-950 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </div>
            <div>
              <label
                htmlFor="subj-tot"
                className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
              >
                Total
              </label>
              <input
                id="subj-tot"
                type="number"
                min={0}
                value={newTotal}
                onChange={(event) => {
                  const v = Math.max(0, Number(event.target.value) || 0);
                  setNewTotal(v);
                  if (newAttended > v) setNewAttended(v);
                }}
                className="mt-1 w-full rounded-lg border border-zinc-200 bg-zinc-50/70 px-2.5 py-1.5 font-mono text-xs text-zinc-950 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </div>
            <div>
              <label
                htmlFor="subj-target"
                className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
              >
                Target %
              </label>
              <input
                id="subj-target"
                type="number"
                min={1}
                max={100}
                value={newTarget}
                onChange={(event) =>
                  setNewTarget(
                    Math.max(1, Math.min(100, Number(event.target.value) || 75))
                  )
                }
                className="mt-1 w-full rounded-lg border border-zinc-200 bg-zinc-50/70 px-2.5 py-1.5 font-mono text-xs text-zinc-950 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </div>
          </div>
          <div className="flex items-end sm:col-span-3">
            <button
              type="submit"
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-zinc-950 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Subject
            </button>
          </div>
        </form>

        {subjects.length > 0 ? (
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {subjects.map((subject) => {
              const stats = analyzeAttendance(
                subject.attended,
                subject.total,
                subject.target
              );
              return (
                <div
                  key={subject.id}
                  className="flex flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/50"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                          {subject.name}
                        </h3>
                        <p className="mt-0.5 font-mono text-xs text-zinc-500 dark:text-zinc-400">
                          {subject.attended}/{subject.total} · Target{" "}
                          {subject.target}%
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteSubject(subject.id)}
                        aria-label={`Delete ${subject.name}`}
                        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-zinc-500 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="mt-3 flex items-baseline justify-between">
                      <span
                        className={cn(
                          "font-mono text-xl font-bold tabular-nums",
                          stats.status === "safe"
                            ? "text-emerald-600 dark:text-emerald-400"
                            : stats.status === "close"
                              ? "text-amber-600 dark:text-amber-400"
                              : stats.status === "danger"
                                ? "text-red-600 dark:text-red-400"
                                : "text-zinc-400"
                        )}
                      >
                        {subject.total === 0
                          ? "—"
                          : `${stats.currentPct.toFixed(1)}%`}
                      </span>
                      <span className="text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                        {stats.shortTag}
                      </span>
                    </div>

                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                      <div
                        style={{
                          width: `${Math.min(100, stats.currentPct)}%`,
                        }}
                        className={cn(
                          "h-full rounded-full transition-all",
                          stats.status === "safe"
                            ? "bg-emerald-500"
                            : stats.status === "close"
                              ? "bg-amber-500"
                              : "bg-red-500"
                        )}
                      />
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleUpdateSubject(subject.id, 1, 1)}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-950"
                    >
                      + Attended
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdateSubject(subject.id, 0, 1)}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50/70 px-2.5 py-1.5 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300 dark:hover:bg-red-950"
                    >
                      + Missed
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-zinc-200 px-4 py-8 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
            No subjects saved yet. Add your semester courses above to keep a
            live bunk/recovery tracker across sessions.
          </div>
        )}
      </section>
    </div>
  );
}
