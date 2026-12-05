/**
 * Browser helpers for nomination photos: shrink big phone or webcam photos
 * into a JPEG that passes the 5 MB server limit.
 */
import { LIMITS, PHOTO_TYPES } from '@/lib/elections';

/** Longest edge of a resized photo, in pixels. Plenty for a candidate profile and ElectionBuddy. */
export const MAX_PHOTO_EDGE = 2000;
/** JPEG qualities tried in order until the photo is small enough. */
export const JPEG_QUALITIES = [0.9, 0.8, 0.7, 0.6] as const;

/** Scales width × height down (never up) so the longest edge is at most `maxEdge`. */
export function fitWithin(width: number, height: number, maxEdge: number = MAX_PHOTO_EDGE): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxEdge || longest === 0) return { width, height };
  const scale = maxEdge / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** True when a file can be uploaded as it is (JPG/PNG within the size limit). */
export function canUploadAsIs(file: { type: string; size: number }): boolean {
  return (PHOTO_TYPES as readonly string[]).includes(file.type) && file.size > 0 && file.size <= LIMITS.photoBytes;
}

export type PreparedPhoto = { ok: true; file: File } | { ok: false; error: string };

const UNREADABLE =
  'This photo could not be opened. Please try another photo, or save it as a JPG first.';

/** Draws an image source onto a canvas of the given size and encodes it as JPEG. */
function encodeJpeg(source: CanvasImageSource, width: number, height: number, quality: number): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.resolve(null);
  // White background so transparent PNGs don't turn black
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
}

/**
 * Shrinks an image source (decoded photo or webcam frame) to a JPEG under the
 * upload limit, trying lower qualities and then a smaller size if needed.
 */
export async function shrinkToJpeg(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  name = 'photo.jpg',
): Promise<PreparedPhoto> {
  for (const maxEdge of [MAX_PHOTO_EDGE, 1400]) {
    const { width, height } = fitWithin(sourceWidth, sourceHeight, maxEdge);
    for (const quality of JPEG_QUALITIES) {
      const blob = await encodeJpeg(source, width, height, quality);
      if (!blob) return { ok: false, error: UNREADABLE };
      if (blob.size <= LIMITS.photoBytes) return { ok: true, file: new File([blob], name, { type: 'image/jpeg' }) };
    }
  }
  return { ok: false, error: 'The photo must be smaller than 5 MB. Try a smaller copy of it.' };
}

/**
 * Gets a chosen or camera photo ready to upload: JPG/PNG under 5 MB are kept as
 * they are; anything bigger or in another format (e.g. HEIC, WebP) is turned
 * into a JPEG, keeping the phone's rotation.
 */
export async function preparePhotoFile(file: File): Promise<PreparedPhoto> {
  if (canUploadAsIs(file)) return { ok: true, file };
  if (file.size === 0) return { ok: false, error: 'Add a photo of yourself with a clear view of your face.' };
  if (file.type && !file.type.startsWith('image/')) return { ok: false, error: 'The photo must be a JPG or PNG file.' };
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    try {
      const base = file.name.replace(/\.[^.]+$/, '') || 'photo';
      return await shrinkToJpeg(bitmap, bitmap.width, bitmap.height, `${base}.jpg`);
    } finally {
      bitmap.close();
    }
  } catch {
    return { ok: false, error: UNREADABLE };
  }
}

/** True on phones and tablets, where "Take a photo" should open the device camera app. */
export function prefersCameraApp(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(pointer: coarse)').matches;
}

/** True when the browser can show a live webcam (laptops and desktops). */
export function canUseWebcam(): boolean {
  return typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
}
