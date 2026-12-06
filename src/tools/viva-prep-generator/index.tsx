"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  Image as ImageIcon,
  Info,
  KeyRound,
  Loader2,
  Printer,
  Settings,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { useFileHandoff } from "@/context/FileHandoffContext";
import { useUserPrefs } from "@/context/UserPrefsContext";
import {
  generateStructuredJson,
  MAX_GEMINI_INLINE_PDF_BYTES,
  PROVIDER_META,
  type PageImageAttachment,
} from "@/lib/byokAi";
import { cn } from "@/lib/utils";

type QuestionCount = 5 | 10 | 15;
type VivaDifficulty =
  | "Basic Concepts"
  | "Standard Lab Viva"
  | "Strict External Examiner";
type CardDifficulty = "Basic" | "Standard" | "Tricky";

interface VivaCard {
  id: string;
  question: string;
  answer: string;
  examinerTrap: string;
  difficulty: CardDifficulty;
}

interface RenderedSlidePage {
  pageNumber: number;
  dataUrl: string;
  base64: string;
  width: number;
  height: number;
}

interface VisualPdfState {
  fileName: string;
  pageCount: number;
  sizeBytes: number;
  pdfBase64: string | null;
  pages: RenderedSlidePage[];
}

type PdfExtractionResult =
  | {
      mode: "text";
      text: string;
      pageCount: number;
    }
  | {
      mode: "visual";
      visual: VisualPdfState;
      fallbackSnippet: string;
    };

const QUESTION_COUNTS: readonly QuestionCount[] = [5, 10, 15];

const DIFFICULTY_OPTIONS: ReadonlyArray<{
  value: VivaDifficulty;
  hint: string;
}> = [
  { value: "Basic Concepts", hint: "Core definitions & principles" },
  { value: "Standard Lab Viva", hint: "Procedure, formulas & why-questions" },
  {
    value: "Strict External Examiner",
    hint: "Edge cases, trade-offs & follow-ups",
  },
];

const MAX_SOURCE_CHARS = 28_000;
const MIN_SELECTABLE_TEXT_CHARS = 50;
const MAX_VISUAL_PAGES = 20;
const VISUAL_MAX_WIDTH_PX = 1100;
const VISUAL_JPEG_QUALITY = 0.78;
const PREVIEW_THUMBNAIL_COUNT = 6;

const GEMINI_VIVA_SCHEMA: Record<string, unknown> = {
  type: "OBJECT",
  properties: {
    questions: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          question: { type: "STRING" },
          answer: { type: "STRING" },
          examinerTrap: { type: "STRING" },
          difficulty: {
            type: "STRING",
            enum: ["Basic", "Standard", "Tricky"],
          },
        },
        required: ["question", "answer", "examinerTrap", "difficulty"],
      },
    },
  },
  required: ["questions"],
};

const SAMPLE_LAB_NOTES = `Experiment 4: RC Low-Pass Filter & Frequency Response Analysis

Aim:
To construct a first-order RC passive low-pass filter using R = 10 kOhm and C = 0.01 uF, measure its voltage gain across frequencies from 100 Hz to 100 kHz, and verify the -3 dB cutoff frequency.

Theory:
A first-order RC low-pass filter passes low-frequency signals and attenuates high-frequency signals because capacitive reactance X_C = 1 / (2 * pi * f * C) decreases as frequency increases.
The cutoff frequency is f_c = 1 / (2 * pi * R * C). For R = 10 kOhm and C = 0.01 uF, f_c = 1591.5 Hz (~1.59 kHz).
At f = f_c:
- Magnitude gain |H(j*omega)| = 1 / sqrt(2) = 0.707 (-3.01 dB).
- Phase shift phi = -arctan(f / f_c) = -45 degrees (output lags input).
Above the cutoff frequency (stopband), the magnitude rolls off at -20 dB/decade (-6 dB/octave), and phase approaches -90 degrees.

Practical Observations & Pitfalls:
- Loading effect: Connecting a low-impedance load resistor R_L directly across C reduces the effective impedance and shifts the cutoff frequency upward while lowering passband gain. Using a unity-gain op-amp buffer prevents loading.
- Function generator output impedance (typically 50 Ohm) is negligible compared to 10 kOhm, but matters if R is very small.
- Oscilloscope probes should be set to 10x attenuation to minimize probe capacitance (~15 pF vs ~100 pF at 1x) when measuring high frequencies.`;

function isPdfFile(file: File): boolean {
  return file.type === "application/pdf" || /\.pdf$/i.test(file.name);
}

function isTextOrMarkdownFile(file: File): boolean {
  return (
    file.type === "text/plain" ||
    file.type === "text/markdown" ||
    file.type === "text/x-markdown" ||
    /\.(txt|md|markdown)$/i.test(file.name)
  );
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    let chunk = "";
    for (let j = 0; j < slice.length; j++) {
      chunk += String.fromCharCode(slice[j]);
    }
    parts.push(chunk);
  }
  return btoa(parts.join(""));
}

