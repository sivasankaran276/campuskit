import type { ComponentType } from "react";

export const TOOL_CATEGORIES = [
  "Student Pipelines",
  "PDF",
  "Images",
  "Academics",
  "Electronics",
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
  | "CircuitBoard"
  | "Clock"
  | "Code2"
  | "Cpu"
  | "FileCheck"
  | "FileCheck2"
  | "FileCode2"
  | "FileDiff"
  | "FileImage"
  | "FileSpreadsheet"
  | "FileStack"
  | "FileText"
  | "FolderArchive"
  | "Frame"
  | "GraduationCap"
  | "Grid3x3"
  | "Hash"
  | "IdCard"
  | "Image"
  | "ImageDown"
  | "Images"
  | "Layers"
  | "LineChart"
  | "Minimize2"
  | "PenTool"
  | "QrCode"
  | "Radio"
  | "Regex"
  | "Ruler"
  | "ScanLine"
  | "Scissors"
  | "ShieldCheck"
  | "Sigma"
  | "SlidersHorizontal"
  | "Sparkles"
  | "Stamp"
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
