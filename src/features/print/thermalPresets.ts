export type ThermalModelKey = 'b1' | 'b1-pro';

export interface ThermalModel {
  key: ThermalModelKey;
  name: string;
  dpi: number;
  /** Maximum printable width across the print head, in mm. */
  maxPrintWidthMm: number;
}

export const THERMAL_MODELS: ThermalModel[] = [
  { key: 'b1', name: 'Niimbot B1', dpi: 203, maxPrintWidthMm: 48 },
  { key: 'b1-pro', name: 'Niimbot B1 Pro', dpi: 300, maxPrintWidthMm: 48 },
];

export interface ThermalRollSize {
  key: string;
  /** Label width across the roll (mm). */
  widthMm: number;
  /** Label length in the feed direction (mm). */
  lengthMm: number;
  /** Only listed as supported by the B1 Pro. */
  proOnly?: boolean;
}

export const THERMAL_ROLL_SIZES: ThermalRollSize[] = [
  { key: '50x30', widthMm: 50, lengthMm: 30 },
  { key: '40x30', widthMm: 40, lengthMm: 30 },
  { key: '30x20', widthMm: 30, lengthMm: 20 },
  { key: '50x15', widthMm: 50, lengthMm: 15 },
  { key: '30x15', widthMm: 30, lengthMm: 15 },
  { key: '25x50', widthMm: 25, lengthMm: 50 },
  { key: '40x60', widthMm: 40, lengthMm: 60 },
  { key: '50x50', widthMm: 50, lengthMm: 50 },
  { key: '50x80', widthMm: 50, lengthMm: 80 },
  { key: '50x100', widthMm: 50, lengthMm: 100, proOnly: true },
  { key: '50x150', widthMm: 50, lengthMm: 150, proOnly: true },
];

export const CUSTOM_ROLL_KEY = 'custom';
export const MIN_ROLL_WIDTH_MM = 20;
export const MAX_ROLL_WIDTH_MM = 50;
export const MIN_ROLL_LENGTH_MM = 8;
export const MAX_ROLL_LENGTH_MM = 350;

export function getThermalModel(key: ThermalModelKey): ThermalModel {
  return THERMAL_MODELS.find((m) => m.key === key) ?? THERMAL_MODELS[0];
}

export function mmToPx(mm: number, dpi: number): number {
  return Math.round((mm / 25.4) * dpi);
}

export interface ThermalCanvasSize {
  width: number;
  height: number;
}

/**
 * Pixel size of the image sent to the printer. Width is capped at the model's
 * print width and rounded down to a multiple of 8 (the printer packs 8 pixels per byte).
 */
export function computeThermalCanvasSize(
  widthMm: number,
  lengthMm: number,
  model: ThermalModel,
): ThermalCanvasSize {
  const w = Math.min(widthMm, model.maxPrintWidthMm);
  const width = Math.max(8, Math.floor(mmToPx(w, model.dpi) / 8) * 8);
  const height = Math.max(8, mmToPx(lengthMm, model.dpi));
  return { width, height };
}

export function clampRollSize(widthMm: number, lengthMm: number): { widthMm: number; lengthMm: number } {
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));
  return {
    widthMm: clamp(widthMm, MIN_ROLL_WIDTH_MM, MAX_ROLL_WIDTH_MM),
    lengthMm: clamp(lengthMm, MIN_ROLL_LENGTH_MM, MAX_ROLL_LENGTH_MM),
  };
}

/** Map the model reported by a connected printer back to one of our model keys. */
export function modelKeyFromPrinter(model: string | undefined): ThermalModelKey | null {
  if (!model) return null;
  if (model === 'B1_PRO') return 'b1-pro';
  if (model === 'B1' || model === 'B1_SE') return 'b1';
  return null;
}
