"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, FileText, Trash2, Upload } from "lucide-react";
import { useFileHandoff } from "@/context/FileHandoffContext";
import { cn } from "@/lib/utils";

const WORDS_PER_MINUTE_READ = 200;
const WORDS_PER_MINUTE_SPEAK = 130;

const SAMPLE_TEXT = `CampusKit runs every calculation directly in your browser. Whether you are checking an essay word limit, trimming a scholarship statement, or timing a five-minute class presentation, your writing never leaves your device.

Paste any draft here or drop a plain-text file to see live word, character, sentence, and paragraph statistics.`;

interface TextStats {
  words: number;
  characters: number;
  charactersNoSpaces: number;
  sentences: number;
  paragraphs: number;
  readingTimeLabel: string;
  speakingTimeLabel: string;
}

function formatDuration(words: number, wpm: number): string {
  if (words === 0) return "0 sec";
  const totalSeconds = Math.max(1, Math.round((words / wpm) * 60));
  if (totalSeconds < 60) return `${totalSeconds} sec`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return seconds === 0 ? `${minutes} min` : `${minutes}m ${seconds}s`;
}

function analyzeText(input: string): TextStats {
  const trimmed = input.trim();
  const words = trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
  const characters = input.length;
  const charactersNoSpaces = input.replace(/\s/g, "").length;

  const sentences = trimmed
    ? trimmed
        .split(/(?<=[.!?])(?:\s+|$)|\n+/)
        .map((segment) => segment.trim())
        .filter((segment) => /[A-Za-z0-9]/.test(segment)).length
    : 0;

  const paragraphs = trimmed
    ? trimmed
        .split(/\n\s*\n+/)
        .map((paragraph) => paragraph.trim())
        .filter(Boolean).length
    : 0;

  return {
    words,
    characters,
    charactersNoSpaces,
    sentences,
    paragraphs,
    readingTimeLabel: formatDuration(words, WORDS_PER_MINUTE_READ),
    speakingTimeLabel: formatDuration(words, WORDS_PER_MINUTE_SPEAK),
  };
}

export default function WordCounterTool() {
  const { stagedText, consumeStagedData } = useFileHandoff();
  const [text, setText] = useState(() => stagedText ?? "");
  const [loadedFileName, setLoadedFileName] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [copied, setCopied] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadPlainTextFile = useCallback(async (file: File) => {
    try {
      const content = await file.text();
      setText(content);
      setLoadedFileName(file.name);
    } catch {
      // Ignore unreadable files
    }
  }, []);

  useEffect(() => {
    const staged = consumeStagedData();
    if (staged.text) {
      return;
    }
    const textFile = staged.files.find(
      (file) =>
        file.type === "text/plain" ||
        file.type === "" ||
        /\.(txt|md|csv|log)$/i.test(file.name)
    );
    if (!textFile) return;

    let cancelled = false;
    void textFile
      .text()
      .then((content) => {
        if (!cancelled) {
          setText(content);
          setLoadedFileName(textFile.name);
        }
      })
      .catch(() => {
        // Ignore unreadable files
      });

    return () => {
      cancelled = true;
    };
  }, [consumeStagedData]);

  const stats = useMemo(() => analyzeText(text), [text]);

  const handleCopy = async () => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard permission failure
    }
  };

  const handleClear = () => {
    setText("");
    setLoadedFileName(null);
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const droppedFile = event.dataTransfer.files?.[0];
    if (droppedFile) {
      void loadPlainTextFile(droppedFile);
    }
  };

  const statCards = [
    { label: "Words", value: stats.words.toLocaleString(), emphasis: true },
    {
      label: "Characters",
      value: stats.characters.toLocaleString(),
      sublabel: `${stats.charactersNoSpaces.toLocaleString()} no spaces`,
    },
    { label: "Sentences", value: stats.sentences.toLocaleString() },
    { label: "Paragraphs", value: stats.paragraphs.toLocaleString() },
    {
      label: "Reading Time",
      value: stats.readingTimeLabel,
      sublabel: `~${WORDS_PER_MINUTE_READ} wpm`,
    },
    {
      label: "Speaking Time",
      value: stats.speakingTimeLabel,
      sublabel: `~${WORDS_PER_MINUTE_SPEAK} wpm`,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {statCards.map((card) => (
          <div
            key={card.label}
            className={cn(
              "rounded-xl border px-4 py-3 transition-colors",
              card.emphasis
                ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                : "border-zinc-200 bg-zinc-50/70 text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-100"
            )}
          >
            <div
              className={cn(
                "text-xs font-medium",
                card.emphasis
                  ? "text-zinc-300 dark:text-zinc-600"
                  : "text-zinc-500 dark:text-zinc-400"
              )}
            >
              {card.label}
            </div>
            <div className="mt-1 font-mono text-xl font-semibold tracking-tight tabular-nums">
              {card.value}
            </div>
            {card.sublabel ? (
              <div
                className={cn(
                  "mt-0.5 text-[11px]",
                  card.emphasis
                    ? "text-zinc-300 dark:text-zinc-600"
                    : "text-zinc-500 dark:text-zinc-400"
                )}
              >
                {card.sublabel}
              </div>
            ) : null}
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="text/plain,.txt,.md"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) {
                void loadPlainTextFile(file);
              }
              event.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-700 dark:hover:bg-zinc-800"
          >
            <Upload className="h-3.5 w-3.5" />
            Load .txt File
          </button>
          <button
            type="button"
            onClick={() => {
              setText(SAMPLE_TEXT);
              setLoadedFileName(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-700 dark:hover:bg-zinc-800"
          >
            <FileText className="h-3.5 w-3.5" />
            Sample Text
          </button>
          {loadedFileName ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-zinc-100 px-2.5 py-1 text-xs text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
              Loaded: <span className="font-medium">{loadedFileName}</span>
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            disabled={!text}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-700 dark:hover:bg-zinc-800"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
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
            onClick={handleClear}
            disabled={!text}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-45 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-red-900/60 dark:hover:bg-red-950/50 dark:hover:text-red-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </button>
        </div>
      </div>

      <div
        onDragOver={(event) => {
          event.preventDefault();
          if (!isDragging) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={cn(
          "relative rounded-xl border transition-colors",
          isDragging
            ? "border-emerald-500 bg-emerald-50/40 dark:border-emerald-400 dark:bg-emerald-950/20"
            : "border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950"
        )}
      >
        <label htmlFor="word-counter-input" className="sr-only">
          Text to analyze
        </label>
        <textarea
          id="word-counter-input"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            if (loadedFileName) setLoadedFileName(null);
          }}
          placeholder="Paste or type your essay, notes, or drop a .txt file here..."
          rows={12}
          className="block w-full resize-y rounded-xl bg-transparent p-4 text-sm leading-relaxed text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-zinc-100 dark:placeholder:text-zinc-500"
        />
        {isDragging ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-xl bg-emerald-50/85 backdrop-blur-[1px] dark:bg-emerald-950/80">
            <p className="text-sm font-medium text-emerald-700 dark:text-emerald-300">
              Drop plain text file to count words
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
