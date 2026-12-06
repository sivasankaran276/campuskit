"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Star } from "lucide-react";
import { ToolIcon } from "@/components/ToolIcon";
import { UniversalDropzone } from "@/components/UniversalDropzone";
import { useUserPrefs } from "@/context/UserPrefsContext";
import { CATEGORY_VISUALS, isByokAiTool } from "@/lib/categoryStyles";
import { cn } from "@/lib/utils";
import {
  getCategorySlug,
  getToolBySlug,
  getToolsByCategory,
  TOOLS,
} from "@/registry/tools";
import {
  TOOL_CATEGORIES,
  type ToolCategory,
  type ToolDefinition,
} from "@/registry/types";

type FilterValue = "All" | "Featured" | "Favorites" | ToolCategory;

const SLUG_TO_CATEGORY = new Map<string, ToolCategory>(
  TOOL_CATEGORIES.map((category) => [getCategorySlug(category), category])
);

function parseCategoryFromHash(hash: string): ToolCategory | null {
  if (!hash.startsWith("#category-")) return null;
  const slug = hash.slice("#category-".length);
  return SLUG_TO_CATEGORY.get(slug) ?? null;
}

function subscribeHash(callback: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("hashchange", callback);
  window.addEventListener("popstate", callback);
  window.addEventListener("campuskit:category-select", callback);
  window.addEventListener("campuskit:home-reset", callback);
  return () => {
    window.removeEventListener("hashchange", callback);
    window.removeEventListener("popstate", callback);
    window.removeEventListener("campuskit:category-select", callback);
    window.removeEventListener("campuskit:home-reset", callback);
  };
}

function getHashSnapshot(): string {
  return typeof window === "undefined" ? "" : window.location.hash;
}

function getServerHashSnapshot(): string {
  return "";
}

function ToolCard({
  tool,
  favorited,
  onToggleFavorite,
}: {
  tool: ToolDefinition;
  favorited: boolean;
  onToggleFavorite: (slug: string) => void;
}) {
  const visual = CATEGORY_VISUALS[tool.category];
  const byok = isByokAiTool(tool);

  return (
    <div className="group relative flex flex-col rounded-xl border border-border bg-surface p-4 transition-all duration-150 hover:-translate-y-0.5 hover:border-foreground/20 hover:shadow-sm">
      <div className="flex items-start gap-3">
        <Link
          href={`/tools/${tool.slug}`}
          className="flex min-w-0 flex-1 items-start gap-3 focus:outline-none"
        >
          <div
            className={cn(
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-transform duration-150 group-hover:scale-[1.03]",
              visual.iconTileClass
            )}
          >
            <ToolIcon iconName={tool.iconName} className="h-4 w-4" />
          </div>

          <div className="min-w-0 flex-1 pt-0.5">
            <div className="flex items-center gap-1.5 pr-7">
              <h3 className="truncate text-sm font-semibold tracking-tight text-foreground">
                {tool.title}
              </h3>
              {byok ? (
                <span className="shrink-0 rounded border border-accent/25 bg-accent-soft px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wider text-accent uppercase">
                  BYOK
                </span>
              ) : null}
            </div>
            <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">
              {tool.shortDescription}
            </p>
          </div>
        </Link>

        <button
          type="button"
          onClick={() => onToggleFavorite(tool.slug)}
          aria-pressed={favorited}
          aria-label={
            favorited
              ? `Remove ${tool.title} from favorites`
              : `Add ${tool.title} to favorites`
          }
          className={cn(
            "absolute top-3.5 right-3.5 inline-flex h-7 w-7 items-center justify-center rounded-lg transition-all focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
            favorited
              ? "opacity-100 text-accent hover:bg-accent-soft"
              : "opacity-0 text-muted-foreground hover:bg-surface-subtle hover:text-foreground group-hover:opacity-100 group-focus-within:opacity-100"
          )}
        >
          <Star className={cn("h-3.5 w-3.5", favorited && "fill-current")} />
        </button>
      </div>
    </div>
  );
}

