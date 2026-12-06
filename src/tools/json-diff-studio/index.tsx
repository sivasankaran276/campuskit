"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDownAZ,
  ArrowLeftRight,
  Braces,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileDiff,
  Minimize2,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { useFileHandoff } from "@/context/FileHandoffContext";
import { cn } from "@/lib/utils";

type StudioTab = "json" | "diff";

interface JsonValidationResult {
  valid: boolean;
  parsed: unknown;
  errorMessage: string | null;
  errorLine: number | null;
  errorColumn: number | null;
  stats: { keys: number; bytes: number } | null;
}

interface DiffOp {
  type: "equal" | "delete" | "insert";
  line: string;
  oldNum: number | null;
  newNum: number | null;
}

interface SideBySideRow {
  leftNum: number | null;
  leftText: string | null;
  leftType: "equal" | "delete" | "empty";
  rightNum: number | null;
  rightText: string | null;
  rightType: "equal" | "insert" | "empty";
}

const SAMPLE_JSON = `{
  "course": "CS302",
  "title": "Operating Systems",
  "credits": 4,
  "labs": [
    { "id": 1, "topic": "Fork & Exec", "completed": true },
    { "id": 2, "topic": "Round Robin Scheduler", "completed": false }
  ],
  "instructor": {
    "name": "Dr. Meera Nair",
    "office": "Block B-204"
  }
}`;

const SAMPLE_DIFF_OLD = `function calculateGpa(grades) {
  let total = 0;
  for (let i = 0; i < grades.length; i++) {
    total += grades[i].points;
  }
  return total / grades.length;
}`;

const SAMPLE_DIFF_NEW = `function calculateWeightedGpa(courses) {
  let weightedSum = 0;
  let totalCredits = 0;
  for (const course of courses) {
    weightedSum += course.points * course.credits;
    totalCredits += course.credits;
  }
  return totalCredits > 0 ? weightedSum / totalCredits : 0;
}`;

function countKeys(value: unknown): number {
  if (Array.isArray(value)) {
    return value.reduce((sum, item) => sum + countKeys(item), 0);
  }
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>);
    return (
      entries.length +
      entries.reduce((sum, [, child]) => sum + countKeys(child), 0)
    );
  }
  return 0;
}

function sortObjectKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortObjectKeysDeep);
  }
  if (value && typeof value === "object") {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort(
      (a, b) => a.localeCompare(b)
    )) {
      sorted[key] = sortObjectKeysDeep(
        (value as Record<string, unknown>)[key]
      );
    }
    return sorted;
  }
  return value;
}

function positionToLineCol(
  source: string,
  pos: number
): { line: number; column: number } {
  const clamped = Math.max(0, Math.min(source.length, pos));
  let line = 1;
  let lastNewline = -1;
  for (let i = 0; i < clamped; i++) {
    if (source[i] === "\n") {
      line += 1;
      lastNewline = i;
    }
  }
  return { line, column: clamped - lastNewline };
}

