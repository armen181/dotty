export type LabelId = "50x30" | "40x30" | "50x50" | "40x60" | "50x80" | "50round" | "custom";

export type Label = {
  id: LabelId;
  widthMm: number;
  heightMm: number;
  round: boolean;
};

export const DEFAULT_LABEL: Label = { id: "50x30", widthMm: 50, heightMm: 30, round: false };

export const LABELS: readonly Label[] = [
  { id: "50x30", widthMm: 50, heightMm: 30, round: false },
  { id: "40x30", widthMm: 40, heightMm: 30, round: false },
  { id: "50x50", widthMm: 50, heightMm: 50, round: false },
  { id: "40x60", widthMm: 40, heightMm: 60, round: false },
  { id: "50x80", widthMm: 50, heightMm: 80, round: false },
  { id: "50round", widthMm: 50, heightMm: 50, round: true },
];

export type Orientation = "upright" | "sideways";

export type Geometry = {
  /** Page pixels at 24 px/mm in the orientation the child draws in. */
  pageW: number;
  pageH: number;
  /** Preview dots in the same orientation. */
  dotsW: number;
  dotsH: number;
  /** Print-orientation dots (across the head, along the roll). */
  dotsAcross: number;
  dotsAlong: number;
  /** Whole label displayed in mm, oriented like the picture. */
  displayW: number;
  displayH: number;
  /** Printable share of the displayed label, in percent for CSS --pw/--ph. */
  pw: number;
  ph: number;
  /** Whether the preview page must be turned 90° clockwise for the printer. */
  rotated: boolean;
};

export function geometryFor(label: Label, orientation: Orientation, dpmm = 8, headDots = 384): Geometry {
  const printable = Math.min(label.widthMm, 48);
  const wideLabel = label.widthMm > label.heightMm;
  let pageMmW: number;
  let pageMmH: number;
  let displayW: number;
  let displayH: number;
  let pw: number;
  let ph: number;
  let rotated: boolean;

  if (orientation === "upright") {
    if (wideLabel) {
      pageMmW = label.heightMm;
      pageMmH = printable;
      displayW = label.heightMm;
      displayH = label.widthMm;
      pw = 100;
      ph = (printable / label.widthMm) * 100;
      rotated = true;
    } else {
      pageMmW = printable;
      pageMmH = label.heightMm;
      displayW = label.widthMm;
      displayH = label.heightMm;
      pw = (printable / label.widthMm) * 100;
      ph = 100;
      rotated = false;
    }
  } else if (wideLabel) {
    pageMmW = printable;
    pageMmH = label.heightMm;
    displayW = label.widthMm;
    displayH = label.heightMm;
    pw = (printable / label.widthMm) * 100;
    ph = 100;
    rotated = false;
  } else if (label.widthMm === label.heightMm) {
    // Square labels use the same printable orientation on both sides.
    pageMmW = printable;
    pageMmH = label.heightMm;
    displayW = label.widthMm;
    displayH = label.heightMm;
    pw = (printable / label.widthMm) * 100;
    ph = 100;
    rotated = false;
  } else {
    // Tall label on a sideways device: the page is wide, printer turns it.
    pageMmW = label.heightMm;
    pageMmH = printable;
    displayW = label.heightMm;
    displayH = label.widthMm;
    pw = 100;
    ph = (printable / label.widthMm) * 100;
    rotated = true;
  }

  const dotsAcross = Math.min(headDots, Math.floor((printable * dpmm) / 8) * 8);
  const dotsAlong = Math.floor(label.heightMm * dpmm);
  return {
    pageW: Math.round(pageMmW * 24),
    pageH: Math.round(pageMmH * 24),
    dotsW: rotated ? dotsAlong : dotsAcross,
    dotsH: rotated ? dotsAcross : dotsAlong,
    dotsAcross,
    dotsAlong,
    displayW,
    displayH,
    pw,
    ph,
    rotated,
  };
}

export function sameLabel(a: Label, b: Label): boolean {
  return (
    a.id === b.id &&
    a.widthMm === b.widthMm &&
    a.heightMm === b.heightMm &&
    a.round === b.round
  );
}

export function normaliseLabel(raw: unknown): Label | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<Label>;
  if (typeof r.widthMm !== "number" || typeof r.heightMm !== "number") return null;
  if (r.widthMm < 20 || r.widthMm > 50 || r.heightMm < 10 || r.heightMm > 120) return null;
  const round = r.round === true;
  const standard = LABELS.find(
    (l) => l.widthMm === r.widthMm && l.heightMm === r.heightMm && l.round === round,
  );
  if (standard) return { ...standard };
  return { id: "custom", widthMm: r.widthMm, heightMm: r.heightMm, round: false };
}

const STORAGE_KEY = "dotty.label";

export function loadSavedLabel(): Label {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const label = normaliseLabel(JSON.parse(raw));
      if (label) return label;
    }
  } catch {
    // ignore broken storage
  }
  return { ...DEFAULT_LABEL };
}

export function saveLabel(label: Label): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(label));
  } catch {
    // storage can be unavailable in private mode
  }
}

const ROLL_KEY = "dotty.rollLabels";

function readRollLabels(): Record<string, Label> {
  try {
    const raw = localStorage.getItem(ROLL_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, Label> = {};
    for (const [code, value] of Object.entries(parsed)) {
      const label = normaliseLabel(value);
      if (label) out[code] = label;
    }
    return out;
  } catch {
    return {};
  }
}

export function rememberedLabelForRoll(barcode?: string): Label | null {
  if (!barcode) return null;
  return readRollLabels()[barcode] ?? null;
}

export function rememberLabelForRoll(barcode: string | undefined, label: Label): void {
  if (!barcode) return;
  try {
    const map = readRollLabels();
    map[barcode] = label;
    localStorage.setItem(ROLL_KEY, JSON.stringify(map));
  } catch {
    // ignore storage failures
  }
}

export function labelFromPaperMm(paperMm?: { width: number; height: number }): Label | null {
  if (!paperMm) return null;
  return normaliseLabel({ widthMm: paperMm.width, heightMm: paperMm.height, round: false });
}

export function printerNeedsLabelQuestion(
  paperMm: { width: number; height: number } | undefined,
  barcode: string | undefined,
): boolean {
  return !labelFromPaperMm(paperMm) && !rememberedLabelForRoll(barcode);
}

export function resolveLabelForPrinter(
  paperMm: { width: number; height: number } | undefined,
  barcode: string | undefined,
  general: Label,
): Label {
  return labelFromPaperMm(paperMm) ?? rememberedLabelForRoll(barcode) ?? general;
}
