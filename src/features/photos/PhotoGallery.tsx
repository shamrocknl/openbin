import { AlertCircle, Camera, ChevronDown, ChevronUp, Image as ImageIcon, Loader2, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/toast';
import { Tooltip } from '@/components/ui/tooltip';
import { getMaxPhotosPerBin } from '@/lib/qrConfig';
import { registerUnsavedChanges } from '@/lib/swUpdate';
import { cn, focusRing, getErrorMessage } from '@/lib/utils';
import type { Photo } from '@/types';
import { compressImage } from './compressImage';
import { DeletePhotoDialog } from './DeletePhotoDialog';
import { PhotoLightbox } from './PhotoLightbox';
import { addPhoto, deletePhoto, getPhotoThumbUrl, reorderPhotos, usePhotos } from './usePhotos';

// Must stay in sync with PHOTO_MIME_TYPES in server/src/lib/uploadConfig.ts.
const ACCEPTED_PHOTO_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];
const ACCEPTED_PHOTO_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const ACCEPT_PHOTO_ATTR = [...ACCEPTED_PHOTO_EXTENSIONS, ...ACCEPTED_PHOTO_MIME_TYPES].join(',');
const ACCEPTED_PHOTO_EXT_SET = new Set(ACCEPTED_PHOTO_EXTENSIONS);
const ACCEPTED_PHOTO_MIME_SET = new Set(ACCEPTED_PHOTO_MIME_TYPES);
const ACCEPTED_PHOTO_HINT = 'JPEG, PNG, WebP, GIF';

function isAcceptedPhoto(file: File): boolean {
  if (file.type && ACCEPTED_PHOTO_MIME_SET.has(file.type)) return true;
  const idx = file.name.lastIndexOf('.');
  if (idx <= 0) return false;
  return ACCEPTED_PHOTO_EXT_SET.has(file.name.slice(idx).toLowerCase());
}

interface PhotoGalleryProps {
  binId: string;
  variant?: 'card' | 'inline';
}

interface PendingUpload {
  key: number;
  name: string;
  status: 'queued' | 'uploading' | 'failed';
}

