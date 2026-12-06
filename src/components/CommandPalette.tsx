"use client";

import { useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import { ArrowRight, Search, Star } from "lucide-react";
import { ToolIcon } from "@/components/ToolIcon";
import { useUserPrefs } from "@/context/UserPrefsContext";
import { getToolBySlug, TOOLS } from "@/registry/tools";
import { TOOL_CATEGORIES, type ToolDefinition } from "@/registry/types";

export interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  const router = useRouter();
  const { favorites } = useUserPrefs();

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        onOpenChange(!open);
      } else if (event.key === "Escape" && open) {
        event.preventDefault();
        onOpenChange(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onOpenChange]);

  const favoriteTools = useMemo(() => {
    return favorites
      .map((slug) => getToolBySlug(slug))
      .filter((tool): tool is ToolDefinition => Boolean(tool));
  }, [favorites]);

  const toolsByCategory = useMemo(() => {
    return TOOL_CATEGORIES.map((category) => ({
      category,
      tools: TOOLS.filter((tool) => tool.category === category),
    })).filter((group) => group.tools.length > 0);
  }, []);

  if (!open) return null;

  const handleSelect = (slug: string) => {
    onOpenChange(false);
    router.push(`/tools/${slug}`);
  };

  return (
    <div
      role="presentation"
      onClick={() => onOpenChange(false)}
      className="fixed inset-0 z-50 flex items-start justify-center bg-zinc-950/45 px-4 pt-[11vh] backdrop-blur-[2px] dark:bg-black/65"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search CampusKit tools"
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-950"
      >
        <Command loop label="Search CampusKit tools" className="flex flex-col">
          <div className="flex items-center gap-2.5 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
            <Search className="h-4 w-4 shrink-0 text-zinc-400 dark:text-zinc-500" />
            <Command.Input
              autoFocus
              placeholder="Search tools by name, category, or keyword…"
              className="w-full bg-transparent text-sm text-zinc-950 placeholder:text-zinc-400 focus:outline-none dark:text-zinc-50 dark:placeholder:text-zinc-500"
            />
            <kbd className="hidden shrink-0 rounded-md border border-zinc-200 bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-zinc-500 sm:inline-block dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
              ESC
            </kbd>
          </div>

          <Command.List className="max-h-[60vh] overflow-y-auto p-2">
            <Command.Empty className="px-4 py-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
              No tools matched your search.
            </Command.Empty>

            {favoriteTools.length > 0 ? (
              <Command.Group
                heading="Favorites"
                className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-zinc-400 [&_[cmdk-group-heading]]:uppercase dark:[&_[cmdk-group-heading]]:text-zinc-500"
              >
                {favoriteTools.map((tool) => (
                  <Command.Item
                    key={`fav-${tool.slug}`}
                    value={`favorite ${tool.title} ${tool.category} ${tool.slug}`}
                    keywords={[
                      tool.title,
                      tool.shortDescription,
                      tool.category,
                      ...tool.keywords,
                    ]}
                    onSelect={() => handleSelect(tool.slug)}
                    className="group flex cursor-pointer items-center justify-between gap-3 rounded-xl px-2.5 py-2.5 text-sm text-zinc-800 transition-colors aria-selected:bg-zinc-100 aria-selected:text-zinc-950 dark:text-zinc-200 dark:aria-selected:bg-zinc-900 dark:aria-selected:text-zinc-50"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
                        <ToolIcon iconName={tool.iconName} className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-medium">
                          <span className="truncate">{tool.title}</span>
                          <Star className="h-3 w-3 shrink-0 fill-amber-500 text-amber-500 dark:fill-amber-400 dark:text-amber-400" />
                        </div>
                        <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                          {tool.shortDescription}
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-zinc-300 transition-transform group-aria-selected:translate-x-0.5 group-aria-selected:text-zinc-600 dark:text-zinc-700 dark:group-aria-selected:text-zinc-300" />
                  </Command.Item>
                ))}
              </Command.Group>
            ) : null}

            {favoriteTools.length > 0 && toolsByCategory.length > 0 ? (
              <Command.Separator className="my-1.5 h-px bg-zinc-200/80 dark:bg-zinc-800" />
            ) : null}

            {toolsByCategory.map(({ category, tools }) => (
              <Command.Group
                key={category}
                heading={category}
                className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-zinc-400 [&_[cmdk-group-heading]]:uppercase dark:[&_[cmdk-group-heading]]:text-zinc-500"
              >
                {tools.map((tool) => (
                  <Command.Item
                    key={tool.slug}
                    value={`${tool.title} ${tool.category} ${tool.slug}`}
                    keywords={[
                      tool.title,
                      tool.shortDescription,
                      tool.category,
                      ...tool.keywords,
                    ]}
                    onSelect={() => handleSelect(tool.slug)}
                    className="group flex cursor-pointer items-center justify-between gap-3 rounded-xl px-2.5 py-2.5 text-sm text-zinc-800 transition-colors aria-selected:bg-zinc-100 aria-selected:text-zinc-950 dark:text-zinc-200 dark:aria-selected:bg-zinc-900 dark:aria-selected:text-zinc-50"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
                        <ToolIcon iconName={tool.iconName} className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate font-medium">{tool.title}</div>
                        <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                          {tool.shortDescription}
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-zinc-300 transition-transform group-aria-selected:translate-x-0.5 group-aria-selected:text-zinc-600 dark:text-zinc-700 dark:group-aria-selected:text-zinc-300" />
                  </Command.Item>
                ))}
              </Command.Group>
            ))}
          </Command.List>

          <div className="flex items-center justify-between border-t border-zinc-200 bg-zinc-50/80 px-4 py-2 text-[11px] text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/50 dark:text-zinc-400">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <kbd className="rounded border border-zinc-200 bg-white px-1 py-0.5 font-mono text-[10px] dark:border-zinc-700 dark:bg-zinc-900">
                  ↑↓
                </kbd>
                Navigate
              </span>
              <span className="inline-flex items-center gap-1">
                <kbd className="rounded border border-zinc-200 bg-white px-1 py-0.5 font-mono text-[10px] dark:border-zinc-700 dark:bg-zinc-900">
                  ↵
                </kbd>
                Open
              </span>
            </div>
            <span>100% local · Zero uploads</span>
          </div>
        </Command>
      </div>
    </div>
  );
}
