import {
  placeOn,
  renderLabel,
  trimEdges,
  type Bitmap1,
  type Rgba,
} from "../core/printPipeline.ts";
import {
  geometryFor,
  sameLabel,
  type Geometry,
  type Label,
  type Orientation,
} from "./label.ts";

export type PreviewPicture = {
  width: number;
  height: number;
  label: Label;
  orientation: Orientation;
  paint: Rgba;
  lines?: Rgba;
  /** Text boxes, see LabelRender. */
  text?: Rgba;
  clear?: Rgba;
};

export type PreviewFit = {
  width: number;
  height: number;
  x: number;
  y: number;
};

export type PreviewPlan = {
  geom: Geometry;
  fit: PreviewFit;
  /** True when the picture was made for this label (no scaling or centring needed). */
  sameStock: boolean;
};

/** Work out how a picture sits on the current label. Documents for another label are scaled to fit and centred. */
export function previewPlanFor(
  picture: PreviewPicture,
  label: Label,
  dpmm = 8,
  headDots = 384,
): PreviewPlan {
  const same = sameLabel(picture.label, label);
  const orientation: Orientation = same
    ? picture.orientation
    : picture.height >= picture.width
      ? "upright"
      : "sideways";
  const geom = geometryFor(label, orientation, dpmm, headDots);
  if (same && picture.width === geom.pageW && picture.height === geom.pageH) {
    return { geom, fit: { width: geom.dotsW, height: geom.dotsH, x: 0, y: 0 }, sameStock: true };
  }
  const sourceAspect = picture.width / picture.height;
  const targetAspect = geom.dotsW / geom.dotsH;
  let width: number;
  let height: number;
  if (sourceAspect > targetAspect) {
    width = geom.dotsW;
    height = Math.max(1, Math.round(geom.dotsW / sourceAspect));
  } else {
    height = geom.dotsH;
    width = Math.max(1, Math.round(geom.dotsH * sourceAspect));
  }
  return {
    geom,
    fit: {
      width,
      height,
      x: Math.round((geom.dotsW - width) / 2),
      y: Math.round((geom.dotsH - height) / 2),
    },
    sameStock: false,
  };
}

/** Paint + lines + optional photo dots -> the exact preview Bitmap1, margins and round mask included. */
export function composePreview(
  picture: PreviewPicture,
  label: Label,
  dpmm = 8,
  headDots = 384,
  photoBits?: Uint8Array,
): { bitmap: Bitmap1; geom: Geometry; fit: PreviewFit } {
  const { geom, fit } = previewPlanFor(picture, label, dpmm, headDots);
  let page = renderLabel({
    paint: picture.paint,
    lines: picture.lines,
    text: picture.text,
    clear: picture.clear,
    photoBits,
    width: fit.width,
    height: fit.height,
    dpmm,
  });
  if (fit.width !== geom.dotsW || fit.height !== geom.dotsH) {
    page = placeOn(page, geom.dotsW, geom.dotsH);
  }
  page = trimEdges(page, Math.round(1 * dpmm), label.round);
  return { bitmap: page, geom, fit };
}
