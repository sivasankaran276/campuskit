import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ToolLoader } from "@/components/ToolLoader";
import { getToolBySlug, TOOLS } from "@/registry/tools";

interface ToolPageProps {
  params: Promise<{ slug: string }>;
}

export function generateStaticParams() {
  return TOOLS.map((tool) => ({ slug: tool.slug }));
}

export async function generateMetadata({
  params,
}: ToolPageProps): Promise<Metadata> {
  const { slug } = await params;
  const tool = getToolBySlug(slug);
  if (!tool) {
    return {
      title: "Tool Not Found",
    };
  }
  return {
    title: tool.title,
    description: tool.shortDescription,
  };
}

export default async function ToolPage({ params }: ToolPageProps) {
  const { slug } = await params;
  const tool = getToolBySlug(slug);

  if (!tool) {
    notFound();
  }

  return <ToolLoader slug={tool.slug} />;
}
