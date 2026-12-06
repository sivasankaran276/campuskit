"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Loader2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { useFileHandoff } from "@/context/FileHandoffContext";
import { cn } from "@/lib/utils";

interface ExtractedKeyword {
  term: string;
  count: number;
  isPhraseOrTech: boolean;
}

interface AtsAnalysis {
  score: number;
  matched: ExtractedKeyword[];
  missing: ExtractedKeyword[];
  totalJdKeywords: number;
  wordCount: number;
  wordCountStatus: "ideal" | "short" | "long";
  hasEmail: boolean;
  hasPhone: boolean;
  hasProfileLink: boolean;
  quantifiedMatches: string[];
  strongVerbsFound: string[];
  weakPhrasesFound: string[];
}

const SAMPLE_JD = `Software & Robotics Engineering Intern

We are looking for a motivated Computer Science or Electronics student to join our core engineering team.

Responsibilities:
- Design and build full-stack internal dashboards using TypeScript, React, and Next.js with Tailwind CSS.
- Develop clean REST API endpoints and optimize PostgreSQL queries for telemetry logs.
- Write high-performance embedded and perception modules in C++ and Python on Linux.
- Integrate sensor pipelines with ROS 2 and STM32 microcontrollers over UART/CAN.
- Containerize services with Docker and automate testing via Git and CI/CD pipelines (GitHub Actions).

Qualifications:
- Strong foundation in Data Structures, Algorithms, and System Design.
- Hands-on experience with TypeScript, Next.js, C++, Python, REST API, SQL, and Git.
- Bonus: Machine Learning (PyTorch), Computer Vision, PCB design, or AWS deployment experience.`;

const SAMPLE_RESUME = `AARAV SHARMA
aarav.sharma@university.edu | +91 98765 43210 | github.com/aaravsharma | linkedin.com/in/aaravsharma

EDUCATION
B.Tech in Computer Science & Engineering — CGPA: 8.9/10 (2022–2026)

PROJECTS
Autonomous Campus Rover | C++, Python, ROS 2, STM32, Linux
- Engineered a ROS 2 perception pipeline in C++ and Python, reducing obstacle latency by 34%.
- Designed custom STM32 firmware communicating over UART at 115200 baud with 99.4% packet reliability.
- Automated Gazebo simulation tests in GitHub Actions, cutting manual QA time by 3x.

CampusKit Web Utilities | TypeScript, React, Next.js, Tailwind CSS
- Built 12 client-side student utilities using TypeScript, React, and Next.js with 0 server uploads.
- Optimized PDF and Canvas image compression workflows, achieving 65% faster processing on mobile browsers.

EXPERIENCE
Web Developer Intern — TechClub Portal | REST API, PostgreSQL, Git
- Implemented 8 REST API endpoints and indexed PostgreSQL tables, improving query throughput by 42%.
- Collaborated with 5 engineers using Git and Agile sprint reviews to ship 14 production releases.

SKILLS
Languages: TypeScript, C++, Python, SQL
Frameworks & Tools: React, Next.js, Tailwind CSS, ROS 2, Git, Linux, PostgreSQL, REST API, Data Structures, Algorithms`;

