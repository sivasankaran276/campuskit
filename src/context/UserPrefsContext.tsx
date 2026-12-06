"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  AI_PROVIDERS,
  DEFAULT_CUSTOM_BASE_URL,
  PROVIDER_META,
  type AiProvider,
} from "@/lib/byokAi";

export type ThemeMode = "light" | "dark";

export const DEFAULT_GEMINI_MODEL = PROVIDER_META.gemini.defaultModel;

const STORAGE_KEY = "campuskit:user-prefs:v1";
const AI_PROVIDER_STORAGE_KEY = "campuskit:ai-provider";
const AI_KEYS_STORAGE_KEY = "campuskit:ai-keys";
const AI_MODELS_STORAGE_KEY = "campuskit:ai-models";
const AI_CUSTOM_BASE_URL_STORAGE_KEY = "campuskit:ai-custom-base-url";

// Legacy Gemini-only keys for seamless automatic migration
const LEGACY_GEMINI_API_KEY_STORAGE_KEY = "campuskit:gemini-api-key";
const LEGACY_GEMINI_MODEL_STORAGE_KEY = "campuskit:gemini-model";

const API_KEY_STORAGE_KEYS = new Set<string>([
  AI_KEYS_STORAGE_KEY,
  LEGACY_GEMINI_API_KEY_STORAGE_KEY,
]);

const MAX_RECENT_TOOLS = 8;

function createEmptyApiKeys(): Record<AiProvider, string> {
  return {
    gemini: "",
    openrouter: "",
    groq: "",
    custom: "",
  };
}

function createDefaultAiModels(): Record<AiProvider, string> {
  return {
    gemini: PROVIDER_META.gemini.defaultModel,
    openrouter: PROVIDER_META.openrouter.defaultModel,
    groq: PROVIDER_META.groq.defaultModel,
    custom: PROVIDER_META.custom.defaultModel,
  };
}

interface StoredUserPrefs {
  favorites: string[];
  recentTools: string[];
  theme: ThemeMode;
  aiProvider: AiProvider;
  apiKeys: Record<AiProvider, string>;
  aiModels: Record<AiProvider, string>;
  customBaseUrl: string;
}

export interface UserPrefsContextValue {
  favorites: string[];
  recentTools: string[];
  theme: ThemeMode;
  aiProvider: AiProvider;
  apiKeys: Record<AiProvider, string>;
  aiModels: Record<AiProvider, string>;
  customBaseUrl: string;
  activeApiKey: string;
  activeModel: string;
  settingsOpen: boolean;
  toggleFavorite: (slug: string) => void;
  isFavorite: (slug: string) => boolean;
  recordRecentTool: (slug: string) => void;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setAiProvider: (provider: AiProvider) => void;
  setProviderApiKey: (provider: AiProvider, key: string) => void;
  clearProviderApiKey: (provider: AiProvider) => void;
  setProviderModel: (provider: AiProvider, model: string) => void;
  setCustomBaseUrl: (url: string) => void;
  openSettings: () => void;
  closeSettings: () => void;
  setSettingsOpen: (open: boolean) => void;
  exportLocalData: (includeApiKeys?: boolean) => Record<string, unknown>;
  clearAllLocalData: () => void;
}

const SERVER_SNAPSHOT: StoredUserPrefs = {
  favorites: [],
  recentTools: [],
  theme: "light",
  aiProvider: "gemini",
  apiKeys: createEmptyApiKeys(),
  aiModels: createDefaultAiModels(),
  customBaseUrl: DEFAULT_CUSTOM_BASE_URL,
};

let clientSnapshot: StoredUserPrefs | null = null;
const listeners = new Set<() => void>();

function isAiProvider(value: unknown): value is AiProvider {
  return (
    typeof value === "string" &&
    (AI_PROVIDERS as readonly string[]).includes(value)
  );
}

function getSystemTheme(): ThemeMode {
  if (typeof window === "undefined") return "light";
  try {
    return window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  } catch {
    return "light";
  }
}

function sanitizeStringList(value: unknown, maxLength?: number): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of value) {
    if (typeof item === "string" && item.length > 0 && !seen.has(item)) {
      seen.add(item);
      result.push(item);
      if (maxLength !== undefined && result.length >= maxLength) {
        break;
      }
    }
  }
  return result;
}

function readAiSettingsFromStorage(): Pick<
  StoredUserPrefs,
  "aiProvider" | "apiKeys" | "aiModels" | "customBaseUrl"
