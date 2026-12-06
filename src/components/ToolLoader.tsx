"use client";

import dynamic from "next/dynamic";
import { Suspense, useEffect, type ComponentType } from "react";
import { ToolShell } from "@/components/ToolShell";
import { useUserPrefs } from "@/context/UserPrefsContext";
import { getToolBySlug, TOOLS } from "@/registry/tools";

function ToolLoadingSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading tool workspace"
      className="space-y-4 animate-pulse"
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="h-20 rounded-xl bg-zinc-100 dark:bg-zinc-800/70" />
        <div className="h-20 rounded-xl bg-zinc-100 dark:bg-zinc-800/70" />
        <div className="h-20 rounded-xl bg-zinc-100 dark:bg-zinc-800/70" />
        <div className="h-20 rounded-xl bg-zinc-100 dark:bg-zinc-800/70" />
      </div>
      <div className="h-9 w-56 rounded-lg bg-zinc-100 dark:bg-zinc-800/70" />
      <div className="h-64 rounded-xl bg-zinc-100 dark:bg-zinc-800/70" />
    </div>
  );
}

const DYNAMIC_TOOL_COMPONENTS: Record<string, ComponentType> =
  Object.fromEntries(
    TOOLS.map((tool) => [
      tool.slug,
      dynamic(tool.loadComponent, {
        ssr: false,
        loading: () => <ToolLoadingSkeleton />,
      }),
    ])
  );

export interface ToolLoaderProps {
  slug: string;
}

export function ToolLoader({ slug }: ToolLoaderProps) {
  const { recordRecentTool } = useUserPrefs();
  const tool = getToolBySlug(slug);
  const ToolComponent = tool ? DYNAMIC_TOOL_COMPONENTS[tool.slug] : undefined;

  useEffect(() => {
    if (tool) {
      recordRecentTool(tool.slug);
    }
  }, [tool, recordRecentTool]);

  if (!tool || !ToolComponent) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-16 text-center">
        <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
          Tool not found
        </h1>
        <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
          The requested utility is not registered in CampusKit.
        </p>
      </div>
    );
  }

  return (
    <ToolShell tool={tool}>
      <Suspense fallback={<ToolLoadingSkeleton />}>
        <ToolComponent />
      </Suspense>
    </ToolShell>
  );
}