const CURATED_TECH_TERMS: readonly string[] = [
  "Next.js",
  "Node.js",
  "Vue.js",
  "React Native",
  "Tailwind CSS",
  "REST API",
  "RESTful API",
  "GraphQL",
  "Machine Learning",
  "Deep Learning",
  "Computer Vision",
  "Natural Language Processing",
  "Data Structures",
  "System Design",
  "Object Oriented Programming",
  "Operating Systems",
  "Computer Networks",
  "GitHub Actions",
  "CI/CD",
  "ROS 2",
  "ROS2",
  "C++",
  "C#",
  "F#",
  "TCP/IP",
  "STM32",
  "ESP32",
  "Raspberry Pi",
  "Arduino",
  "PCB",
  "FPGA",
  "VHDL",
  "Verilog",
  "MATLAB",
  "Simulink",
  "AutoCAD",
  "SolidWorks",
  "ANSYS",
  "TypeScript",
  "JavaScript",
  "Python",
  "Java",
  "Golang",
  "Rust",
  "Kotlin",
  "Swift",
  "React",
  "Angular",
  "Svelte",
  "Express",
  "FastAPI",
  "Django",
  "Flask",
  "Spring Boot",
  "PostgreSQL",
  "MySQL",
  "MongoDB",
  "Redis",
  "SQLite",
  "SQL",
  "NoSQL",
  "Firebase",
  "Supabase",
  "Docker",
  "Kubernetes",
  "AWS",
  "Azure",
  "GCP",
  "Linux",
  "Git",
  "PyTorch",
  "TensorFlow",
  "Scikit-learn",
  "OpenCV",
  "Pandas",
  "NumPy",
  "Figma",
  "HTML",
  "CSS",
  "WebSockets",
  "Microservices",
  "Unit Testing",
  "Playwright",
  "Jest",
  "Vitest",
  "Agile",
  "Scrum",
  "UART",
  "SPI",
  "I2C",
  "CAN",
  "RTOS",
  "Embedded",
  "Algorithms",
  "Gazebo",
];

const STOP_WORDS = new Set([
  "a", "about", "above", "across", "after", "again", "against", "all", "also",
  "am", "an", "and", "any", "are", "as", "at", "be", "because", "been",
  "before", "being", "below", "between", "both", "but", "by", "can", "could",
  "did", "do", "does", "doing", "down", "during", "each", "few", "for", "from",
  "further", "had", "has", "have", "having", "he", "her", "here", "hers",
  "herself", "him", "himself", "his", "how", "i", "if", "in", "into", "is",
  "it", "its", "itself", "just", "me", "more", "most", "my", "myself", "no",
  "nor", "not", "now", "of", "off", "on", "once", "only", "or", "other", "our",
  "ours", "ourselves", "out", "over", "own", "same", "she", "should", "so",
  "some", "such", "than", "that", "the", "their", "theirs", "them",
  "themselves", "then", "there", "these", "they", "this", "those", "through",
  "to", "too", "under", "until", "up", "very", "was", "we", "were", "what",
  "when", "where", "which", "while", "who", "whom", "why", "will", "with",
  "you", "your", "yours", "yourself", "yourselves",
  // Common JD boilerplate words
  "able", "ability", "across", "application", "applications", "apply",
  "background", "based", "best", "bonus", "build", "building", "candidate",
  "candidates", "code", "collaborate", "communication", "company", "computer",
  "core", "create", "degree", "deliver", "demonstrated", "description",
  "design", "develop", "developing", "development", "education", "engineer",
  "engineering", "environment", "equivalent", "etc", "excellent", "experience",
  "familiarity", "fast", "field", "foundation", "full", "good", "great",
  "hands", "help", "high", "ideal", "including", "industry", "intern",
  "internal", "internship", "job", "join", "knowledge", "level", "looking",
  "maintain", "make", "motivated", "must", "need", "new", "nice", "opportunity",
  "part", "passion", "people", "performance", "plus", "position", "preferred",
  "problem", "product", "products", "projects", "proven", "qualifications",
  "quality", "real", "related", "relevant", "required", "requirements",
  "responsibilities", "role", "science", "seeking", "services", "similar",
  "skill", "skills", "software", "solutions", "solving", "stack", "strong",
  "student", "students", "support", "systems", "team", "teams", "technical",
  "technologies", "technology", "time", "tools", "understanding", "use", "using",
  "well", "work", "working", "world", "write", "writing", "year", "years",
]);

