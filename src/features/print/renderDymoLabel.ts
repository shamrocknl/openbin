import type { Bin } from '@/types';
import { DYMO_DPI } from './dymoFormats';
import type { LabelFormat } from './labelFormats';
import type { LabelLayoutResult } from './labelLayout';
import { computeLabelLayout } from './labelLayout';
import { parsePaddingPt } from './pdfUnits';
import type { LabelOptions } from './usePrintSettings';

export interface RenderDymoLabelParams {
  bin: Bin;
  format: LabelFormat;
  labelOptions: LabelOptions;
  qrImage: CanvasImageSource | null;
  iconImage: CanvasImageSource | null;
  dpi?: number;
}

const NAME_FONT = 'Helvetica, Arial, sans-serif';
const CODE_FONT = '"Courier New", Courier, monospace';
const ICON_SIZE_PT = 11;

/**
 * Draw one label onto a canvas, laid out the same way as the Labels tab (and its
 * PDF export): same sizing, text alignment, label direction and visible elements.
 * Black on white only, since the printer is 1-bit and colours do not apply.
 */
export function renderDymoLabel(p: RenderDymoLabelParams): HTMLCanvasElement {
  const dpi = p.dpi ?? DYMO_DPI;
  const { bin, format, labelOptions: o } = p;
  const widthPx = Math.max(8, Math.round(parseFloat(format.cellWidth) * dpi));
  const heightPx = Math.max(8, Math.round(parseFloat(format.cellHeight) * dpi));

  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas not supported');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, widthPx, heightPx);
  ctx.fillStyle = '#000000';
  ctx.textBaseline = 'alphabetic';

  const layout = computeLabelLayout({
    format,
    hasQrData: !!p.qrImage,
    hasColor: false,
    hasCode: !!bin.short_code,
    hasIcon: !!bin.icon,
    labelDirection: o.labelDirection,
    showQrCode: o.showQrCode,
    showBinName: o.showBinName,
    showIcon: o.showIcon,
    showBinCode: o.showBinCode,
    showColorSwatch: false,
    headerText: o.headerText,
  });

  const pad = parsePaddingPt(format.padding);
  const cellW = parseFloat(format.cellWidth);
  const cellH = parseFloat(format.cellHeight);
  const headerIn = layout.headerHeightPt / 72;
  const box: Box = {
    x: pad.left / 72,
    y: pad.top / 72 + headerIn,
    w: cellW - (pad.left + pad.right) / 72,
    h: cellH - (pad.top + pad.bottom) / 72 - headerIn,
  };

  const d: Draw = {
    ctx,
    dpi,
    bin,
    layout,
    qrImage: o.showQrCode ? p.qrImage : null,
    iconImage: o.showIcon ? p.iconImage : null,
    showIcon: o.showIcon,
    showCode: o.showBinCode,
    showName: o.showBinName,
    leftAligned: o.textAlign === 'left',
    qrSize: layout.qrSizePt / 72,
    iconSize: ICON_SIZE_PT / 72,
    gap: 4 / 72,
  };

  if (layout.headerText) {
    const centered = !d.leftAligned;
    setFont(d, 'name', layout.headerFontSizePt);
    ctx.textAlign = centered ? 'center' : 'left';
    let text = layout.headerText;
    const maxPx = px(d, box.w);
    while (text.length > 1 && ctx.measureText(text).width > maxPx) text = `${text.slice(0, -2)}\u2026`;
    ctx.fillText(text, px(d, centered ? box.x + box.w / 2 : box.x), px(d, pad.top / 72 + (layout.headerFontSizePt / 72) * 0.85));
  }

  if (layout.isPortrait) drawPortrait(d, box);
  else drawLandscape(d, box);
  return canvas;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Draw {
  ctx: CanvasRenderingContext2D;
  dpi: number;
  bin: Bin;
  layout: LabelLayoutResult;
  qrImage: CanvasImageSource | null;
  iconImage: CanvasImageSource | null;
  showIcon: boolean;
  showCode: boolean;
  showName: boolean;
  leftAligned: boolean;
  /** inches */
  qrSize: number;
  iconSize: number;
  gap: number;
}

const px = (d: Draw, inches: number) => inches * d.dpi;
const ptToPx = (d: Draw, pt: number) => (pt / 72) * d.dpi;

function setFont(d: Draw, kind: 'name' | 'code', pt: number) {
  d.ctx.font = `bold ${ptToPx(d, pt)}px ${kind === 'name' ? NAME_FONT : CODE_FONT}`;
}

function nameWidthIn(d: Draw, text: string): number {
  setFont(d, 'name', d.layout.nameFontSizePt);
  return d.ctx.measureText(text).width / d.dpi;
}

function truncate(d: Draw, text: string, maxIn: number): string {
  if (nameWidthIn(d, text) <= maxIn) return text;
  let t = text;
  while (t.length > 1 && nameWidthIn(d, `${t}\u2026`) > maxIn) t = t.slice(0, -1);
  return `${t}\u2026`;
}

/** Monospace code drawn one character per fixed cell, like the PDF export. */
function drawCode(d: Draw, code: string, x: number, y: number, widthIn: number, fontPt: number, centered: boolean) {
  setFont(d, 'code', fontPt);
  d.ctx.textAlign = 'center';
  const cell = (fontPt * 0.8) / 72;
  const total = code.length * cell;
  const startX = (centered ? x + (widthIn - total) / 2 : x) + cell / 2;
  const baseline = y + ((fontPt / 72) * 0.8);
  for (let i = 0; i < code.length; i++) {
    d.ctx.fillText(code[i], px(d, startX + i * cell), px(d, baseline));
  }
}

function drawQrBlock(d: Draw, blockX: number, y: number) {
  if (!d.qrImage) return;
  const size = d.qrSize;
  const x = blockX + (d.qrSize - size) / 2;
  d.ctx.drawImage(d.qrImage, px(d, x), px(d, y), px(d, size), px(d, size));

  if (d.showIcon && d.iconImage) {
    const half = size * 0.15;
    const cx = x + size / 2;
    const cy = y + size / 2;
    d.ctx.fillStyle = '#ffffff';
    d.ctx.fillRect(px(d, cx - half), px(d, cy - half), px(d, half * 2), px(d, half * 2));
    const icon = half * 1.4;
    d.ctx.drawImage(d.iconImage, px(d, cx - icon / 2), px(d, cy - icon / 2), px(d, icon), px(d, icon));
    d.ctx.fillStyle = '#000000';
  }

  if (d.layout.codeUnderQr) {
    drawCode(d, d.bin.short_code, blockX, y + size, d.qrSize, d.layout.qrCodeFontSizePt, true);
  }
}

function measureTextBlock(d: Draw, codeUnderQr: boolean): number {
  let max = 0;
  if (d.showCode && d.bin.short_code && !codeUnderQr) {
    max = Math.max(max, d.bin.short_code.length * ((d.layout.codeFontSizePt * 0.8) / 72));
  }
  if (d.showName) max = Math.max(max, nameWidthIn(d, d.bin.name));
  return max;
}

function centerOffset(contentW: number, leftW: number, gap: number, textNaturalW: number): number {
  const textW = Math.min(textNaturalW, contentW - leftW - gap);
  return Math.max(0, (contentW - (leftW + gap + textW)) / 2);
}

function drawTextColumn(d: Draw, x: number, w: number, centered: boolean, startY: number | undefined, box: Box, codeDrawn: boolean) {
  const els: { type: 'code' | 'name'; h: number }[] = [];
  if (d.showCode && d.bin.short_code && !codeDrawn) els.push({ type: 'code', h: d.layout.codeFontSizePt / 72 });
  if (d.showName) els.push({ type: 'name', h: d.layout.nameFontSizePt / 72 });

  const lineGap = 1 / 72;
  const total = els.reduce((s, e) => s + e.h, 0) + Math.max(0, els.length - 1) * lineGap;
  let y = startY ?? box.y + (box.h - total) / 2;

  for (const el of els) {
    if (el.type === 'code') {
      drawCode(d, d.bin.short_code, x, y, w, d.layout.codeFontSizePt, centered);
      y += el.h + lineGap;
    } else {
      setFont(d, 'name', d.layout.nameFontSizePt);
      d.ctx.textAlign = centered ? 'center' : 'left';
      const text = truncate(d, d.bin.name, w);
      d.ctx.fillText(text, px(d, centered ? x + w / 2 : x), px(d, y + (d.layout.nameFontSizePt / 72) * 0.8));
      y += el.h + lineGap;
    }
  }
}

function drawLandscape(d: Draw, box: Box) {
  const { layout } = d;
  if (layout.mode === 'plain-qr' && d.qrImage) {
    const blockH = layout.qrBlockHeightPt / 72;
    const natural = measureTextBlock(d, layout.codeUnderQr);
    // No text beside the QR: centre the QR alone, without the gap that text would need
    const offset = d.leftAligned ? 0 : centerOffset(box.w, d.qrSize, layout.hasSideText ? d.gap : 0, natural);
    const baseX = box.x + offset;
    drawQrBlock(d, baseX, box.y + (box.h - blockH) / 2);
    if (layout.hasSideText) {
      const textX = baseX + d.qrSize + d.gap;
      const textW = Math.min(natural, box.w - d.qrSize - d.gap);
      drawTextColumn(d, textX, textW, false, undefined, box, layout.codeUnderQr);
    }
    return;
  }

  const hasIcon = d.showIcon && !!d.iconImage && layout.mode !== 'plain-qr';
  const leftW = hasIcon ? d.iconSize : 0;
  const natural = measureTextBlock(d, false);
  const gap = leftW > 0 ? d.gap : 0;
  const offset = d.leftAligned ? 0 : centerOffset(box.w, leftW, gap, natural);
  const baseX = box.x + offset;
  if (hasIcon && d.iconImage) {
    d.ctx.drawImage(d.iconImage, px(d, baseX), px(d, box.y + (box.h - d.iconSize) / 2), px(d, d.iconSize), px(d, d.iconSize));
  }
  drawTextColumn(d, baseX + leftW + gap, Math.min(natural, box.w - leftW - gap), false, undefined, box, false);
}

function drawPortrait(d: Draw, box: Box) {
  const { layout } = d;
  const centered = !d.leftAligned;
  let y = box.y;

  if (layout.mode === 'plain-qr' && d.qrImage) {
    const qrX = d.leftAligned ? box.x : box.x + (box.w - d.qrSize) / 2;
    if (!layout.hasSideText) y += Math.max(0, (box.h - layout.extraBottomPadPt / 72 - layout.qrBlockHeightPt / 72) / 2);
    drawQrBlock(d, qrX, y);
    y += d.qrSize;
    if (layout.codeUnderQr) y += layout.qrCodeFontSizePt / 72;
    y += 2 / 72;
    drawTextColumn(d, box.x, box.w, centered, y, box, layout.codeUnderQr);
    return;
  }

  if (d.showIcon && d.iconImage && layout.mode !== 'plain-qr') {
    const iconX = d.leftAligned ? box.x : box.x + (box.w - d.iconSize) / 2;
    d.ctx.drawImage(d.iconImage, px(d, iconX), px(d, y), px(d, d.iconSize), px(d, d.iconSize));
    y += d.iconSize + 2 / 72;
  }
  drawTextColumn(d, box.x, box.w, centered, y, box, false);
}