export function PhotoGallery({ binId, variant = 'card' }: PhotoGalleryProps) {
  const { photos } = usePhotos(binId);
  const { showToast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [photoToDelete, setPhotoToDelete] = useState<Photo | null>(null);
  const [uploads, setUploads] = useState<PendingUpload[]>([]);
  const [localOrder, setLocalOrder] = useState<string[] | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);

  const max = getMaxPhotosPerBin();
  const atLimit = photos.length >= max;
  const busy = uploads.some((u) => u.status !== 'failed');

  // The server order is the truth; a local order only bridges the moment between a drop and the refetch.
  useEffect(() => {
    setLocalOrder(null);
  }, [photos]);
  const ordered = localOrder
    ? localOrder.map((id) => photos.find((p) => p.id === id)).filter((p): p is Photo => !!p)
    : photos;

  const handleFiles = useCallback(async (fileList: FileList | null) => {
    // Copy the files first: resetting the input empties the live FileList.
    const files = fileList ? Array.from(fileList) : [];
    if (inputRef.current) inputRef.current.value = '';
    if (cameraRef.current) cameraRef.current.value = '';
    if (files.length === 0) return;

    const rejected: string[] = [];
    let imageFiles: File[] = [];
    for (const file of files) {
      if (isAcceptedPhoto(file)) imageFiles.push(file);
      else rejected.push(file.name);
    }
    if (rejected.length > 0) {
      showToast({
        message: `${rejected.length === 1 ? `"${rejected[0]}" is not a supported image type` : `${rejected.length} files have unsupported types`}. Allowed: ${ACCEPTED_PHOTO_HINT}.`,
        variant: 'error',
      });
    }
    const room = Math.max(0, max - photos.length);
    if (imageFiles.length > room) {
      showToast({
        message: room === 0
          ? `Maximum ${max} photos`
          : `Maximum ${max} photos: uploading the first ${room} of ${imageFiles.length}`,
        variant: 'error',
      });
      imageFiles = imageFiles.slice(0, room);
    }
    if (imageFiles.length === 0) return;

    const batch: PendingUpload[] = imageFiles.map((f, i) => ({ key: Date.now() + i, name: f.name, status: 'queued' }));
    setUploads(batch);
    // An upload in flight must not be lost to an automatic reload (see swUpdate).
    const release = registerUnsavedChanges();
    const setStatus = (key: number, status: PendingUpload['status'] | 'done') =>
      setUploads((list) => (status === 'done' ? list.filter((u) => u.key !== key) : list.map((u) => (u.key === key ? { ...u, status } : u))));

    let failed = 0;
    let limitHit = false;
    try {
      // One at a time so the photos keep the order they were picked in.
      for (let i = 0; i < imageFiles.length; i++) {
        const { key } = batch[i];
        if (limitHit) {
          setStatus(key, 'done');
          continue;
        }
        setStatus(key, 'uploading');
        try {
          const compressed = await compressImage(imageFiles[i]);
          const compressedFile = new File([compressed], imageFiles[i].name, { type: compressed.type });
          await addPhoto(binId, compressedFile);
          setStatus(key, 'done');
        } catch (err) {
          if ((err as { code?: string }).code === 'BIN_PHOTO_LIMIT') {
            limitHit = true;
            setStatus(key, 'done');
            showToast({ message: getErrorMessage(err, `Maximum ${max} photos`), variant: 'error' });
          } else {
            failed++;
            setStatus(key, 'failed');
          }
        }
      }
    } finally {
      release();
    }
    if (failed > 0) {
      showToast({ message: `Failed to upload ${failed} photo${failed > 1 ? 's' : ''}`, variant: 'error' });
      setTimeout(() => setUploads((list) => list.filter((u) => u.status !== 'failed')), 4000);
    }
  }, [binId, showToast, max, photos.length]);

  const handleDelete = useCallback(async (photo: Photo) => {
    try {
      await deletePhoto(photo.id);
      showToast({ message: 'Deleted photo', variant: 'success' });
    } catch (err) {
      showToast({ message: getErrorMessage(err, 'Failed to delete photo'), variant: 'error' });
    }
  }, [showToast]);

  const moveTo = useCallback(async (from: number, to: number) => {
    if (to < 0 || to >= ordered.length || from === to) return;
    const ids = ordered.map((p) => p.id);
    const [moved] = ids.splice(from, 1);
    ids.splice(to, 0, moved);
    setLocalOrder(ids);
    try {
      await reorderPhotos(binId, ids);
    } catch (err) {
      setLocalOrder(null);
      showToast({ message: getErrorMessage(err, 'Failed to reorder photos'), variant: 'error' });
    }
  }, [binId, ordered, showToast]);

  const content = (
    <>
      {variant !== 'inline' && (
        <div className="flex items-baseline justify-between">
          <Label>Photos</Label>
          <span className="text-[12px] text-[var(--text-tertiary)]" aria-live="polite">
            {atLimit ? `Maximum ${max} photos` : `${photos.length} of ${max}`}
          </span>
        </div>
      )}
      <div className={cn('grid grid-cols-3 sm:grid-cols-4 gap-2', variant !== 'inline' && 'mt-2.5')}>
        {ordered.map((photo, index) => (
          // biome-ignore lint/a11y/noStaticElementInteractions: drag and drop is a pointer shortcut; the up and down buttons are the accessible way to reorder
          <div
            key={photo.id}
            className={cn('relative group aspect-square', dragId === photo.id && 'opacity-50')}
            draggable
            onDragStart={() => setDragId(photo.id)}
            onDragEnd={() => setDragId(null)}
            onDragOver={(e) => { if (dragId) e.preventDefault(); }}
            onDrop={(e) => {
              e.preventDefault();
              const from = ordered.findIndex((p) => p.id === dragId);
              setDragId(null);
              if (from >= 0) moveTo(from, index);
            }}
          >
            <button
              type="button"
              onClick={() => setLightboxIndex(index)}
              aria-label={`View photo ${index + 1} of ${ordered.length}: ${photo.filename}`}
              className={cn('block w-full h-full rounded-[var(--radius-sm)] overflow-hidden bg-[var(--bg-input)]', focusRing)}
            >
              <img
                src={getPhotoThumbUrl(photo.id)}
                alt={photo.filename}
                loading="lazy"
                decoding="async"
                draggable={false}
                className="w-full h-full object-cover"
              />
            </button>
            <span className="absolute bottom-1 left-1 rounded-full bg-[var(--overlay-button)] px-1.5 text-[11px] font-medium text-white" aria-hidden="true">
              {index + 1}
            </span>
            <div className="absolute top-1 right-1 flex flex-col gap-1">
              <Tooltip content="Delete photo">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setPhotoToDelete(photo)}
                  className="h-7 w-7 rounded-[var(--radius-xs)] bg-[var(--overlay-button)] text-white hover:bg-[var(--overlay-button-hover)] hover:text-[var(--destructive)]"
                  aria-label="Delete photo"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </Tooltip>
            </div>
            {ordered.length > 1 && (
              <div className="absolute bottom-1 right-1 flex gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  disabled={index === 0}
                  onClick={() => moveTo(index, index - 1)}
                  className="h-7 w-7 rounded-[var(--radius-xs)] bg-[var(--overlay-button)] text-white hover:bg-[var(--overlay-button-hover)] disabled:opacity-30"
                  aria-label={`Move photo ${index + 1} up`}
                >
                  <ChevronUp className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  disabled={index === ordered.length - 1}
                  onClick={() => moveTo(index, index + 1)}
                  className="h-7 w-7 rounded-[var(--radius-xs)] bg-[var(--overlay-button)] text-white hover:bg-[var(--overlay-button-hover)] disabled:opacity-30"
                  aria-label={`Move photo ${index + 1} down`}
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
          </div>
        ))}
        {uploads.map((u, i) => (
          <output
            key={u.key}
            aria-live="polite"
            className="flex aspect-square flex-col items-center justify-center gap-1 rounded-[var(--radius-sm)] bg-[var(--bg-input)] px-1 text-center"
          >
            {u.status === 'failed'
              ? <AlertCircle className="h-5 w-5 text-[var(--destructive)]" aria-hidden="true" />
              : <Loader2 className={cn('h-5 w-5 text-[var(--text-tertiary)]', u.status === 'uploading' && 'animate-spin')} aria-hidden="true" />}
            <span className="text-[11px] text-[var(--text-tertiary)]">
              {u.status === 'failed' ? 'Failed' : u.status === 'uploading' ? 'Uploading' : `Waiting (${i + 1}/${uploads.length})`}
            </span>
          </output>
        ))}
        {/* Add photo buttons: take a photo, or pick existing ones */}
        {[
          { label: 'Camera', hint: 'Take a photo', Icon: Camera, ref: cameraRef },
          { label: 'Photos', hint: `Choose from your photos (${ACCEPTED_PHOTO_HINT})`, Icon: ImageIcon, ref: inputRef },
        ].map(({ label, hint, Icon, ref }) => (
          <Tooltip key={label} content={atLimit ? `Maximum ${max} photos` : hint}>
            <button
              type="button"
              disabled={atLimit || busy}
              onClick={() => ref.current?.click()}
              aria-label={label === 'Camera' ? 'Take a photo' : `Add photos from your library. Allowed types: ${ACCEPTED_PHOTO_HINT}.`}
              className={cn(
                'flex aspect-square flex-col items-center justify-center rounded-[var(--radius-sm)] border-2 border-dashed border-[var(--border-subtle)] text-[var(--text-tertiary)] transition-colors duration-150 hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-40 disabled:pointer-events-none',
                focusRing,
              )}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span className="mt-0.5 text-[11px] font-medium">{label}</span>
            </button>
          </Tooltip>
        ))}
      </div>
      {variant === 'inline' && atLimit && (
        <p className="mt-1.5 text-[12px] text-[var(--text-tertiary)]">Maximum {max} photos</p>
      )}
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT_PHOTO_ATTR}
        multiple
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />
      {lightboxIndex !== null && photos.length > 0 && (
        <PhotoLightbox
          photos={photos}
          initialIndex={Math.min(lightboxIndex, photos.length - 1)}
          onClose={() => setLightboxIndex(null)}
          onDelete={(photo) => setPhotoToDelete(photo)}
        />
      )}
      <DeletePhotoDialog
        open={photoToDelete !== null}
        onOpenChange={(open) => { if (!open) setPhotoToDelete(null); }}
        onConfirm={() => {
          if (photoToDelete) handleDelete(photoToDelete);
          setPhotoToDelete(null);
        }}
      />
    </>
  );

  if (variant === 'inline') return <div>{content}</div>;

  return (
    <Card>
      <CardContent>{content}</CardContent>
    </Card>
  );
}
