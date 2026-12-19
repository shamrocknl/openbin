/**
 * DYMO LabelWriter 400 / 450 raster encoding ("LW raster" protocol).
 *
 * The print head is 672 dots (84 bytes) wide at 300 dpi. Each raster line is a
 * `SYN` byte followed by `bytesPerLine` bytes, one bit per dot (MSB = leftmost dot,
 * 1 = black). A line runs ACROSS the label width; lines advance in the feed
 * direction, so a landscape image has to be rotated 90 degrees before encoding.
 *
 * Job layout (LabelWriter 450 Series Technical Reference, pp. 15-19):
 *   ESC @ | ESC D n | ESC e | ESC h | ESC L len | [ESC B tab]
 *   per copy: SYN rows..., then ESC G between copies and ESC E after the last one.
 * Not yet tested on real hardware.
 */
export const HEAD_DOTS = 672;
export const HEAD_BYTES = HEAD_DOTS / 8;
export const DPI = 300;

const ESC = 0x1b;
const SYN = 0x16;

export const CMD = {
  reset: [ESC, 0x40], // ESC @
  dotTab: [ESC, 0x42], // ESC B n
  bytesPerLine: [ESC, 0x44], // ESC D n
  densityNormal: [ESC, 0x65], // ESC e
  textMode300: [ESC, 0x68], // ESC h (300 x 300 dpi)
  labelLength: [ESC, 0x4c], // ESC L hi lo
  formFeed: [ESC, 0x45], // ESC E: eject to tear bar
  shortFormFeed: [ESC, 0x47], // ESC G: advance to next label
} as const;

export interface Bitmap1 {
  /** Pixels across (before rotation). */
  width: number;
  height: number;
  /** One byte per pixel, 1 = black. Row-major, length width * height. */
  pixels: Uint8Array;
}

/** Rotate 90 degrees clockwise so image columns become print lines. */
export function rotate90(bm: Bitmap1): Bitmap1 {
  const { width: w, height: h } = bm;
  const out = new Uint8Array(w * h);
  // new width = h, new height = w; new(x', y') = old(x = y', y = h - 1 - x')
  for (let y = 0; y < w; y++) {
    for (let x = 0; x < h; x++) {
      out[y * h + x] = bm.pixels[(h - 1 - x) * w + y];
    }
  }
  return { width: h, height: w, pixels: out };
}

/**
 * Cut up to `rows` blank rows from the start of the feed direction, never touching ink.
 * Used to pull artwork back onto the label when the printer starts late (see DYMO_FEED_OFFSET_MM).
 */
export function cropLeadingBlankRows(bm: Bitmap1, rows: number): Bitmap1 {
  let blank = 0;
  while (blank < bm.height && blank < rows) {
    let inked = false;
    for (let x = 0; x < bm.width; x++) {
      if (bm.pixels[blank * bm.width + x]) {
        inked = true;
        break;
      }
    }
    if (inked) break;
    blank++;
  }
  if (blank === 0) return bm;
  return { width: bm.width, height: bm.height - blank, pixels: bm.pixels.slice(blank * bm.width) };
}

function packLine(bm: Bitmap1, row: number, bytes: number): Uint8Array {
  const line = new Uint8Array(bytes);
  for (let x = 0; x < bm.width && x < bytes * 8; x++) {
    if (bm.pixels[row * bm.width + x]) line[x >> 3] |= 0x80 >> (x & 7);
  }
  return line;
}

export interface EncodeOptions {
  /** Bytes (8 dots each) to skip from the left of the head, to line the label up. */
  dotTabBytes?: number;
}

/**
 * Encode labels into one print job. Each bitmap must already be in head
 * orientation (width <= HEAD_DOTS across the label, height along the feed).
 */
export function encodeJob(labels: Bitmap1[], opts: EncodeOptions = {}): Buffer {
  const tab = opts.dotTabBytes ?? 0;
  if (labels.length === 0) throw new Error('No labels to print');
  const parts: Buffer[] = [Buffer.from(CMD.reset)];
  labels.forEach((bm, idx) => {
    const bytes = Math.ceil(bm.width / 8);
    if (tab < 0 || tab + bytes > HEAD_BYTES) {
      throw new Error(`Label is ${bm.width} dots wide; the print head is ${HEAD_DOTS}`);
    }
    // Per-label settings: widths may differ between labels in one job.
    parts.push(Buffer.from([...CMD.dotTab, tab, ...CMD.bytesPerLine, bytes]));
    if (idx === 0) parts.push(Buffer.from([...CMD.densityNormal, ...CMD.textMode300]));
    parts.push(Buffer.from([...CMD.labelLength, (bm.height >> 8) & 0xff, bm.height & 0xff]));
    for (let row = 0; row < bm.height; row++) {
      parts.push(Buffer.from([SYN]), Buffer.from(packLine(bm, row, bytes)));
    }
    parts.push(Buffer.from(idx === labels.length - 1 ? CMD.formFeed : CMD.shortFormFeed));
  });
  return Buffer.concat(parts);
}
