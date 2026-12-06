"use client";

import "katex/dist/katex.min.css";
import katex from "katex";
import { useMemo, useRef, useState } from "react";
import {
  Check,
  Code2,
  Copy,
  Download,
  Loader2,
  Sigma,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/utils";

type ExportBg = "white" | "transparent";
type ExportTextColor = "dark" | "light";
type ExportScale = 2 | 3 | 4;

interface SymbolChip {
  label: string;
  snippet: string;
}

interface PresetEquation {
  label: string;
  latex: string;
}

const SYMBOL_GROUPS: ReadonlyArray<{
  group: string;
  items: readonly SymbolChip[];
}> = [
  {
    group: "Core & Fractions",
    items: [
      { label: "a / b", snippet: "\\frac{a}{b}" },
      { label: "√x", snippet: "\\sqrt{x}" },
      { label: "xⁿ", snippet: "x^{n}" },
      { label: "xᵢ", snippet: "x_{i}" },
      { label: "∑", snippet: "\\sum_{i=1}^{n} x_i" },
      { label: "lim", snippet: "\\lim_{x \\to \\infty} " },
    ],
  },
  {
    group: "Calculus & Transforms",
    items: [
      { label: "∫ f(x)dx", snippet: "\\int_{a}^{b} f(x)\\,dx" },
      { label: "∂/∂x", snippet: "\\frac{\\partial f}{\\partial x}" },
      { label: "Laplace ℒ", snippet: "\\mathcal{L}\\{f(t)\\} = \\int_{0}^{\\infty} f(t)e^{-st}\\,dt" },
      { label: "Fourier ℱ", snippet: "\\mathcal{F}\\{f(t)\\} = \\int_{-\\infty}^{\\infty} f(t)e^{-j\\omega t}\\,dt" },
    ],
  },
  {
    group: "Matrices & Greek",
    items: [
      { label: "2×2 Matrix", snippet: "\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}" },
      { label: "α β γ", snippet: "\\alpha, \\beta, \\gamma" },
      { label: "θ ω π", snippet: "\\theta, \\omega, \\pi" },
      { label: "Δ Ω μ", snippet: "\\Delta, \\Omega, \\mu" },
      { label: "± ≤ ≥ ≠", snippet: "\\pm \\le \\ge \\neq" },
      { label: "→ ∞", snippet: "\\to \\infty" },
    ],
  },
];

const PRESET_EQUATIONS: readonly PresetEquation[] = [
  {
    label: "Fourier Transform",
    latex: "X(\\omega) = \\int_{-\\infty}^{\\infty} x(t)\\,e^{-j\\omega t}\\,dt",
  },
  {
    label: "Laplace Transform",
    latex: "F(s) = \\mathcal{L}\\{f(t)\\} = \\int_{0}^{\\infty} f(t)\\,e^{-st}\\,dt",
  },
  {
    label: "2D Rotation Matrix",
    latex: "R(\\theta) = \\begin{bmatrix} \\cos\\theta & -\\sin\\theta \\\\ \\sin\\theta & \\cos\\theta \\end{bmatrix}",
  },
  {
    label: "Quadratic Formula",
    latex: "x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}",
  },
  {
    label: "RLC Impedance",
    latex: "Z(j\\omega) = R + j\\left(\\omega L - \\frac{1}{\\omega C}\\right)",
  },
];

function extractPureMathML(latex: string): string {
  const rendered = katex.renderToString(latex, {
    displayMode: true,
    output: "mathml",
    throwOnError: false,
  });
  const match = rendered.match(/<math[\s\S]*<\/math>/);
  return match ? match[0] : rendered;
}

async function renderKatexElementToPngBlob(
  katexHost: HTMLElement,
  options: {
    bg: ExportBg;
    textColor: ExportTextColor;
    scale: ExportScale;
  }
): Promise<Blob> {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const katexHtml =
    (katexHost.querySelector(".katex-html") as HTMLElement | null) ?? katexHost;
  const hostRect = katexHtml.getBoundingClientRect();
  const padding = 28;
  const logicalW = Math.max(40, Math.ceil(hostRect.width + padding * 2));
  const logicalH = Math.max(40, Math.ceil(hostRect.height + padding * 2));

  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(logicalW * options.scale);
  canvas.height = Math.ceil(logicalH * options.scale);

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas context unavailable");
  }

  ctx.scale(options.scale, options.scale);

  if (options.bg === "white") {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, logicalW, logicalH);
  }

  const ink = options.textColor === "light" ? "#fafafa" : "#09090b";

  // 1. Paint border/rule elements (fraction bars, sqrt overlines, array rules)
  const elements = katexHtml.querySelectorAll<HTMLElement>("*");
  for (const el of Array.from(elements)) {
    if (el.closest("svg")) continue;
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") continue;

    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 && rect.height <= 0) continue;

    const x = rect.left - hostRect.left + padding;
    const y = rect.top - hostRect.top + padding;

    const bt = parseFloat(style.borderTopWidth) || 0;
    const bb = parseFloat(style.borderBottomWidth) || 0;
    const bl = parseFloat(style.borderLeftWidth) || 0;
    const br = parseFloat(style.borderRightWidth) || 0;

    ctx.fillStyle = ink;
    if (bt > 0 && style.borderTopStyle !== "none") {
      ctx.fillRect(x, y, rect.width, Math.max(0.9, bt));
    }
    if (bb > 0 && style.borderBottomStyle !== "none") {
      ctx.fillRect(x, y + rect.height - bb, rect.width, Math.max(0.9, bb));
    }
    if (bl > 0 && style.borderLeftStyle !== "none") {
      ctx.fillRect(x, y, Math.max(0.9, bl), rect.height);
    }
    if (br > 0 && style.borderRightStyle !== "none") {
      ctx.fillRect(x + rect.width - br, y, Math.max(0.9, br), rect.height);
    }
  }

  // 2. Paint inline KaTeX SVG glyphs (radicals, stretchy brackets, tall arrows)
  const svgs = katexHtml.querySelectorAll<SVGSVGElement>("svg");
  for (const svg of Array.from(svgs)) {
    const svgRect = svg.getBoundingClientRect();
    if (svgRect.width <= 0 || svgRect.height <= 0) continue;
    const vb = svg.viewBox?.baseVal;
    const vbW = vb && vb.width > 0 ? vb.width : svgRect.width;
    const vbH = vb && vb.height > 0 ? vb.height : svgRect.height;
    const vbX = vb ? vb.x : 0;
    const vbY = vb ? vb.y : 0;

    ctx.save();
    ctx.translate(
      svgRect.left - hostRect.left + padding,
      svgRect.top - hostRect.top + padding
    );
    ctx.scale(svgRect.width / vbW, svgRect.height / vbH);
    ctx.translate(-vbX, -vbY);
    ctx.fillStyle = ink;

    const paths = svg.querySelectorAll<SVGPathElement>("path");
    for (const pathEl of Array.from(paths)) {
      const d = pathEl.getAttribute("d");
      if (d) {
        ctx.fill(new Path2D(d));
      }
    }

    const rects = svg.querySelectorAll<SVGRectElement>("rect");
    for (const rectEl of Array.from(rects)) {
      const rx = Number(rectEl.getAttribute("x") ?? 0);
      const ry = Number(rectEl.getAttribute("y") ?? 0);
      const rw = Number(rectEl.getAttribute("width") ?? 0);
      const rh = Number(rectEl.getAttribute("height") ?? 0);
      if (rw > 0 && rh > 0) {
        ctx.fillRect(rx, ry, rw, rh);
      }
    }

    ctx.restore();
  }

  // 3. Paint all text nodes using real loaded KaTeX fonts
  const walker = document.createTreeWalker(katexHtml, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let currentNode = walker.nextNode();

  while (currentNode) {
    const textValue = currentNode.nodeValue ?? "";
    const parentEl = currentNode.parentElement;
    if (
      parentEl &&
      textValue.replace(/\u200B/g, "").length > 0 &&
      !parentEl.closest("svg")
    ) {
      const style = window.getComputedStyle(parentEl);
      if (style.display !== "none" && style.visibility !== "hidden") {
        range.selectNodeContents(currentNode);
        const rect = range.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const x = rect.left - hostRect.left + padding;
          const fontStyle = style.fontStyle || "normal";
          const fontWeight = style.fontWeight || "400";
          const fontSize = style.fontSize || "20px";
          const fontFamily = style.fontFamily || "KaTeX_Main, serif";

          ctx.save();
          ctx.font = `${fontStyle} ${fontWeight} ${fontSize} ${fontFamily}`;
          ctx.fillStyle = ink;
          ctx.textBaseline = "alphabetic";

          const metrics = ctx.measureText(textValue);
          const ascent = metrics.actualBoundingBoxAscent;
          const descent = metrics.actualBoundingBoxDescent;
          const glyphH = ascent + descent;

          let drawY: number;
          if (glyphH > 0) {
            drawY =
              rect.top -
              hostRect.top +
              padding +
              (rect.height - glyphH) / 2 +
              ascent;
          } else {
            ctx.textBaseline = "middle";
            drawY = rect.top - hostRect.top + padding + rect.height / 2;
          }

          ctx.fillText(textValue, x, drawY);
          ctx.restore();
        }
      }
    }
    currentNode = walker.nextNode();
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("PNG export failed"));
        return;
      }
      resolve(blob);
    }, "image/png");
  });
}

