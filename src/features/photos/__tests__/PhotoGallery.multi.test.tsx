import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PhotoGallery } from '../PhotoGallery';
import { addPhoto, reorderPhotos, usePhotos } from '../usePhotos';

vi.mock('../usePhotos', () => ({
  usePhotos: vi.fn(),
  addPhoto: vi.fn(),
  deletePhoto: vi.fn(),
  reorderPhotos: vi.fn(),
  getPhotoThumbUrl: (id: string) => `/t/${id}`,
  getPhotoUrl: (id: string) => `/f/${id}`,
  notifyPhotosChanged: vi.fn(),
}));
vi.mock('../compressImage', () => ({ compressImage: async (f: File) => f }));
vi.mock('@/components/ui/toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('@/lib/qrConfig', () => ({ getMaxPhotosPerBin: () => 3 }));

const photo = (id: string) => ({ id, bin_id: 'b1', filename: `${id}.jpg`, mime_type: 'image/jpeg', size: 1, created_by: 'u', created_at: '2026-01-01' });
const png = (name: string) => new File(['x'], name, { type: 'image/png' });

function pick(container: HTMLElement, selector: string, files: File[]) {
  const input = container.querySelector(selector) as HTMLInputElement;
  fireEvent.change(input, { target: { files } });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(usePhotos).mockReturnValue({ photos: [], isLoading: false, refresh: vi.fn() } as never);
  vi.mocked(addPhoto).mockResolvedValue('new');
});

describe('PhotoGallery multiple photos', () => {
  it('uploads every file of one pick, in the order picked', async () => {
    const { container } = render(<PhotoGallery binId="b1" />);
    pick(container, 'input[type="file"]:not([capture])', [png('a.png'), png('b.png'), png('c.png')]);
    await waitFor(() => expect(addPhoto).toHaveBeenCalledTimes(3));
    expect(vi.mocked(addPhoto).mock.calls.map((c) => (c[1] as File).name)).toEqual(['a.png', 'b.png', 'c.png']);
  });

  it('uploads only up to the limit', async () => {
    vi.mocked(usePhotos).mockReturnValue({ photos: [photo('p1'), photo('p2')], isLoading: false, refresh: vi.fn() } as never);
    const { container } = render(<PhotoGallery binId="b1" />);
    pick(container, 'input[type="file"]:not([capture])', [png('a.png'), png('b.png'), png('c.png')]);
    await waitFor(() => expect(addPhoto).toHaveBeenCalledTimes(1));
  });

  it('each camera shot adds one more photo and never replaces', async () => {
    const { container } = render(<PhotoGallery binId="b1" />);
    pick(container, 'input[capture]', [png('1.png')]);
    await waitFor(() => expect(addPhoto).toHaveBeenCalledTimes(1));
    pick(container, 'input[capture]', [png('2.png')]);
    await waitFor(() => expect(addPhoto).toHaveBeenCalledTimes(2));
    expect(vi.mocked(addPhoto).mock.calls.every((c) => c[0] === 'b1')).toBe(true);
  });

  it('disables the add buttons and says Maximum 3 photos at the limit', () => {
    vi.mocked(usePhotos).mockReturnValue({ photos: [photo('p1'), photo('p2'), photo('p3')], isLoading: false, refresh: vi.fn() } as never);
    render(<PhotoGallery binId="b1" />);
    expect((screen.getByRole('button', { name: 'Take a photo' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: /Add photos from your library/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Maximum 3 photos')).toBeTruthy();
  });

  it('moves a photo down with the buttons and saves the order', async () => {
    vi.mocked(usePhotos).mockReturnValue({ photos: [photo('p1'), photo('p2'), photo('p3')], isLoading: false, refresh: vi.fn() } as never);
    render(<PhotoGallery binId="b1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Move photo 1 down' }));
    await waitFor(() => expect(reorderPhotos).toHaveBeenCalledWith('b1', ['p2', 'p1', 'p3']));
  });

  it('does not reload the page after an upload', async () => {
    const reload = vi.fn();
    const original = window.location;
    Object.defineProperty(window, 'location', { configurable: true, value: { ...original, reload } });
    const { container } = render(<PhotoGallery binId="b1" />);
    pick(container, 'input[type="file"]:not([capture])', [png('a.png')]);
    await waitFor(() => expect(addPhoto).toHaveBeenCalledTimes(1));
    expect(reload).not.toHaveBeenCalled();
    Object.defineProperty(window, 'location', { configurable: true, value: original });
  });
});
