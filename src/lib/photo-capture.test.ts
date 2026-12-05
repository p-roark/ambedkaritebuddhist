import { afterEach, describe, expect, it, vi } from 'vitest';
import { LIMITS } from '@/lib/elections';
import { MAX_PHOTO_EDGE, canUploadAsIs, fitWithin, preparePhotoFile } from './photo-capture';

describe('fitWithin', () => {
  it('leaves small photos alone', () => {
    expect(fitWithin(1200, 900)).toEqual({ width: 1200, height: 900 });
  });

  it('shrinks the longest edge to the limit, keeping the shape', () => {
    expect(fitWithin(4032, 3024)).toEqual({ width: MAX_PHOTO_EDGE, height: 1500 });
    expect(fitWithin(3024, 4032)).toEqual({ width: 1500, height: MAX_PHOTO_EDGE });
  });

  it('never returns a zero size', () => {
    expect(fitWithin(10000, 1, 100)).toEqual({ width: 100, height: 1 });
  });
});

describe('canUploadAsIs', () => {
  it('accepts JPG and PNG within the limit', () => {
    expect(canUploadAsIs({ type: 'image/jpeg', size: 2_000_000 })).toBe(true);
    expect(canUploadAsIs({ type: 'image/png', size: LIMITS.photoBytes })).toBe(true);
  });

  it('needs shrinking or converting for big or other formats', () => {
    expect(canUploadAsIs({ type: 'image/jpeg', size: LIMITS.photoBytes + 1 })).toBe(false);
    expect(canUploadAsIs({ type: 'image/heic', size: 2_000_000 })).toBe(false);
    expect(canUploadAsIs({ type: 'image/jpeg', size: 0 })).toBe(false);
  });
});

describe('preparePhotoFile', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('keeps a normal JPG unchanged', async () => {
    const file = new File([new Uint8Array(1000)], 'me.jpg', { type: 'image/jpeg' });
    const result = await preparePhotoFile(file);
    expect(result).toEqual({ ok: true, file });
  });

  it('rejects files that are not images', async () => {
    const file = new File(['hello'], 'notes.pdf', { type: 'application/pdf' });
    expect(await preparePhotoFile(file)).toEqual({ ok: false, error: 'The photo must be a JPG or PNG file.' });
  });

  it('explains when a photo cannot be opened', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('decode failed')));
    const file = new File([new Uint8Array(10)], 'me.heic', { type: 'image/heic' });
    const result = await preparePhotoFile(file);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/could not be opened/);
  });

  it('converts other formats to a JPEG under the limit', async () => {
    const close = vi.fn();
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width: 4032, height: 3024, close }));
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      fillRect: vi.fn(),
      drawImage,
      fillStyle: '',
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (cb) {
      cb(new Blob([new Uint8Array(500_000)], { type: 'image/jpeg' }));
    });

    const result = await preparePhotoFile(new File([new Uint8Array(10)], 'IMG_1234.heic', { type: 'image/heic' }));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.file.type).toBe('image/jpeg');
      expect(result.file.name).toBe('IMG_1234.jpg');
    }
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, MAX_PHOTO_EDGE, 1500);
    expect(close).toHaveBeenCalled();
  });
});
