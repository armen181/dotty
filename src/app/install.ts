import { useSyncExternalStore } from "react";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
};

let promptEvent: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

export function listenForInstallPrompt(): void {
  if (typeof window === "undefined") return;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    promptEvent = e as InstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    promptEvent = null;
    emit();
  });
}

export async function promptInstall(): Promise<void> {
  const ev = promptEvent;
  if (!ev) return;
  promptEvent = null;
  emit();
  try {
    await ev.prompt();
    await ev.userChoice;
  } catch {
    // dismissed or unavailable
  }
}

export function useInstallAvailable(): boolean {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    () => promptEvent !== null,
    () => false,
  );
}
