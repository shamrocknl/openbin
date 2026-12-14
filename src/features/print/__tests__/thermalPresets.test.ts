import { describe, expect, it } from 'vitest';
import { wrapText } from '../renderThermalLabel';
import {
  clampRollSize,
  computeThermalCanvasSize,
  getThermalModel,
  mmToPx,
  modelKeyFromPrinter,
  THERMAL_ROLL_SIZES,
} from '../thermalPresets';

describe('thermal presets', () => {
  it('uses 203 dpi for B1 and 300 dpi for B1 Pro', () => {
    expect(getThermalModel('b1').dpi).toBe(203);
    expect(getThermalModel('b1-pro').dpi).toBe(300);
  });

  it('converts mm to pixels', () => {
    expect(mmToPx(25.4, 203)).toBe(203);
    expect(mmToPx(25.4, 300)).toBe(300);
  });

  it('computes a canvas with width a multiple of 8', () => {
    for (const key of ['b1', 'b1-pro'] as const) {
      for (const r of THERMAL_ROLL_SIZES) {
        const { width } = computeThermalCanvasSize(r.widthMm, r.lengthMm, getThermalModel(key));
        expect(width % 8).toBe(0);
      }
    }
  });

  it('caps width at the 48 mm print width', () => {
    const wide = computeThermalCanvasSize(50, 30, getThermalModel('b1'));
    const capped = computeThermalCanvasSize(48, 30, getThermalModel('b1'));
    expect(wide.width).toBe(capped.width);
    expect(wide.height).toBe(mmToPx(30, 203));
  });

  it('renders B1 Pro labels at a higher pixel count than B1', () => {
    const b1 = computeThermalCanvasSize(40, 30, getThermalModel('b1'));
    const pro = computeThermalCanvasSize(40, 30, getThermalModel('b1-pro'));
    expect(pro.width).toBeGreaterThan(b1.width);
    expect(pro.height).toBeGreaterThan(b1.height);
  });

  it('clamps custom sizes', () => {
    expect(clampRollSize(5, 1000)).toEqual({ widthMm: 20, lengthMm: 350 });
    expect(clampRollSize(Number.NaN, 30).widthMm).toBe(20);
  });

  it('maps connected printer models', () => {
    expect(modelKeyFromPrinter('B1_PRO')).toBe('b1-pro');
    expect(modelKeyFromPrinter('B1')).toBe('b1');
    expect(modelKeyFromPrinter('D110')).toBeNull();
    expect(modelKeyFromPrinter(undefined)).toBeNull();
  });
});

describe('wrapText', () => {
  const measure = (s: string) => s.length * 10;

  it('wraps on word boundaries', () => {
    expect(wrapText(measure, 'aaa bbb ccc', 70, 3)).toEqual(['aaa bbb', 'ccc']);
  });

  it('ellipsizes when exceeding max lines', () => {
    const out = wrapText(measure, 'aaa bbb ccc ddd', 40, 2);
    expect(out).toHaveLength(2);
    expect(out[1].endsWith('…')).toBe(true);
  });

  it('truncates a single overlong word', () => {
    const [line] = wrapText(measure, 'abcdefghijklmnop', 60, 1);
    expect(line.endsWith('…')).toBe(true);
    expect(measure(line)).toBeLessThanOrEqual(60);
  });
});
