const WAVE = "M13 38c6-19 13-19 19-6s13 13 19-6";
const THICK = [5, 11, 20];

/** The line as it will be drawn: in the colour of the crayon, thin, medium or thick. */
export function LineIcon({ size, color }: { size: 0 | 1 | 2; color: string }) {
  return (
    // The key restarts the little stretch each time the thickness changes.
    <svg key={size} className="line-icon" viewBox="0 0 64 64" aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={WAVE} stroke="#2B2440" strokeWidth={THICK[size] + 6} />
      <path d={WAVE} stroke={color} strokeWidth={THICK[size]} />
    </svg>
  );
}
