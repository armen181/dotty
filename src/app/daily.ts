/** Stickers printed on one calendar day. */
export type Daily = { date: string; count: number };

/** The day on the family's own clock. toISOString() would use UTC and change the day at the wrong hour. */
export function localDay(now = new Date()): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

export function countToday(saved: Daily | null, now = new Date()): number {
  return saved?.date === localDay(now) && Number.isFinite(saved.count) ? saved.count : 0;
}
