import { getPhotoThumbUrl } from '@/features/photos/usePhotos';
import { cn } from '@/lib/utils';

/** The bin's first photo as a small square, shown in lists when the card has no photo background. */
export function BinThumb({ photoId, className }: { photoId?: string | null; className?: string }) {
  if (!photoId) return null;
  return (
    <img
      src={getPhotoThumbUrl(photoId)}
      alt=""
      loading="lazy"
      decoding="async"
      className={cn('shrink-0 rounded-[var(--radius-sm)] object-cover', className)}
    />
  );
}
