"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Workflow } from "lucide-react";
import { ToolIcon } from "@/components/ToolIcon";
import { useFileHandoff } from "@/context/FileHandoffContext";
import { CATEGORY_VISUALS } from "@/lib/categoryStyles";
import { cn } from "@/lib/utils";
import { getToolBySlug } from "@/registry/tools";
import type { ToolDefinition } from "@/registry/types";

export interface NextToolTarget {
  slug: string;
  label?: string;
}

export interface NextToolChainProps {
  file?: File | null;
  blob?: Blob | null;
  filename?: string;
  mimeType?: string;
  targets: ReadonlyArray<string | NextToolTarget>;
  heading?: string;
  className?: string;
}

interface ResolvedTarget {
  tool: ToolDefinition;
  label: string;
}

export function NextToolChain({
  file,
  blob,
  filename,
  mimeType,
  targets,
  heading = "Send to Next Tool",
  className,
}: NextToolChainProps) {
  const router = useRouter();
  const { setStagedData } = useFileHandoff();

  const resolvedTargets = useMemo<ResolvedTarget[]>(() => {
    return targets.flatMap((entry) => {
      const slug = typeof entry === "string" ? entry : entry.slug;
      const tool = getToolBySlug(slug);
      if (!tool) return [];
      const label =
        typeof entry === "string" ? tool.title : (entry.label ?? tool.title);
      return [{ tool, label }];
    });
  }, [targets]);

  const hasPayload = Boolean(file || blob);
  if (!hasPayload || resolvedTargets.length === 0) {
    return null;
  }

  const handleSendToTool = (slug: string) => {
    const handoffFile =
      file ??
      (blob
        ? new File([blob], filename?.trim() || "document.pdf", {
            type: mimeType ?? (blob.type || "application/octet-stream"),
          })
        : null);

    if (!handoffFile) return;

    setStagedData({
      files: [handoffFile],
      text: null,
    });
    router.push(`/tools/${slug}`);
  };

  return (
    <div
      className={cn(
        "rounded-xl border border-border bg-surface-subtle/60 p-3.5 sm:p-4",
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
          <Workflow className="h-3.5 w-3.5 text-accent" />
          {heading}
        </span>
        <span className="font-mono text-[10px] text-muted-foreground/80">
          Zero download · instant local handoff
        </span>
      </div>

      <div className="mt-2.5 flex flex-wrap gap-2">
        {resolvedTargets.map(({ tool, label }) => {
          const visual = CATEGORY_VISUALS[tool.category];
          return (
            <button
              key={tool.slug}
              type="button"
              onClick={() => handleSendToTool(tool.slug)}
              className="group inline-flex items-center gap-2 rounded-xl border border-border bg-surface py-2 pr-3 pl-2.5 text-left text-xs font-medium text-foreground shadow-2xs transition-all hover:-translate-y-0.5 hover:border-accent/50 hover:shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <span
                className={cn(
                  "flex h-6 w-6 shrink-0 items-center justify-center rounded-md border",
                  visual.iconTileClass
                )}
              >
                <ToolIcon iconName={tool.iconName} className="h-3.5 w-3.5" />
              </span>
              <span>{label}</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-accent" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
