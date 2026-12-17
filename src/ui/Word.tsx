import type { CSSProperties } from "react";

/** Chunky sticker lettering: each letter stands a little crooked and hops now and then. Read as one word by screen readers. */
export function Word({ text, className = "" }: { text: string; className?: string }) {
  const longest = Math.max(...text.split(" ").map((w) => w.length));
  let n = 0;
  return (
    <span className={`word ${className}`.trim()} style={{ "--n": longest } as CSSProperties}>
      <span className="sr-only">{text}</span>
      {text.split(" ").map((word, w) => (
        <span className="word-part" key={w} aria-hidden="true">
          {Array.from(word).map((letter, i) => (
            <i key={i} style={{ "--i": n++ } as CSSProperties}>
              {letter}
            </i>
          ))}
        </span>
      ))}
    </span>
  );
}