export function HomeDashboard() {
  const { favorites, isFavorite, toggleFavorite } = useUserPrefs();
  const hash = useSyncExternalStore(
    subscribeHash,
    getHashSnapshot,
    getServerHashSnapshot
  );
  const [manualFilter, setManualFilter] = useState<FilterValue | null>(null);

  useEffect(() => {
    const handleHomeReset = () => {
      setManualFilter("All");
    };
    window.addEventListener("campuskit:home-reset", handleHomeReset);
    return () => {
      window.removeEventListener("campuskit:home-reset", handleHomeReset);
    };
  }, []);

  const hashCategory = useMemo(() => parseCategoryFromHash(hash), [hash]);

  const activeCategories = useMemo(
    () =>
      TOOL_CATEGORIES.map((category) => ({
        category,
        slug: getCategorySlug(category),
        count: getToolsByCategory(category).length,
        dotClass: CATEGORY_VISUALS[category].dotClass,
      })).filter((entry) => entry.count > 0),
    []
  );

  const featuredTools = useMemo(() => {
    const featured = TOOLS.filter((tool) => tool.featured);
    return featured.length > 0 ? featured : [...TOOLS];
  }, []);

  const favoriteTools = useMemo(
    () =>
      favorites
        .map((slug) => getToolBySlug(slug))
        .filter((tool): tool is ToolDefinition => Boolean(tool)),
    [favorites]
  );

  // Hash selection (e.g., from sidebar or ToolShell breadcrumb) takes precedence until the user clicks a filter pill.
  const selectedFilter: FilterValue = useMemo(() => {
    const candidate = hashCategory ?? manualFilter ?? "All";
    if (candidate === "Favorites" && favoriteTools.length === 0) {
      return "All";
    }
    return candidate;
  }, [hashCategory, manualFilter, favoriteTools.length]);

  const handleSelectFilter = (next: FilterValue) => {
    setManualFilter(next);
    if (typeof window !== "undefined") {
      if (
        next !== "All" &&
        next !== "Featured" &&
        next !== "Favorites"
      ) {
        const nextHash = `#category-${getCategorySlug(next)}`;
        if (window.location.hash !== nextHash) {
          window.history.replaceState(null, "", nextHash);
          window.dispatchEvent(new Event("campuskit:category-select"));
        }
      } else if (window.location.hash.startsWith("#category-")) {
        window.history.replaceState(null, "", "/");
        window.dispatchEvent(new Event("campuskit:category-select"));
      }
    }
  };

  const visibleTools = useMemo(() => {
    if (selectedFilter === "All") return TOOLS;
    if (selectedFilter === "Featured") return featuredTools;
    if (selectedFilter === "Favorites") return favoriteTools;
    return getToolsByCategory(selectedFilter);
  }, [selectedFilter, featuredTools, favoriteTools]);

  return (
    <div className="w-full overflow-x-clip">
      {/* Compact Hero with architectural radial-fading dot matrix */}
      <section className="bg-dot-grid border-b border-border/70">
        <div className="relative z-10 mx-auto w-full max-w-6xl space-y-6 px-4 pt-8 pb-8 sm:px-6 sm:pt-10 sm:pb-10">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 font-mono text-[11px] font-medium tracking-wider text-muted-foreground shadow-2xs">
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-accent"
              />
              <span>
                100% LOCAL · OFFLINE PWA · {TOOLS.length} TOOLS
              </span>
            </div>

            <h1 className="max-w-3xl text-2xl font-semibold tracking-tight text-foreground sm:text-4xl sm:leading-[1.12]">
              Student &amp; engineering utilities, minus the noise.
            </h1>

            <p className="max-w-2xl text-sm text-muted-foreground sm:text-[15px]">
              Zero-upload PDF, image, circuit, and coursework tools running
              directly in your browser.
            </p>
          </div>

          <UniversalDropzone />
        </div>
      </section>

      {/* Workbench Directory: 1-click Category Filter Bar + Clean Tool Grid */}
      <section
        id="workbench-tools"
        aria-label="CampusKit tools directory"
        className="mx-auto w-full max-w-6xl space-y-5 px-4 py-7 sm:px-6 sm:py-8"
      >
        <div
          role="tablist"
          aria-label="Filter tools by category"
          className="no-scrollbar -mx-4 flex snap-x snap-mandatory flex-nowrap items-center gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedFilter === "All"}
            onClick={() => handleSelectFilter("All")}
            className={cn(
              "inline-flex shrink-0 snap-start items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
              selectedFilter === "All"
                ? "border-foreground bg-foreground text-background"
                : "border-border bg-surface text-muted-foreground hover:border-border-strong hover:text-foreground"
            )}
          >
            <span>All</span>
            <span
              className={cn(
                "font-mono text-[10px] tabular-nums",
                selectedFilter === "All"
                  ? "text-background/70"
                  : "text-muted-foreground/80"
              )}
            >
              {TOOLS.length}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={selectedFilter === "Featured"}
            onClick={() => handleSelectFilter("Featured")}
            className={cn(
              "inline-flex shrink-0 snap-start items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
              selectedFilter === "Featured"
                ? "border-foreground bg-foreground text-background"
                : "border-border bg-surface text-muted-foreground hover:border-border-strong hover:text-foreground"
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                selectedFilter === "Featured" ? "bg-accent" : "bg-accent/80"
              )}
            />
            <span>Featured</span>
            <span
              className={cn(
                "font-mono text-[10px] tabular-nums",
                selectedFilter === "Featured"
                  ? "text-background/70"
                  : "text-muted-foreground/80"
              )}
            >
              {featuredTools.length}
            </span>
          </button>

          {favoriteTools.length > 0 ? (
            <button
              type="button"
              role="tab"
              aria-selected={selectedFilter === "Favorites"}
              onClick={() => handleSelectFilter("Favorites")}
              className={cn(
                "inline-flex shrink-0 snap-start items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                selectedFilter === "Favorites"
                  ? "border-foreground bg-foreground text-background"
                  : "border-border bg-surface text-muted-foreground hover:border-border-strong hover:text-foreground"
              )}
            >
              <Star className="h-3 w-3 fill-accent text-accent" />
              <span>Favorites</span>
              <span
                className={cn(
                  "font-mono text-[10px] tabular-nums",
                  selectedFilter === "Favorites"
                    ? "text-background/70"
                    : "text-muted-foreground/80"
                )}
              >
                {favoriteTools.length}
              </span>
            </button>
          ) : null}

          {activeCategories.map(({ category, slug, count, dotClass }) => {
            const active = selectedFilter === category;
            return (
              <button
                key={category}
                id={`category-${slug}`}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleSelectFilter(category)}
                className={cn(
                  "inline-flex shrink-0 snap-start scroll-mt-20 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                  active
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-surface text-muted-foreground hover:border-border-strong hover:text-foreground"
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn("h-1.5 w-1.5 rounded-full", dotClass)}
                />
                <span>{category}</span>
                <span
                  className={cn(
                    "font-mono text-[10px] tabular-nums",
                    active
                      ? "text-background/70"
                      : "text-muted-foreground/80"
                  )}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visibleTools.map((tool) => (
            <ToolCard
              key={tool.slug}
              tool={tool}
              favorited={isFavorite(tool.slug)}
              onToggleFavorite={toggleFavorite}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
