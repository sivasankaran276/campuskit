"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useMemo, useState, type ReactNode } from "react";
import {
  Clock,
  Download,
  Home,
  Layers,
  Menu,
  MessageSquarePlus,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  Star,
  Sun,
  X,
} from "lucide-react";
import { CommandPalette } from "@/components/CommandPalette";
import { usePwaInstall } from "@/components/PwaRegister";
import { RequestToolModal } from "@/components/RequestToolModal";
import { SettingsModal } from "@/components/SettingsModal";
import { ToolIcon } from "@/components/ToolIcon";
import { useUserPrefs } from "@/context/UserPrefsContext";
import { AUTHOR_NAME, GITHUB_URL, LINKEDIN_URL } from "@/lib/siteConfig";
import { cn } from "@/lib/utils";
import {
  getCategorySlug,
  getToolBySlug,
  getToolsByCategory,
} from "@/registry/tools";
import {
  TOOL_CATEGORIES,
  type ToolCategory,
  type ToolDefinition,
  type ToolIconName,
} from "@/registry/types";

const CATEGORY_ICONS: Record<ToolCategory, ToolIconName> = {
  "Student Pipelines": "Sparkles",
  PDF: "FileText",
  Images: "Image",
  Academics: "GraduationCap",
  Engineering: "Cpu",
  Career: "Briefcase",
  Utilities: "Wrench",
};

function LinkedInIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
    </svg>
  );
}

function GitHubIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 2A10 10 0 0 0 2 12c0 4.42 2.87 8.17 6.84 9.5.5.08.66-.23.66-.5v-1.69c-2.77.6-3.36-1.34-3.36-1.34-.46-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.87 1.52 2.34 1.07 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.55-1.11-4.55-4.92 0-1.11.38-2 1.03-2.71-.1-.25-.45-1.29.1-2.64 0 0 .84-.27 2.75 1.02.79-.22 1.65-.33 2.5-.33.85 0 1.71.11 2.5.33 1.91-1.29 2.75-1.02 2.75-1.02.55 1.35.2 2.39.1 2.64.65.71 1.03 1.6 1.03 2.71 0 3.82-2.34 4.66-4.57 4.91.36.31.69.92.69 1.85V21c0 .27.16.59.67.5C19.14 20.16 22 16.42 22 12A10 10 0 0 0 12 2z" />
    </svg>
  );
}

interface SidebarNavProps {
  collapsed: boolean;
  onNavigate?: () => void;
}

