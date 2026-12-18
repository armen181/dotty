import { ALPHABETS, type Lang } from "../core/phrases.ts";

/**
 * "Aa" in the child's own alphabet ("Աա", "Аа"), as two sticker letters. Drawn by CSS from data attributes,
 * so the drawing screen still has no words to read (SPEC 14): it is a picture of letters.
 */
export function TextIcon({ lang }: { lang: Lang }) {
  const big = Array.from(ALPHABETS[lang])[0];
  return <span className="text-icon" data-big={big} data-small={big.toLowerCase()} aria-hidden="true" />;
}
