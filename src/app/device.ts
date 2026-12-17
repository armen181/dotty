import { useEffect, useSyncExternalStore } from "react";

/** URL switches for development: `?sim=1` uses the simulated printer, `?lang=hy` forces a language. */
const params = () => new URLSearchParams(location.search);

export const useSimulatedPrinter = (): boolean => params().get("sim") === "1";

export const forcedLanguage = (): string | null => params().get("lang");

export const isAndroid = (): boolean => /Android/i.test(navigator.userAgent);

export const isApple = (): boolean => {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
};

export const isIOS = (): boolean => /iPad|iPhone|iPod/.test(navigator.userAgent);

export const isIOSNonSafari = (): boolean =>
  isIOS() && /CriOS|FxiOS|EdgiOS|OPiOS/.test(navigator.userAgent);

export function requestAppFullscreen(): void {
  if (!isAndroid() || document.fullscreenElement) return;
  void document.documentElement.requestFullscreen?.({ navigationUI: "hide" }).catch(() => {});
}

/** Re-renders when a media query starts or stops matching. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (changed) => {
      const list = matchMedia(query);
      list.addEventListener("change", changed);
      return () => list.removeEventListener("change", changed);
    },
    () => matchMedia(query).matches,
  );
}

/** Keep the screen awake while `active` (Draw, Printing), re-asking after returning from the background. */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    const acquire = () => {
      if (cancelled || document.visibilityState !== "visible") return;
      navigator.wakeLock
        .request("screen")
        .then((got) => {
          if (cancelled) void got.release();
          else lock = got;
        })
        .catch(() => {});
    };
    acquire();
    const onVisibility = () => {
      if (document.visibilityState === "visible") acquire();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibility);
      void lock?.release();
    };
  }, [active]);
}
