"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ArrowRight,
  Clock,
  ShieldCheck,
  Sparkles,
  Star,
  UserX,
  WifiOff,
} from "lucide-react";
import { ToolIcon } from "@/components/ToolIcon";
import { UniversalDropzone } from "@/components/UniversalDropzone";
import { useUserPrefs } from "@/context/UserPrefsContext";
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

function ToolCard({
  tool,
  favorited,
  onToggleFavorite,
}: {
  tool: ToolDefinition;
  favorited: boolean;
  onToggleFavorite: (slug: string) => void;
}) {
  return (
    <div className="group relative flex flex-col justify-between rounded-2xl border border-zinc-200/90 bg-white p-4 transition-all hover:border-zinc-300 hover:shadow-sm dark:border-zinc-800 dark:bg-zinc-900/45 dark:hover:border-zinc-700 dark:hover:bg-zinc-900/80">
      <div className="flex items-start justify-between gap-3">
        <Link
          href={`/tools/${tool.slug}`}
          className="flex min-w-0 flex-1 items-start gap-3 focus:outline-none"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-900 transition-colors group-hover:border-zinc-300 group-hover:bg-white dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:group-hover:border-zinc-700">
            <ToolIcon iconName={tool.iconName} className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold tracking-tight text-zinc-950 group-hover:text-zinc-950 dark:text-zinc-50">
              {tool.title}
            </h3>
            <span className="mt-1 inline-block rounded-md bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
              {tool.category}
            </span>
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
            "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors",
            favorited
              ? "border-amber-200 bg-amber-50 text-amber-500 hover:bg-amber-100/80 dark:border-amber-900/70 dark:bg-amber-950/60 dark:text-amber-400"
              : "border-transparent text-zinc-400 hover:border-zinc-200 hover:bg-zinc-50 hover:text-zinc-700 dark:text-zinc-500 dark:hover:border-zinc-800 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          )}
        >
          <Star
            className={cn("h-4 w-4", favorited && "fill-current")}
          />
        </button>
      </div>

      <Link
        href={`/tools/${tool.slug}`}
        className="mt-3 block space-y-3 focus:outline-none"
      >
        <p className="line-clamp-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
          {tool.shortDescription}
        </p>
        <div className="flex items-center justify-end text-xs font-medium text-zinc-500 transition-colors group-hover:text-zinc-950 dark:text-zinc-400 dark:group-hover:text-zinc-100">
          <span>Open tool</span>
          <ArrowRight className="ml-1 h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
        </div>
      </Link>
    </div>
  );
}