function validateJson(source: string): JsonValidationResult {
  const trimmed = source.trim();
  if (!trimmed) {
    return {
      valid: true,
      parsed: null,
      errorMessage: null,
      errorLine: null,
      errorColumn: null,
      stats: null,
    };
  }

  try {
    const parsed: unknown = JSON.parse(source);
    return {
      valid: true,
      parsed,
      errorMessage: null,
      errorLine: null,
      errorColumn: null,
      stats: {
        keys: countKeys(parsed),
        bytes: new TextEncoder().encode(source).byteLength,
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Invalid JSON";
    let errorLine: number | null = null;
    let errorColumn: number | null = null;

    const lineColMatch = message.match(/line\s+(\d+)\s+column\s+(\d+)/i);
    if (lineColMatch) {
      errorLine = Number(lineColMatch[1]);
      errorColumn = Number(lineColMatch[2]);
    } else {
      const posMatch = message.match(/position\s+(\d+)/i);
      if (posMatch) {
        const lc = positionToLineCol(source, Number(posMatch[1]));
        errorLine = lc.line;
        errorColumn = lc.column;
      }
    }

    return {
      valid: false,
      parsed: null,
      errorMessage: message,
      errorLine,
      errorColumn,
      stats: null,
    };
  }
}

function computeLineDiffOps(oldText: string, newText: string): DiffOp[] {
  const a = oldText === "" ? [] : oldText.split(/\r?\n/);
  const b = newText === "" ? [] : newText.split(/\r?\n/);
  const n = a.length;
  const m = b.length;

  // Guard against extreme sizes so browser stays responsive
  if (n * m > 350_000) {
    const ops: DiffOp[] = [];
    const maxLen = Math.max(n, m);
    for (let i = 0; i < maxLen; i++) {
      if (i < n && i < m && a[i] === b[i]) {
        ops.push({ type: "equal", line: a[i], oldNum: i + 1, newNum: i + 1 });
      } else {
        if (i < n) {
          ops.push({ type: "delete", line: a[i], oldNum: i + 1, newNum: null });
        }
        if (i < m) {
          ops.push({ type: "insert", line: b[i], oldNum: null, newNum: i + 1 });
        }
      }
    }
    return ops;
  }

  const dp: Uint32Array[] = Array.from(
    { length: n + 1 },
    () => new Uint32Array(m + 1)
  );

  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const ops: DiffOp[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      ops.push({ type: "equal", line: a[i], oldNum: i + 1, newNum: j + 1 });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      ops.push({ type: "delete", line: a[i], oldNum: i + 1, newNum: null });
      i += 1;
    } else {
      ops.push({ type: "insert", line: b[j], oldNum: null, newNum: j + 1 });
      j += 1;
    }
  }
  while (i < n) {
    ops.push({ type: "delete", line: a[i], oldNum: i + 1, newNum: null });
    i += 1;
  }
  while (j < m) {
    ops.push({ type: "insert", line: b[j], oldNum: null, newNum: j + 1 });
    j += 1;
  }

  return ops;
}

function buildSideBySideRows(ops: DiffOp[]): SideBySideRow[] {
  const rows: SideBySideRow[] = [];
  let idx = 0;

  while (idx < ops.length) {
    if (ops[idx].type === "equal") {
      rows.push({
        leftNum: ops[idx].oldNum,
        leftText: ops[idx].line,
        leftType: "equal",
        rightNum: ops[idx].newNum,
        rightText: ops[idx].line,
        rightType: "equal",
      });
      idx += 1;
      continue;
    }

    const deletes: DiffOp[] = [];
    const inserts: DiffOp[] = [];
    while (idx < ops.length && ops[idx].type !== "equal") {
      if (ops[idx].type === "delete") deletes.push(ops[idx]);
      else inserts.push(ops[idx]);
      idx += 1;
    }

    const pairs = Math.max(deletes.length, inserts.length);
    for (let k = 0; k < pairs; k++) {
      const del = deletes[k];
      const ins = inserts[k];
      rows.push({
        leftNum: del ? del.oldNum : null,
        leftText: del ? del.line : null,
        leftType: del ? "delete" : "empty",
        rightNum: ins ? ins.newNum : null,
        rightText: ins ? ins.line : null,
        rightType: ins ? "insert" : "empty",
      });
    }
  }

  return rows;
}

export default function JsonDiffStudioTool() {
  const { stagedText, consumeStagedData } = useFileHandoff();

  const [activeTab, setActiveTab] = useState<StudioTab>("json");

  // Tab 1: JSON Formatter & Validator
  const [jsonInput, setJsonInput] = useState<string>(
    () => stagedText ?? SAMPLE_JSON
  );
  const [indentSpaces, setIndentSpaces] = useState<2 | 4>(2);
  const [copiedJson, setCopiedJson] = useState(false);

  // Tab 2: Side-by-Side Diff Checker
  const [originalText, setOriginalText] = useState<string>(SAMPLE_DIFF_OLD);
  const [modifiedText, setModifiedText] = useState<string>(SAMPLE_DIFF_NEW);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const staged = consumeStagedData();
    if (staged.text) return;
    const jsonFile = staged.files.find(
      (file) =>
        file.type === "application/json" ||
        file.type === "text/plain" ||
        /\.(json|txt|geojson)$/i.test(file.name)
    );
    if (!jsonFile) return;

    let cancelled = false;
    void jsonFile
      .text()
      .then((content) => {
        if (!cancelled) {
          setJsonInput(content);
        }
      })
      .catch(() => {
        // Ignore unreadable file
      });
    return () => {
      cancelled = true;
    };
  }, [consumeStagedData]);

  const jsonValidation = useMemo(() => validateJson(jsonInput), [jsonInput]);

  const handleFormat = (spaces: 2 | 4) => {
    setIndentSpaces(spaces);
    if (!jsonValidation.valid || jsonValidation.parsed === null) return;
    setJsonInput(JSON.stringify(jsonValidation.parsed, null, spaces));
  };

  const handleMinify = () => {
    if (!jsonValidation.valid || jsonValidation.parsed === null) return;
    setJsonInput(JSON.stringify(jsonValidation.parsed));
  };

  const handleSortKeys = () => {
    if (!jsonValidation.valid || jsonValidation.parsed === null) return;
    const sorted = sortObjectKeysDeep(jsonValidation.parsed);
    setJsonInput(JSON.stringify(sorted, null, indentSpaces));
  };

  const handleCopyJson = async () => {
    if (!jsonInput) return;
    try {
      await navigator.clipboard.writeText(jsonInput);
      setCopiedJson(true);
      window.setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleDownloadJson = () => {
    if (!jsonInput.trim()) return;
    const blob = new Blob([jsonInput], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "formatted.json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const diffData = useMemo(() => {
    const ops = computeLineDiffOps(originalText, modifiedText);
    const rows = buildSideBySideRows(ops);
    let added = 0;
    let removed = 0;
    let unchanged = 0;
    for (const op of ops) {
      if (op.type === "insert") added += 1;
      else if (op.type === "delete") removed += 1;
      else unchanged += 1;
    }
    return { rows, added, removed, unchanged };
  }, [originalText, modifiedText]);

  const jsonLines = useMemo(() => jsonInput.split(/\r?\n/), [jsonInput]);

  return (
    <div className="space-y-6">
      <div
        role="tablist"
        aria-label="JSON and Diff Studio tabs"
        className="inline-flex rounded-xl border border-zinc-200 bg-zinc-100/80 p-1 dark:border-zinc-800 dark:bg-zinc-900"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "json"}
          onClick={() => setActiveTab("json")}
          className={cn(
            "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-all sm:text-sm",
            activeTab === "json"
              ? "bg-white text-zinc-950 shadow-2xs dark:bg-zinc-800 dark:text-zinc-50"
              : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
          )}
        >
          <Braces className="h-4 w-4" />
          JSON Formatter &amp; Validator
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "diff"}
          onClick={() => setActiveTab("diff")}
          className={cn(
            "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-all sm:text-sm",
            activeTab === "diff"
              ? "bg-white text-zinc-950 shadow-2xs dark:bg-zinc-800 dark:text-zinc-50"
              : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
          )}
        >
          <FileDiff className="h-4 w-4" />
          Side-by-Side Diff Checker
        </button>
      </div>

      {activeTab === "json" ? (
        <div className="space-y-4">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json,text/plain,.txt"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) {
                void file.text().then((content) => setJsonInput(content));
              }
              event.target.value = "";
            }}
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={!jsonValidation.valid || !jsonInput.trim()}
                onClick={() => handleFormat(2)}
                className={cn(
                  "rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-40",
                  indentSpaces === 2
                    ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                    : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
                )}
              >
                Format (2 sp)
              </button>
              <button
                type="button"
                disabled={!jsonValidation.valid || !jsonInput.trim()}
                onClick={() => handleFormat(4)}
                className={cn(
                  "rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-40",
                  indentSpaces === 4
                    ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                    : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
                )}
              >
                Format (4 sp)
              </button>
              <button
                type="button"
                disabled={!jsonValidation.valid || !jsonInput.trim()}
                onClick={handleMinify}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-40 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                <Minimize2 className="h-3.5 w-3.5" />
                Minify
              </button>
              <button
                type="button"
                disabled={!jsonValidation.valid || !jsonInput.trim()}
                onClick={handleSortKeys}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-40 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                <ArrowDownAZ className="h-3.5 w-3.5" />
                Sort Keys
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
              >
                <Upload className="h-3.5 w-3.5" />
                Load
              </button>
              <button
                type="button"
                onClick={() => setJsonInput(SAMPLE_JSON)}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Sample
              </button>
              <button
                type="button"
                disabled={!jsonInput}
                onClick={handleCopyJson}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-40 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
              >
                {copiedJson ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={!jsonInput.trim()}
                onClick={handleDownloadJson}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-40 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
              >
                <Download className="h-3.5 w-3.5" />
                .json
              </button>
              <button
                type="button"
                disabled={!jsonInput}
                onClick={() => setJsonInput("")}
                aria-label="Clear JSON"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-500 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-40 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div
            className={cn(
              "flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs",
              !jsonInput.trim()
                ? "border-zinc-200 bg-zinc-50 text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400"
                : jsonValidation.valid
                  ? "border-emerald-200 bg-emerald-50/80 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300"
                  : "border-red-200 bg-red-50/90 text-red-800 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300"
            )}
          >
            <div className="flex items-center gap-2">
              {!jsonInput.trim() ? (
                <span>Paste or load JSON to validate and format.</span>
              ) : jsonValidation.valid ? (
                <>
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span className="font-semibold">Valid JSON</span>
                </>
              ) : (
                <>
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span className="font-mono font-medium">
                    {jsonValidation.errorLine !== null
                      ? `Line ${jsonValidation.errorLine}${jsonValidation.errorColumn ? `, Col ${jsonValidation.errorColumn}` : ""}: `
                      : ""}
                    {jsonValidation.errorMessage}
                  </span>
                </>
              )}
            </div>

            {jsonValidation.stats ? (
              <div className="flex items-center gap-3 font-mono text-[11px]">
                <span>{jsonLines.length} lines</span>
                <span>{jsonValidation.stats.keys} keys</span>
                <span>{jsonValidation.stats.bytes.toLocaleString()} bytes</span>
              </div>
            ) : null}
          </div>

          {!jsonValidation.valid &&
          jsonValidation.errorLine !== null &&
          jsonLines[jsonValidation.errorLine - 1] !== undefined ? (
            <div className="overflow-x-auto rounded-xl border border-red-200/80 bg-red-50/40 px-3.5 py-2 font-mono text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
              <span className="mr-3 select-none text-red-500">
                Line {jsonValidation.errorLine} →
              </span>
              <span>{jsonLines[jsonValidation.errorLine - 1] || "(empty line)"}</span>
            </div>
          ) : null}

          <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
            <label htmlFor="json-editor-textarea" className="sr-only">
              JSON editor
            </label>
            <textarea
              id="json-editor-textarea"
              rows={15}
              spellCheck={false}
              value={jsonInput}
              onChange={(event) => setJsonInput(event.target.value)}
              placeholder='{"hello": "campuskit"}'
              className="block w-full resize-y bg-transparent p-4 font-mono text-xs leading-relaxed text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-zinc-100 dark:placeholder:text-zinc-600"
            />
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-700 dark:border-emerald-900/70 dark:bg-emerald-950/60 dark:text-emerald-300">
                +{diffData.added} added
              </span>
              <span className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 font-semibold text-rose-700 dark:border-rose-900/70 dark:bg-rose-950/60 dark:text-rose-300">
                -{diffData.removed} removed
              </span>
              <span className="rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-0.5 font-medium text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
                {diffData.unchanged} unchanged
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setOriginalText(SAMPLE_DIFF_OLD);
                  setModifiedText(SAMPLE_DIFF_NEW);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Sample Diff
              </button>
              <button
                type="button"
                onClick={() => {
                  setOriginalText(modifiedText);
                  setModifiedText(originalText);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                Swap
              </button>
              <button
                type="button"
                onClick={() => {
                  setOriginalText("");
                  setModifiedText("");
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear
              </button>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="diff-original"
                className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
              >
                Original
              </label>
              <textarea
                id="diff-original"
                rows={8}
                spellCheck={false}
                value={originalText}
                onChange={(event) => setOriginalText(event.target.value)}
                placeholder="Paste original text or code here…"
                className="block w-full resize-y rounded-xl border border-zinc-200 bg-white p-3 font-mono text-xs leading-relaxed text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="diff-modified"
                className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
              >
                Modified
              </label>
              <textarea
                id="diff-modified"
                rows={8}
                spellCheck={false}
                value={modifiedText}
                onChange={(event) => setModifiedText(event.target.value)}
                placeholder="Paste modified text or code here…"
                className="block w-full resize-y rounded-xl border border-zinc-200 bg-white p-3 font-mono text-xs leading-relaxed text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
            <div className="grid grid-cols-2 border-b border-zinc-200 bg-zinc-50 text-[11px] font-semibold text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-400">
              <div className="border-r border-zinc-200 px-3 py-2 dark:border-zinc-800">
                Original
              </div>
              <div className="px-3 py-2">Modified</div>
            </div>

            {diffData.rows.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
                Paste text into Original and Modified above to see a
                line-by-line diff.
              </div>
            ) : (
              <div className="max-h-[420px] overflow-auto font-mono text-xs">
                {diffData.rows.map((row, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-2 border-b border-zinc-100 last:border-b-0 dark:border-zinc-900"
                  >
                    <div
                      className={cn(
                        "flex border-r border-zinc-200 dark:border-zinc-800",
                        row.leftType === "delete"
                          ? "bg-rose-50/90 text-rose-950 dark:bg-rose-950/40 dark:text-rose-200"
                          : row.leftType === "empty"
                            ? "bg-zinc-50/70 dark:bg-zinc-900/30"
                            : "text-zinc-700 dark:text-zinc-300"
                      )}
                    >
                      <span className="w-10 shrink-0 select-none border-r border-zinc-200/70 px-2 py-1 text-right text-[10px] text-zinc-400 dark:border-zinc-800 dark:text-zinc-600">
                        {row.leftNum ?? ""}
                      </span>
                      <span className="w-5 shrink-0 select-none py-1 text-center font-bold text-rose-600 dark:text-rose-400">
                        {row.leftType === "delete" ? "−" : ""}
                      </span>
                      <pre className="min-w-0 flex-1 overflow-x-auto py-1 pr-3 whitespace-pre-wrap break-all">
                        {row.leftText ?? ""}
                      </pre>
                    </div>

                    <div
                      className={cn(
                        "flex",
                        row.rightType === "insert"
                          ? "bg-emerald-50/90 text-emerald-950 dark:bg-emerald-950/40 dark:text-emerald-200"
                          : row.rightType === "empty"
                            ? "bg-zinc-50/70 dark:bg-zinc-900/30"
                            : "text-zinc-700 dark:text-zinc-300"
                      )}
                    >
                      <span className="w-10 shrink-0 select-none border-r border-zinc-200/70 px-2 py-1 text-right text-[10px] text-zinc-400 dark:border-zinc-800 dark:text-zinc-600">
                        {row.rightNum ?? ""}
                      </span>
                      <span className="w-5 shrink-0 select-none py-1 text-center font-bold text-emerald-600 dark:text-emerald-400">
                        {row.rightType === "insert" ? "+" : ""}
                      </span>
                      <pre className="min-w-0 flex-1 overflow-x-auto py-1 pr-3 whitespace-pre-wrap break-all">
                        {row.rightText ?? ""}
                      </pre>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
