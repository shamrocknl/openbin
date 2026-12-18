import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PhotoGallery } from '../PhotoGallery';

vi.mock('../usePhotos', () => ({
  usePhotos: () => ({ photos: [] }),
  addPhoto: vi.fn(),
  deletePhoto: vi.fn(),
  getPhotoThumbUrl: (id: string) => `/t/${id}`,
  notifyPhotosChanged: vi.fn(),
}));
vi.mock('@/components/ui/toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

describe('PhotoGallery add photos', () => {
  it('offers both the camera and the photo library', () => {
    const { container } = render(<PhotoGallery binId="b1" />);
    expect(screen.getByRole('button', { name: 'Take a photo' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Add photos from your library/ })).toBeTruthy();
    expect(container.querySelector('input[capture="environment"]')).toBeTruthy();
    expect(container.querySelectorAll('input[type="file"]').length).toBe(2);
  });
});
