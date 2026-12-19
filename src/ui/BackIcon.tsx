/** A plain arrow to the left: go back one step. (The hooked arrow means Undo on the drawing screen.) */
export function BackIcon() {
  return (
    <svg
      viewBox="0 0 48 48"
      className="back-icon"
      aria-hidden="true"
      fill="none"
      stroke="var(--ink)"
      strokeWidth="6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M39 24 H11 M22 12 L10 24 L22 36" />
    </svg>
  );
}
