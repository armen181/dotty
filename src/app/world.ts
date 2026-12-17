import { localDay } from "./daily.ts";

export type DayPart = "day" | "evening" | "night";
export type Season = "winter" | "spring" | "summer" | "autumn";

/** The sky on the home screen follows the family's clock, so the app looks different at breakfast and at bedtime. */
export function dayPart(hour = new Date().getHours()): DayPart {
  if (hour >= 8 && hour < 18) return "day";
  return (hour >= 6 && hour < 8) || (hour >= 18 && hour < 20) ? "evening" : "night";
}

export function season(month = new Date().getMonth()): Season {
  return (["winter", "spring", "summer", "autumn"] as const)[Math.floor(((month + 1) % 12) / 3)];
}

/** One present a day: the same picture all day, another one tomorrow. No streaks, nothing is lost by staying away. */
export function giftOfTheDay<T>(list: readonly T[], now = new Date()): T {
  const day = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000);
  return list[(day * 53) % list.length];
}

export const giftWaiting = (openedOn: string | null, now = new Date()): boolean => openedOn !== localDay(now);

const GIFT_KEY = "dotty.gift";
export function giftOpenedOn(): string | null {
  try {
    return localStorage.getItem(GIFT_KEY);
  } catch {
    return null;
  }
}
export function rememberGift(now = new Date()): void {
  try {
    localStorage.setItem(GIFT_KEY, localDay(now));
  } catch {
    // Without storage the present simply comes back.
  }
}