async function extractPdfForViva(
  file: File,
  onProgress?: (status: string) => void
): Promise<PdfExtractionResult> {
  const pdfjsLib = await import("pdfjs-dist");
  pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const arrayBuffer = await file.arrayBuffer();
  const rawBytes = new Uint8Array(arrayBuffer);
  // Copy bytes before transferring to the PDF.js worker so rawBytes remains intact for base64 encoding
  const workerBytes = rawBytes.slice();

  onProgress?.("Reading PDF text layer locally…");
  const loadingTask = pdfjsLib.getDocument({ data: workerBytes });

  try {
    const pdfDoc = await loadingTask.promise;
    const pageTexts: string[] = [];
    for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);
      const content = await page.getTextContent();
      const strings: string[] = [];
      for (const item of content.items) {
        if ("str" in item && typeof item.str === "string") {
          strings.push(item.str);
        }
      }
      const joined = strings.join(" ").trim();
      if (joined) {
        pageTexts.push(joined);
      }
    }

    const extractedText = pageTexts
      .join("\n\n")
      .replace(/[ \t]+/g, " ")
      .trim();
    const nonWhitespaceCount = extractedText.replace(/\s+/g, "").length;

    if (nonWhitespaceCount >= MIN_SELECTABLE_TEXT_CHARS) {
      return {
        mode: "text",
        text: extractedText,
        pageCount: pdfDoc.numPages,
      };
    }

    // Image-only / scanned PDF fallback: render slides to offscreen Canvas JPEGs
    const pagesToRender = Math.min(pdfDoc.numPages, MAX_VISUAL_PAGES);
    const renderedPages: RenderedSlidePage[] = [];

    for (let pageNum = 1; pageNum <= pagesToRender; pageNum++) {
      onProgress?.(
        `Rendering slide ${pageNum} of ${pagesToRender} for Vision AI…`
      );
      const page = await pdfDoc.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const scale = Math.min(
        2,
        Math.max(0.5, VISUAL_MAX_WIDTH_PX / Math.max(1, baseViewport.width))
      );
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));

      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }

      await page.render({ canvas, viewport }).promise;
      const dataUrl = canvas.toDataURL("image/jpeg", VISUAL_JPEG_QUALITY);
      const base64 = dataUrl.replace(/^data:image\/jpeg;base64,/, "");
      page.cleanup();

      renderedPages.push({
        pageNumber: pageNum,
        dataUrl,
        base64,
        width: canvas.width,
        height: canvas.height,
      });
    }

    const pdfBase64 =
      rawBytes.byteLength < MAX_GEMINI_INLINE_PDF_BYTES
        ? uint8ArrayToBase64(rawBytes)
        : null;

    return {
      mode: "visual",
      visual: {
        fileName: file.name,
        pageCount: pdfDoc.numPages,
        sizeBytes: rawBytes.byteLength,
        pdfBase64,
        pages: renderedPages,
      },
      fallbackSnippet: extractedText,
    };
  } finally {
    await loadingTask.destroy();
  }
}

function normalizeCardDifficulty(raw: unknown): CardDifficulty {
  if (typeof raw !== "string") return "Standard";
  const lower = raw.toLowerCase();
  if (lower.includes("basic") || lower.includes("easy")) return "Basic";
  if (
    lower.includes("tricky") ||
    lower.includes("hard") ||
    lower.includes("strict") ||
    lower.includes("advanced")
  ) {
    return "Tricky";
  }
  return "Standard";
}

function extractVivaCards(parsed: unknown): VivaCard[] {
  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object"
      ? (() => {
          const rec = parsed as Record<string, unknown>;
          if (Array.isArray(rec.questions)) return rec.questions;
          if (Array.isArray(rec.cards)) return rec.cards;
          if (Array.isArray(rec.items)) return rec.items;
          return null;
        })()
      : null;

  if (!list || list.length === 0) {
    throw new Error(
      "The model returned an empty question list. Add more detail to your notes and try again."
    );
  }

  const cards: VivaCard[] = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const question =
      typeof rec.question === "string" ? rec.question.trim() : "";
    const answer = typeof rec.answer === "string" ? rec.answer.trim() : "";
    const examinerTrap =
      typeof rec.examinerTrap === "string"
        ? rec.examinerTrap.trim()
        : typeof rec.examiner_trap === "string"
          ? rec.examiner_trap.trim()
          : "";

    if (!question || !answer) continue;

    cards.push({
      id: `viva-${i + 1}-${Date.now()}`,
      question,
      answer,
      examinerTrap:
        examinerTrap ||
        "Be ready to explain the underlying intuition and cite exact units or edge cases.",
      difficulty: normalizeCardDifficulty(rec.difficulty),
    });
  }

  if (cards.length === 0) {
    throw new Error(
      "Could not parse structured Q&A cards from the response. Try regenerating or switching models in Settings."
    );
  }

  return cards;
}

