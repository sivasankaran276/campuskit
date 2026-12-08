"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { ArrowUpRight, Clock, Search, Star, X } from "lucide-react";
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

function parseFilterFromHash(hash: string): FilterValue | null {
  if (hash === "#favorites") return "Favorites";
  if (!hash.startsWith("#category-")) return null;
  const slug = hash.slice("#category-".length);
  return SLUG_TO_CATEGORY.get(slug) ?? null;
}

function subscribeHash(callback: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("hashchange", callback);
  window.addEventListener("popstate", callback);
  window.addEventListener("campuskit:category-select", callback);
  window.addEventListener("campuskit:favorites-select", callback);
  window.addEventListener("campuskit:home-reset", callback);
  return () => {
    window.removeEventListener("hashchange", callback);
    window.removeEventListener("popstate", callback);
    window.removeEventListener("campuskit:category-select", callback);
    window.removeEventListener("campuskit:favorites-select", callback);
    window.removeEventListener("campuskit:home-reset", callback);
  };
}

function getHashSnapshot(): string {
  return typeof window === "undefined" ? "" : window.location.hash;
}

function getServerHashSnapshot(): string {
  return "";
}

function matchesQuickFilter(tool: ToolDefinition, rawQuery: string): boolean {
  const tokens = rawQuery
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return true;

  const haystack = [
    tool.title,
    tool.shortDescription,
    tool.category,
    tool.slug,
    ...tool.keywords,
  ]
    .join(" ")
    .toLowerCase();

  return tokens.every((token) => haystack.includes(token));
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
    <div className="group relative flex flex-col rounded-xl border border-border bg-surface transition-all duration-150 hover:-translate-y-0.5 hover:border-foreground/20 hover:shadow-sm active:scale-[0.985] has-[>a:focus-visible]:ring-2 has-[>a:focus-visible]:ring-accent has-[>a:focus-visible]:ring-offset-2 has-[>a:focus-visible]:ring-offset-background">
      <Link
        href={`/tools/${tool.slug}`}
        className="flex flex-1 items-start gap-3.5 rounded-xl p-4 focus:outline-none sm:p-5"
      >
        <div
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-transform duration-150 group-hover:scale-[1.04]",
            visual.iconTileClass
          )}
        >
          <ToolIcon iconName={tool.iconName} className="h-4 w-4" />
        </div>

        <div className="min-w-0 flex-1 pt-0.5">
          <div className="flex items-center gap-1.5 pr-10 sm:pr-14">
            <h3 className="truncate text-sm font-semibold tracking-tight text-foreground">
              {tool.title}
            </h3>
            {byok ? (
              <span className="shrink-0 rounded border border-accent/25 bg-accent-soft px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wider text-accent uppercase">
                BYOK
              </span>
            ) : null}
          </div>
          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground sm:line-clamp-1">
            {tool.shortDescription}
          </p>
        </div>
      </Link>

      <div className="pointer-events-none absolute top-2.5 right-2.5 flex items-center gap-0.5 sm:top-3 sm:right-3">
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
            "pointer-events-auto inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg transition-all active:scale-95 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
            favorited
              ? "opacity-100 text-accent hover:bg-accent-soft"
              : "opacity-65 text-muted-foreground hover:bg-surface-subtle hover:text-foreground sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
          )}
        >
          <Star className={cn("h-3.5 w-3.5", favorited && "fill-current")} />
        </button>

        <span
          aria-hidden="true"
          className="hidden h-7 w-6 items-center justify-center text-muted-foreground/45 transition-all duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-accent sm:inline-flex"
        >
          <ArrowUpRight className="h-3.5 w-3.5" />
        </span>
      </div>
    </div>
  );
}

