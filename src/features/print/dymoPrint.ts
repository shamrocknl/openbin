import { apiFetch } from '@/lib/api';
import { batchGenerateQRDataURLs } from '@/lib/qr';
import type { Bin } from '@/types';
import { DYMO_DPI } from './dymoFormats';
import { batchRenderIconDataURLs } from './iconToDataUrl';
import type { LabelFormat } from './labelFormats';
import { renderDymoLabel } from './renderDymoLabel';
import type { LabelOptions, QrStyleOptions } from './usePrintSettings';
import { isDefaultQrStyle } from './usePrintSettings';

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export interface DymoRenderParams {
  bins: Bin[];
  format: LabelFormat;
  labelOptions: LabelOptions;
  qrStyle?: QrStyleOptions;
}

/** Render one canvas per bin, laid out like the Labels tab. */
export async function renderDymoCanvases({ bins, format, labelOptions, qrStyle }: DymoRenderParams): Promise<HTMLCanvasElement[]> {
  const qrPixels = Math.round(Math.min(parseFloat(format.cellWidth), parseFloat(format.cellHeight)) * DYMO_DPI);

  let qrMap = new Map<string, string>();
  if (labelOptions.showQrCode) {
    const ids = bins.map((b) => ({ id: b.id, short_code: b.short_code }));
    if (isDefaultQrStyle(qrStyle)) {
      qrMap = await batchGenerateQRDataURLs(ids, qrPixels);
    } else {
      const { batchGenerateStyledQRDataURLs } = await import('@/lib/styledQr');
      qrMap = await batchGenerateStyledQRDataURLs(ids, qrPixels, qrStyle as QrStyleOptions);
    }
  }

  const iconUrls = labelOptions.showIcon
    ? await batchRenderIconDataURLs(bins.map((b) => b.icon), 256)
    : new Map<string, string>();

  const canvases: HTMLCanvasElement[] = [];
  for (const bin of bins) {
    const qr = qrMap.get(bin.id);
    const icon = iconUrls.get(bin.icon);
    canvases.push(
      renderDymoLabel({
        bin,
        format,
        labelOptions,
        qrImage: qr ? await loadImage(qr) : null,
        iconImage: icon ? await loadImage(icon) : null,
      }),
    );
  }
  return canvases;
}

async function canvasToBase64(canvas: HTMLCanvasElement): Promise<string> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode the label image'))), 'image/png');
  });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Render the labels and send them to the printer set up on the server. Returns how many printed. */
export async function printDymoLabels(params: DymoRenderParams & { locationId: string; copies: number }): Promise<number> {
  const canvases = await renderDymoCanvases(params);
  const labels = [];
  for (const canvas of canvases) labels.push({ png: await canvasToBase64(canvas), copies: params.copies });
  const { printed } = await apiFetch<{ printed: number }>('/api/print/dymo', {
    method: 'POST',
    body: { locationId: params.locationId, labels },
  });
  return printed;
}
