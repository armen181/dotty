type BigPaperIconProps = {
  direction?: "out" | "in";
  className?: string;
};

/** Two arrows pointing to opposite corners (big paper) or to the centre (leave big paper). */
export function BigPaperIcon({ direction = "out", className = "" }: BigPaperIconProps) {
  const d =
    direction === "out"
      ? "M25 25 L11 11 M11 11 H21 M11 11 V21 M23 23 L37 37 M37 37 H27 M37 37 V27"
      : "M10 10 L22 22 M22 22 H13 M22 22 V13 M38 38 L26 26 M26 26 H35 M26 26 V35";
  return (
    <svg
      viewBox="0 0 48 48"
      className={`big-paper-icon ${className}`.trim()}
      aria-hidden="true"
      fill="none"
      stroke="var(--ink)"
      strokeWidth="6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={d} />
    </svg>
  );
}
