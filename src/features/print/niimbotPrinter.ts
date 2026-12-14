import type { ThermalModelKey } from './thermalPresets';
import { modelKeyFromPrinter } from './thermalPresets';

/** Transport the printer is connected over. */
export type NiimbotTransport = 'bluetooth' | 'serial';

export function isWebBluetoothSupported(): boolean {
  return typeof navigator !== 'undefined' && 'bluetooth' in navigator && typeof window !== 'undefined' && window.isSecureContext;
}

export function isWebSerialSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator && typeof window !== 'undefined' && window.isSecureContext;
}

export function getSupportedTransports(): NiimbotTransport[] {
  const out: NiimbotTransport[] = [];
  if (isWebBluetoothSupported()) out.push('bluetooth');
  if (isWebSerialSupported()) out.push('serial');
  return out;
}

type Lib = typeof import('@mmote/niimbluelib');
type Client = InstanceType<Lib['NiimbotBluetoothClient']> | InstanceType<Lib['NiimbotSerialClient']>;

export interface NiimbotConnection {
  transport: NiimbotTransport;
  /** Detected model, or null if the printer isn't a B1 / B1 Pro. */
  modelKey: ThermalModelKey | null;
  modelName: string | null;
  disconnect: () => Promise<void>;
  print: (canvases: HTMLCanvasElement[], onProgress?: (done: number, total: number) => void) => Promise<void>;
}

/** Connect to a Niimbot printer. Must be called from a user gesture (opens the browser device picker). */
export async function connectNiimbot(transport: NiimbotTransport): Promise<NiimbotConnection> {
  const lib = await import('@mmote/niimbluelib');
  const client: Client = transport === 'bluetooth' ? new lib.NiimbotBluetoothClient() : new lib.NiimbotSerialClient();
  await client.connect();

  const meta = client.getModelMetadata();
  const modelKey = modelKeyFromPrinter(meta?.model);

  return {
    transport,
    modelKey,
    modelName: meta?.model ?? null,
    disconnect: () => client.disconnect(),
    async print(canvases, onProgress) {
      const taskName = client.getPrintTaskType();
      if (!taskName) throw new Error('Unsupported printer model');
      const printDirection = meta?.printDirection ?? 'top';
      const task = client.protocol.newPrintTask(taskName, {
        totalPages: canvases.length,
        density: meta?.densityDefault,
        labelType: lib.LabelType.WithGaps,
      });
      try {
        await task.printInit();
        for (let i = 0; i < canvases.length; i++) {
          const encoded = lib.ImageEncoder.encodeCanvas(canvases[i], lib.PageColorType.SingleColor, printDirection);
          await task.printPage(encoded, 1);
          await task.waitForPageFinished();
          onProgress?.(i + 1, canvases.length);
        }
        await task.waitForFinished();
      } finally {
        await client.protocol.printEnd();
      }
    },
  };
}
