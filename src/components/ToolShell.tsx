"use client";

import Link from "next/link";
import { useMemo, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  ShieldCheck,
  Sparkles,
  Star,
} from "lucide-react";
import { ToolIcon } from "@/components/ToolIcon";
import { useUserPrefs } from "@/context/UserPrefsContext";
import { CATEGORY_VISUALS, isByokAiTool } from "@/lib/categoryStyles";
import { cn } from "@/lib/utils";
import { getCategorySlug, getToolsByCategory } from "@/registry/tools";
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
  const categorySlug = getCategorySlug(tool.category);

  const relatedTools = useMemo(() => {
    const categoryTools = getToolsByCategory(tool.category);
    if (categoryTools.length <= 1) return [];
    const currentIndex = categoryTools.findIndex(
      (candidate) => candidate.slug === tool.slug
    );
    const rotated =
      currentIndex >= 0
        ? [
            ...categoryTools.slice(currentIndex + 1),
            ...categoryTools.slice(0, currentIndex),
          ]
        : categoryTools.filter((candidate) => candidate.slug !== tool.slug);
    return rotated.slice(0, 3);
  }, [tool.category, tool.slug]);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-5 sm:px-6 sm:py-8">
      {/* Top Bar: Mobile Back to Tools + Responsive Breadcrumb */}
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
        <Link
          href="/"
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-1 text-xs font-medium text-muted-foreground shadow-2xs transition-all hover:border-border-strong hover:text-foreground active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:hidden"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Tools</span>
        </Link>

        <nav
          aria-label="Breadcrumb"
          className="flex min-w-0 flex-wrap items-center gap-1.5 font-mono text-[11px] text-muted-foreground"
        >
          <Link
            href="/"
            className="hidden rounded px-1 py-0.5 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:inline"
          >
            Home
          </Link>
          <span
            aria-hidden="true"
            className="hidden text-border-strong sm:inline"
          >
            /
          </span>
          <Link
            href={`/#category-${categorySlug}`}
            className="inline-flex items-center gap-1.5 rounded px-1 py-0.5 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <span
              aria-hidden="true"
              className={cn("h-1.5 w-1.5 shrink-0 rounded-full", visual.dotClass)}
            />
            <span>{tool.category}</span>
          </Link>
          <span aria-hidden="true" className="text-border-strong">
            /
          </span>
          <span aria-current="page" className="font-medium text-foreground">
            {tool.title}
          </span>
        </nav>
      </div>

      {/* Scannable Tool Header */}
      <header className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-1 items-start gap-3.5">
          <div
            className={cn(
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border",
              visual.iconTileClass
            )}
          >
            <ToolIcon iconName={tool.iconName} className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <h1 className="text-xl leading-snug font-semibold tracking-tight break-words text-foreground sm:text-2xl">
              {tool.title}
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed break-words text-muted-foreground">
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
              "inline-flex min-h-[32px] items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-all active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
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

      {/* Main Tool Workspace */}
      <section className="mt-5 rounded-2xl border border-border bg-surface p-4 shadow-2xs sm:mt-6 sm:p-6">
        {children}
      </section>

      {/* Related Tools Strip */}
      {relatedTools.length > 0 ? (
        <aside
          aria-label={`More tools in ${tool.category}`}
          className="mt-8 space-y-3 border-t border-border/80 pt-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="inline-flex items-center gap-2 font-mono text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
              <span
                aria-hidden="true"
                className={cn("h-1.5 w-1.5 rounded-full", visual.dotClass)}
              />
              <span>More in {tool.category}</span>
            </h2>
            <Link
              href={`/#category-${categorySlug}`}
              className="inline-flex items-center gap-1 rounded text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <span>View all</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-3">
            {relatedTools.map((sibling) => {
              const siblingVisual = CATEGORY_VISUALS[sibling.category];
              return (
                <Link
                  key={sibling.slug}
                  href={`/tools/${sibling.slug}`}
                  className="group flex items-start gap-3 rounded-xl border border-border bg-surface p-3.5 transition-all duration-150 hover:-translate-y-0.5 hover:border-foreground/20 hover:shadow-xs active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  <span
                    className={cn(
                      "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-transform duration-150 group-hover:scale-[1.04]",
                      siblingVisual.iconTileClass
                    )}
                  >
                    <ToolIcon iconName={sibling.iconName} className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="truncate text-xs font-semibold tracking-tight text-foreground">
                        {sibling.title}
                      </span>
                      <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/50 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-accent" />
                    </div>
                    <p className="mt-0.5 line-clamp-1 text-[11px] text-muted-foreground">
                      {sibling.shortDescription}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        </aside>
      ) : null}
    </div>
  );
}