export function HomeDashboard() {
  const { favorites, recentTools, isFavorite, toggleFavorite } = useUserPrefs();
  const [selectedCategory, setSelectedCategory] = useState<
    "All" | ToolCategory
  >("All");

  const featuredTools = useMemo(() => {
    const featured = TOOLS.filter((tool) => tool.featured);
    return featured.length > 0 ? featured : [...TOOLS];
  }, []);

  const favoriteToolList = useMemo(
    () =>
      favorites
        .map((slug) => getToolBySlug(slug))
        .filter((tool): tool is ToolDefinition => Boolean(tool)),
    [favorites]
  );

  const recentToolList = useMemo(
    () =>
      recentTools
        .map((slug) => getToolBySlug(slug))
        .filter((tool): tool is ToolDefinition => Boolean(tool)),
    [recentTools]
  );

  const categorySections = useMemo(() => {
    const categories =
      selectedCategory === "All" ? TOOL_CATEGORIES : [selectedCategory];
    return categories.map((category) => ({
      category,
      slug: getCategorySlug(category),
      tools: getToolsByCategory(category),
    }));
  }, [selectedCategory]);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-10 px-4 py-8 sm:px-6 sm:py-10">
      <section className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50/90 px-3 py-1 text-xs font-medium text-emerald-700 dark:border-emerald-900/70 dark:bg-emerald-950/60 dark:text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            0 uploads
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs font-medium text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
            <UserX className="h-3.5 w-3.5 text-zinc-400 dark:text-zinc-500" />
            No sign-up
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs font-medium text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
            <WifiOff className="h-3.5 w-3.5 text-zinc-400 dark:text-zinc-500" />
            Works offline
          </span>
        </div>

        <h1 className="max-w-3xl text-3xl font-semibold tracking-tight text-zinc-950 sm:text-4xl dark:text-zinc-50">
          Private student &amp; everyday tools. Runs 100% in your browser.
        </h1>
      </section>

      <UniversalDropzone />

      <section aria-labelledby="featured-heading" className="space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-zinc-500 dark:text-zinc-400" />
            <h2
              id="featured-heading"
              className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100"
            >
              Quick Actions &amp; Featured Tools
            </h2>
          </div>
          <span className="font-mono text-xs text-zinc-400 dark:text-zinc-500">
            {featuredTools.length} featured
          </span>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {featuredTools.map((tool) => (
            <ToolCard
              key={tool.slug}
              tool={tool}
              favorited={isFavorite(tool.slug)}
              onToggleFavorite={toggleFavorite}
            />
          ))}
        </div>
      </section>

      {favoriteToolList.length > 0 ? (
        <section aria-labelledby="favorites-heading" className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Star className="h-4 w-4 fill-amber-500 text-amber-500 dark:fill-amber-400 dark:text-amber-400" />
              <h2
                id="favorites-heading"
                className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100"
              >
                Pinned Favorites
              </h2>
            </div>
            <span className="font-mono text-xs text-zinc-400 dark:text-zinc-500">
              {favoriteToolList.length} pinned
            </span>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {favoriteToolList.map((tool) => (
              <ToolCard
                key={tool.slug}
                tool={tool}
                favorited={true}
                onToggleFavorite={toggleFavorite}
              />
            ))}
          </div>
        </section>
      ) : null}

      {recentToolList.length > 0 ? (
        <section aria-labelledby="recent-heading" className="space-y-3">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-zinc-500 dark:text-zinc-400" />
            <h2
              id="recent-heading"
              className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100"
            >
              Recent Tools
            </h2>
          </div>

          <div className="flex flex-wrap gap-2">
            {recentToolList.map((tool) => (
              <Link
                key={tool.slug}
                href={`/tools/${tool.slug}`}
                className="inline-flex items-center gap-2 rounded-xl border border-zinc-200/90 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-950 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:bg-zinc-900 dark:hover:text-zinc-50"
              >
                <ToolIcon
                  iconName={tool.iconName}
                  className="h-3.5 w-3.5 text-zinc-400 dark:text-zinc-500"
                />
                <span>{tool.title}</span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <section aria-labelledby="browse-heading" className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2
              id="browse-heading"
              className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-zinc-50"
            >
              Browse by Category
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Every utility loads on demand and executes strictly in your
              browser.
            </p>
          </div>
          <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
            {TOOLS.length} {TOOLS.length === 1 ? "tool" : "tools"} installed
          </span>
        </div>

        <div
          role="tablist"
          aria-label="Filter tools by category"
          className="flex flex-wrap gap-2"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedCategory === "All"}
            onClick={() => setSelectedCategory("All")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors",
              selectedCategory === "All"
                ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:bg-zinc-800"
            )}
          >
            <span>All</span>
            <span
              className={cn(
                "font-mono text-[10px] tabular-nums",
                selectedCategory === "All"
                  ? "text-zinc-300 dark:text-zinc-600"
                  : "text-zinc-400 dark:text-zinc-500"
              )}
            >
              {TOOLS.length}
            </span>
          </button>

          {TOOL_CATEGORIES.map((category) => {
            const count = getToolsByCategory(category).length;
            const active = selectedCategory === category;
            return (
              <button
                key={category}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedCategory(category)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors",
                  active
                    ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                    : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:bg-zinc-800"
                )}
              >
                <span>{category}</span>
                <span
                  className={cn(
                    "font-mono text-[10px] tabular-nums",
                    active
                      ? "text-zinc-300 dark:text-zinc-600"
                      : "text-zinc-400 dark:text-zinc-500"
                  )}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="space-y-8">
          {categorySections.map(({ category, slug, tools }) => {
            if (selectedCategory === "All" && tools.length === 0) {
              return (
                <div
                  key={category}
                  id={`category-${slug}`}
                  className="scroll-mt-20 flex items-center justify-between rounded-xl border border-dashed border-zinc-200/90 px-4 py-3 text-xs text-zinc-400 dark:border-zinc-800/80 dark:text-zinc-500"
                >
                  <span className="font-medium text-zinc-600 dark:text-zinc-400">
                    {category}
                  </span>
                  <span>Tools coming soon</span>
                </div>
              );
            }

            return (
              <div
                key={category}
                id={`category-${slug}`}
                className="scroll-mt-20 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                    {category}
                  </h3>
                  <span className="font-mono text-xs text-zinc-400 dark:text-zinc-500">
                    {tools.length} {tools.length === 1 ? "tool" : "tools"}
                  </span>
                </div>

                {tools.length > 0 ? (
                  <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                    {tools.map((tool) => (
                      <ToolCard
                        key={tool.slug}
                        tool={tool}
                        favorited={isFavorite(tool.slug)}
                        onToggleFavorite={toggleFavorite}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-zinc-200/90 px-4 py-8 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                    No tools registered in{" "}
                    <span className="font-medium">{category}</span> yet.
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
