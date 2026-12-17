import { describe, expect, it } from 'vitest';
import { DEFAULT_DYMO_FORMAT, DYMO_FORMATS, DYMO_MAX_HEAD_MM } from '../dymoFormats';
import { applyOrientation, computeLabelsPerPage, getLabelFormat } from '../labelFormats';
import { mergeLoadedSettings } from '../usePrintSettings';

describe('Dymo formats', () => {
  it('are single-label pages that fit the 56 mm print head', () => {
    for (const f of DYMO_FORMATS) {
      expect(computeLabelsPerPage(f)).toBe(1);
      const shortMm = Math.min(parseFloat(f.cellWidth), parseFloat(f.cellHeight)) * 25.4;
      expect(shortMm).toBeLessThanOrEqual(DYMO_MAX_HEAD_MM);
    }
  });

  it('can be looked up like any other label format, and include the 99015', () => {
    expect(getLabelFormat(DEFAULT_DYMO_FORMAT).key).toBe(DEFAULT_DYMO_FORMAT);
    const f = getLabelFormat('dymo-99015');
    expect(Math.round(parseFloat(f.cellWidth) * 25.4)).toBe(70);
    expect(Math.round(parseFloat(f.cellHeight) * 25.4)).toBe(54);
  });

  it('stand up in portrait with the page following the label', () => {
    const f = applyOrientation(getLabelFormat('dymo-99015'), 'portrait');
    expect(parseFloat(f.cellWidth)).toBeLessThan(parseFloat(f.cellHeight));
    expect(f.pageWidth).toBeCloseTo(parseFloat(f.cellWidth), 3);
    expect(f.pageHeight).toBeCloseTo(parseFloat(f.cellHeight), 3);
  });
});

describe('mergeLoadedSettings', () => {
  it('falls back to Labels when the removed Thermal mode was saved', () => {
    expect(mergeLoadedSettings({ printMode: 'thermal' as never }).printMode).toBe('labels');
    expect(mergeLoadedSettings({}).printMode).toBe('labels');
    expect(mergeLoadedSettings({ printMode: 'dymo' }).printMode).toBe('dymo');
  });
});
