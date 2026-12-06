import type { ToolCategory, ToolDefinition } from "@/registry/types";

export interface CategoryVisual {
  dotClass: string;
  iconTileClass: string;
  labelShort?: string;
}

export const CATEGORY_VISUALS: Record<ToolCategory, CategoryVisual> = {
  "Student Pipelines": {
    dotClass: "bg-orange-600 dark:bg-orange-400",
    iconTileClass:
      "border-orange-500/15 bg-orange-500/10 text-orange-700 dark:border-orange-400/20 dark:bg-orange-400/12 dark:text-orange-300",
  },
  PDF: {
    dotClass: "bg-blue-600 dark:bg-blue-400",
    iconTileClass:
      "border-blue-500/15 bg-blue-500/10 text-blue-700 dark:border-blue-400/20 dark:bg-blue-400/12 dark:text-blue-300",
  },
  Images: {
    dotClass: "bg-rose-500 dark:bg-rose-400",
    iconTileClass:
      "border-rose-500/15 bg-rose-500/10 text-rose-700 dark:border-rose-400/20 dark:bg-rose-400/12 dark:text-rose-300",
  },
  Academics: {
    dotClass: "bg-violet-600 dark:bg-violet-400",
    iconTileClass:
      "border-violet-500/15 bg-violet-500/10 text-violet-700 dark:border-violet-400/20 dark:bg-violet-400/12 dark:text-violet-300",
  },
  Electronics: {
    dotClass: "bg-amber-500 dark:bg-amber-400",
    iconTileClass:
      "border-amber-500/15 bg-amber-500/10 text-amber-700 dark:border-amber-400/20 dark:bg-amber-400/12 dark:text-amber-300",
  },
  Career: {
    dotClass: "bg-teal-600 dark:bg-teal-400",
    iconTileClass:
      "border-teal-500/15 bg-teal-500/10 text-teal-700 dark:border-teal-400/20 dark:bg-teal-400/12 dark:text-teal-300",
  },
  Utilities: {
    dotClass: "bg-slate-500 dark:bg-slate-400",
    iconTileClass:
      "border-slate-500/15 bg-slate-500/10 text-slate-700 dark:border-slate-400/20 dark:bg-slate-400/12 dark:text-slate-300",
  },
};

export function isByokAiTool(tool: ToolDefinition): boolean {
  return (
    tool.keywords.some((kw) => kw.toLowerCase() === "byok") ||
    tool.title.toLowerCase().includes("byok")
  );
}
