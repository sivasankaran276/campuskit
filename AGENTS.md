<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

---

# CampusKit Architecture & Design Rules

## Hard Constraints
1. 100% CLIENT-SIDE ONLY: Never create Next.js API routes for file processing. All PDF, image, CSV, math, and text operations must run locally in the browser using Web APIs or WASM.
2. ZERO UPLOADS: Never transmit user files, resumes, or text to external servers.
3. ISOLATED TOOLS: Every tool lives in its own folder under `src/tools/<slug>/index.tsx` and exports a default React client component (`"use client"`).
4. LAZY LOADING: Every tool MUST be dynamically imported with `{ ssr: false }` inside `src/registry/tools.ts` so heavy libraries only load when that tool is opened.
5. SINGLE SOURCE OF TRUTH: Every new tool must be registered in `src/registry/tools.ts` with `slug`, `title`, `shortDescription`, `category`, `iconName`, `keywords`, `acceptedMimeTypes`, and `loadComponent`.
6. PDF.JS WORKER: Whenever using `pdfjs-dist`, always set `GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs"` (already copied in `public/`).
7. SHARED SHELL: Wrap every tool view in `src/components/ToolShell.tsx`. Support crisp light and dark mode using Tailwind CSS tokens.
8. CLEAN VISUAL STYLE: Modern, tactile, high-contrast utility aesthetic inspired by Toffeekit and Jellykit — generous whitespace, subtle borders, fast hover states, keyboard-first UX (`Ctrl+K`), and zero bloat.
9. VERIFICATION: After implementing or editing tools, run `npm run build` and verify zero TypeScript or browser console errors.
