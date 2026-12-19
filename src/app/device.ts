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

/** True when the page covers the whole display, so no status or navigation bar is showing. */
export function fillsScreen(innerW: number, innerH: number, screenW: number, screenH: number, slack = 12): boolean {
  return (
    Math.min(innerW, innerH) >= Math.min(screenW, screenH) - slack &&
    Math.max(innerW, innerH) >= Math.max(screenW, screenH) - slack
  );
}

let fullscreenThisVisit = false;
/** How long the browser's full screen stays on in the installed app before the app's own one takes over. */
const INSTALLED_HANDOVER_MS = 300;

/**
 * Android only, and at most once per visit: every time a page enters full screen the browser shows how to leave it,
 * and a page cannot hide that notice. If the child, a printer list or the photo picker leaves full screen, it stays
 * so until the app is opened again. The installed app (manifest display "fullscreen") is not asked while it really
 * fills the screen. Some phones open it with their bars still showing and only hide them after the app has been in
 * the background, or after the browser's full screen has ended. So there the first tap turns the browser's full
 * screen on and right off again: the app's own full screen takes over, and Back keeps working as Back (while the
 * browser's full screen is on, Android's Back only leaves it).
 */
export function requestAppFullscreen(allowed = true): void {
  if (!allowed || fullscreenThisVisit || !isAndroid() || document.fullscreenElement) return;
  const installed = matchMedia("(display-mode: fullscreen)").matches;
  if (installed && fillsScreen(innerWidth, innerHeight, screen.width, screen.height)) return;
  void document.documentElement
    .requestFullscreen?.({ navigationUI: "hide" })
    .then(() => {
      fullscreenThisVisit = true;
      if (installed) setTimeout(() => void document.exitFullscreen?.().catch(() => {}), INSTALLED_HANDOVER_MS);
    })
    .catch(() => {});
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

/** Keep the screen awake while `active` (the whole app, see App.tsx), re-asking after returning from the background. */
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
