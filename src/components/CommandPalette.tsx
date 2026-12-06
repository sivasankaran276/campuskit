"use client";

import { useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import { ArrowRight, Search, Star } from "lucide-react";
import { ToolIcon } from "@/components/ToolIcon";
import { useUserPrefs } from "@/context/UserPrefsContext";
import { CATEGORY_VISUALS, isByokAiTool } from "@/lib/categoryStyles";
import { cn } from "@/lib/utils";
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
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 px-4 pt-[11vh] backdrop-blur-[2px] dark:bg-black/65"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search CampusKit tools"
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-border-strong bg-surface shadow-2xl"
      >
        <Command loop label="Search CampusKit tools" className="flex flex-col">
          <div className="flex items-center gap-2.5 border-b border-border px-4 py-3">
            <Search className="h-4 w-4 shrink-0 text-accent" />
            <Command.Input
              autoFocus
              placeholder="Search tools by name, category, or keyword..."
              className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground/80 focus:outline-none"
            />
            <kbd className="hidden shrink-0 rounded-md border border-border bg-surface-subtle px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground sm:inline-block">
              ESC
            </kbd>
          </div>

          <Command.List className="max-h-[58vh] overflow-y-auto p-2">
            <Command.Empty className="px-4 py-10 text-center text-sm text-muted-foreground">
              No tools matched your search.
            </Command.Empty>

            {favoriteTools.length > 0 ? (
              <Command.Group
                heading="Favorites"
                className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:font-mono [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-muted-foreground/80 [&_[cmdk-group-heading]]:uppercase"
              >
                {favoriteTools.map((tool) => {
                  const visual = CATEGORY_VISUALS[tool.category];
                  const byok = isByokAiTool(tool);
                  return (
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
                      className="group flex cursor-pointer items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-sm text-foreground transition-colors aria-selected:bg-surface-subtle"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div
                          className={cn(
                            "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border",
                            visual.iconTileClass
                          )}
                        >
                          <ToolIcon
                            iconName={tool.iconName}
                            className="h-4 w-4"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 font-medium">
                            <span className="truncate">{tool.title}</span>
                            <Star className="h-3 w-3 shrink-0 fill-accent text-accent" />
                            {byok ? (
                              <span className="shrink-0 rounded border border-accent/25 bg-accent-soft px-1 py-0.25 font-mono text-[9px] font-semibold text-accent uppercase">
                                BYOK
                              </span>
                            ) : null}
                          </div>
                          <p className="truncate text-xs text-muted-foreground">
                            {tool.shortDescription}
                          </p>
                        </div>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/40 transition-all group-aria-selected:translate-x-0.5 group-aria-selected:text-accent" />
                    </Command.Item>
                  );
                })}
              </Command.Group>
            ) : null}

            {favoriteTools.length > 0 && toolsByCategory.length > 0 ? (
              <Command.Separator className="my-1.5 h-px bg-border" />
            ) : null}

            {toolsByCategory.map(({ category, tools }) => {
              const visual = CATEGORY_VISUALS[category];
              return (
                <Command.Group
                  key={category}
                  heading={category}
                  className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:font-mono [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-muted-foreground/80 [&_[cmdk-group-heading]]:uppercase"
                >
                  {tools.map((tool) => {
                    const byok = isByokAiTool(tool);
                    return (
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
                        className="group flex cursor-pointer items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-sm text-foreground transition-colors aria-selected:bg-surface-subtle"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <div
                            className={cn(
                              "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border",
                              visual.iconTileClass
                            )}
                          >
                            <ToolIcon
                              iconName={tool.iconName}
                              className="h-4 w-4"
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 font-medium">
                              <span className="truncate">{tool.title}</span>
                              {byok ? (
                                <span className="shrink-0 rounded border border-accent/25 bg-accent-soft px-1 py-0.25 font-mono text-[9px] font-semibold text-accent uppercase">
                                  BYOK
                                </span>
                              ) : null}
                            </div>
                            <p className="truncate text-xs text-muted-foreground">
                              {tool.shortDescription}
                            </p>
                          </div>
                        </div>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/40 transition-all group-aria-selected:translate-x-0.5 group-aria-selected:text-accent" />
                      </Command.Item>
                    );
                  })}
                </Command.Group>
              );
            })}
          </Command.List>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-surface-subtle/60 px-4 py-2 font-mono text-[11px] text-muted-foreground">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1">
                <kbd className="rounded border border-border bg-surface px-1 py-0.5 text-[10px] text-foreground">
                  ↑↓
                </kbd>
                navigate
              </span>
              <span aria-hidden="true" className="text-border-strong">
                ·
              </span>
              <span className="inline-flex items-center gap-1">
                <kbd className="rounded border border-border bg-surface px-1 py-0.5 text-[10px] text-foreground">
                  ↵
                </kbd>
                open
              </span>
              <span aria-hidden="true" className="text-border-strong">
                ·
              </span>
              <span className="inline-flex items-center gap-1">
                <kbd className="rounded border border-border bg-surface px-1 py-0.5 text-[10px] text-foreground">
                  esc
                </kbd>
                close
              </span>
            </div>
            <span className="text-[10px] tracking-wide uppercase">
              {TOOLS.length} local tools
            </span>
          </div>
        </Command>
      </div>
    </div>
  );
}