> {
  const defaults = {
    aiProvider: "gemini" as AiProvider,
    apiKeys: createEmptyApiKeys(),
    aiModels: createDefaultAiModels(),
    customBaseUrl: DEFAULT_CUSTOM_BASE_URL,
  };
  if (typeof window === "undefined") return defaults;

  try {
    const rawProvider = window.localStorage.getItem(AI_PROVIDER_STORAGE_KEY);
    if (isAiProvider(rawProvider)) {
      defaults.aiProvider = rawProvider;
    }

    const rawKeys = window.localStorage.getItem(AI_KEYS_STORAGE_KEY);
    if (rawKeys) {
      try {
        const parsed: unknown = JSON.parse(rawKeys);
        if (parsed && typeof parsed === "object") {
          const rec = parsed as Record<string, unknown>;
          for (const provider of AI_PROVIDERS) {
            if (typeof rec[provider] === "string") {
              defaults.apiKeys[provider] = rec[provider].trim();
            }
          }
        }
      } catch {
        // Ignore malformed JSON
      }
    }

    // Automatically migrate legacy single-key Gemini storage if present
    const legacyGeminiKey = window.localStorage
      .getItem(LEGACY_GEMINI_API_KEY_STORAGE_KEY)
      ?.trim();
    if (legacyGeminiKey && !defaults.apiKeys.gemini) {
      defaults.apiKeys.gemini = legacyGeminiKey;
      try {
        window.localStorage.setItem(
          AI_KEYS_STORAGE_KEY,
          JSON.stringify(defaults.apiKeys)
        );
      } catch {
        // Ignore storage write error during migration
      }
    }

    const rawModels = window.localStorage.getItem(AI_MODELS_STORAGE_KEY);
    if (rawModels) {
      try {
        const parsed: unknown = JSON.parse(rawModels);
        if (parsed && typeof parsed === "object") {
          const rec = parsed as Record<string, unknown>;
          for (const provider of AI_PROVIDERS) {
            if (
              typeof rec[provider] === "string" &&
              rec[provider].trim().length > 0
            ) {
              defaults.aiModels[provider] = rec[provider].trim();
            }
          }
        }
      } catch {
        // Ignore malformed JSON
      }
    } else {
      const legacyGeminiModel = window.localStorage
        .getItem(LEGACY_GEMINI_MODEL_STORAGE_KEY)
        ?.trim();
      if (legacyGeminiModel) {
        defaults.aiModels.gemini = legacyGeminiModel;
      }
    }

    const rawBaseUrl = window.localStorage
      .getItem(AI_CUSTOM_BASE_URL_STORAGE_KEY)
      ?.trim();
    if (rawBaseUrl) {
      defaults.customBaseUrl = rawBaseUrl;
    }
  } catch {
    // Ignore storage read errors
  }

  return defaults;
}

function readPrefsFromStorage(): StoredUserPrefs {
  if (typeof window === "undefined") return SERVER_SNAPSHOT;
  const ai = readAiSettingsFromStorage();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        favorites: [],
        recentTools: [],
        theme: getSystemTheme(),
        ...ai,
      };
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") {
      return {
        favorites: [],
        recentTools: [],
        theme: getSystemTheme(),
        ...ai,
      };
    }
    const record = parsed as Record<string, unknown>;
    const theme: ThemeMode =
      record.theme === "dark" || record.theme === "light"
        ? record.theme
        : getSystemTheme();

    return {
      favorites: sanitizeStringList(record.favorites),
      recentTools: sanitizeStringList(record.recentTools, MAX_RECENT_TOOLS),
      theme,
      ...ai,
    };
  } catch {
    return {
      favorites: [],
      recentTools: [],
      theme: getSystemTheme(),
      ...ai,
    };
  }
}

function getClientSnapshot(): StoredUserPrefs {
  if (clientSnapshot === null) {
    clientSnapshot = readPrefsFromStorage();
  }
  return clientSnapshot;
}

function getServerSnapshot(): StoredUserPrefs {
  return SERVER_SNAPSHOT;
}

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function updateStoredPrefs(
  updater: (current: StoredUserPrefs) => StoredUserPrefs
) {
  const current = getClientSnapshot();
  const next = updater(current);
  if (next === current) return;
  clientSnapshot = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          favorites: next.favorites,
          recentTools: next.recentTools,
          theme: next.theme,
        })
      );
    } catch {
      // Ignore storage quota or private-mode errors
    }
  }
  emitChange();
}

