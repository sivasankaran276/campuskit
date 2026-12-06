"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useMemo, useState, type ReactNode } from "react";
import {
  Clock,
  Download,
  Home,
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
import { CATEGORY_VISUALS } from "@/lib/categoryStyles";
import { AUTHOR_NAME, GITHUB_URL, LINKEDIN_URL } from "@/lib/siteConfig";
import { cn } from "@/lib/utils";
import {
  getCategorySlug,
  getToolBySlug,
  getToolsByCategory,
} from "@/registry/tools";
import { TOOL_CATEGORIES, type ToolDefinition } from "@/registry/types";

function BrandMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-foreground text-background shadow-2xs",
        className
      )}
    >
      <svg
        viewBox="0 0 18 18"
        fill="none"
        aria-hidden="true"
        className="h-3.5 w-3.5"
      >
        <rect x="2" y="2" width="5.5" height="5.5" rx="1.2" fill="currentColor" />
        <rect
          x="10.5"
          y="2"
          width="5.5"
          height="5.5"
          rx="1.2"
          stroke="currentColor"
          strokeWidth="1.6"
        />
        <rect
          x="2"
          y="10.5"
          width="5.5"
          height="5.5"
          rx="1.2"
          stroke="currentColor"
          strokeWidth="1.6"
        />
        <circle cx="13.25" cy="13.25" r="2.6" fill="currentColor" />
      </svg>
    </span>
  );
}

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
        .filter((tool): tool is ToolDefinition => Boolean(tool))
        .slice(0, 4),
    [recentTools]
  );

  const categoryItems = useMemo(
    () =>
      TOOL_CATEGORIES.map((category) => ({
        category,
        slug: getCategorySlug(category),
        count: getToolsByCategory(category).length,
        dotClass: CATEGORY_VISUALS[category].dotClass,
      })).filter((item) => item.count > 0),
    []
  );

  const isHomeActive = pathname === "/";

  return (
    <nav
      aria-label="Primary navigation"
      className="flex-1 space-y-5 overflow-y-auto px-2.5 py-3.5"
    >
      <div className="space-y-0.5">
        <Link
          href="/"
          onClick={() => {
            onNavigate?.();
            if (typeof window !== "undefined" && window.location.pathname === "/") {
              if (window.location.hash) {
                window.history.replaceState(null, "", "/");
              }
              window.dispatchEvent(new Event("campuskit:home-reset"));
            }
          }}
          title={collapsed ? "Home" : undefined}
          className={cn(
            "flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition-colors",
            collapsed && "justify-center px-2",
            isHomeActive
              ? "bg-surface text-foreground shadow-2xs ring-1 ring-border"
              : "text-muted-foreground hover:bg-surface-subtle hover:text-foreground"
          )}
        >
          <Home
            className={cn(
              "h-4 w-4 shrink-0",
              isHomeActive ? "text-accent" : "text-muted-foreground"
            )}
          />
          {!collapsed ? <span className="truncate">Home</span> : null}
        </Link>
      </div>

      {favoriteTools.length > 0 ? (
        <div className="space-y-1">
          {!collapsed ? (
            <div className="flex items-center justify-between px-2.5 pb-0.5 font-mono text-[10px] font-medium tracking-wider text-muted-foreground/80 uppercase">
              <span className="flex items-center gap-1.5">
                <Star className="h-3 w-3 text-accent" />
                Favorites
              </span>
              <span className="tabular-nums">{favoriteTools.length}</span>
            </div>
          ) : (
            <div className="mx-auto h-px w-6 bg-border" />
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
                    "flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] transition-colors",
                    collapsed && "justify-center px-2",
                    active
                      ? "bg-surface font-medium text-foreground shadow-2xs ring-1 ring-border"
                      : "text-muted-foreground hover:bg-surface-subtle hover:text-foreground"
                  )}
                >
                  <ToolIcon
                    iconName={tool.iconName}
                    className={cn(
                      "h-3.5 w-3.5 shrink-0",
                      active ? "text-accent" : "text-muted-foreground"
                    )}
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
            <div className="flex items-center gap-1.5 px-2.5 pb-0.5 font-mono text-[10px] font-medium tracking-wider text-muted-foreground/80 uppercase">
              <Clock className="h-3 w-3" />
              <span>Recent</span>
            </div>
          ) : (
            <div className="mx-auto h-px w-6 bg-border" />
          )}
          <div className="space-y-0.5">
            {recentToolList.map((tool) => {
              const active = pathname === `/tools/${tool.slug}`;
              return (
                <Link
                  key={tool.slug}
                  href={`/tools/${tool.slug}`}
                  onClick={onNavigate}
                  title={collapsed ? tool.title : undefined}
                  className={cn(
                    "flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] transition-colors",
                    collapsed && "justify-center px-2",
                    active
                      ? "bg-surface font-medium text-foreground shadow-2xs ring-1 ring-border"
                      : "text-muted-foreground hover:bg-surface-subtle hover:text-foreground"
                  )}
                >
                  <ToolIcon
                    iconName={tool.iconName}
                    className={cn(
                      "h-3.5 w-3.5 shrink-0",
                      active ? "text-accent" : "text-muted-foreground/80"
                    )}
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
          <div className="px-2.5 pb-0.5 font-mono text-[10px] font-medium tracking-wider text-muted-foreground/80 uppercase">
            Categories
          </div>
        ) : (
          <div className="mx-auto h-px w-6 bg-border" />
        )}
        <div className="space-y-0.5">
          {categoryItems.map(({ category, slug, count, dotClass }) => (
            <Link
              key={category}
              href={`/#category-${slug}`}
              onClick={() => {
                onNavigate?.();
                if (typeof window !== "undefined" && window.location.pathname === "/") {
                  const nextHash = `#category-${slug}`;
                  if (window.location.hash !== nextHash) {
                    window.history.replaceState(null, "", nextHash);
                  }
                  window.dispatchEvent(new Event("campuskit:category-select"));
                }
              }}
              title={collapsed ? `${category} (${count})` : undefined}
              className={cn(
                "group flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[13px] text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground",
                collapsed && "justify-center px-2"
              )}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-2 w-2 shrink-0 rounded-full transition-transform group-hover:scale-110",
                    dotClass
                  )}
                />
                {!collapsed ? (
                  <span className="truncate">{category}</span>
                ) : null}
              </span>
              {!collapsed ? (
                <span className="font-mono text-[11px] tabular-nums text-muted-foreground/80">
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

function SidebarFooter({
  collapsed,
  onNavigate,
  onOpenRequestTool,
}: {
  collapsed: boolean;
  onNavigate?: () => void;
  onOpenRequestTool: () => void;
}) {
  return (
    <div className="shrink-0 space-y-1.5 border-t border-border p-2.5">
      <button
        type="button"
        onClick={() => {
          onNavigate?.();
          onOpenRequestTool();
        }}
        title={collapsed ? "Request a Tool" : undefined}
        className={cn(
          "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground",
          collapsed && "justify-center px-2"
        )}
      >
        <MessageSquarePlus className="h-3.5 w-3.5 shrink-0" />
        {!collapsed ? <span className="truncate">Request a Tool</span> : null}
      </button>

      <div
        className={cn(
          "border-t border-border/80 pt-2",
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
            className="truncate text-[11px] text-muted-foreground transition-colors hover:text-foreground"
          >
            Built by{" "}
            <span className="font-medium text-foreground/85">{AUTHOR_NAME}</span>
          </a>
        ) : null}

        <div
          className={cn(
            "flex shrink-0 items-center",
            collapsed ? "flex-col gap-1" : "gap-0.5"
          )}
        >
          <a
            href={LINKEDIN_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${AUTHOR_NAME} on LinkedIn`}
            title={`Built by ${AUTHOR_NAME} · LinkedIn`}
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground"
          >
            <LinkedInIcon className="h-3.5 w-3.5" />
          </a>
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${AUTHOR_NAME} on GitHub`}
            title={`${AUTHOR_NAME} · GitHub Profile`}
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground"
          >
            <GitHubIcon className="h-3.5 w-3.5" />
          </a>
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
    <div className="flex min-h-screen w-full flex-col bg-background text-foreground">
      <header className="sticky top-0 z-30 flex h-14 w-full shrink-0 items-center border-b border-border bg-background/80 px-3 backdrop-blur-md sm:px-5">
        <div className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-3">
          {/* Left: Mobile drawer button + Brand Mark + Desktop sidebar toggle */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>

            <Link
              href="/"
              className="flex items-center gap-2.5 rounded-lg py-1 pr-1 text-sm font-semibold tracking-tight text-foreground transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <BrandMark />
              <span className="hidden sm:inline">CampusKit</span>
            </Link>

            <button
              type="button"
              onClick={() => setDesktopCollapsed((prev) => !prev)}
              aria-label={desktopCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={desktopCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="ml-1 hidden h-7 w-7 items-center justify-center rounded-md text-muted-foreground/75 transition-colors hover:bg-surface-subtle hover:text-foreground lg:inline-flex"
            >
              {desktopCollapsed ? (
                <PanelLeftOpen className="h-3.5 w-3.5" />
              ) : (
                <PanelLeftClose className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          {/* Center: Compact Search trigger pill */}
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              aria-label="Search tools (Ctrl K)"
              className="group flex h-9 w-full max-w-sm items-center justify-between gap-2 rounded-full border border-border bg-surface px-3.5 text-[13px] text-muted-foreground shadow-2xs transition-all hover:border-border-strong hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <span className="flex min-w-0 items-center gap-2">
                <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground/80 transition-colors group-hover:text-accent" />
                <span className="truncate">Search tools...</span>
              </span>
              <kbd className="hidden shrink-0 rounded-md border border-border bg-surface-subtle px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground sm:inline-block">
                Ctrl K
              </kbd>
            </button>
          </div>

          {/* Right: Subtle utility icon buttons */}
          <div className="flex shrink-0 items-center justify-end gap-1.5">
            {canInstall ? (
              <button
                type="button"
                onClick={promptInstall}
                title="Install CampusKit for offline use"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-accent/30 bg-accent-soft px-2.5 text-xs font-medium text-accent transition-colors hover:border-accent/50 hover:bg-accent/15"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Install App</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
              }
              title={
                theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
              }
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={openSettings}
              aria-label="Open settings"
              title="Settings & BYOK AI Providers"
              className="relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <Settings className="h-4 w-4" />
              {activeApiKey ? (
                <span
                  aria-hidden="true"
                  className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-accent ring-2 ring-background"
                />
              ) : null}
            </button>
          </div>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Desktop Sidebar */}
        <aside
          aria-label="Sidebar"
          className={cn(
            "hidden shrink-0 border-r border-border bg-background/60 transition-[width] duration-200 lg:sticky lg:top-14 lg:flex lg:h-[calc(100vh-3.5rem)] lg:flex-col",
            desktopCollapsed ? "w-14" : "w-60"
          )}
        >
          <Suspense
            fallback={
              <SidebarNavContent collapsed={desktopCollapsed} pathname={null} />
            }
          >
            <SidebarNavWithPath collapsed={desktopCollapsed} />
          </Suspense>

          <SidebarFooter
            collapsed={desktopCollapsed}
            onOpenRequestTool={() => setRequestToolOpen(true)}
          />
        </aside>

        {/* Mobile Drawer */}
        {mobileMenuOpen ? (
          <div className="fixed inset-0 z-40 flex lg:hidden">
            <div
              role="presentation"
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
            />
            <aside
              aria-label="Mobile navigation"
              className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-border bg-background shadow-2xl"
            >
              <div className="flex h-14 shrink-0 items-center justify-between border-b border-border px-4">
                <Link
                  href="/"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-2.5 text-sm font-semibold tracking-tight text-foreground"
                >
                  <BrandMark />
                  <span>CampusKit</span>
                </Link>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <Suspense
                fallback={
                  <SidebarNavContent
                    collapsed={false}
                    onNavigate={() => setMobileMenuOpen(false)}
                    pathname={null}
                  />
                }
              >
                <SidebarNavWithPath
                  collapsed={false}
                  onNavigate={() => setMobileMenuOpen(false)}
                />
              </Suspense>

              <SidebarFooter
                collapsed={false}
                onNavigate={() => setMobileMenuOpen(false)}
                onOpenRequestTool={() => setRequestToolOpen(true)}
              />
            </aside>
          </div>
        ) : null}

        {/* Main Workspace Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          <main className="flex-1">{children}</main>

          <footer className="border-t border-border/80 px-4 pt-3.5 pb-20 sm:px-6 md:pb-3.5 lg:hidden">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <div className="flex items-center gap-2">
                <a
                  href={LINKEDIN_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="transition-colors hover:text-foreground"
                >
                  Built by{" "}
                  <span className="font-medium text-foreground/85">
                    {AUTHOR_NAME}
                  </span>
                </a>
                <span aria-hidden="true" className="text-border-strong">
                  ·
                </span>
                <div className="flex items-center gap-1">
                  <a
                    href={LINKEDIN_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${AUTHOR_NAME} on LinkedIn`}
                    title="LinkedIn Profile"
                    className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground"
                  >
                    <LinkedInIcon className="h-3.5 w-3.5" />
                  </a>
                  <a
                    href={GITHUB_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${AUTHOR_NAME} on GitHub`}
                    title="GitHub Profile"
                    className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground"
                  >
                    <GitHubIcon className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
              <span className="font-mono text-[11px] text-muted-foreground/80">
                100% LOCAL · ZERO UPLOADS
              </span>
            </div>
          </footer>
        </div>
      </div>

      {!mobileMenuOpen && !commandOpen ? (
        <button
          type="button"
          onClick={() => setCommandOpen(true)}
          aria-label="Search tools"
          className="fixed right-5 bottom-5 z-40 inline-flex h-11 items-center gap-2 rounded-full border border-border-strong bg-foreground px-4 text-xs font-semibold text-background shadow-lg shadow-black/20 transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background md:hidden"
        >
          <Search className="h-4 w-4 text-accent" />
          <span>Search</span>
        </button>
      ) : null}

      <CommandPalette open={commandOpen} onOpenChange={setCommandOpen} />
      <SettingsModal />
      <RequestToolModal
        open={requestToolOpen}
        onClose={() => setRequestToolOpen(false)}
      />
    </div>
  );
}
