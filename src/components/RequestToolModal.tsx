"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  MessageSquarePlus,
  X,
} from "lucide-react";
import { TOOL_CATEGORIES, type ToolCategory } from "@/registry/types";

export const REQUEST_TOOL_URL =
  "https://github.com/sivasankaran276/campuskit/issues/new";

interface RequestToolModalProps {
  open: boolean;
  onClose: () => void;
}

function RequestToolModalContent({ onClose }: { onClose: () => void }) {
  const [toolName, setToolName] = useState("");
  const [category, setCategory] = useState<ToolCategory | "Other">(
    "Student Pipelines"
  );
  const [problem, setProblem] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const trimmedName = toolName.trim();
  const trimmedProblem = problem.trim();
  const isReady = trimmedName.length > 0 && trimmedProblem.length > 0;

  const formattedRequest = useMemo(() => {
    const nameLine = trimmedName || "<Tool Name>";
    const problemLine =
      trimmedProblem || "<Describe the student workflow or pain point>";
    return [
      `### Tool Request: ${nameLine}`,
      "",
      `**Suggested Category:** ${category}`,
      "",
      "**Problem it solves:**",
      problemLine,
      "",
      "**Client-side requirement:**",
      "Should run 100% locally in the browser with zero file uploads.",
    ].join("\n");
  }, [trimmedName, category, trimmedProblem]);

  const githubIssueUrl = useMemo(() => {
    const title = trimmedName
      ? `[Tool Request] ${trimmedName}`
      : "[Tool Request] New CampusKit Utility";
    const params = new URLSearchParams({
      title,
      body: formattedRequest,
      labels: "tool-request",
    });
    return `${REQUEST_TOOL_URL}?${params.toString()}`;
  }, [trimmedName, formattedRequest]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formattedRequest);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="request-tool-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        role="presentation"
        onClick={onClose}
        className="fixed inset-0 bg-zinc-950/50 backdrop-blur-[2px] dark:bg-black/70"
      />

      <div className="relative z-10 flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-950">
        <div className="flex items-center justify-between gap-3 border-b border-zinc-200/80 px-5 py-4 dark:border-zinc-800/80">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
              <MessageSquarePlus className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="request-tool-modal-title"
                className="text-sm font-semibold text-zinc-950 dark:text-zinc-50"
              >
                Request a CampusKit Tool
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Suggest a privacy-first utility that would save classmates time
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close request modal"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-5">
          <div className="space-y-1.5">
            <label
              htmlFor="request-tool-name"
              className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Tool Name
            </label>
            <input
              id="request-tool-name"
              type="text"
              value={toolName}
              onChange={(event) => setToolName(event.target.value)}
              placeholder="e.g., Timetable Clash Checker or Citation Formatter"
              className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50/70 px-3 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-900 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50 dark:placeholder:text-zinc-500 dark:focus:border-zinc-400 dark:focus:bg-zinc-950"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="request-tool-category"
              className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Category
            </label>
            <select
              id="request-tool-category"
              value={category}
              onChange={(event) =>
                setCategory(event.target.value as ToolCategory | "Other")
              }
              className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50/70 px-3 text-sm text-zinc-950 focus:border-zinc-900 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50 dark:focus:border-zinc-400 dark:focus:bg-zinc-950"
            >
              {TOOL_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
              <option value="Other">Other</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="request-tool-problem"
              className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Problem it solves
            </label>
            <textarea
              id="request-tool-problem"
              rows={4}
              value={problem}
              onChange={(event) => setProblem(event.target.value)}
              placeholder="What tedious assignment, lab, or portal task should this automate? Mention input/output formats if relevant."
              className="w-full resize-none rounded-xl border border-zinc-200 bg-zinc-50/70 p-3 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-900 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50 dark:placeholder:text-zinc-500 dark:focus:border-zinc-400 dark:focus:bg-zinc-950"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200/80 pt-4 dark:border-zinc-800/80">
            <button
              type="button"
              onClick={handleCopy}
              disabled={!isReady}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 transition-colors hover:border-zinc-300 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-700 dark:hover:bg-zinc-800"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  Copied Request
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy Formatted Request
                </>
              )}
            </button>

            <a
              href={isReady ? githubIssueUrl : undefined}
              target="_blank"
              rel="noopener noreferrer"
              aria-disabled={!isReady}
              onClick={(event) => {
                if (!isReady) event.preventDefault();
              }}
              className={
                isReady
                  ? "inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
                  : "inline-flex cursor-not-allowed items-center gap-1.5 rounded-xl bg-zinc-950/40 px-4 py-2 text-xs font-semibold text-white/80 dark:bg-zinc-100/40 dark:text-zinc-950/70"
              }
            >
              Open GitHub Issue
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

export function RequestToolModal({ open, onClose }: RequestToolModalProps) {
  if (!open) return null;
  return <RequestToolModalContent onClose={onClose} />;
}