function SidebarNavContent({
  collapsed,
  onNavigate,
  pathname,
}: SidebarNavProps & { pathname: string | null }) {
  const { favorites, recentTools } = useUserPrefs();

  const favoriteTools = useMemo(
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

  const categoryItems = useMemo(
    () =>
      TOOL_CATEGORIES.map((category) => ({
        category,
        slug: getCategorySlug(category),
        count: getToolsByCategory(category).length,
        iconName: CATEGORY_ICONS[category],
      })),
    []
  );

  const isHomeActive = pathname === "/";

  return (
    <nav aria-label="Primary navigation" className="flex-1 space-y-5 overflow-y-auto px-2.5 py-3">
      <div className="space-y-0.5">
        <Link
          href="/"
          onClick={onNavigate}
          title={collapsed ? "Home" : undefined}
          className={cn(
            "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors",
            collapsed && "justify-center px-2",
            isHomeActive
              ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
              : "text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-900 dark:hover:text-zinc-50"
          )}
        >
          <Home className="h-4 w-4 shrink-0" />
          {!collapsed ? <span className="truncate">Home</span> : null}
        </Link>
      </div>

      {favoriteTools.length > 0 ? (
        <div className="space-y-1">
          {!collapsed ? (
            <div className="flex items-center gap-1.5 px-2.5 text-[11px] font-semibold tracking-wider text-zinc-400 uppercase dark:text-zinc-500">
              <Star className="h-3 w-3 text-amber-500 dark:text-amber-400" />
              <span>Favorites</span>
            </div>
          ) : (
            <div className="mx-auto h-px w-6 bg-zinc-200 dark:bg-zinc-800" />
          )}
          <div className="space-y-0.5">
            {favoriteTools.map((tool) => {
              const active = pathname === `/tools/${tool.slug}`;
              return (
                <Link
                  key={tool.slug}
                  href={`/tools/${tool.slug}`}
                  onClick={onNavigate}
                  title={collapsed ? tool.title : undefined}
                  className={cn(
                    "flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm transition-colors",
                    collapsed && "justify-center px-2",
                    active
                      ? "bg-zinc-100 font-medium text-zinc-950 dark:bg-zinc-800/90 dark:text-zinc-50"
                      : "text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100"
                  )}
                >
                  <ToolIcon
                    iconName={tool.iconName}
                    className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
                  />
                  {!collapsed ? (
                    <span className="truncate">{tool.title}</span>
                  ) : null}
                </Link>
              );
            })}
          </div>
        </div>
      ) : null}

      {recentToolList.length > 0 ? (
        <div className="space-y-1">
          {!collapsed ? (
            <div className="flex items-center gap-1.5 px-2.5 text-[11px] font-semibold tracking-wider text-zinc-400 uppercase dark:text-zinc-500">
              <Clock className="h-3 w-3" />
              <span>Recent</span>
            </div>
          ) : (
            <div className="mx-auto h-px w-6 bg-zinc-200 dark:bg-zinc-800" />
          )}
          <div className="space-y-0.5">
            {recentToolList.slice(0, 5).map((tool) => {
              const active = pathname === `/tools/${tool.slug}`;
              return (
                <Link
                  key={tool.slug}
                  href={`/tools/${tool.slug}`}
                  onClick={onNavigate}
                  title={collapsed ? tool.title : undefined}
                  className={cn(
                    "flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm transition-colors",
                    collapsed && "justify-center px-2",
                    active
                      ? "bg-zinc-100 font-medium text-zinc-950 dark:bg-zinc-800/90 dark:text-zinc-50"
                      : "text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100"
                  )}
                >
                  <ToolIcon
                    iconName={tool.iconName}
                    className="h-4 w-4 shrink-0 text-zinc-400 dark:text-zinc-500"
                  />
                  {!collapsed ? (
                    <span className="truncate">{tool.title}</span>
                  ) : null}
                </Link>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="space-y-1">
        {!collapsed ? (
          <div className="px-2.5 text-[11px] font-semibold tracking-wider text-zinc-400 uppercase dark:text-zinc-500">
            Categories
          </div>
        ) : (
          <div className="mx-auto h-px w-6 bg-zinc-200 dark:bg-zinc-800" />
        )}
        <div className="space-y-0.5">
          {categoryItems.map(({ category, slug, count, iconName }) => (
            <Link
              key={category}
              href={`/#category-${slug}`}
              onClick={onNavigate}
              title={collapsed ? `${category} (${count})` : undefined}
              className={cn(
                "flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-sm text-zinc-600 transition-colors hover:bg-zinc-100/80 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100",
                collapsed && "justify-center px-2"
              )}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <ToolIcon
                  iconName={iconName}
                  className="h-4 w-4 shrink-0 text-zinc-400 dark:text-zinc-500"
                />
                {!collapsed ? (
                  <span className="truncate">{category}</span>
                ) : null}
              </span>
              {!collapsed ? (
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums",
                    count > 0
                      ? "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                      : "text-zinc-400 dark:text-zinc-600"
                  )}
                >
                  {count}
                </span>
              ) : null}
            </Link>
          ))}
        </div>
      </div>
    </nav>
  );
}

function SidebarNavWithPath({ collapsed, onNavigate }: SidebarNavProps) {
  const pathname = usePathname();
  return (
    <SidebarNavContent
      collapsed={collapsed}
      onNavigate={onNavigate}
      pathname={pathname}
    />
  );
}

function SidebarChrome({
  collapsed,
  onToggleCollapse,
  onCloseMobile,
  onNavigate,
  onOpenRequestTool,
  canInstall,
  onInstallApp,
}: {
  collapsed: boolean;
  onToggleCollapse?: () => void;
  onCloseMobile?: () => void;
  onNavigate?: () => void;
  onOpenRequestTool: () => void;
  canInstall: boolean;
  onInstallApp: () => void;
}) {
  return (
    <div className="flex h-full flex-col bg-white dark:bg-zinc-950">
      <div
        className={cn(
          "flex h-14 shrink-0 items-center border-b border-zinc-200/80 px-3 dark:border-zinc-800/80",
          collapsed ? "justify-center" : "justify-between gap-2"
        )}
      >
        {!collapsed ? (
          <Link
            href="/"
            onClick={onNavigate}
            className="flex min-w-0 items-center gap-2.5"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-950 text-white shadow-2xs dark:bg-zinc-100 dark:text-zinc-950">
              <Layers className="h-4 w-4" />
            </div>
            <div className="min-w-0 leading-tight">
              <div className="truncate text-sm font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                CampusKit
              </div>
              <div className="flex items-center gap-1 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                Local · Zero Uploads
              </div>
            </div>
          </Link>
        ) : null}

        {onToggleCollapse ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        ) : null}

        {onCloseMobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      <Suspense
        fallback={
          <SidebarNavContent
            collapsed={collapsed}
            onNavigate={onNavigate}
            pathname={null}
          />
        }
      >
        <SidebarNavWithPath collapsed={collapsed} onNavigate={onNavigate} />
      </Suspense>

      <div className="shrink-0 space-y-1 border-t border-zinc-200/80 p-2.5 dark:border-zinc-800/80">
        {canInstall ? (
          <button
            type="button"
            onClick={() => {
              onNavigate?.();
              onInstallApp();
            }}
            title={collapsed ? "Install App" : undefined}
            className={cn(
              "flex w-full items-center gap-2.5 rounded-lg bg-emerald-50 px-2.5 py-2 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-950/80",
              collapsed && "justify-center px-2"
            )}
          >
            <Download className="h-4 w-4 shrink-0" />
            {!collapsed ? <span className="truncate">Install App</span> : null}
          </button>
        ) : null}

        <button
          type="button"
          onClick={() => {
            onNavigate?.();
            onOpenRequestTool();
          }}
          title={collapsed ? "Request a Tool" : undefined}
          className={cn(
            "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100",
            collapsed && "justify-center px-2"
          )}
        >
          <MessageSquarePlus className="h-4 w-4 shrink-0" />
          {!collapsed ? <span className="truncate">Request a Tool</span> : null}
        </button>

        <div
          className={cn(
            "mt-1 border-t border-zinc-200/70 pt-2 dark:border-zinc-800/70",
            collapsed
              ? "flex flex-col items-center gap-1"
              : "flex items-center justify-between gap-2 px-2.5 py-0.5"
          )}
        >
          {!collapsed ? (
            <a
              href={LINKEDIN_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="truncate text-[11px] text-zinc-500 transition-colors hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            >
              Built by{" "}
              <span className="font-medium text-zinc-700 dark:text-zinc-300">
                {AUTHOR_NAME}
              </span>
            </a>
          ) : null}

          <div
            className={cn(
              "flex shrink-0 items-center",
              collapsed ? "flex-col gap-1" : "gap-1"
            )}
          >
            <a
              href={LINKEDIN_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${AUTHOR_NAME} on LinkedIn`}
              title={`Built by ${AUTHOR_NAME} · LinkedIn`}
              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-800 dark:text-zinc-500 dark:hover:bg-zinc-900 dark:hover:text-zinc-200"
            >
              <LinkedInIcon className="h-3.5 w-3.5" />
            </a>
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${AUTHOR_NAME} on GitHub`}
              title={`${AUTHOR_NAME} · GitHub Profile`}
              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-800 dark:text-zinc-500 dark:hover:bg-zinc-900 dark:hover:text-zinc-200"
            >
              <GitHubIcon className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { theme, toggleTheme, activeApiKey, openSettings } = useUserPrefs();
  const { canInstall, promptInstall } = usePwaInstall();
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [requestToolOpen, setRequestToolOpen] = useState(false);

  return (
    <div className="flex min-h-screen w-full bg-zinc-50/70 text-zinc-950 dark:bg-zinc-950 dark:text-zinc-50">
      <aside
        aria-label="Sidebar"
        className={cn(
          "hidden shrink-0 border-r border-zinc-200/80 transition-[width] duration-200 lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col dark:border-zinc-800/80",
          desktopCollapsed ? "w-[68px]" : "w-64"
        )}
      >
        <SidebarChrome
          collapsed={desktopCollapsed}
          onToggleCollapse={() => setDesktopCollapsed((prev) => !prev)}
          onOpenRequestTool={() => setRequestToolOpen(true)}
          canInstall={canInstall}
          onInstallApp={promptInstall}
        />
      </aside>

      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            role="presentation"
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-zinc-950/45 backdrop-blur-[1px] dark:bg-black/65"
          />
          <aside
            aria-label="Mobile navigation"
            className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-zinc-200 bg-white shadow-xl dark:border-zinc-800 dark:bg-zinc-950"
          >
            <SidebarChrome
              collapsed={false}
              onCloseMobile={() => setMobileMenuOpen(false)}
              onNavigate={() => setMobileMenuOpen(false)}
              onOpenRequestTool={() => setRequestToolOpen(true)}
              canInstall={canInstall}
              onInstallApp={promptInstall}
            />
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-zinc-200/80 bg-white/85 px-4 backdrop-blur-md sm:px-6 dark:border-zinc-800/80 dark:bg-zinc-950/85">
          <div className="flex items-center gap-2.5 lg:hidden">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <Menu className="h-4 w-4" />
            </button>
            <Link
              href="/"
              className="flex items-center gap-2 text-sm font-semibold tracking-tight text-zinc-950 dark:text-zinc-50"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-md bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950">
                <Layers className="h-3.5 w-3.5" />
              </span>
              <span className="hidden sm:inline">CampusKit</span>
            </Link>
          </div>

          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            aria-label="Search tools (Ctrl K)"
            className="flex h-9 w-full max-w-md items-center justify-between gap-2 rounded-xl border border-zinc-200/90 bg-zinc-50/90 px-3 text-sm text-zinc-500 transition-colors hover:border-zinc-300 hover:bg-white hover:text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-400 dark:hover:border-zinc-700 dark:hover:bg-zinc-900 dark:hover:text-zinc-200"
          >
            <span className="flex items-center gap-2 truncate">
              <Search className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Search tools…</span>
            </span>
            <kbd className="hidden shrink-0 rounded-md border border-zinc-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-medium text-zinc-500 sm:inline-block dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-400">
              Ctrl K
            </kbd>
          </button>

          <div className="flex shrink-0 items-center gap-2">
            {canInstall ? (
              <button
                type="button"
                onClick={promptInstall}
                title="Install CampusKit for offline use"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 dark:border-emerald-900/70 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-950"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Install App</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={openSettings}
              aria-label="Open settings"
              title="Settings &amp; BYOK AI Providers"
              className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zinc-200/90 bg-white text-zinc-600 transition-colors hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:border-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <Settings className="h-4 w-4" />
              {activeApiKey ? (
                <span
                  aria-hidden="true"
                  className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-zinc-900"
                />
              ) : null}
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
              }
              title={
                theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
              }
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zinc-200/90 bg-white text-zinc-600 transition-colors hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:border-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
          </div>
        </header>

        <main className="flex-1">{children}</main>

        <footer className="border-t border-zinc-200/70 px-4 py-3.5 sm:px-6 dark:border-zinc-800/70">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <div className="flex items-center gap-2">
              <a
                href={LINKEDIN_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="transition-colors hover:text-zinc-950 dark:hover:text-zinc-100"
              >
                Built by{" "}
                <span className="font-medium text-zinc-700 dark:text-zinc-300">
                  {AUTHOR_NAME}
                </span>
              </a>
              <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                ·
              </span>
              <div className="flex items-center gap-1">
                <a
                  href={LINKEDIN_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${AUTHOR_NAME} on LinkedIn`}
                  title="LinkedIn Profile"
                  className="inline-flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-800 dark:text-zinc-500 dark:hover:bg-zinc-900 dark:hover:text-zinc-200"
                >
                  <LinkedInIcon className="h-3.5 w-3.5" />
                </a>
                <a
                  href={GITHUB_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${AUTHOR_NAME} on GitHub`}
                  title="GitHub Profile"
                  className="inline-flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-800 dark:text-zinc-500 dark:hover:bg-zinc-900 dark:hover:text-zinc-200"
                >
                  <GitHubIcon className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>

            <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
              100% client-side · Zero uploads
            </span>
          </div>
        </footer>
      </div>

      <CommandPalette open={commandOpen} onOpenChange={setCommandOpen} />
      <SettingsModal />
      <RequestToolModal
        open={requestToolOpen}
        onClose={() => setRequestToolOpen(false)}
      />
    </div>
  );
}
