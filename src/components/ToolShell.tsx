"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ShieldCheck, Sparkles, Star } from "lucide-react";
import { ToolIcon } from "@/components/ToolIcon";
import { useUserPrefs } from "@/context/UserPrefsContext";
import { CATEGORY_VISUALS, isByokAiTool } from "@/lib/categoryStyles";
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
  const visual = CATEGORY_VISUALS[tool.category];
  const byok = isByokAiTool(tool);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-muted-foreground"
      >
        <Link
          href="/"
          className="rounded px-1 py-0.5 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Home
        </Link>
        <span aria-hidden="true" className="text-border-strong">
          /
        </span>
        <Link
          href={`/#category-${getCategorySlug(tool.category)}`}
          className="inline-flex items-center gap-1.5 rounded px-1 py-0.5 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <span
            aria-hidden="true"
            className={cn("h-1.5 w-1.5 rounded-full", visual.dotClass)}
          />
          {tool.category}
        </Link>
        <span aria-hidden="true" className="text-border-strong">
          /
        </span>
        <span aria-current="page" className="font-medium text-foreground">
          {tool.title}
        </span>
      </nav>

      <header className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3.5">
          <div
            className={cn(
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border",
              visual.iconTileClass
            )}
          >
            <ToolIcon iconName={tool.iconName} className="h-5 w-5" />
          </div>
          <div className="min-w-0 space-y-1">
            <h1 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
              {tool.title}
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
              {tool.shortDescription}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {byok ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/25 bg-accent-soft px-2.5 py-1 font-mono text-[11px] font-medium text-accent">
              <Sparkles className="h-3 w-3" />
              BYOK AI
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 font-mono text-[11px] font-medium text-muted-foreground">
              <ShieldCheck className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
              Local Only
            </span>
          )}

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
              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
              favorited
                ? "border-accent/30 bg-accent-soft text-accent hover:bg-accent/15"
                : "border-border bg-surface text-muted-foreground hover:border-border-strong hover:text-foreground"
            )}
          >
            <Star
              className={cn(
                "h-3.5 w-3.5 transition-colors",
                favorited ? "fill-current" : "text-muted-foreground"
              )}
            />
            {favorited ? "Favorited" : "Favorite"}
          </button>
        </div>
      </header>

      <section className="mt-6 rounded-2xl border border-border bg-surface p-5 shadow-2xs sm:p-6">
        {children}
      </section>
    </div>
  );
}