function persistAiProvider(provider: AiProvider) {
  const current = getClientSnapshot();
  if (current.aiProvider === provider) return;
  clientSnapshot = { ...current, aiProvider: provider };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(AI_PROVIDER_STORAGE_KEY, provider);
    } catch {
      // Ignore storage errors
    }
  }
  emitChange();
}

function persistProviderApiKey(provider: AiProvider, rawKey: string) {
  const trimmed = rawKey.trim();
  const current = getClientSnapshot();
  if (current.apiKeys[provider] === trimmed) return;
  const nextKeys: Record<AiProvider, string> = {
    ...current.apiKeys,
    [provider]: trimmed,
  };
  clientSnapshot = { ...current, apiKeys: nextKeys };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(AI_KEYS_STORAGE_KEY, JSON.stringify(nextKeys));
      if (provider === "gemini") {
        // Keep legacy key in sync / clean when removed
        if (trimmed) {
          window.localStorage.setItem(
            LEGACY_GEMINI_API_KEY_STORAGE_KEY,
            trimmed
          );
        } else {
          window.localStorage.removeItem(LEGACY_GEMINI_API_KEY_STORAGE_KEY);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }
  emitChange();
}

function persistProviderModel(provider: AiProvider, rawModel: string) {
  const normalized = rawModel.trim() || PROVIDER_META[provider].defaultModel;
  const current = getClientSnapshot();
  if (current.aiModels[provider] === normalized) return;
  const nextModels: Record<AiProvider, string> = {
    ...current.aiModels,
    [provider]: normalized,
  };
  clientSnapshot = { ...current, aiModels: nextModels };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(
        AI_MODELS_STORAGE_KEY,
        JSON.stringify(nextModels)
      );
    } catch {
      // Ignore storage errors
    }
  }
  emitChange();
}

function persistCustomBaseUrl(rawUrl: string) {
  const normalized = rawUrl.trim() || DEFAULT_CUSTOM_BASE_URL;
  const current = getClientSnapshot();
  if (current.customBaseUrl === normalized) return;
  clientSnapshot = { ...current, customBaseUrl: normalized };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(AI_CUSTOM_BASE_URL_STORAGE_KEY, normalized);
    } catch {
      // Ignore storage errors
    }
  }
  emitChange();
}

function collectCampusKitLocalData(
  includeApiKeys: boolean
): Record<string, unknown> {
  if (typeof window === "undefined") return {};
  const exported: Record<string, unknown> = {};
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key || !key.startsWith("campuskit:")) continue;
      if (!includeApiKeys && API_KEY_STORAGE_KEYS.has(key)) continue;
      const raw = window.localStorage.getItem(key);
      if (raw === null) continue;
      try {
        exported[key] = JSON.parse(raw);
      } catch {
        exported[key] = raw;
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return exported;
}

function wipeCampusKitLocalData() {
  if (typeof window !== "undefined") {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (key && key.startsWith("campuskit:")) {
          keysToRemove.push(key);
        }
      }
      for (const key of keysToRemove) {
        window.localStorage.removeItem(key);
      }
    } catch {
      // Ignore storage errors
    }
  }
  clientSnapshot = {
    favorites: [],
    recentTools: [],
    theme: getSystemTheme(),
    aiProvider: "gemini",
    apiKeys: createEmptyApiKeys(),
    aiModels: createDefaultAiModels(),
    customBaseUrl: DEFAULT_CUSTOM_BASE_URL,
  };
  emitChange();
}

const WATCHED_STORAGE_KEYS = new Set<string>([
  STORAGE_KEY,
  AI_PROVIDER_STORAGE_KEY,
  AI_KEYS_STORAGE_KEY,
  AI_MODELS_STORAGE_KEY,
  AI_CUSTOM_BASE_URL_STORAGE_KEY,
  LEGACY_GEMINI_API_KEY_STORAGE_KEY,
  LEGACY_GEMINI_MODEL_STORAGE_KEY,
]);

function subscribe(listener: () => void) {
  listeners.add(listener);

  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || WATCHED_STORAGE_KEYS.has(event.key)) {
      clientSnapshot = readPrefsFromStorage();
      emitChange();
    }
  };

  if (typeof window !== "undefined") {
    window.addEventListener("storage", handleStorage);
  }

  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", handleStorage);
    }
  };
}

const UserPrefsContext = createContext<UserPrefsContextValue | null>(null);

