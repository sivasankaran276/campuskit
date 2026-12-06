"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bold,
  CheckSquare,
  Code,
  Code2,
  Download,
  FileCode2,
  FileText,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Printer,
  Quote,
  RotateCcw,
  Table,
  Upload,
} from "lucide-react";
import { useFileHandoff } from "@/context/FileHandoffContext";
import { cn } from "@/lib/utils";

const ACCEPTED_MD_REGEX = /\.(md|markdown|txt)$/i;

const DEFAULT_MARKDOWN = `# Operating Systems — Exam Cheat Sheet

> Quick revision notes formatted in Markdown and ready to export as a clean PDF.

## 1. Process Scheduling Algorithms

| Algorithm | Preemptive? | Starvation? | Best Use Case |
| :--- | :---: | :---: | :--- |
| **FCFS** | No | No | Simple batch workloads |
| **SJF / SRTF** | Optional | Yes | Minimum average waiting time |
| **Round Robin** | Yes | No | Time-sharing interactive systems |
| **Priority** | Optional | Yes | Real-time critical tasks |

## 2. Deadlock Prevention Checklist

- [x] Mutual Exclusion — unavoidable for non-shareable resources
- [x] Hold and Wait — request all resources atomically up front
- [ ] No Preemption — allow releasing held resources if blocked
- [ ] Circular Wait — impose a strict total ordering on locks

## 3. Banker's Safety Check Pseudocode

\`\`\`python
def is_safe(available, max_need, allocation):
    work = available[:]
    finish = [False] * len(allocation)
    # Find an unfinished process whose Need <= Work
    return all(finish)
\`\`\`

---

*Tip: Use the toolbar above to insert headings, tables, checklists, or code blocks, then click **Print / Save as Clean PDF**.*
`;

function isMarkdownFile(file: File): boolean {
  return (
    file.type === "text/markdown" ||
    file.type === "text/plain" ||
    ACCEPTED_MD_REGEX.test(file.name)
  );
}

function getFileStem(name: string): string {
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return name || "study-notes";
  return name.slice(0, dot);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  // Unescape &amp; only for protocol check
  const decoded = trimmed.replace(/&amp;/g, "&");
  const lower = decoded.toLowerCase();
  if (
    lower.startsWith("https://") ||
    lower.startsWith("http://") ||
    lower.startsWith("mailto:") ||
    lower.startsWith("#") ||
    lower.startsWith("/")
  ) {
    return trimmed;
  }
  return null;
}

function renderInlineMarkdown(rawText: string): string {
  const escaped = escapeHtml(rawText);
  const codeTokens: string[] = [];

  // 1. Protect inline code spans
  let out = escaped.replace(/`([^`]+)`/g, (_match, code: string) => {
    const token = `@@CODE_TOKEN_${codeTokens.length}@@`;
    codeTokens.push(`<code>${code}</code>`);
    return token;
  });

  // 2. Images ![alt](url)
  out = out.replace(
    /!\[([^\]]*)\]\(([^)]+)\)/g,
    (_match, alt: string, url: string) => {
      const safe = sanitizeUrl(url);
      if (!safe) return alt;
      return `<img src="${safe}" alt="${alt}" />`;
    }
  );

  // 3. Links [label](url)
  out = out.replace(
    /\[([^\]]+)\]\(([^)]+)\)/g,
    (_match, label: string, url: string) => {
      const safe = sanitizeUrl(url);
      if (!safe) return label;
      return `<a href="${safe}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    }
  );

  // 4. Emphasis & strikethrough
  out = out.replace(/\*\*\*([^*]+)\*\*\*/g, "<strong><em>$1</em></strong>");
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/__([^_]+)__/g, "<strong>$1</strong>");
  out = out.replace(/~~([^~]+)~~/g, "<del>$1</del>");
  out = out.replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, "<em>$1</em>");

  // 5. Restore inline code spans
  codeTokens.forEach((html, idx) => {
    out = out.replace(`@@CODE_TOKEN_${idx}@@`, html);
  });

  return out;
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

function isTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes("|") && !trimmed.includes("-")) return false;
  const cells = splitTableRow(trimmed);
  if (cells.length === 0) return false;
  return cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function parseTableAlignments(line: string): Array<"left" | "center" | "right"> {
  return splitTableRow(line).map((cell) => {
    const startsColon = cell.startsWith(":");
    const endsColon = cell.endsWith(":");
    if (startsColon && endsColon) return "center";
    if (endsColon) return "right";
    return "left";
  });
}

function compileSanitizedMarkdown(markdown: string): string {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const blocks: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // Blank line
    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block ```lang
    const fenceMatch = trimmed.match(/^```([\w+-]*)\s*$/);
    if (fenceMatch) {
      const lang = escapeHtml(fenceMatch[1] || "");
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1; // consume closing ```
      const langBadge = lang
        ? `<div class="md-code-lang">${lang}</div>`
        : "";
      blocks.push(
        `<div class="md-code-wrap">${langBadge}<pre><code>${escapeHtml(
          codeLines.join("\n")
        )}</code></pre></div>`
      );
      continue;
    }

    // Heading # to ######
    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      blocks.push(
        `<h${level}>${renderInlineMarkdown(headingMatch[2])}</h${level}>`
      );
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push("<hr />");
      i += 1;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push(
        `<blockquote><p>${quoteLines
          .map(renderInlineMarkdown)
          .join("<br />")}</p></blockquote>`
      );
      continue;
    }

    // Table
    if (
      trimmed.includes("|") &&
      i + 1 < lines.length &&
      isTableSeparatorLine(lines[i + 1])
    ) {
      const headers = splitTableRow(line);
      const alignments = parseTableAlignments(lines[i + 1]);
      i += 2;
      const bodyRows: string[][] = [];
      while (
        i < lines.length &&
        lines[i].trim() !== "" &&
        lines[i].includes("|")
      ) {
        bodyRows.push(splitTableRow(lines[i]));
        i += 1;
      }

      const thead = `<thead><tr>${headers
        .map((cell, idx) => {
          const align = alignments[idx] ?? "left";
          return `<th style="text-align:${align}">${renderInlineMarkdown(
            cell
          )}</th>`;
        })
        .join("")}</tr></thead>`;

      const tbody = `<tbody>${bodyRows
        .map(
          (row) =>
            `<tr>${headers
              .map((_h, idx) => {
                const align = alignments[idx] ?? "left";
                return `<td style="text-align:${align}">${renderInlineMarkdown(
                  row[idx] ?? ""
                )}</td>`;
              })
              .join("")}</tr>`
        )
        .join("")}</tbody>`;

      blocks.push(
        `<div class="md-table-wrap"><table>${thead}${tbody}</table></div>`
      );
      continue;
    }

    // Checklist / Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: Array<{ html: string; isTask: boolean; checked: boolean }> =
        [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        const content = lines[i].trim().replace(/^[-*+]\s+/, "");
        const taskMatch = content.match(/^\[([ xX])\]\s+(.*)$/);
        if (taskMatch) {
          const checked = taskMatch[1].toLowerCase() === "x";
          items.push({
            isTask: true,
            checked,
            html: renderInlineMarkdown(taskMatch[2]),
          });
        } else {
          items.push({
            isTask: false,
            checked: false,
            html: renderInlineMarkdown(content),
          });
        }
        i += 1;
      }

      const hasTasks = items.some((item) => item.isTask);
      const listClass = hasTasks ? ' class="md-checklist"' : "";
      const listItems = items
        .map((item) => {
          if (item.isTask) {
            return `<li class="md-task-item${item.checked ? " md-task-done" : ""}"><span class="md-checkbox" aria-hidden="true">${item.checked ? "✓" : ""}</span><span>${item.html}</span></li>`;
          }
          return `<li>${item.html}</li>`;
        })
        .join("");

      blocks.push(`<ul${listClass}>${listItems}</ul>`);
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        const content = lines[i].trim().replace(/^\d+\.\s+/, "");
        items.push(`<li>${renderInlineMarkdown(content)}</li>`);
        i += 1;
      }
      blocks.push(`<ol>${items.join("")}</ol>`);
      continue;
    }

    // Paragraph (collect consecutive plain lines)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const curr = lines[i].trim();
      if (
        !curr ||
        /^#{1,6}\s+/.test(curr) ||
        /^```/.test(curr) ||
        /^>/.test(curr) ||
        /^[-*+]\s+/.test(curr) ||
        /^\d+\.\s+/.test(curr) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(curr) ||
        (curr.includes("|") &&
          i + 1 < lines.length &&
          isTableSeparatorLine(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(curr);
      i += 1;
    }
    blocks.push(`<p>${paraLines.map(renderInlineMarkdown).join("<br />")}</p>`);
  }

  return blocks.join("\n");
}

const STANDALONE_DOC_CSS = `
  @page { size: A4; margin: 18mm 16mm; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 0;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    font-size: 14px;
    line-height: 1.65;
    color: #18181b;
    background: #ffffff;
  }
  .md-doc {
    max-width: 780px;
    margin: 0 auto;
    padding: 28px 24px;
  }
  @media print {
    .md-doc { max-width: none; padding: 0; }
  }
  h1, h2, h3, h4, h5, h6 {
    color: #09090b;
    font-weight: 700;
    line-height: 1.3;
    margin: 1.35em 0 0.55em;
    page-break-after: avoid;
  }
  h1 { font-size: 1.85em; margin-top: 0; padding-bottom: 0.3em; border-bottom: 1px solid #e4e4e7; }
  h2 { font-size: 1.38em; padding-bottom: 0.2em; border-bottom: 1px solid #f4f4f5; }
  h3 { font-size: 1.14em; }
  p { margin: 0.65em 0; }
  a { color: #2563eb; text-decoration: underline; }
  hr { border: 0; border-top: 1px solid #e4e4e7; margin: 1.5em 0; }
  blockquote {
    margin: 1em 0;
    padding: 0.55em 1em;
    border-left: 3px solid #71717a;
    background: #fafafa;
    color: #3f3f46;
    border-radius: 0 6px 6px 0;
  }
  blockquote p { margin: 0; }
  code {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.88em;
    background: #f4f4f5;
    color: #18181b;
    padding: 0.15em 0.38em;
    border-radius: 4px;
  }
  .md-code-wrap {
    margin: 1em 0;
    border: 1px solid #e4e4e7;
    border-radius: 8px;
    overflow: hidden;
    background: #fafafa;
    break-inside: avoid;
  }
  .md-code-lang {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: #71717a;
    background: #f4f4f5;
    padding: 4px 12px;
    border-bottom: 1px solid #e4e4e7;
  }
  pre {
    margin: 0;
    padding: 12px 14px;
    overflow-x: auto;
  }
  pre code {
    background: transparent;
    padding: 0;
    font-size: 12.5px;
    line-height: 1.55;
  }
  ul, ol { margin: 0.7em 0; padding-left: 1.5em; }
  li { margin: 0.3em 0; }
  ul.md-checklist { list-style: none; padding-left: 0; }
  li.md-task-item { display: flex; align-items: flex-start; gap: 8px; }
  li.md-task-done { color: #71717a; text-decoration: line-through; }
  .md-checkbox {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 15px;
    height: 15px;
    margin-top: 4px;
    flex-shrink: 0;
    border-radius: 4px;
    border: 1.5px solid #a1a1aa;
    font-size: 11px;
    font-weight: 700;
    line-height: 1;
    color: #ffffff;
  }
  li.md-task-done .md-checkbox {
    background: #18181b;
    border-color: #18181b;
  }
  .md-table-wrap { margin: 1em 0; overflow-x: auto; break-inside: avoid; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { border: 1px solid #e4e4e7; padding: 8px 10px; }
  th { background: #f4f4f5; font-weight: 600; color: #09090b; }
  img { max-width: 100%; height: auto; border-radius: 6px; }
`;

function buildStandaloneHtml(title: string, renderedHtml: string): string {
  const safeTitle = escapeHtml(title.trim() || "CampusKit Notes");
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeTitle}</title>
  <style>${STANDALONE_DOC_CSS}</style>
</head>
<body>
  <article class="md-doc">
${renderedHtml}
  </article>
</body>
</html>`;
}

function triggerTextDownload(
  content: string,
  filename: string,
  mimeType: string
) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function MarkdownToPdfTool() {
  const { stagedFiles, stagedText, consumeStagedData } = useFileHandoff();
  const initialStagedFile = useMemo(
    () => stagedFiles.find(isMarkdownFile) ?? null,
    [stagedFiles]
  );

  const [pendingFile, setPendingFile] = useState<File | null>(
    () => initialStagedFile
  );
  const [docTitle, setDocTitle] = useState<string>(() =>
    initialStagedFile ? getFileStem(initialStagedFile.name) : "study-notes"
  );
  const [markdown, setMarkdown] = useState<string>(() =>
    stagedText && stagedText.trim() ? stagedText : DEFAULT_MARKDOWN
  );
  const [isDragging, setIsDragging] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    consumeStagedData();
  }, [consumeStagedData]);

  // Read any staged or uploaded .md/.txt file
  useEffect(() => {
    if (!pendingFile) return;
    let cancelled = false;

    void pendingFile
      .text()
      .then((text) => {
        if (cancelled) return;
        setMarkdown(text);
        setDocTitle(getFileStem(pendingFile.name));
      })
      .catch(() => {
        // Ignore read error
      });

    return () => {
      cancelled = true;
    };
  }, [pendingFile]);

  const renderedHtml = useMemo(
    () => compileSanitizedMarkdown(markdown),
    [markdown]
  );

  const stats = useMemo(() => {
    const trimmed = markdown.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    const readMinutes = Math.max(1, Math.ceil(words / 220));
    return {
      words,
      chars: markdown.length,
      readMinutes,
    };
  }, [markdown]);

  const handleLoadFile = useCallback((file: File | null | undefined) => {
    if (!file || !isMarkdownFile(file)) return;
    setPendingFile(file);
  }, []);

  const applySnippet = useCallback(
    (
      before: string,
      after: string,
      placeholder: string,
      blockPrefix = false
    ) => {
      const el = textareaRef.current;
      if (!el) {
        setMarkdown((prev) => `${prev}\n${before}${placeholder}${after}`);
        return;
      }

      const start = el.selectionStart;
      const end = el.selectionEnd;
      const selected = markdown.slice(start, end);
      const inner = selected || placeholder;
      const needsLeadingNewline =
        blockPrefix && start > 0 && markdown[start - 1] !== "\n";
      const prefix = needsLeadingNewline ? `\n${before}` : before;
      const inserted = `${prefix}${inner}${after}`;

      const nextValue =
        markdown.slice(0, start) + inserted + markdown.slice(end);
      setMarkdown(nextValue);

      const selStart = start + prefix.length;
      const selEnd = selStart + inner.length;
      window.requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(selStart, selEnd);
      });
    },
    [markdown]
  );

  const handlePrintPdf = useCallback(() => {
    const htmlDoc = buildStandaloneHtml(docTitle, renderedHtml);
    const iframe = document.createElement("iframe");
    iframe.setAttribute("aria-hidden", "true");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    document.body.appendChild(iframe);

    const cleanup = () => {
      window.setTimeout(() => {
        iframe.remove();
      }, 600);
    };

    iframe.onload = () => {
      const win = iframe.contentWindow;
      if (!win) {
        cleanup();
        return;
      }
      win.onafterprint = cleanup;
      win.focus();
      win.print();
      // Fallback cleanup for browsers that don't fire onafterprint reliably
      window.setTimeout(() => {
        if (document.body.contains(iframe)) {
          iframe.remove();
        }
      }, 60000);
    };

    iframe.srcdoc = htmlDoc;
  }, [docTitle, renderedHtml]);

  const safeSlug =
    docTitle
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, "-")
      .replace(/^-+|-+$/g, "") || "study-notes";

  return (
    <div className="space-y-4">
      {/* Scoped preview & direct Ctrl+P print CSS */}
      <style>{`
        .md-live-preview h1 { font-size: 1.65rem; font-weight: 700; line-height: 1.25; margin: 0 0 0.75rem; padding-bottom: 0.45rem; border-bottom: 1px solid rgba(161, 161, 170, 0.28); }
        .md-live-preview h2 { font-size: 1.25rem; font-weight: 700; line-height: 1.3; margin: 1.35rem 0 0.55rem; padding-bottom: 0.25rem; border-bottom: 1px solid rgba(161, 161, 170, 0.18); }
        .md-live-preview h3 { font-size: 1.05rem; font-weight: 600; line-height: 1.35; margin: 1.1rem 0 0.4rem; }
        .md-live-preview h4, .md-live-preview h5, .md-live-preview h6 { font-size: 0.95rem; font-weight: 600; margin: 0.9rem 0 0.35rem; }
        .md-live-preview p { margin: 0.65rem 0; line-height: 1.68; font-size: 0.875rem; }
        .md-live-preview a { text-decoration: underline; text-underline-offset: 2px; }
        .md-live-preview hr { border: 0; border-top: 1px solid rgba(161, 161, 170, 0.3); margin: 1.25rem 0; }
        .md-live-preview blockquote { margin: 0.9rem 0; padding: 0.5rem 0.9rem; border-left: 3px solid rgba(113, 113, 122, 0.7); background: rgba(161, 161, 170, 0.08); border-radius: 0 0.5rem 0.5rem 0; }
        .md-live-preview blockquote p { margin: 0; }
        .md-live-preview code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.82em; background: rgba(161, 161, 170, 0.16); padding: 0.12rem 0.35rem; border-radius: 0.3rem; }
        .md-live-preview .md-code-wrap { margin: 0.9rem 0; border: 1px solid rgba(161, 161, 170, 0.25); border-radius: 0.65rem; overflow: hidden; background: rgba(161, 161, 170, 0.08); }
        .md-live-preview .md-code-lang { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.68rem; text-transform: uppercase; letter-spacing: 0.06em; padding: 0.25rem 0.75rem; opacity: 0.7; border-bottom: 1px solid rgba(161, 161, 170, 0.2); }
        .md-live-preview pre { margin: 0; padding: 0.75rem 0.9rem; overflow-x: auto; }
        .md-live-preview pre code { background: transparent; padding: 0; font-size: 0.78rem; line-height: 1.55; }
        .md-live-preview ul, .md-live-preview ol { margin: 0.65rem 0; padding-left: 1.4rem; font-size: 0.875rem; }
        .md-live-preview ul { list-style-type: disc; }
        .md-live-preview ol { list-style-type: decimal; }
        .md-live-preview li { margin: 0.25rem 0; line-height: 1.6; }
        .md-live-preview ul.md-checklist { list-style: none; padding-left: 0; }
        .md-live-preview li.md-task-item { display: flex; align-items: flex-start; gap: 0.5rem; }
        .md-live-preview li.md-task-done { opacity: 0.6; text-decoration: line-through; }
        .md-live-preview .md-checkbox { display: inline-flex; align-items: center; justify-content: center; width: 0.95rem; height: 0.95rem; margin-top: 0.25rem; flex-shrink: 0; border-radius: 0.25rem; border: 1.5px solid rgba(113, 113, 122, 0.65); font-size: 0.68rem; font-weight: 700; line-height: 1; }
        .md-live-preview li.md-task-done .md-checkbox { background: #10b981; border-color: #10b981; color: #ffffff; }
        .md-live-preview .md-table-wrap { margin: 0.9rem 0; overflow-x: auto; }
        .md-live-preview table { width: 100%; border-collapse: collapse; font-size: 0.8rem; }
        .md-live-preview th, .md-live-preview td { border: 1px solid rgba(161, 161, 170, 0.3); padding: 0.45rem 0.65rem; }
        .md-live-preview th { background: rgba(161, 161, 170, 0.12); font-weight: 600; }
        .md-live-preview img { max-width: 100%; height: auto; border-radius: 0.5rem; }

        @media print {
          body * { visibility: hidden !important; }
          #md-pdf-preview-sheet, #md-pdf-preview-sheet * { visibility: visible !important; }
          #md-pdf-preview-sheet {
            position: absolute !important;
            inset: 0 !important;
            border: 0 !important;
            background: #ffffff !important;
            color: #18181b !important;
            padding: 0 !important;
            max-height: none !important;
            overflow: visible !important;
          }
          .md-pdf-hide-on-print { display: none !important; }
        }
      `}</style>

      <input
        ref={fileInputRef}
        type="file"
        accept=".md,.markdown,.txt,text/markdown,text/plain"
        className="hidden"
        onChange={(event) => {
          handleLoadFile(event.target.files?.[0]);
          event.target.value = "";
        }}
      />

      {/* Top Action & Export Header */}
      <div className="md-pdf-hide-on-print flex flex-col gap-3 rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800 dark:bg-zinc-950/60">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <FileText className="h-4 w-4 shrink-0 text-zinc-500" />
          <label htmlFor="md-doc-title" className="sr-only">
            Document filename
          </label>
          <input
            id="md-doc-title"
            type="text"
            value={docTitle}
            onChange={(event) => setDocTitle(event.target.value)}
            placeholder="study-notes"
            className="w-full max-w-[220px] rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 font-mono text-xs font-semibold text-zinc-950 focus:border-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
          />
          <span className="hidden font-mono text-[11px] text-zinc-500 md:inline dark:text-zinc-400">
            {stats.words} words · ~{stats.readMinutes} min read
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <Upload className="h-3.5 w-3.5" />
            Import .md
          </button>

          <button
            type="button"
            onClick={() =>
              triggerTextDownload(
                markdown,
                `${safeSlug}.md`,
                "text/markdown;charset=utf-8"
              )
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <Download className="h-3.5 w-3.5" />
            .md
          </button>

          <button
            type="button"
            onClick={() =>
              triggerTextDownload(
                buildStandaloneHtml(docTitle, renderedHtml),
                `${safeSlug}.html`,
                "text/html;charset=utf-8"
              )
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <FileCode2 className="h-3.5 w-3.5" />
            .html
          </button>

          <button
            type="button"
            onClick={handlePrintPdf}
            className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
          >
            <Printer className="h-3.5 w-3.5" />
            Print / Save as Clean PDF
          </button>
        </div>
      </div>

      {/* Formatting Toolbar */}
      <div className="md-pdf-hide-on-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900/50">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            title="Heading 1"
            onClick={() => applySnippet("# ", "", "Heading 1", true)}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <Heading1 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">H1</span>
          </button>
          <button
            type="button"
            title="Heading 2"
            onClick={() => applySnippet("## ", "", "Heading 2", true)}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <Heading2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">H2</span>
          </button>
          <button
            type="button"
            title="Heading 3"
            onClick={() => applySnippet("### ", "", "Heading 3", true)}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <Heading3 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">H3</span>
          </button>

          <span className="mx-1 h-4 w-px bg-zinc-200 dark:bg-zinc-800" />

          <button
            type="button"
            title="Bold"
            onClick={() => applySnippet("**", "**", "bold text")}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <Bold className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Bold</span>
          </button>
          <button
            type="button"
            title="Italic"
            onClick={() => applySnippet("*", "*", "italic text")}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <Italic className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Inline code"
            onClick={() => applySnippet("`", "`", "code")}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <Code className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Blockquote"
            onClick={() => applySnippet("> ", "", "Key takeaway", true)}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <Quote className="h-3.5 w-3.5" />
          </button>

          <span className="mx-1 h-4 w-px bg-zinc-200 dark:bg-zinc-800" />

          <button
            type="button"
            title="Code block"
            onClick={() =>
              applySnippet(
                "```ts\n",
                "\n```\n",
                "// Your code snippet here",
                true
              )
            }
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <Code2 className="h-3.5 w-3.5" />
            <span>Code Block</span>
          </button>
          <button
            type="button"
            title="Insert table"
            onClick={() =>
              applySnippet(
                "| Column 1 | Column 2 | Column 3 |\n| :--- | :---: | ---: |\n| ",
                " | Value 2 | Value 3 |\n",
                "Value 1",
                true
              )
            }
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <Table className="h-3.5 w-3.5" />
            <span>Table</span>
          </button>
          <button
            type="button"
            title="Insert checklist"
            onClick={() =>
              applySnippet(
                "- [ ] ",
                "\n- [ ] Next task item\n",
                "First task item",
                true
              )
            }
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <CheckSquare className="h-3.5 w-3.5" />
            <span>Checklist</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            setMarkdown(DEFAULT_MARKDOWN);
            setDocTitle("study-notes");
          }}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
        >
          <RotateCcw className="h-3 w-3" />
          Reset Sample
        </button>
      </div>

      {/* Split-Pane Editor + Live Sanitized Preview */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Left: Markdown Source */}
        <div
          onDragOver={(event) => {
            event.preventDefault();
            if (!isDragging) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setIsDragging(false);
            handleLoadFile(event.dataTransfer.files?.[0]);
          }}
          className={cn(
            "md-pdf-hide-on-print flex flex-col overflow-hidden rounded-2xl border bg-zinc-50/70 transition-colors dark:bg-zinc-950/60",
            isDragging
              ? "border-emerald-500 ring-2 ring-emerald-500/30"
              : "border-zinc-200 dark:border-zinc-800"
          )}
        >
          <div className="flex items-center justify-between border-b border-zinc-200 px-3.5 py-2 text-[11px] font-semibold text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
            <span>MARKDOWN SOURCE</span>
            <span className="font-mono font-normal">
              {stats.chars.toLocaleString()} chars · drop .md/.txt
            </span>
          </div>
          <textarea
            ref={textareaRef}
            aria-label="Markdown editor"
            spellCheck={false}
            value={markdown}
            onChange={(event) => setMarkdown(event.target.value)}
            placeholder="Write or paste your Markdown notes here..."
            className="min-h-[480px] w-full flex-1 resize-y bg-transparent p-4 font-mono text-xs leading-relaxed text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-zinc-100 dark:placeholder:text-zinc-600"
          />
        </div>

        {/* Right: Live Sanitized Preview */}
        <div
          id="md-pdf-preview-sheet"
          className="flex flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/50"
        >
          <div className="md-pdf-hide-on-print flex items-center justify-between border-b border-zinc-200 px-3.5 py-2 text-[11px] font-semibold text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
            <span>LIVE SANITIZED PREVIEW</span>
            <span className="font-normal">Print-ready A4 layout</span>
          </div>
          <div
            className="md-live-preview min-h-[480px] flex-1 overflow-y-auto p-5 text-zinc-900 dark:text-zinc-100"
            dangerouslySetInnerHTML={{ __html: renderedHtml }}
          />
        </div>
      </div>
    </div>
  );
}