export default function LatexToImageTool() {
  const [latex, setLatex] = useState<string>(PRESET_EQUATIONS[0].latex);
  const [exportBg, setExportBg] = useState<ExportBg>("white");
  const [exportText, setExportText] = useState<ExportTextColor>("dark");
  const [exportScale, setExportScale] = useState<ExportScale>(3);
  const [copiedKey, setCopiedKey] = useState<"latex" | "mathml" | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const previewHostRef = useRef<HTMLDivElement>(null);

  const renderedPreview = useMemo(() => {
    const trimmed = latex.trim();
    if (!trimmed) {
      return { html: "", error: null as string | null };
    }
    try {
      const html = katex.renderToString(trimmed, {
        displayMode: true,
        output: "html",
        throwOnError: true,
      });
      return { html, error: null as string | null };
    } catch (err) {
      const fallbackHtml = katex.renderToString(trimmed, {
        displayMode: true,
        output: "html",
        throwOnError: false,
      });
      const message =
        err instanceof Error ? err.message : "Invalid LaTeX syntax";
      return { html: fallbackHtml, error: message };
    }
  }, [latex]);

  const insertSnippet = (snippet: string) => {
    const el = textareaRef.current;
    if (!el) {
      setLatex((prev) => (prev ? `${prev} ${snippet}` : snippet));
      return;
    }
    const start = el.selectionStart ?? latex.length;
    const end = el.selectionEnd ?? latex.length;
    const next = `${latex.slice(0, start)}${snippet}${latex.slice(end)}`;
    setLatex(next);
    window.requestAnimationFrame(() => {
      el.focus();
      const cursor = start + snippet.length;
      el.setSelectionRange(cursor, cursor);
    });
  };

  const handleCopy = async (kind: "latex" | "mathml") => {
    const trimmed = latex.trim();
    if (!trimmed) return;
    try {
      const value = kind === "latex" ? trimmed : extractPureMathML(trimmed);
      await navigator.clipboard.writeText(value);
      setCopiedKey(kind);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleDownloadPng = async () => {
    if (!previewHostRef.current || !latex.trim()) return;
    setIsExporting(true);
    setExportError(null);
    try {
      const blob = await renderKatexElementToPngBlob(previewHostRef.current, {
        bg: exportBg,
        textColor: exportText,
        scale: exportScale,
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `equation-${exportScale}x.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setExportError("Could not render PNG. Check for LaTeX syntax errors.");
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Presets:
          </span>
          {PRESET_EQUATIONS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => setLatex(preset.latex)}
              className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-700 dark:hover:bg-zinc-800"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setLatex("")}
          disabled={!latex}
          className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-40 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Clear
        </button>
      </div>

      <div className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-950/60">
        {SYMBOL_GROUPS.map((group) => (
          <div
            key={group.group}
            className="flex flex-wrap items-center gap-1.5"
          >
            <span className="w-36 shrink-0 text-[11px] font-semibold text-zinc-400 uppercase dark:text-zinc-500">
              {group.group}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {group.items.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => insertSnippet(chip.snippet)}
                  title={chip.snippet}
                  className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 font-mono text-xs font-medium text-zinc-800 transition-colors hover:border-zinc-400 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-600"
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="space-y-2 lg:col-span-5">
          <label
            htmlFor="latex-source-input"
            className="flex items-center gap-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300"
          >
            <Sigma className="h-3.5 w-3.5" />
            LaTeX Source
          </label>
          <textarea
            ref={textareaRef}
            id="latex-source-input"
            rows={7}
            value={latex}
            onChange={(event) => setLatex(event.target.value)}
            placeholder="Type LaTeX here, e.g. \int_0^\infty e^{-st} f(t)\,dt"
            className="block w-full resize-y rounded-xl border border-zinc-200 bg-white p-3.5 font-mono text-xs leading-relaxed text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
          />
          {renderedPreview.error ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 font-mono text-[11px] text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
              {renderedPreview.error}
            </p>
          ) : null}
        </div>

        <div className="space-y-3 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              Live KaTeX Preview
            </span>

            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-100/70 p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
                {(["white", "transparent"] as const).map((bg) => (
                  <button
                    key={bg}
                    type="button"
                    onClick={() => setExportBg(bg)}
                    className={cn(
                      "rounded-md px-2 py-0.5 font-medium capitalize transition-colors",
                      exportBg === bg
                        ? "bg-white text-zinc-950 shadow-2xs dark:bg-zinc-800 dark:text-zinc-50"
                        : "text-zinc-500 dark:text-zinc-400"
                    )}
                  >
                    {bg}
                  </button>
                ))}
              </div>

              <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-100/70 p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
                {(["dark", "light"] as const).map((ink) => (
                  <button
                    key={ink}
                    type="button"
                    onClick={() => setExportText(ink)}
                    className={cn(
                      "rounded-md px-2 py-0.5 font-medium capitalize transition-colors",
                      exportText === ink
                        ? "bg-white text-zinc-950 shadow-2xs dark:bg-zinc-800 dark:text-zinc-50"
                        : "text-zinc-500 dark:text-zinc-400"
                    )}
                  >
                    {ink} Ink
                  </button>
                ))}
              </div>

              <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-100/70 p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
                {([2, 3, 4] as const).map((scale) => (
                  <button
                    key={scale}
                    type="button"
                    onClick={() => setExportScale(scale)}
                    className={cn(
                      "rounded-md px-2 py-0.5 font-mono font-medium transition-colors",
                      exportScale === scale
                        ? "bg-white text-zinc-950 shadow-2xs dark:bg-zinc-800 dark:text-zinc-50"
                        : "text-zinc-500 dark:text-zinc-400"
                    )}
                  >
                    {scale}×
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div
            className={cn(
              "flex min-h-[176px] items-center justify-center overflow-x-auto rounded-2xl border p-6 transition-colors",
              exportBg === "white"
                ? "border-zinc-200 bg-white dark:border-zinc-700"
                : exportText === "light"
                  ? "border-zinc-700 bg-[repeating-conic-gradient(#27272a_0%_25%,#18181b_0%_50%)] bg-[length:18px_18px]"
                  : "border-zinc-200 bg-[repeating-conic-gradient(#e4e4e7_0%_25%,#ffffff_0%_50%)] bg-[length:18px_18px] dark:border-zinc-700"
            )}
          >
            {renderedPreview.html ? (
              <div
                ref={previewHostRef}
                className={cn(
                  "text-2xl sm:text-3xl",
                  exportText === "light" ? "text-zinc-50" : "text-zinc-950"
                )}
                dangerouslySetInnerHTML={{ __html: renderedPreview.html }}
              />
            ) : (
              <p className="text-xs text-zinc-400">
                Enter LaTeX syntax on the left to preview your equation.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!latex.trim()}
                onClick={() => handleCopy("latex")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-800 transition-colors hover:bg-zinc-50 disabled:opacity-45 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                {copiedKey === "latex" ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Copied LaTeX
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy LaTeX
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={!latex.trim()}
                onClick={() => handleCopy("mathml")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-800 transition-colors hover:bg-zinc-50 disabled:opacity-45 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                {copiedKey === "mathml" ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Copied MathML
                  </>
                ) : (
                  <>
                    <Code2 className="h-3.5 w-3.5" />
                    Copy MathML (Word)
                  </>
                )}
              </button>
            </div>

            <button
              type="button"
              disabled={!latex.trim() || isExporting}
              onClick={handleDownloadPng}
              className="inline-flex items-center gap-2 rounded-xl bg-zinc-950 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              {isExporting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              Download High-DPI PNG ({exportScale}×)
            </button>
          </div>

          {exportError ? (
            <p className="text-xs text-red-600 dark:text-red-400">
              {exportError}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