export function HomeDashboard() {
  const { favorites, recentTools, isFavorite, toggleFavorite } = useUserPrefs();
  const hash = useSyncExternalStore(
    subscribeHash,
    getHashSnapshot,
    getServerHashSnapshot
  );
  const [manualFilter, setManualFilter] = useState<FilterValue | null>(null);
  const [quickFilter, setQuickFilter] = useState("");

  useEffect(() => {
    const handleHomeReset = () => {
      setManualFilter("All");
      setQuickFilter("");
    };
    const handleFavoritesSelect = () => {
      setManualFilter("Favorites");
      setQuickFilter("");
    };
    window.addEventListener("campuskit:home-reset", handleHomeReset);
    window.addEventListener("campuskit:favorites-select", handleFavoritesSelect);
    return () => {
      window.removeEventListener("campuskit:home-reset", handleHomeReset);
      window.removeEventListener(
        "campuskit:favorites-select",
        handleFavoritesSelect
      );
    };
  }, []);

  const hashFilter = useMemo(() => parseFilterFromHash(hash), [hash]);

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

  const recentToolItems = useMemo(
    () =>
      recentTools
        .map((slug) => getToolBySlug(slug))
        .filter((tool): tool is ToolDefinition => Boolean(tool))
        .slice(0, 3),
    [recentTools]
  );

  // Hash selection (e.g., from sidebar, mobile dock, or ToolShell breadcrumb) takes precedence until a filter pill is clicked.
  const selectedFilter: FilterValue = useMemo(() => {
    return hashFilter ?? manualFilter ?? "All";
  }, [hashFilter, manualFilter]);

  const handleSelectFilter = (next: FilterValue) => {
    setManualFilter(next);
    if (typeof window !== "undefined") {
      if (next === "Favorites") {
        if (window.location.hash !== "#favorites") {
          window.history.replaceState(null, "", "#favorites");
          window.dispatchEvent(new Event("campuskit:favorites-select"));
        }
      } else if (next !== "All" && next !== "Featured") {
        const nextHash = `#category-${getCategorySlug(next)}`;
        if (window.location.hash !== nextHash) {
          window.history.replaceState(null, "", nextHash);
          window.dispatchEvent(new Event("campuskit:category-select"));
        }
      } else if (
        window.location.hash.startsWith("#category-") ||
        window.location.hash === "#favorites"
      ) {
        window.history.replaceState(null, "", "/");
        window.dispatchEvent(new Event("campuskit:category-select"));
      }
    }
  };

  const categoryTools = useMemo(() => {
    if (selectedFilter === "All") return TOOLS;
    if (selectedFilter === "Featured") return featuredTools;
    if (selectedFilter === "Favorites") return favoriteTools;
    return getToolsByCategory(selectedFilter);
  }, [selectedFilter, featuredTools, favoriteTools]);

  const trimmedQuery = quickFilter.trim();

  const visibleTools = useMemo(() => {
    if (!trimmedQuery) return categoryTools;
    return categoryTools.filter((tool) =>
      matchesQuickFilter(tool, trimmedQuery)
    );
  }, [categoryTools, trimmedQuery]);

  const showFavoritesTab =
    favoriteTools.length > 0 || selectedFilter === "Favorites";

  return (
    <div className="w-full overflow-x-clip">
      {/* Compact Hero with architectural radial-fading dot matrix */}
      <section className="bg-dot-grid border-b border-border/70">
        <div className="relative z-10 mx-auto w-full max-w-6xl space-y-5 px-4 pt-7 pb-7 sm:space-y-6 sm:px-6 sm:pt-10 sm:pb-10">
          <div className="space-y-2.5 sm:space-y-3">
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

      {/* Workbench Directory: Category Filter Bar + Inline Quick Filter + Recent Strip + Tool Grid */}
      <section
        id="workbench-tools"
        aria-label="CampusKit tools directory"
        className="mx-auto w-full max-w-6xl scroll-mt-16 space-y-4 px-4 py-6 sm:space-y-5 sm:px-6 sm:py-8"
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div
            role="tablist"
            aria-label="Filter tools by category"
            className="no-scrollbar edge-fade-x edge-fade-x-mobile -mx-4 flex min-w-0 flex-1 snap-x snap-mandatory flex-nowrap items-center gap-1.5 overflow-x-auto px-4 pr-10 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pr-0 sm:pb-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedFilter === "All"}
              onClick={() => handleSelectFilter("All")}
              className={cn(
                "inline-flex shrink-0 snap-start items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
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
                "inline-flex shrink-0 snap-start items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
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

            {showFavoritesTab ? (
              <button
                type="button"
                role="tab"
                aria-selected={selectedFilter === "Favorites"}
                onClick={() => handleSelectFilter("Favorites")}
                className={cn(
                  "inline-flex shrink-0 snap-start items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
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
                    "inline-flex shrink-0 snap-start scroll-mt-20 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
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

          {/* Inline Quick Filter Input */}
          <div className="relative w-full shrink-0 sm:w-64 lg:w-56">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground/80"
            />
            <input
              type="text"
              value={quickFilter}
              onChange={(event) => setQuickFilter(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape" && quickFilter) {
                  event.preventDefault();
                  setQuickFilter("");
                }
              }}
              placeholder={`Filter ${TOOLS.length} tools...`}
              aria-label={`Filter ${TOOLS.length} tools`}
              className="h-9 w-full rounded-full border border-border bg-surface pr-8 pl-8.5 text-xs text-foreground shadow-2xs transition-colors placeholder:text-muted-foreground/80 hover:border-border-strong focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
            />
            {quickFilter ? (
              <button
                type="button"
                onClick={() => setQuickFilter("")}
                aria-label="Clear filter"
                className="absolute top-1/2 right-1.5 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
        </div>

        {/* Jump Back In: Compact recent-tools strip when user has history */}
        {recentToolItems.length > 0 ? (
          <div className="flex items-center gap-2.5">
            <span className="inline-flex shrink-0 items-center gap-1.5 font-mono text-[10px] font-medium tracking-wider text-muted-foreground/85 uppercase">
              <Clock className="h-3 w-3 text-accent" />
              Jump Back In
            </span>
            <div className="no-scrollbar edge-fade-x flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5 pr-6">
              {recentToolItems.map((tool) => {
                const visual = CATEGORY_VISUALS[tool.category];
                return (
                  <Link
                    key={tool.slug}
                    href={`/tools/${tool.slug}`}
                    className="group inline-flex shrink-0 items-center gap-2 rounded-full border border-border bg-surface py-1 pr-2.5 pl-1.5 text-xs font-medium text-foreground shadow-2xs transition-all hover:border-foreground/20 hover:bg-surface-subtle/60 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <span
                      className={cn(
                        "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border",
                        visual.iconTileClass
                      )}
                    >
                      <ToolIcon iconName={tool.iconName} className="h-3 w-3" />
                    </span>
                    <span className="max-w-[165px] truncate">{tool.title}</span>
                    <ArrowUpRight className="h-3 w-3 shrink-0 text-muted-foreground/70 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-accent" />
                  </Link>
                );
              })}
            </div>
          </div>
        ) : null}

        {visibleTools.length > 0 ? (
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
        ) : selectedFilter === "Favorites" && favoriteTools.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border-strong bg-surface/70 px-5 py-10 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-accent/25 bg-accent-soft text-accent">
              <Star className="h-4 w-4" />
            </div>
            <h2 className="mt-3 text-sm font-semibold text-foreground">
              No saved tools yet
            </h2>
            <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">
              Tap the star icon on any tool card to pin your go-to utilities
              here for one-tap access.
            </p>
            <button
              type="button"
              onClick={() => handleSelectFilter("All")}
              className="mt-4 inline-flex h-8 items-center rounded-full border border-border bg-surface px-3.5 text-xs font-medium text-foreground shadow-2xs transition-colors hover:border-border-strong hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Browse all {TOOLS.length} tools
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border-strong bg-surface/70 px-5 py-10 text-center">
            <p className="text-sm font-medium text-foreground">
              No tools matched{" "}
              <span className="font-mono text-accent">
                &ldquo;{trimmedQuery}&rdquo;
              </span>
              {selectedFilter !== "All" ? ` in ${selectedFilter}` : ""}.
            </p>
            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
              {selectedFilter !== "All" ? (
                <button
                  type="button"
                  onClick={() => handleSelectFilter("All")}
                  className="inline-flex h-8 items-center rounded-full bg-foreground px-3.5 text-xs font-medium text-background transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  Search all {TOOLS.length} tools
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setQuickFilter("")}
                className="inline-flex h-8 items-center rounded-full border border-border bg-surface px-3.5 text-xs font-medium text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                Clear filter
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