const STRONG_ACTION_VERBS = [
  "accelerated",
  "architected",
  "automated",
  "built",
  "created",
  "cut",
  "delivered",
  "deployed",
  "designed",
  "developed",
  "engineered",
  "enhanced",
  "implemented",
  "improved",
  "increased",
  "integrated",
  "launched",
  "led",
  "migrated",
  "optimized",
  "orchestrated",
  "published",
  "reduced",
  "refactored",
  "scaled",
  "shipped",
  "spearheaded",
  "streamlined",
];

const WEAK_PHRASES = [
  "responsible for",
  "helped with",
  "worked on",
  "assisted with",
  "duties included",
  "tasked with",
  "involved in",
  "participated in",
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function createBoundaryPattern(term: string): RegExp {
  const escaped = escapeRegex(term).replace(/\s+/g, "\\s+");
  return new RegExp(`(?<![A-Za-z0-9+#.])${escaped}(?![A-Za-z0-9+#])`, "gi");
}

function countOccurrences(text: string, term: string): number {
  const regex = createBoundaryPattern(term);
  const matches = text.match(regex);
  return matches ? matches.length : 0;
}

function extractJdKeywords(jdText: string): ExtractedKeyword[] {
  const foundMap = new Map<string, ExtractedKeyword>();
  let residual = jdText;

  // 1. Match curated multi-word phrases and technical tokens (longest first)
  const sortedCurated = [...CURATED_TECH_TERMS].sort(
    (a, b) => b.length - a.length
  );
  for (const term of sortedCurated) {
    const count = countOccurrences(residual, term);
    if (count > 0) {
      const key = term.toLowerCase();
      const existing = foundMap.get(key);
      if (existing) {
        existing.count += count;
      } else {
        foundMap.set(key, { term, count, isPhraseOrTech: true });
      }
      residual = residual.replace(createBoundaryPattern(term), " ");
    }
  }

  // 2. Extract remaining meaningful single tokens from residual JD text
  const tokenMatches = residual.match(/[A-Za-z][A-Za-z0-9+#.-]{1,}/g) ?? [];
  const freqMap = new Map<string, { display: string; count: number }>();

  for (const rawToken of tokenMatches) {
    const cleaned = rawToken.replace(/^[.-]+|[.-]+$/g, "");
    if (cleaned.length < 2) continue;
    const lower = cleaned.toLowerCase();
    if (STOP_WORDS.has(lower)) continue;
    if (/^\d+$/.test(cleaned)) continue;

    const existing = freqMap.get(lower);
    if (existing) {
      existing.count += 1;
    } else {
      freqMap.set(lower, { display: cleaned, count: 1 });
    }
  }

  for (const [key, entry] of freqMap.entries()) {
    if (foundMap.has(key)) continue;
    const looksTechnical =
      /[A-Z]{2,}/.test(entry.display) ||
      /[0-9+#.]/.test(entry.display) ||
      entry.count >= 2;
    if (looksTechnical) {
      foundMap.set(key, {
        term: entry.display,
        count: entry.count,
        isPhraseOrTech: false,
      });
    }
  }

  // Sort by priority (frequency + curated tech weight), cap to top 32 keywords
  return Array.from(foundMap.values())
    .sort((a, b) => {
      const scoreA = a.count * (a.isPhraseOrTech ? 2 : 1);
      const scoreB = b.count * (b.isPhraseOrTech ? 2 : 1);
      if (scoreB !== scoreA) return scoreB - scoreA;
      return a.term.localeCompare(b.term);
    })
    .slice(0, 32);
}

function analyzeResumeAgainstJd(
  resumeText: string,
  jdText: string
): AtsAnalysis {
  const jdKeywords = extractJdKeywords(jdText);
  const matched: ExtractedKeyword[] = [];
  const missing: ExtractedKeyword[] = [];

  let matchedWeight = 0;
  let totalWeight = 0;

  for (const kw of jdKeywords) {
    const weight = kw.count * (kw.isPhraseOrTech ? 1.5 : 1);
    totalWeight += weight;

    let present = countOccurrences(resumeText, kw.term) > 0;
    if (!present && kw.term === "ROS 2") {
      present = countOccurrences(resumeText, "ROS2") > 0;
    } else if (!present && kw.term === "ROS2") {
      present = countOccurrences(resumeText, "ROS 2") > 0;
    }

    if (present) {
      matched.push(kw);
      matchedWeight += weight;
    } else {
      missing.push(kw);
    }
  }

  const score =
    totalWeight > 0 ? Math.round((matchedWeight / totalWeight) * 100) : 0;

  const trimmedResume = resumeText.trim();
  const wordCount = trimmedResume
    ? trimmedResume.split(/\s+/).filter(Boolean).length
    : 0;
  const wordCountStatus: AtsAnalysis["wordCountStatus"] =
    wordCount < 350 ? "short" : wordCount > 800 ? "long" : "ideal";

  const hasEmail = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(resumeText);
  const hasPhone =
    /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3,5}\)?[\s.-]?)?\d{3,5}[\s.-]?\d{4}/.test(
      resumeText
    );
  const hasProfileLink =
    /(?:linkedin\.com|github\.com|gitlab\.com|portfolio|https?:\/\/)/i.test(
      resumeText
    );

  const quantifiedRaw =
    resumeText.match(
      /(?:\$|₹|€|£)?\b\d+(?:\.\d+)?(?:%|x|X|\+|k|K|M|ms|s\b|GB|MB)\b/g
    ) ?? [];
  const quantifiedMatches = Array.from(new Set(quantifiedRaw));

  const strongVerbsFound = STRONG_ACTION_VERBS.filter((verb) =>
    new RegExp(`\\b${verb}\\b`, "i").test(resumeText)
  );
  const weakPhrasesFound = WEAK_PHRASES.filter((phrase) =>
    new RegExp(`\\b${escapeRegex(phrase)}\\b`, "i").test(resumeText)
  );

  return {
    score,
    matched,
    missing,
    totalJdKeywords: jdKeywords.length,
    wordCount,
    wordCountStatus,
    hasEmail,
    hasPhone,
    hasProfileLink,
    quantifiedMatches,
    strongVerbsFound,
    weakPhrasesFound,
  };
}

async function extractTextFromPdfFile(file: File): Promise<string> {
  const pdfjsLib = await import("pdfjs-dist");
  pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });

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
      pageTexts.push(strings.join(" "));
    }
    return pageTexts.join("\n\n").replace(/[ \t]+/g, " ").trim();
  } finally {
    await loadingTask.destroy();
  }
}

