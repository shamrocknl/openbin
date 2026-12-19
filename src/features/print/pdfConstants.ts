/**
 * Shared layout constants used by both the HTML preview (LabelCell)
 * and PDF renderer (generateLabelPDF). Keeping a single source of
 * truth prevents visual drift between the two outputs.
 */

/** Monospace code width: 6 chars x 0.6em + 5 gaps x 0.2em */
export const MONO_CODE_WIDTH_EMS = 6 * 0.6 + 5 * 0.2;

/** The code under a QR occupies 0.8em: its baseline sits 0.8em below the QR, and digits have no descender. */
export const CODE_ROW_EMS = 0.8;

/** The code under a QR spans this fraction of the QR width (it used to span all of it). */
export const CODE_WIDTH_FRACTION = 0.8;

/** Minimum clear space below the code text on a label: 1.5 mm. */
export const MIN_CLEAR_BELOW_CODE_PT = (1.5 / 25.4) * 72;
