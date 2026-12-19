import { describe, expect, it } from 'vitest';
import { DEFAULT_DYMO_FORMAT, DYMO_FORMATS, DYMO_MAX_HEAD_MM, dymoSafeMarginMm } from '../dymoFormats';
import { applyOrientation, computeLabelsPerPage, getLabelFormat } from '../labelFormats';
import { computeLabelLayout } from '../labelLayout';
import { parsePaddingPt } from '../pdfUnits';
import { mergeLoadedSettings } from '../usePrintSettings';

describe('Dymo safe margins', () => {
  const MM_PT = 72 / 25.4;

  it('uses a 4 mm margin on the 99015 and smaller margins on small labels', () => {
    expect(dymoSafeMarginMm(54)).toBe(4);
    expect(dymoSafeMarginMm(25)).toBe(2.5);
    expect(dymoSafeMarginMm(19)).toBe(1.5);
  });

  for (const f of DYMO_FORMATS) {
    it(`${f.key}: QR, code text and header fit inside the margins`, () => {
      const shortMm = Math.min(parseFloat(f.cellWidth), parseFloat(f.cellHeight)) * 25.4;
      const margin = dymoSafeMarginMm(shortMm) * MM_PT;
      const pad = parsePaddingPt(f.padding);
      expect(pad.top).toBeGreaterThanOrEqual(margin - 0.1);
      expect(pad.left).toBeGreaterThanOrEqual(margin - 0.1);

      const layout = computeLabelLayout({
        format: f, hasQrData: true, hasColor: false, hasCode: true, hasIcon: false,
        showQrCode: true, showBinName: false, showIcon: false, showBinCode: true, showColorSwatch: false,
        headerText: 'BIN LOCATION TAG',
      });
      const cellH = parseFloat(f.cellHeight) * 72;
      const cellW = parseFloat(f.cellWidth) * 72;
      // Header + QR + code row stay inside the margins, and the QR is no wider than the content area
      expect(layout.headerHeightPt + layout.qrBlockHeightPt).toBeLessThanOrEqual(cellH - 2 * margin + 0.5);
      expect(layout.qrSizePt).toBeLessThanOrEqual(cellW - 2 * margin + 0.5);
    });
  }
});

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
