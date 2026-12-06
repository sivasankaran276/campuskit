import type { ComponentType } from "react";

export const TOOL_CATEGORIES = [
  "Student Pipelines",
  "PDF",
  "Images",
  "Academics",
  "Engineering",
  "Career",
  "Utilities",
] as const;

export type ToolCategory = (typeof TOOL_CATEGORIES)[number];

export type ToolIconName =
  | "AlignLeft"
  | "ArrowLeftRight"
  | "Binary"
  | "BookOpen"
  | "Braces"
  | "Briefcase"
  | "Calculator"
  | "CalendarCheck"
  | "CheckSquare"
  | "Clock"
  | "Code2"
  | "Cpu"
  | "FileCheck"
  | "FileCheck2"
  | "FileCode2"
  | "FileDiff"
  | "FileSpreadsheet"
  | "FileStack"
  | "FileText"
  | "FolderArchive"
  | "Frame"
  | "GraduationCap"
  | "Hash"
  | "IdCard"
  | "Image"
  | "ImageDown"
  | "Layers"
  | "LineChart"
  | "Minimize2"
  | "PenTool"
  | "QrCode"
  | "Regex"
  | "Ruler"
  | "ScanLine"
  | "Scissors"
  | "ShieldCheck"
  | "Sigma"
  | "Sparkles"
  | "Table"
  | "Type"
  | "Waves"
  | "Wrench"
  | "Zap";

export interface ToolDefinition {
  slug: string;
  title: string;
  shortDescription: string;
  category: ToolCategory;
  iconName: ToolIconName;
  keywords: string[];
  acceptedMimeTypes: string[];
  featured?: boolean;
  loadComponent: () => Promise<{ default: ComponentType }>;
}
