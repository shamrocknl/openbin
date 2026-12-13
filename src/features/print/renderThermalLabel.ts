import { generateQRDataURL } from '@/lib/qr';
import type { Bin } from '@/types';

export interface ThermalLabelOptions {
  showQrCode: boolean;
  showName: boolean;
  showCode: boolean;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load QR image'));
    img.src = src;
  });
}

/** Split text into at most `maxLines` lines that fit `maxWidth`, ellipsizing the last. */
export function wrapText(
  measure: (s: string) => number,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (measure(candidate) <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1];
    while (last.length > 1 && measure(`${last}…`) > maxWidth) last = last.slice(0, -1);
    kept[maxLines - 1] = `${last}…`;
    return kept;
  }
  // Hard-truncate any single line that is still too wide (very long words).
  return lines.map((l) => {
    if (measure(l) <= maxWidth) return l;
    let t = l;
    while (t.length > 1 && measure(`${t}…`) > maxWidth) t = t.slice(0, -1);
    return `${t}…`;
  });
}

/**
 * Draw one bin label onto a canvas of the given pixel size. Black on white only
 * (thermal printers are 1-bit). Wide labels put the QR on the left and text on
 * the right; tall labels stack the QR above the text.
 */
export async function renderThermalLabel(
  bin: Bin,
  width: number,
  height: number,
  options: ThermalLabelOptions,
): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas not supported');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#000000';
  ctx.textBaseline = 'top';

  const pad = Math.round(Math.min(width, height) * 0.06);
  const horizontal = width >= height * 1.2;
  const hasText = options.showName || options.showCode;

  let qrSize = 0;
  let textX = pad;
  let textY = pad;
  let textW = width - pad * 2;
  let textH = height - pad * 2;

  if (options.showQrCode) {
    if (horizontal) {
      qrSize = hasText ? Math.min(height - pad * 2, Math.round(width * 0.5)) : Math.min(height - pad * 2, width - pad * 2);
      const qrY = Math.round((height - qrSize) / 2);
      const qrX = hasText ? pad : Math.round((width - qrSize) / 2);
      textX = qrX + qrSize + pad;
      textW = width - textX - pad;
      textY = pad;
      textH = height - pad * 2;
      const img = await loadImage(await generateQRDataURL(bin.id, qrSize));
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, qrX, qrY, qrSize, qrSize);
    } else {
      qrSize = hasText
        ? Math.min(width - pad * 2, Math.round(height * 0.62))
        : Math.min(width - pad * 2, height - pad * 2);
      const qrX = Math.round((width - qrSize) / 2);
      const img = await loadImage(await generateQRDataURL(bin.id, qrSize));
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, qrX, pad, qrSize, qrSize);
      textY = pad + qrSize + pad;
      textH = height - textY - pad;
    }
  }

  if (hasText && textW > 8 && textH > 8) {
    const codeSize = Math.max(8, Math.round(Math.min(textW, textH) * 0.16));
    const reserved = options.showCode ? Math.round(codeSize * 1.3) : 0;
    let y = textY;
    if (options.showName) {
      const availH = textH - reserved;
      let fontSize = Math.max(10, Math.min(Math.round(availH * 0.5), Math.round(textW * 0.2)));
      let lines: string[] = [];
      const maxLinesFor = (fs: number) => Math.max(1, Math.floor(availH / (fs * 1.15)));
      for (; fontSize >= 10; fontSize -= 2) {
        ctx.font = `bold ${fontSize}px sans-serif`;
        lines = wrapText((s) => ctx.measureText(s).width, bin.name, textW, maxLinesFor(fontSize));
        const fits = lines.every((l) => ctx.measureText(l).width <= textW) && lines.length * fontSize * 1.15 <= availH;
        if (fits && !lines[lines.length - 1].endsWith('…')) break;
      }
      ctx.font = `bold ${fontSize}px sans-serif`;
      for (const line of lines) {
        ctx.fillText(line, textX, y);
        y += Math.round(fontSize * 1.15);
      }
    }
    if (options.showCode) {
      ctx.font = `${codeSize}px monospace`;
      const codeY = options.showName ? Math.min(y + 2, textY + textH - codeSize) : textY;
      ctx.fillText(bin.short_code, textX, codeY);
    }
  }

  return canvas;
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG export failed'))), 'image/png');
  });
}
