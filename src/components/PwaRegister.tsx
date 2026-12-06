"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt: () => Promise<void>;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
const installListeners = new Set<() => void>();

function emitInstallChange() {
  for (const listener of installListeners) {
    listener();
  }
}

function subscribeInstall(listener: () => void) {
  installListeners.add(listener);
  return () => {
    installListeners.delete(listener);
  };
}

function getCanInstallSnapshot(): boolean {
  return deferredPrompt !== null;
}

function getServerCanInstallSnapshot(): boolean {
  return false;
}

export function usePwaInstall() {
  const canInstall = useSyncExternalStore(
    subscribeInstall,
    getCanInstallSnapshot,
    getServerCanInstallSnapshot
  );

  const promptInstall = useCallback(async () => {
    const promptEvent = deferredPrompt;
    if (!promptEvent) return;
    try {
      await promptEvent.prompt();
      await promptEvent.userChoice;
    } catch {
      // Ignore canceled install prompt errors
    } finally {
      deferredPrompt = null;
      emitInstallChange();
    }
  }, []);

  return { canInstall, promptInstall };
}

export function PwaRegister() {
  useEffect(() => {
    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      deferredPrompt = event as BeforeInstallPromptEvent;
      emitInstallChange();
    };

    const handleAppInstalled = () => {
      deferredPrompt = null;
      emitInstallChange();
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    if (
      process.env.NODE_ENV === "production" &&
      "serviceWorker" in navigator
    ) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Ignore service worker registration errors in unsupported contexts
      });
    }

    return () => {
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt
      );
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  return null;
}