export function UserPrefsProvider({ children }: { children: ReactNode }) {
  const prefs = useSyncExternalStore(
    subscribe,
    getClientSnapshot,
    getServerSnapshot
  );
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", prefs.theme === "dark");
    root.style.colorScheme = prefs.theme;
  }, [prefs.theme]);

  const toggleFavorite = useCallback((slug: string) => {
    if (!slug) return;
    updateStoredPrefs((current) => {
      const exists = current.favorites.includes(slug);
      const favorites = exists
        ? current.favorites.filter((item) => item !== slug)
        : [slug, ...current.favorites];
      return { ...current, favorites };
    });
  }, []);

  const isFavorite = useCallback(
    (slug: string) => prefs.favorites.includes(slug),
    [prefs.favorites]
  );

  const recordRecentTool = useCallback((slug: string) => {
    if (!slug) return;
    updateStoredPrefs((current) => {
      if (current.recentTools[0] === slug) {
        return current;
      }
      const recentTools = [
        slug,
        ...current.recentTools.filter((item) => item !== slug),
      ].slice(0, MAX_RECENT_TOOLS);
      return { ...current, recentTools };
    });
  }, []);

  const setTheme = useCallback((theme: ThemeMode) => {
    updateStoredPrefs((current) => {
      if (current.theme === theme) return current;
      return { ...current, theme };
    });
  }, []);

  const toggleTheme = useCallback(() => {
    updateStoredPrefs((current) => ({
      ...current,
      theme: current.theme === "dark" ? "light" : "dark",
    }));
  }, []);

  const setAiProvider = useCallback((provider: AiProvider) => {
    persistAiProvider(provider);
  }, []);

  const setProviderApiKey = useCallback((provider: AiProvider, key: string) => {
    persistProviderApiKey(provider, key);
  }, []);

  const clearProviderApiKey = useCallback((provider: AiProvider) => {
    persistProviderApiKey(provider, "");
  }, []);

  const setProviderModel = useCallback((provider: AiProvider, model: string) => {
    persistProviderModel(provider, model);
  }, []);

  const setCustomBaseUrl = useCallback((url: string) => {
    persistCustomBaseUrl(url);
  }, []);

  const openSettings = useCallback(() => {
    setSettingsOpen(true);
  }, []);

  const closeSettings = useCallback(() => {
    setSettingsOpen(false);
  }, []);

  const exportLocalData = useCallback((includeApiKeys = false) => {
    return collectCampusKitLocalData(includeApiKeys);
  }, []);

  const clearAllLocalData = useCallback(() => {
    wipeCampusKitLocalData();
  }, []);

  const activeApiKey = prefs.apiKeys[prefs.aiProvider] ?? "";
  const activeModel =
    prefs.aiModels[prefs.aiProvider] || PROVIDER_META[prefs.aiProvider].defaultModel;

  const value = useMemo<UserPrefsContextValue>(
    () => ({
      favorites: prefs.favorites,
      recentTools: prefs.recentTools,
      theme: prefs.theme,
      aiProvider: prefs.aiProvider,
      apiKeys: prefs.apiKeys,
      aiModels: prefs.aiModels,
      customBaseUrl: prefs.customBaseUrl,
      activeApiKey,
      activeModel,
      settingsOpen,
      toggleFavorite,
      isFavorite,
      recordRecentTool,
      setTheme,
      toggleTheme,
      setAiProvider,
      setProviderApiKey,
      clearProviderApiKey,
      setProviderModel,
      setCustomBaseUrl,
      openSettings,
      closeSettings,
      setSettingsOpen,
      exportLocalData,
      clearAllLocalData,
    }),
    [
      prefs.favorites,
      prefs.recentTools,
      prefs.theme,
      prefs.aiProvider,
      prefs.apiKeys,
      prefs.aiModels,
      prefs.customBaseUrl,
      activeApiKey,
      activeModel,
      settingsOpen,
      toggleFavorite,
      isFavorite,
      recordRecentTool,
      setTheme,
      toggleTheme,
      setAiProvider,
      setProviderApiKey,
      clearProviderApiKey,
      setProviderModel,
      setCustomBaseUrl,
      openSettings,
      closeSettings,
      exportLocalData,
      clearAllLocalData,
    ]
  );

  return (
    <UserPrefsContext.Provider value={value}>
      {children}
    </UserPrefsContext.Provider>
  );
}

export function useUserPrefs(): UserPrefsContextValue {
  const context = useContext(UserPrefsContext);
  if (!context) {
    throw new Error("useUserPrefs must be used within a UserPrefsProvider");
  }
  return context;
}