function buildStudySheetMarkdown(
  cards: VivaCard[],
  meta: {
    sourceLabel: string;
    difficulty: VivaDifficulty;
    focusTopic: string;
  }
): string {
  const lines: string[] = [
    "# Viva & Oral Exam Study Sheet",
    "",
    `- **Source:** ${meta.sourceLabel}`,
    `- **Difficulty:** ${meta.difficulty}`,
  ];
  if (meta.focusTopic.trim()) {
    lines.push(`- **Focus Topic:** ${meta.focusTopic.trim()}`);
  }
  lines.push(`- **Questions:** ${cards.length}`, "", "---", "");

  cards.forEach((card, index) => {
    lines.push(`## Q${index + 1}. ${card.question}`);
    lines.push("");
    lines.push(`**Difficulty:** ${card.difficulty}`);
    lines.push("");
    lines.push(`**Model Answer:** ${card.answer}`);
    lines.push("");
    lines.push(`> **Examiner Trap / Follow-up:** ${card.examinerTrap}`);
    lines.push("");
  });

  return lines.join("\n");
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildPrintableHtml(
  cards: VivaCard[],
  meta: {
    sourceLabel: string;
    difficulty: VivaDifficulty;
    focusTopic: string;
  }
): string {
  const cardMarkup = cards
    .map(
      (card, index) => `
      <article class="card">
        <div class="card-head">
          <span class="q-num">Q${index + 1}</span>
          <span class="badge badge-${card.difficulty.toLowerCase()}">${escapeHtml(card.difficulty)}</span>
        </div>
        <h2>${escapeHtml(card.question)}</h2>
        <p class="answer"><strong>Model Answer:</strong> ${escapeHtml(card.answer)}</p>
        <div class="trap"><strong>Examiner Trap:</strong> ${escapeHtml(card.examinerTrap)}</div>
      </article>`
    )
    .join("\n");

  const focusHtml = meta.focusTopic.trim()
    ? ` · Focus: ${escapeHtml(meta.focusTopic.trim())}`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Viva Prep Study Sheet — CampusKit</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #18181b;
      margin: 24px 32px;
      line-height: 1.55;
      font-size: 13px;
    }
    header {
      border-bottom: 2px solid #18181b;
      padding-bottom: 10px;
      margin-bottom: 20px;
    }
    header h1 {
      margin: 0 0 4px 0;
      font-size: 20px;
    }
    header p {
      margin: 0;
      color: #52525b;
      font-size: 12px;
    }
    .card {
      border: 1px solid #d4d4d8;
      border-radius: 10px;
      padding: 12px 14px;
      margin-bottom: 14px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .card-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 6px;
    }
    .q-num {
      font-weight: 700;
      font-size: 12px;
      color: #52525b;
    }
    .badge {
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      padding: 2px 7px;
      border-radius: 999px;
      border: 1px solid #d4d4d8;
    }
    .badge-basic { background: #ecfdf5; color: #047857; border-color: #a7f3d0; }
    .badge-standard { background: #eff6ff; color: #1d4ed8; border-color: #bfdbfe; }
    .badge-tricky { background: #fef3c7; color: #b45309; border-color: #fde68a; }
    .card h2 {
      margin: 0 0 8px 0;
      font-size: 14px;
      line-height: 1.4;
    }
    .answer {
      margin: 0 0 8px 0;
      color: #27272a;
    }
    .trap {
      background: #fffbeb;
      border-left: 3px solid #d97706;
      padding: 7px 10px;
      font-size: 12px;
      color: #78350f;
      border-radius: 4px;
    }
    @media print {
      body { margin: 12mm; }
    }
  </style>
</head>
<body>
  <header>
    <h1>Viva &amp; Oral Exam Study Sheet</h1>
    <p>Source: ${escapeHtml(meta.sourceLabel)} · Mode: ${escapeHtml(meta.difficulty)}${focusHtml} · ${cards.length} Questions</p>
  </header>
  ${cardMarkup}
</body>
</html>`;
}

function getDifficultyBadgeClasses(level: CardDifficulty): string {
  switch (level) {
    case "Basic":
      return "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300";
    case "Tricky":
      return "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300";
    default:
      return "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900/60 dark:bg-sky-950/50 dark:text-sky-300";
  }
}

export default function VivaPrepGeneratorTool() {
  const {
    aiProvider,
    activeApiKey,
    activeModel,
    customBaseUrl,
    openSettings,
  } = useUserPrefs();
  const { stagedText, consumeStagedData } = useFileHandoff();

  const [sourceText, setSourceText] = useState(() => stagedText ?? "");
  const [sourceFileName, setSourceFileName] = useState<string | null>(null);
  const [sourcePageCount, setSourcePageCount] = useState<number | null>(null);
  const [visualPdf, setVisualPdf] = useState<VisualPdfState | null>(null);
  const [extractStatus, setExtractStatus] = useState<string | null>(null);
  const [isExtracting, setIsExtracting] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [questionCount, setQuestionCount] = useState<QuestionCount>(10);
  const [difficulty, setDifficulty] =
    useState<VivaDifficulty>("Standard Lab Viva");
  const [focusTopic, setFocusTopic] = useState("");

  const [cards, setCards] = useState<VivaCard[]>([]);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [practiceMode, setPracticeMode] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const [copiedMarkdown, setCopiedMarkdown] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const providerMeta = PROVIDER_META[aiProvider];
  const needsApiKey =
    aiProvider !== "custom" && activeApiKey.trim().length === 0;
  const hasVisualPdf =
    visualPdf !== null &&
    (Boolean(visualPdf.pdfBase64) || visualPdf.pages.length > 0);

  const processIncomingFile = useCallback(async (file: File) => {
    setFileError(null);

    if (isPdfFile(file)) {
      setIsExtracting(true);
      setExtractStatus("Reading PDF locally…");
      try {
        const result = await extractPdfForViva(file, (status) => {
          setExtractStatus(status);
        });
        if (result.mode === "text") {
          setVisualPdf(null);
          setSourceText(result.text);
          setSourceFileName(file.name);
          setSourcePageCount(result.pageCount);
        } else {
          setVisualPdf(result.visual);
          setSourceText(result.fallbackSnippet);
          setSourceFileName(file.name);
          setSourcePageCount(result.visual.pageCount);
        }
      } catch (err) {
        setFileError(
          err instanceof Error
            ? `Could not process PDF: ${err.message}`
            : "Could not read this PDF file."
        );
      } finally {
        setIsExtracting(false);
        setExtractStatus(null);
      }
      return;
    }

    if (isTextOrMarkdownFile(file)) {
      setIsExtracting(true);
      setExtractStatus("Reading file locally…");
      try {
        const content = await file.text();
        setVisualPdf(null);
        setSourceText(content);
        setSourceFileName(file.name);
        setSourcePageCount(null);
      } catch {
        setFileError("Could not read this text file.");
      } finally {
        setIsExtracting(false);
        setExtractStatus(null);
      }
      return;
    }

    setFileError(
      "Unsupported file type. Drop a .pdf lab manual, .md notes file, or .txt file."
    );
  }, []);

  useEffect(() => {
    const staged = consumeStagedData();
    if (staged.text) {
      return;
    }
    const candidate = staged.files.find(
      (file) => isPdfFile(file) || isTextOrMarkdownFile(file)
    );
    if (!candidate) return;

    let cancelled = false;

    const loadTask = isPdfFile(candidate)
      ? extractPdfForViva(candidate).then((result) => ({
          kind: "pdf" as const,
          result,
        }))
      : candidate.text().then((text) => ({
          kind: "text" as const,
          text,
        }));

    void loadTask
      .then((loaded) => {
        if (cancelled) return;
        setFileError(null);
        if (loaded.kind === "pdf") {
          if (loaded.result.mode === "text") {
            setVisualPdf(null);
            setSourceText(loaded.result.text);
            setSourceFileName(candidate.name);
            setSourcePageCount(loaded.result.pageCount);
          } else {
            setVisualPdf(loaded.result.visual);
            setSourceText(loaded.result.fallbackSnippet);
            setSourceFileName(candidate.name);
            setSourcePageCount(loaded.result.visual.pageCount);
          }
        } else {
          setVisualPdf(null);
          setSourceText(loaded.text);
          setSourceFileName(candidate.name);
          setSourcePageCount(null);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setFileError(
          err instanceof Error
            ? `Could not process dropped file: ${err.message}`
            : "Could not read the dropped file."
        );
      });

    return () => {
      cancelled = true;
    };
  }, [consumeStagedData]);

  const textStats = useMemo(() => {
    const trimmed = sourceText.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    const chars = trimmed.length;
    const truncated = chars > MAX_SOURCE_CHARS;
    return { words, chars, truncated };
  }, [sourceText]);

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void processIncomingFile(file);
    }
  };

  const handleClearAllSource = () => {
    setSourceText("");
    setSourceFileName(null);
    setSourcePageCount(null);
    setVisualPdf(null);
    setFileError(null);
  };

  const handleGenerate = async () => {
    setApiError(null);
    setFallbackNotice(null);

    const trimmedNotes = sourceText.trim();
    if (needsApiKey) {
      openSettings();
      return;
    }
    if (!hasVisualPdf && trimmedNotes.length < 40) {
      setApiError(
        "Please upload a PDF (text or image-based slides) or paste at least a short paragraph of lab/lecture notes first."
      );
      return;
    }

    setIsGenerating(true);

    const clippedNotes = trimmedNotes.slice(0, MAX_SOURCE_CHARS);
    const focusClause = focusTopic.trim()
      ? `Pay special attention to this focus topic: "${focusTopic.trim()}".`
      : "Cover the most important concepts, equations, diagrams, design choices, and practical pitfalls across the material.";

    const difficultyGuidance: Record<VivaDifficulty, string> = {
      "Basic Concepts":
        "Focus on clear foundational definitions, core formulas, and straightforward conceptual understanding suitable for an introductory viva.",
      "Standard Lab Viva":
        "Focus on typical university lab viva questions: why each step/component is used, how results change when parameters vary, and key theoretical links.",
      "Strict External Examiner":
        "Act like a strict external oral examiner: probe edge cases, assumptions, failure modes, trade-offs, derivations, and tricky 'what if' follow-ups.",
    };

    const systemPrompt = [
      "You are an experienced university engineering and science oral exam (viva) examiner.",
      "Always respond with a single valid JSON object matching this exact structure:",
      '{ "questions": [ { "question": string, "answer": string, "examinerTrap": string, "difficulty": "Basic" | "Standard" | "Tricky" } ] }',
      "Do not include markdown commentary outside the JSON object.",
    ].join("\n");

    const promptSections: string[] = [
      hasVisualPdf
        ? `Generate exactly ${questionCount} viva / oral-exam questions by visually reading the attached PDF slides/pages (including headings, equations, charts, circuit/block diagrams, and tables), returned as JSON.`
        : `Generate exactly ${questionCount} viva / oral-exam questions based strictly on the study material below, returned as JSON.`,
      `Difficulty mode: ${difficulty}. ${difficultyGuidance[difficulty]}`,
      focusClause,
      "",
      "For each item in the `questions` array, include:",
      "- question: A crisp, spoken-style viva question.",
      "- answer: A concise, technically accurate model answer (2-4 sentences) a student can speak clearly in an oral exam.",
      "- examinerTrap: A common misconception, tricky follow-up question, or subtle detail the examiner uses to test deeper understanding.",
      '- difficulty: One of "Basic", "Standard", or "Tricky".',
    ];

    if (clippedNotes.length > 0) {
      promptSections.push(
        "",
        hasVisualPdf
          ? "Additional Student Notes / Extracted Context:"
          : "Study Material:",
        "---",
        clippedNotes,
        "---"
      );
    }

    const pageImages: PageImageAttachment[] | undefined =
      hasVisualPdf && visualPdf
        ? visualPdf.pages.map((slide) => ({
            mimeType: "image/jpeg" as const,
            base64: slide.base64,
          }))
        : undefined;

    try {
      const result = await generateStructuredJson<unknown>({
        provider: aiProvider,
        apiKey: activeApiKey,
        model: activeModel,
        customBaseUrl: aiProvider === "custom" ? customBaseUrl : undefined,
        systemPrompt,
        userPrompt: promptSections.join("\n"),
        pdfBase64:
          hasVisualPdf && visualPdf?.pdfBase64
            ? visualPdf.pdfBase64
            : undefined,
        pageImages,
        geminiResponseSchema: GEMINI_VIVA_SCHEMA,
        temperature: 0.5,
      });

      const parsedCards = extractVivaCards(result.data);
      setCards(parsedCards);
      setExpandedIds(
        practiceMode ? new Set() : new Set(parsedCards.map((card) => card.id))
      );

      if (result.fellBackFrom) {
        setFallbackNotice(
          `${result.fellBackFrom} was busy — generated using ${result.modelUsed} instead.`
        );
      }
    } catch (err) {
      setApiError(
        err instanceof Error
          ? err.message
          : `Failed to contact ${providerMeta.shortLabel}. Check your internet connection and API key.`
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const toggleCard = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleTogglePracticeMode = () => {
    setPracticeMode((prev) => {
      const next = !prev;
      if (next) {
        setExpandedIds(new Set());
      } else {
        setExpandedIds(new Set(cards.map((card) => card.id)));
      }
      return next;
    });
  };

  const handleRevealAll = () => {
    setExpandedIds(new Set(cards.map((card) => card.id)));
  };

  const handleCollapseAll = () => {
    setExpandedIds(new Set());
  };

  const sourceLabel = sourceFileName ?? "Pasted Lecture / Lab Notes";

  const handleExportMarkdown = () => {
    if (cards.length === 0) return;
    const md = buildStudySheetMarkdown(cards, {
      sourceLabel,
      difficulty,
      focusTopic,
    });
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "viva-prep-study-sheet.md";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleCopyMarkdown = async () => {
    if (cards.length === 0) return;
    const md = buildStudySheetMarkdown(cards, {
      sourceLabel,
      difficulty,
      focusTopic,
    });
    try {
      await navigator.clipboard.writeText(md);
      setCopiedMarkdown(true);
      window.setTimeout(() => setCopiedMarkdown(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handlePrint = () => {
    if (cards.length === 0) return;
    const htmlDoc = buildPrintableHtml(cards, {
      sourceLabel,
      difficulty,
      focusTopic,
    });
    const iframe = document.createElement("iframe");
    iframe.setAttribute("aria-hidden", "true");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc) {
      iframe.remove();
      return;
    }

    doc.open();
    doc.write(htmlDoc);
    doc.close();

    window.setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      window.setTimeout(() => iframe.remove(), 1500);
    }, 150);
  };

  const revealedCount = cards.filter((card) => expandedIds.has(card.id)).length;
  const previewSlides = visualPdf
    ? visualPdf.pages.slice(0, PREVIEW_THUMBNAIL_COUNT)
    : [];
  const remainingSlideCount = visualPdf
    ? Math.max(0, visualPdf.pages.length - previewSlides.length)
    : 0;

  return (
    <div className="space-y-6">
      {needsApiKey ? (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-200/90 bg-amber-50/70 p-4 dark:border-amber-900/60 dark:bg-amber-950/30">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-200 bg-white text-amber-700 dark:border-amber-900/70 dark:bg-zinc-950 dark:text-amber-300">
              <KeyRound className="h-4 w-4" />
            </div>
            <div className="space-y-0.5">
              <h2 className="text-sm font-semibold text-amber-950 dark:text-amber-100">
                Add a BYOK AI Key ({providerMeta.shortLabel} selected)
              </h2>
              <p className="text-xs leading-relaxed text-amber-900/90 dark:text-amber-200/90">
                Core CampusKit tools stay 100% offline &amp; free forever. Viva
                Prep processes your PDF locally (both selectable text and
                scanned/image slides) and sends it directly from your browser to
                Gemini, OpenRouter, Groq, or your own OpenAI-compatible
                endpoint.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={openSettings}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-zinc-950 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
          >
            <Settings className="h-3.5 w-3.5" />
            Configure Provider / Key
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200/80 bg-emerald-50/50 px-4 py-2.5 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/25">
          <div className="flex flex-wrap items-center gap-2 text-emerald-900 dark:text-emerald-200">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/80 bg-white px-2.5 py-0.5 font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-zinc-950 dark:text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              {providerMeta.shortLabel}
            </span>
            <code className="rounded-md bg-white/85 px-2 py-0.5 font-mono text-[11px] font-semibold text-zinc-900 dark:bg-zinc-900 dark:text-zinc-100">
              {activeModel}
            </code>
            <span className="text-emerald-800/80 dark:text-emerald-300/80">
              Direct browser BYOK
            </span>
          </div>
          <button
            type="button"
            onClick={openSettings}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-xs font-medium text-emerald-800 transition-colors hover:bg-emerald-50 dark:border-emerald-800 dark:bg-zinc-950 dark:text-emerald-300 dark:hover:bg-emerald-950/60"
          >
            <Settings className="h-3.5 w-3.5" />
            Switch Provider / Model
          </button>
        </div>
      )}

      {fallbackNotice ? (
        <div className="flex items-center gap-2 rounded-xl border border-sky-200/90 bg-sky-50/70 px-4 py-2.5 text-xs font-medium text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-200">
          <Info className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
          <span>{fallbackNotice}</span>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                1. Lab Manual PDF, Slide Deck, or Lecture Notes
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Text PDFs extract instantly; image-only PDFs (NotebookLM slides,
                scans) automatically switch to Vision AI mode.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setVisualPdf(null);
                  setSourceText(SAMPLE_LAB_NOTES);
                  setSourceFileName("Sample: RC Low-Pass Filter Lab Manual");
                  setSourcePageCount(null);
                  setFileError(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:bg-zinc-800"
              >
                <BookOpen className="h-3.5 w-3.5" />
                Load Sample Notes
              </button>
              {sourceText || hasVisualPdf ? (
                <button
                  type="button"
                  onClick={handleClearAllSource}
                  aria-label="Clear source notes and PDF"
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:border-red-900/70 dark:hover:bg-red-950/40 dark:hover:text-red-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear
                </button>
              ) : null}
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.txt,.md,.markdown,application/pdf,text/plain,text/markdown"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) {
                void processIncomingFile(file);
              }
              event.target.value = "";
            }}
          />

          <div
            onDragOver={(event) => {
              event.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={cn(
              "flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-dashed px-4 py-3.5 transition-colors",
              isDragging
                ? "border-emerald-500 bg-emerald-50/70 dark:border-emerald-400 dark:bg-emerald-950/30"
                : "border-zinc-200 bg-zinc-50/60 dark:border-zinc-800 dark:bg-zinc-900/40"
            )}
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300">
                {isExtracting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : hasVisualPdf ? (
                  <ImageIcon className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                ) : (
                  <FileText className="h-4 w-4" />
                )}
              </div>
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  {isExtracting
                    ? (extractStatus ?? "Processing PDF locally…")
                    : sourceFileName
                      ? sourceFileName
                      : "Drop a Lab Manual PDF, Slide Deck, Markdown, or Text file"}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {hasVisualPdf && visualPdf
                    ? `Visual / Scanned PDF Mode · ${visualPdf.pages.length} of ${visualPdf.pageCount} ${visualPdf.pageCount === 1 ? "page" : "pages"} ready for Vision AI`
                    : sourcePageCount
                      ? `${sourcePageCount} PDF ${sourcePageCount === 1 ? "page" : "pages"} extracted locally`
                      : "Supports text PDFs, image/scanned PDFs, .md, .txt — or paste notes below"}
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={isExtracting}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 transition-colors hover:border-zinc-300 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <Upload className="h-3.5 w-3.5" />
              Choose File
            </button>
          </div>

          {hasVisualPdf && visualPdf ? (
            <div className="space-y-3 rounded-2xl border border-sky-200/90 bg-sky-50/60 p-4 dark:border-sky-900/60 dark:bg-sky-950/25">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-sky-100 text-sky-700 dark:bg-sky-900/70 dark:text-sky-300">
                    <ImageIcon className="h-3.5 w-3.5" />
                  </span>
                  <div className="space-y-0.5">
                    <div className="text-xs font-semibold text-sky-950 dark:text-sky-100">
                      Image-based PDF detected ({visualPdf.pageCount}{" "}
                      {visualPdf.pageCount === 1 ? "page" : "pages"}) — will
                      analyze slides &amp; diagrams using Vision AI.
                    </div>
                    <p className="text-[11px] text-sky-900/80 dark:text-sky-200/80">
                      {aiProvider === "gemini" && visualPdf.pdfBase64
                        ? "Sending native PDF directly to Gemini for full-fidelity slide & diagram reading."
                        : `Sending ${visualPdf.pages.length} rendered JPEG ${visualPdf.pages.length === 1 ? "slide" : "slides"} (~${VISUAL_MAX_WIDTH_PX}px) to ${providerMeta.shortLabel} Vision.`}
                      {visualPdf.pageCount > MAX_VISUAL_PAGES &&
                      !(aiProvider === "gemini" && visualPdf.pdfBase64)
                        ? ` (Capped at first ${MAX_VISUAL_PAGES} pages.)`
                        : ""}
                    </p>
                  </div>
                </div>
              </div>

              {previewSlides.length > 0 ? (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                  {previewSlides.map((slide) => (
                    <div
                      key={slide.pageNumber}
                      className="overflow-hidden rounded-lg border border-sky-200/80 bg-white shadow-2xs dark:border-sky-900/60 dark:bg-zinc-950"
                    >
                      <div className="relative aspect-[4/3] w-full bg-zinc-100 dark:bg-zinc-900">
                        <Image
                          src={slide.dataUrl}
                          alt={`Slide ${slide.pageNumber}`}
                          fill
                          unoptimized
                          sizes="120px"
                          className="object-contain"
                        />
                      </div>
                      <div className="border-t border-zinc-100 px-1.5 py-0.5 text-center font-mono text-[10px] text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                        p.{slide.pageNumber}
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}

              {remainingSlideCount > 0 ? (
                <p className="text-[11px] font-medium text-sky-800 dark:text-sky-300">
                  +{remainingSlideCount} more rendered{" "}
                  {remainingSlideCount === 1 ? "slide" : "slides"} queued for
                  analysis. Click{" "}
                  <strong className="font-semibold">
                    Generate {questionCount} Viva Questions
                  </strong>{" "}
                  whenever ready.
                </p>
              ) : null}
            </div>
          ) : null}

          {fileError ? (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{fileError}</span>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <textarea
              value={sourceText}
              onChange={(event) => setSourceText(event.target.value)}
              rows={hasVisualPdf ? 4 : 10}
              placeholder={
                hasVisualPdf
                  ? "Optional: add extra lecture context or specific equations to emphasize alongside your visual PDF slides..."
                  : "Paste your lab manual theory, experiment observations, lecture slides, or revision notes here..."
              }
              className="w-full rounded-xl border border-zinc-200 bg-white p-3.5 text-sm leading-relaxed text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-50 dark:placeholder:text-zinc-500 dark:focus:border-zinc-400"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
              <span className="font-mono tabular-nums">
                {hasVisualPdf
                  ? `Visual PDF loaded (${visualPdf?.pageCount ?? 0} pages)${textStats.words > 0 ? ` + ${textStats.words.toLocaleString()} extra words` : ""}`
                  : `${textStats.words.toLocaleString()} words · ${textStats.chars.toLocaleString()} chars`}
              </span>
              {textStats.truncated ? (
                <span className="text-amber-700 dark:text-amber-400">
                  Long document: first {MAX_SOURCE_CHARS.toLocaleString()} chars
                  will be sent
                </span>
              ) : null}
            </div>
          </div>
        </div>

        <div className="space-y-5 rounded-2xl border border-zinc-200/90 bg-zinc-50/50 p-5 lg:col-span-5 dark:border-zinc-800 dark:bg-zinc-900/35">
          <div>
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              2. Examiner Controls
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Tune question depth and focus before generating your viva deck.
            </p>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Question Count
            </label>
            <div className="grid grid-cols-3 gap-2">
              {QUESTION_COUNTS.map((count) => (
                <button
                  key={count}
                  type="button"
                  onClick={() => setQuestionCount(count)}
                  className={cn(
                    "rounded-xl border px-3 py-2 font-mono text-xs font-semibold transition-colors",
                    questionCount === count
                      ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                      : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:text-zinc-950 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:border-zinc-700"
                  )}
                >
                  {count} Qs
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Difficulty &amp; Examiner Style
            </label>
            <div className="space-y-2">
              {DIFFICULTY_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setDifficulty(option.value)}
                  className={cn(
                    "flex w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-colors",
                    difficulty === option.value
                      ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                      : "border-zinc-200 bg-white text-zinc-800 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:border-zinc-700"
                  )}
                >
                  <span className="text-xs font-semibold">{option.value}</span>
                  <span
                    className={cn(
                      "text-[11px]",
                      difficulty === option.value
                        ? "text-zinc-300 dark:text-zinc-600"
                        : "text-zinc-500 dark:text-zinc-400"
                    )}
                  >
                    {option.hint}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="viva-focus-topic"
              className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Focus Topic{" "}
              <span className="font-normal text-zinc-400">(optional)</span>
            </label>
            <input
              id="viva-focus-topic"
              type="text"
              value={focusTopic}
              onChange={(event) => setFocusTopic(event.target.value)}
              placeholder="e.g., Loading effect, -3 dB cutoff, phase shift"
              className="h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-xs text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-50 dark:placeholder:text-zinc-500 dark:focus:border-zinc-400"
            />
          </div>

          {apiError ? (
            <div className="space-y-2 rounded-xl border border-red-200 bg-red-50/80 p-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-200">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span className="leading-relaxed">{apiError}</span>
              </div>
              <button
                type="button"
                onClick={openSettings}
                className="inline-flex items-center gap-1 font-semibold underline"
              >
                Switch provider, model, or key in Settings
              </button>
            </div>
          ) : null}

          <button
            type="button"
            disabled={isGenerating || isExtracting}
            onClick={handleGenerate}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-950 px-4 py-3 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
          >
            {isGenerating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {hasVisualPdf
                  ? `Analyzing Slides & Generating ${questionCount} Qs…`
                  : `Generating ${questionCount} Viva Questions…`}
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                {needsApiKey
                  ? "Configure Provider / Key"
                  : `Generate ${questionCount} Viva Questions`}
              </>
            )}
          </button>
        </div>
      </div>

      {cards.length > 0 ? (
        <section
          aria-label="Generated viva questions"
          className="space-y-4 border-t border-zinc-200/80 pt-6 dark:border-zinc-800/80"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                Viva Study Deck ({cards.length} Questions)
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {revealedCount} of {cards.length} answers revealed · Click any
                card to toggle its model answer and examiner trap.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleTogglePracticeMode}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors",
                  practiceMode
                    ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                    : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                )}
              >
                {practiceMode ? (
                  <EyeOff className="h-3.5 w-3.5" />
                ) : (
                  <Eye className="h-3.5 w-3.5" />
                )}
                Practice Mode (Hide All Answers)
              </button>

              {revealedCount < cards.length ? (
                <button
                  type="button"
                  onClick={handleRevealAll}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  Reveal All
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleCollapseAll}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  Hide All
                </button>
              )}

              <button
                type="button"
                onClick={handleCopyMarkdown}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                {copiedMarkdown ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy .md
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleExportMarkdown}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <Download className="h-3.5 w-3.5" />
                Export Study Sheet (.md)
              </button>

              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
              >
                <Printer className="h-3.5 w-3.5" />
                Print
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {cards.map((card, index) => {
              const isExpanded = expandedIds.has(card.id);
              return (
                <article
                  key={card.id}
                  className="overflow-hidden rounded-2xl border border-zinc-200/90 bg-white transition-colors hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:border-zinc-700"
                >
                  <button
                    type="button"
                    onClick={() => toggleCard(card.id)}
                    aria-expanded={isExpanded}
                    className="flex w-full items-start justify-between gap-4 px-5 py-4 text-left"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-zinc-100 font-mono text-xs font-bold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                        {index + 1}
                      </span>
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={cn(
                              "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase",
                              getDifficultyBadgeClasses(card.difficulty)
                            )}
                          >
                            {card.difficulty}
                          </span>
                          {!isExpanded ? (
                            <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                              Click to reveal answer
                            </span>
                          ) : null}
                        </div>
                        <h3 className="text-sm font-semibold leading-snug text-zinc-950 dark:text-zinc-50">
                          {card.question}
                        </h3>
                      </div>
                    </div>

                    <span className="mt-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-zinc-400 dark:text-zinc-500">
                      {isExpanded ? (
                        <ChevronUp className="h-4 w-4" />
                      ) : (
                        <ChevronDown className="h-4 w-4" />
                      )}
                    </span>
                  </button>

                  {isExpanded ? (
                    <div className="space-y-3 border-t border-zinc-100 bg-zinc-50/50 px-5 py-4 dark:border-zinc-800/80 dark:bg-zinc-900/40">
                      <div className="space-y-1">
                        <div className="text-[11px] font-semibold tracking-wider text-zinc-400 uppercase dark:text-zinc-500">
                          Model Answer
                        </div>
                        <p className="text-sm leading-relaxed text-zinc-800 dark:text-zinc-200">
                          {card.answer}
                        </p>
                      </div>

                      <div className="flex items-start gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                        <div>
                          <span className="font-semibold">Examiner Trap: </span>
                          {card.examinerTrap}
                        </div>
                      </div>
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}
