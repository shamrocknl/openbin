import { describe, expect, it } from 'vitest';
import { DYMO_LABEL_SIZES, DYMO_MAX_HEAD_MM, dymoCanvasSize } from '../dymoPresets';

describe('dymoCanvasSize', () => {
  it('draws landscape at 300 dpi', () => {
    expect(dymoCanvasSize(54, 25)).toEqual({ width: 638, height: 295 });
  });
  it('never exceeds the 672-dot print head', () => {
    expect(dymoCanvasSize(100, 90).height).toBeLessThanOrEqual(672);
    for (const s of DYMO_LABEL_SIZES) {
      expect(s.widthMm).toBeLessThanOrEqual(DYMO_MAX_HEAD_MM);
      expect(s.lengthMm).toBeGreaterThanOrEqual(s.widthMm);
    }
  });
});