function ScoreRing({ score }: { score: number }) {
  const radius = 52;
  const stroke = 9;
  const normalizedRadius = radius - stroke / 2;
  const circumference = normalizedRadius * 2 * Math.PI;
  const offset = circumference - (Math.max(0, Math.min(100, score)) / 100) * circumference;

  const strokeClass =
    score >= 75
      ? "stroke-emerald-500 dark:stroke-emerald-400"
      : score >= 50
        ? "stroke-amber-500 dark:stroke-amber-400"
        : "stroke-red-500 dark:stroke-red-400";

  const textClass =
    score >= 75
      ? "text-emerald-600 dark:text-emerald-400"
      : score >= 50
        ? "text-amber-600 dark:text-amber-400"
        : "text-red-600 dark:text-red-400";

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
          className="stroke-zinc-200 dark:stroke-zinc-800"
        />
        <circle
          cx={radius}
          cy={radius}
          r={normalizedRadius}
          fill="transparent"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          style={{ strokeDashoffset: offset }}
          className={cn("transition-[stroke-dashoffset] duration-300", strokeClass)}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span
          className={cn(
            "font-mono text-2xl font-bold tracking-tight tabular-nums",
            textClass
          )}
        >
          {score}%
        </span>
        <span className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
          ATS Match
        </span>
      </div>
    </div>
  );
}

