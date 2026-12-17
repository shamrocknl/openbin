import { describe, expect, it } from 'vitest';
import { DYMO_LABEL_SIZES, DYMO_MAX_HEAD_MM, dymoCanvasSize } from '../dymoPresets';

describe('dymoCanvasSize', () => {
  it('draws landscape at 300 dpi', () => {
    expect(dymoCanvasSize(54, 25)).toEqual({ width: 638, height: 295 });
  });
  it('includes the 99015 label (54 x 70 mm) and fits it on the head', () => {
    const s = DYMO_LABEL_SIZES.find((x) => x.key === '99015');
    expect(s).toMatchObject({ lengthMm: 70, widthMm: 54 });
    expect(dymoCanvasSize(70, 54)).toEqual({ width: 827, height: 638 });
  });
  it('stands the label up in portrait', () => {
    expect(dymoCanvasSize(70, 54, 'portrait')).toEqual({ width: 638, height: 827 });
    expect(dymoCanvasSize(70, 54, 'landscape')).toEqual({ width: 827, height: 638 });
  });
  it('never exceeds the 672-dot print head', () => {
    expect(dymoCanvasSize(100, 90).height).toBeLessThanOrEqual(672);
    for (const s of DYMO_LABEL_SIZES) {
      expect(s.widthMm).toBeLessThanOrEqual(DYMO_MAX_HEAD_MM);
      expect(s.lengthMm).toBeGreaterThanOrEqual(s.widthMm);
    }
  });
});
