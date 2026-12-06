"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight, ShieldCheck, Star } from "lucide-react";
import { ToolIcon } from "@/components/ToolIcon";
import { useUserPrefs } from "@/context/UserPrefsContext";
import { cn } from "@/lib/utils";
import { getCategorySlug } from "@/registry/tools";
import type { ToolDefinition } from "@/registry/types";

export interface ToolShellProps {
  tool: ToolDefinition;
  children: ReactNode;
}

export function ToolShell({ tool, children }: ToolShellProps) {
  const { isFavorite, toggleFavorite } = useUserPrefs();
  const favorited = isFavorite(tool.slug);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400"
      >
        <Link
          href="/"
          className="rounded px-1 py-0.5 transition-colors hover:text-zinc-950 dark:hover:text-zinc-100"
        >
          Home
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-zinc-400 dark:text-zinc-600" />
        <Link
          href={`/#category-${getCategorySlug(tool.category)}`}
          className="rounded px-1 py-0.5 text-zinc-600 transition-colors hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-zinc-100"
        >
          {tool.category}
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-zinc-400 dark:text-zinc-600" />
        <span
          aria-current="page"
          className="text-zinc-950 dark:text-zinc-100"
        >
          {tool.title}
        </span>
      </nav>

      <header className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-900 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
            <ToolIcon iconName={tool.iconName} className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
              {tool.title}
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              {tool.shortDescription}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50/90 px-3 py-1 text-xs font-medium text-emerald-700 dark:border-emerald-900/70 dark:bg-emerald-950/60 dark:text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            Runs Locally · Zero Uploads
          </span>

          <button
            type="button"
            onClick={() => toggleFavorite(tool.slug)}
            aria-pressed={favorited}
            aria-label={
              favorited
                ? `Remove ${tool.title} from favorites`
                : `Add ${tool.title} to favorites`
            }
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
              favorited
                ? "border-amber-300/90 bg-amber-50 text-amber-800 hover:bg-amber-100/80 dark:border-amber-800/80 dark:bg-amber-950/60 dark:text-amber-300 dark:hover:bg-amber-950"
                : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:bg-zinc-800"
            )}
          >
            <Star
              className={cn(
                "h-3.5 w-3.5 transition-colors",
                favorited
                  ? "fill-amber-500 text-amber-500 dark:fill-amber-400 dark:text-amber-400"
                  : "text-zinc-400 dark:text-zinc-500"
              )}
            />
            {favorited ? "Favorited" : "Favorite"}
          </button>
        </div>
      </header>

      <section className="mt-6 rounded-2xl border border-zinc-200/90 bg-white p-5 shadow-xs sm:p-6 dark:border-zinc-800 dark:bg-zinc-900/40">
        {children}
      </section>
    </div>
  );
}
