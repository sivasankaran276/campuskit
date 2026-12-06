"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Settings,
  ShieldCheck,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { useUserPrefs } from "@/context/UserPrefsContext";
import {
  AI_PROVIDERS,
  DEFAULT_CUSTOM_BASE_URL,
  PROVIDER_META,
  testProviderKey,
  type AiProvider,
} from "@/lib/byokAi";
import {
  APP_VERSION,
  AUTHOR_NAME,
  GITHUB_URL,
  LINKEDIN_URL,
} from "@/lib/siteConfig";
import { cn } from "@/lib/utils";

interface TestFeedback {
  status: "idle" | "testing" | "success" | "error";
  message: string;
}

function SettingsModalContent({ onClose }: { onClose: () => void }) {
  const {
    aiProvider,
    apiKeys,
    aiModels,
    customBaseUrl,
    favorites,
    recentTools,
    setAiProvider,
    setProviderApiKey,
    clearProviderApiKey,
    setProviderModel,
    setCustomBaseUrl,
    exportLocalData,
    clearAllLocalData,
  } = useUserPrefs();

  const [selectedProvider, setSelectedProvider] =
    useState<AiProvider>(aiProvider);
  const [keyDrafts, setKeyDrafts] = useState<Record<AiProvider, string>>(() => ({
    ...apiKeys,
  }));
  const [modelDrafts, setModelDrafts] = useState<Record<AiProvider, string>>(
    () => ({ ...aiModels })
  );
  const [baseUrlDraft, setBaseUrlDraft] = useState(customBaseUrl);
  const [showKey, setShowKey] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [testState, setTestState] = useState<TestFeedback>({
    status: "idle",
    message: "",
  });
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearedNotice, setClearedNotice] = useState(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const meta = PROVIDER_META[selectedProvider];
  const currentKeyDraft = keyDrafts[selectedProvider] ?? "";
  const currentModelDraft = modelDrafts[selectedProvider] ?? meta.defaultModel;
  const hasSavedKeyForTab = (apiKeys[selectedProvider] ?? "").length > 0;
  const isActiveProvider = aiProvider === selectedProvider;

  const handleSelectTab = (provider: AiProvider) => {
    setSelectedProvider(provider);
    setShowKey(false);
    setSavedNotice(false);
    setTestState({ status: "idle", message: "" });
  };

  const handleSave = (event: React.FormEvent) => {
    event.preventDefault();
    setAiProvider(selectedProvider);
    setProviderApiKey(selectedProvider, currentKeyDraft);
    setProviderModel(
      selectedProvider,
      currentModelDraft.trim() || meta.defaultModel
    );
    if (selectedProvider === "custom") {
      setCustomBaseUrl(baseUrlDraft.trim() || DEFAULT_CUSTOM_BASE_URL);
    }
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2200);
  };

  const handleClearKey = () => {
    clearProviderApiKey(selectedProvider);
    setKeyDrafts((prev) => ({ ...prev, [selectedProvider]: "" }));
    setTestState({ status: "idle", message: "" });
    setSavedNotice(false);
  };

  const handleTestKey = async () => {
    setTestState({ status: "testing", message: "Sending 1-token ping…" });
    try {
      const result = await testProviderKey({
        provider: selectedProvider,
        apiKey: currentKeyDraft,
        model: currentModelDraft.trim() || meta.defaultModel,
        customBaseUrl:
          selectedProvider === "custom" ? baseUrlDraft : undefined,
      });

      const fallbackNote = result.fellBackFrom
        ? ` (${result.fellBackFrom} was busy — fell back to ${result.modelUsed})`
        : "";
      setTestState({
        status: "success",
        message: `Connected to ${result.modelUsed} in ${result.latencyMs} ms.${fallbackNote}`,
      });
    } catch (err) {
      setTestState({
        status: "error",
        message:
          err instanceof Error
            ? err.message
            : "Connection test failed. Check your key and model.",
      });
    }
  };

  const handleExport = () => {
    // Strictly exclude all API keys from local data exports
    const payload = {
      exportedAt: new Date().toISOString(),
      app: "CampusKit",
      data: exportLocalData(false),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const dateStamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `campuskit-local-data-${dateStamp}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleClearAll = () => {
    if (!confirmClearAll) {
      setConfirmClearAll(true);
      return;
    }
    clearAllLocalData();
    setSelectedProvider("gemini");
    setKeyDrafts({ gemini: "", openrouter: "", groq: "", custom: "" });
    setModelDrafts({
      gemini: PROVIDER_META.gemini.defaultModel,
      openrouter: PROVIDER_META.openrouter.defaultModel,
      groq: PROVIDER_META.groq.defaultModel,
      custom: PROVIDER_META.custom.defaultModel,
    });
    setBaseUrlDraft(DEFAULT_CUSTOM_BASE_URL);
    setTestState({ status: "idle", message: "" });
    setConfirmClearAll(false);
    setClearedNotice(true);
    window.setTimeout(() => setClearedNotice(false), 2500);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        role="presentation"
        onClick={onClose}
        className="fixed inset-0 bg-zinc-950/50 backdrop-blur-[2px] dark:bg-black/70"
      />

      <div className="relative z-10 flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-950">
        <div className="flex items-center justify-between gap-3 border-b border-zinc-200/80 px-5 py-4 dark:border-zinc-800/80">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
              <Settings className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="settings-modal-title"
                className="text-sm font-semibold text-zinc-950 dark:text-zinc-50"
              >
                Settings &amp; BYOK AI Providers
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Multi-provider browser-direct AI keys &amp; local data controls
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-6 overflow-y-auto p-5">
          <form onSubmit={handleSave} className="space-y-4">
            <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-3.5 text-xs leading-relaxed text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
              <div className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <div>
                  API keys are stored{" "}
                  <strong className="font-semibold">
                    only in this browser&apos;s localStorage
                  </strong>
                  , never touch CampusKit servers, and are sent directly from
                  your browser to your chosen provider only when you run
                  optional AI tools. Core CampusKit tools remain 100% offline.
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                  <KeyRound className="h-3.5 w-3.5 text-zinc-500" />
                  AI Provider
                </span>
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Active:{" "}
                  <strong className="font-semibold text-zinc-800 dark:text-zinc-200">
                    {PROVIDER_META[aiProvider].shortLabel}
                  </strong>
                </span>
              </div>

              <div
                role="tablist"
                aria-label="AI Providers"
                className="flex flex-wrap gap-1.5"
              >
                {AI_PROVIDERS.map((providerId) => {
                  const providerInfo = PROVIDER_META[providerId];
                  const selected = selectedProvider === providerId;
                  const configured = (apiKeys[providerId] ?? "").length > 0;
                  return (
                    <button
                      key={providerId}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => handleSelectTab(providerId)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors",
                        selected
                          ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                          : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:bg-zinc-800"
                      )}
                    >
                      <span>{providerInfo.label}</span>
                      {configured ? (
                        <span
                          aria-label="Key saved"
                          className={cn(
                            "h-1.5 w-1.5 rounded-full",
                            selected
                              ? "bg-emerald-400 dark:bg-emerald-600"
                              : "bg-emerald-500"
                          )}
                        />
                      ) : null}
                    </button>
                  );
                })}
              </div>

              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {meta.description}
              </p>
            </div>

            {selectedProvider === "custom" ? (
              <div className="space-y-1.5">
                <label
                  htmlFor="campuskit-custom-base-url"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  OpenAI-Compatible Base URL
                </label>
                <input
                  id="campuskit-custom-base-url"
                  type="url"
                  value={baseUrlDraft}
                  onChange={(event) => setBaseUrlDraft(event.target.value)}
                  placeholder={DEFAULT_CUSTOM_BASE_URL}
                  autoComplete="off"
                  spellCheck={false}
                  className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50/70 px-3 font-mono text-xs text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-900 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50 dark:placeholder:text-zinc-500 dark:focus:border-zinc-400 dark:focus:bg-zinc-950"
                />
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Examples: <code className="font-mono">https://api.openai.com/v1</code>,{" "}
                  <code className="font-mono">https://api.mistral.ai/v1</code>, or{" "}
                  <code className="font-mono">http://localhost:11434/v1</code>
                </p>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="campuskit-provider-api-key"
                  className="flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  <span>{meta.shortLabel} API Key</span>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium",
                      hasSavedKeyForTab
                        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                        : "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"
                    )}
                  >
                    {hasSavedKeyForTab ? "Saved" : "Not saved"}
                  </span>
                </label>

                {meta.keyHelpUrl ? (
                  <a
                    href={meta.keyHelpUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                  >
                    {meta.keyHelpLabel ?? "Get free API key"}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                ) : null}
              </div>

              <div className="relative flex items-center">
                <input
                  id="campuskit-provider-api-key"
                  type={showKey ? "text" : "password"}
                  value={currentKeyDraft}
                  onChange={(event) => {
                    const value = event.target.value;
                    setKeyDrafts((prev) => ({
                      ...prev,
                      [selectedProvider]: value,
                    }));
                    setTestState({ status: "idle", message: "" });
                  }}
                  placeholder={meta.keyPlaceholder}
                  autoComplete="off"
                  spellCheck={false}
                  className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50/70 pr-10 pl-3 font-mono text-xs text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-900 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50 dark:placeholder:text-zinc-500 dark:focus:border-zinc-400 dark:focus:bg-zinc-950"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((prev) => !prev)}
                  aria-label={showKey ? "Hide API key" : "Show API key"}
                  className="absolute right-2 inline-flex h-7 w-7 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                >
                  {showKey ? (
                    <EyeOff className="h-3.5 w-3.5" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="campuskit-provider-model"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                {meta.shortLabel} Model ID
              </label>
              <input
                id="campuskit-provider-model"
                type="text"
                value={currentModelDraft}
                onChange={(event) => {
                  const value = event.target.value;
                  setModelDrafts((prev) => ({
                    ...prev,
                    [selectedProvider]: value,
                  }));
                  setTestState({ status: "idle", message: "" });
                }}
                placeholder={meta.defaultModel}
                autoComplete="off"
                spellCheck={false}
                className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50/70 px-3 font-mono text-xs text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-900 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50 dark:placeholder:text-zinc-500 dark:focus:border-zinc-400 dark:focus:bg-zinc-950"
              />
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {meta.presets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setModelDrafts((prev) => ({
                        ...prev,
                        [selectedProvider]: preset.id,
                      }));
                      setTestState({ status: "idle", message: "" });
                    }}
                    className={cn(
                      "rounded-lg border px-2 py-0.5 font-mono text-[11px] transition-colors",
                      currentModelDraft.trim() === preset.id
                        ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                        : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 hover:text-zinc-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:border-zinc-700 dark:hover:text-zinc-200"
                    )}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {testState.status !== "idle" ? (
              <div
                className={cn(
                  "flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs leading-relaxed",
                  testState.status === "testing" &&
                    "border-zinc-200 bg-zinc-50 text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300",
                  testState.status === "success" &&
                    "border-emerald-200 bg-emerald-50/70 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/35 dark:text-emerald-200",
                  testState.status === "error" &&
                    "border-red-200 bg-red-50/70 text-red-800 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-200"
                )}
              >
                {testState.status === "testing" ? (
                  <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin" />
                ) : testState.status === "success" ? (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" />
                )}
                <span>{testState.message}</span>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
                >
                  {savedNotice ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      Saved
                    </>
                  ) : isActiveProvider ? (
                    `Save ${meta.shortLabel} Settings`
                  ) : (
                    `Save & Use ${meta.shortLabel}`
                  )}
                </button>

                <button
                  type="button"
                  disabled={testState.status === "testing"}
                  onClick={handleTestKey}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-800 transition-colors hover:border-zinc-300 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-700 dark:hover:bg-zinc-800"
                >
                  {testState.status === "testing" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Zap className="h-3.5 w-3.5" />
                  )}
                  Test Key
                </button>
              </div>

              {hasSavedKeyForTab || currentKeyDraft.length > 0 ? (
                <button
                  type="button"
                  onClick={handleClearKey}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-700 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-red-900/70 dark:hover:bg-red-950/40 dark:hover:text-red-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear Key
                </button>
              ) : null}
            </div>
          </form>

          <div className="border-t border-zinc-200/80 pt-5 dark:border-zinc-800/80">
            <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              Export / Clear Local Data
            </h3>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              Back up or wipe your saved favorites ({favorites.length}), recent
              tools ({recentTools.length}), attendance subjects, CGPA rows,
              cover-page defaults, and preferences. API keys are always excluded
              from JSON exports for safety.
            </p>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExport}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 transition-colors hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-700 dark:hover:bg-zinc-800"
              >
                <Download className="h-3.5 w-3.5" />
                Export Local Data (.json)
              </button>

              {!confirmClearAll ? (
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50/70 px-3.5 py-2 text-xs font-medium text-red-700 transition-colors hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300 dark:hover:bg-red-950/60"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear All Local Data
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleClearAll}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700"
                  >
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Confirm Wipe
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(false)}
                    className="rounded-xl border border-zinc-200 px-3 py-2 text-xs font-medium text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-900"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>

            {clearedNotice ? (
              <p className="mt-2.5 flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                <Check className="h-3.5 w-3.5" />
                All local CampusKit browser data has been cleared.
              </p>
            ) : null}
          </div>

          <div className="border-t border-zinc-200/80 pt-5 dark:border-zinc-800/80">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200/80 bg-zinc-50/70 px-3.5 py-3 dark:border-zinc-800 dark:bg-zinc-900/50">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <h3 className="text-xs font-semibold text-zinc-950 dark:text-zinc-50">
                    About CampusKit
                  </h3>
                  <span className="rounded-md bg-zinc-200/80 px-1.5 py-0.5 font-mono text-[10px] font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                    {APP_VERSION}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  100% client-side · Zero tracking · Built by {AUTHOR_NAME}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <a
                  href={LINKEDIN_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:text-zinc-950 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:text-zinc-100"
                >
                  LinkedIn
                  <ExternalLink className="h-3 w-3 text-zinc-400" />
                </a>
                <a
                  href={GITHUB_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:text-zinc-950 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:text-zinc-100"
                >
                  GitHub
                  <ExternalLink className="h-3 w-3 text-zinc-400" />
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function SettingsModal() {
  const { settingsOpen, closeSettings } = useUserPrefs();
  if (!settingsOpen) return null;
  return <SettingsModalContent onClose={closeSettings} />;
}