export default function AtsResumeMatcherTool() {
  const { stagedText, consumeStagedData } = useFileHandoff();

  const [resumeText, setResumeText] = useState(() => stagedText ?? "");
  const [jdText, setJdText] = useState("");
  const [loadedPdfName, setLoadedPdfName] = useState<string | null>(null);
  const [isExtractingPdf, setIsExtractingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [copiedMissing, setCopiedMissing] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleResumeFile = useCallback(async (file: File) => {
    setPdfError(null);
    const isPdf =
      file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    if (isPdf) {
      setIsExtractingPdf(true);
      try {
        const extracted = await extractTextFromPdfFile(file);
        if (!extracted) {
          setPdfError(
            "This PDF appears to be a scanned image with no selectable text layer. Paste your resume text manually or export as a text-based PDF."
          );
        } else {
          setResumeText(extracted);
          setLoadedPdfName(file.name);
        }
      } catch {
        setPdfError(
          "Could not read this PDF locally. Ensure it is not password-protected or corrupted."
        );
      } finally {
        setIsExtractingPdf(false);
      }
      return;
    }

    try {
      const plain = await file.text();
      setResumeText(plain);
      setLoadedPdfName(file.name);
    } catch {
      setPdfError("Could not read text from this file.");
    }
  }, []);

  useEffect(() => {
    const staged = consumeStagedData();
    if (staged.text) return;
    const candidate = staged.files.find(
      (file) =>
        file.type === "application/pdf" ||
        file.type === "text/plain" ||
        /\.(pdf|txt)$/i.test(file.name)
    );
    if (!candidate) return;

    let cancelled = false;
    const isPdf =
      candidate.type === "application/pdf" || /\.pdf$/i.test(candidate.name);

    const task = isPdf
      ? extractTextFromPdfFile(candidate)
      : candidate.text();

    void task
      .then((extracted) => {
        if (!cancelled && extracted) {
          setResumeText(extracted);
          setLoadedPdfName(candidate.name);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPdfError("Could not automatically extract text from the staged file.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [consumeStagedData]);

  const analysis = useMemo(() => {
    if (!resumeText.trim() || !jdText.trim()) return null;
    return analyzeResumeAgainstJd(resumeText, jdText);
  }, [resumeText, jdText]);

  const handleCopyMissing = async () => {
    if (!analysis || analysis.missing.length === 0) return;
    try {
      await navigator.clipboard.writeText(
        analysis.missing.map((item) => item.term).join(", ")
      );
      setCopiedMissing(true);
      window.setTimeout(() => setCopiedMissing(false), 1800);
    } catch {
      // Ignore clipboard permission failure
    }
  };

  return (
    <div className="space-y-6">
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf,text/plain,.txt"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) {
            void handleResumeFile(file);
          }
          event.target.value = "";
        }}
      />

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="ats-resume-input"
              className="text-sm font-semibold text-zinc-950 dark:text-zinc-50"
            >
              1. Your Resume (PDF or Text)
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                <Upload className="h-3.5 w-3.5" />
                Upload PDF
              </button>
              <button
                type="button"
                onClick={() => {
                  setResumeText(SAMPLE_RESUME);
                  setLoadedPdfName(null);
                  setPdfError(null);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                <FileText className="h-3.5 w-3.5" />
                Sample
              </button>
              {resumeText ? (
                <button
                  type="button"
                  onClick={() => {
                    setResumeText("");
                    setLoadedPdfName(null);
                    setPdfError(null);
                  }}
                  aria-label="Clear resume"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-500 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
          </div>

          <div
            onDragOver={(event) => {
              event.preventDefault();
              if (!isDragging) setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setIsDragging(false);
              const file = event.dataTransfer.files?.[0];
              if (file) {
                void handleResumeFile(file);
              }
            }}
            className={cn(
              "relative rounded-xl border transition-colors",
              isDragging
                ? "border-emerald-500 bg-emerald-50/40 dark:border-emerald-400 dark:bg-emerald-950/20"
                : "border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950"
            )}
          >
            {loadedPdfName ? (
              <div className="flex items-center justify-between border-b border-zinc-100 bg-emerald-50/60 px-3 py-1.5 text-[11px] font-medium text-emerald-800 dark:border-zinc-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                <span className="flex items-center gap-1.5 truncate">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  Extracted locally from {loadedPdfName}
                </span>
              </div>
            ) : null}

            <textarea
              id="ats-resume-input"
              rows={11}
              value={resumeText}
              onChange={(event) => setResumeText(event.target.value)}
              placeholder="Drop a Resume PDF here or paste your resume text directly…"
              className="block w-full resize-y rounded-xl bg-transparent p-3.5 text-xs leading-relaxed text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-zinc-100 dark:placeholder:text-zinc-500"
            />

            {isExtractingPdf ? (
              <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-white/85 backdrop-blur-[1px] dark:bg-zinc-950/85">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Extracting PDF text locally…
                </span>
              </div>
            ) : null}
          </div>

          {pdfError ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
              {pdfError}
            </p>
          ) : null}
        </div>

        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="ats-jd-input"
              className="text-sm font-semibold text-zinc-950 dark:text-zinc-50"
            >
              2. Target Job / Internship Description
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setJdText(SAMPLE_JD)}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Load Sample JD
              </button>
              {jdText ? (
                <button
                  type="button"
                  onClick={() => setJdText("")}
                  aria-label="Clear job description"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-500 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
            <textarea
              id="ats-jd-input"
              rows={11}
              value={jdText}
              onChange={(event) => setJdText(event.target.value)}
              placeholder="Paste the job or internship description here to score keyword alignment…"
              className="block w-full resize-y rounded-xl bg-transparent p-3.5 text-xs leading-relaxed text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-zinc-100 dark:placeholder:text-zinc-500"
            />
          </div>
        </div>
      </div>

      {!analysis ? (
        <div className="rounded-2xl border border-dashed border-zinc-200 bg-zinc-50/50 px-6 py-10 text-center dark:border-zinc-800 dark:bg-zinc-950/40">
          <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
            Add both your Resume and a Job Description to view your ATS match
            report
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Tip: Click <span className="font-medium">Sample</span> and{" "}
            <span className="font-medium">Load Sample JD</span> above to see an
            instant local analysis.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-col items-center gap-6 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-5 sm:flex-row dark:border-zinc-800 dark:bg-zinc-950/60">
            <ScoreRing score={analysis.score} />

            <div className="flex-1 space-y-2 text-center sm:text-left">
              <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                <h2 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
                  {analysis.score >= 75
                    ? "Strong ATS Alignment"
                    : analysis.score >= 50
                      ? "Moderate Match — Room to Tailor"
                      : "Low Keyword Alignment"}
                </h2>
                <span className="rounded-full bg-zinc-200/80 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                  {analysis.matched.length}/{analysis.totalJdKeywords} keywords
                  matched
                </span>
              </div>
              <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                {analysis.missing.length === 0
                  ? "Every extracted high-priority term from the job description appears in your resume."
                  : `Add authentic project bullets or skill entries covering the top missing keywords below (especially ${analysis.missing
                      .slice(0, 3)
                      .map((k) => k.term)
                      .join(", ")}) to raise your score.`}
              </p>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/40">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  Matched Keywords ({analysis.matched.length})
                </h3>
              </div>
              {analysis.matched.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {analysis.matched.map((item) => (
                    <span
                      key={item.term}
                      className="inline-flex items-center gap-1 rounded-full border border-emerald-200/90 bg-emerald-50/90 px-2.5 py-1 text-xs font-medium text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/60 dark:text-emerald-300"
                    >
                      <span>{item.term}</span>
                      {item.count > 1 ? (
                        <span className="font-mono text-[10px] opacity-75">
                          ×{item.count}
                        </span>
                      ) : null}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  No direct keyword matches found yet.
                </p>
              )}
            </div>

            <div className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/40">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                  <AlertTriangle className="h-4 w-4 text-amber-500 dark:text-amber-400" />
                  Missing High-Priority Keywords ({analysis.missing.length})
                </h3>
                {analysis.missing.length > 0 ? (
                  <button
                    type="button"
                    onClick={handleCopyMissing}
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-600 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
                  >
                    {copiedMissing ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-600" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Copy list
                      </>
                    )}
                  </button>
                ) : null}
              </div>

              {analysis.missing.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {analysis.missing.map((item) => (
                    <span
                      key={item.term}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium",
                        item.count >= 2
                          ? "border-red-200/90 bg-red-50/90 text-red-800 dark:border-red-900/70 dark:bg-red-950/60 dark:text-red-300"
                          : "border-amber-200/90 bg-amber-50/90 text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/60 dark:text-amber-300"
                      )}
                    >
                      <span>{item.term}</span>
                      {item.count > 1 ? (
                        <span className="font-mono text-[10px] opacity-80">
                          ×{item.count}
                        </span>
                      ) : null}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-emerald-700 dark:text-emerald-400">
                  No high-priority keywords missing!
                </p>
              )}
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              Quick Resume Hygiene Checks
            </h3>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900/50">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Word Count
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold",
                      analysis.wordCountStatus === "ideal"
                        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                        : "bg-amber-50 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300"
                    )}
                  >
                    {analysis.wordCount} words
                  </span>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                  {analysis.wordCountStatus === "ideal"
                    ? "Right inside the sweet spot (350–800 words) for a sharp 1-page resume."
                    : analysis.wordCountStatus === "short"
                      ? "A bit light (< 350 words). Expand project impact bullets and technical stack details."
                      : "Over 800 words. Tighten older bullets to keep a scannable 1-page student resume."}
                </p>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900/50">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Contact Info
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                      analysis.hasEmail &&
                        analysis.hasPhone &&
                        analysis.hasProfileLink
                        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                        : "bg-amber-50 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300"
                    )}
                  >
                    {[
                      analysis.hasEmail,
                      analysis.hasPhone,
                      analysis.hasProfileLink,
                    ].filter(Boolean).length}
                    /3 found
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
                  {[
                    { label: "Email", ok: analysis.hasEmail },
                    { label: "Phone", ok: analysis.hasPhone },
                    { label: "GitHub/LinkedIn", ok: analysis.hasProfileLink },
                  ].map((item) => (
                    <span
                      key={item.label}
                      className={cn(
                        "rounded-md px-1.5 py-0.5 font-medium",
                        item.ok
                          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                          : "bg-zinc-100 text-zinc-500 line-through dark:bg-zinc-800 dark:text-zinc-500"
                      )}
                    >
                      {item.label}
                    </span>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900/50">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Quantified Impact
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold",
                      analysis.quantifiedMatches.length >= 4
                        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                        : "bg-amber-50 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300"
                    )}
                  >
                    {analysis.quantifiedMatches.length} metrics
                  </span>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                  {analysis.quantifiedMatches.length > 0
                    ? `Found: ${analysis.quantifiedMatches.slice(0, 6).join(", ")}.`
                    : "No percentages or multipliers (e.g. 25%, 3x, 500+) found yet. Quantify outcomes!"}
                </p>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900/50">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Action Verbs
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold",
                      analysis.strongVerbsFound.length >= 4 &&
                        analysis.weakPhrasesFound.length === 0
                        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                        : "bg-amber-50 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300"
                    )}
                  >
                    {analysis.strongVerbsFound.length} strong
                  </span>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                  {analysis.weakPhrasesFound.length > 0
                    ? `Replace weak phrases: "${analysis.weakPhrasesFound.join('", "')}".`
                    : analysis.strongVerbsFound.length > 0
                      ? `Strong verbs: ${analysis.strongVerbsFound.slice(0, 5).join(", ")}.`
                      : "Start bullets with strong verbs like Engineered, Built, Optimized, or Automated."}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
