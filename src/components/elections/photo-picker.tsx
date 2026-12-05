'use client';

import { useRef, useState } from 'react';
import { canUseWebcam, preparePhotoFile, prefersCameraApp } from '@/lib/photo-capture';
import { WebcamDialog } from './webcam-dialog';

type Props = {
  /** id for the first button, so the field label and error summary point at it */
  id: string;
  describedBy?: string;
  invalid: boolean;
  previewUrl: string | null;
  onPhoto: (file: File | null, problem: string | null) => void;
};

const buttonPrimary =
  'scroll-mt-28 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl font-semibold border-2 border-primary-blue bg-primary-blue text-white hover:bg-primary-blue/90 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-blue';
const buttonSecondary =
  'inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl font-semibold border-2 border-primary-blue text-primary-blue bg-white hover:bg-primary-blue/5 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-blue';

/**
 * Nomination photo field: "Take a photo" (phone camera app, or a webcam window
 * on laptops) and "Choose a photo" (gallery or files). Large photos are shrunk
 * to a JPEG under 5 MB before upload.
 */
export function PhotoPicker({ id, describedBy, invalid, previewUrl, onPhoto }: Props) {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [webcamOpen, setWebcamOpen] = useState(false);
  const [preparing, setPreparing] = useState(false);

  const handleFile = async (file: File | null | undefined) => {
    if (!file) return;
    setPreparing(true);
    const result = await preparePhotoFile(file);
    setPreparing(false);
    if (result.ok) onPhoto(result.file, null);
    else onPhoto(null, result.error);
  };

  const takePhoto = () => {
    // Phones and tablets: open the camera app. Laptops: the webcam window.
    if (!prefersCameraApp() && canUseWebcam()) setWebcamOpen(true);
    else cameraInputRef.current?.click();
  };

  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-4">
      {previewUrl && !invalid ? (
        // eslint-disable-next-line @next/next/no-img-element -- local preview of the chosen file
        <img src={previewUrl} alt="Preview of your photo" className="h-32 w-32 rounded-xl object-cover border border-slate-200" />
      ) : (
        <div aria-hidden="true" className="h-32 w-32 rounded-xl border-2 border-dashed border-slate-300 flex items-center justify-center text-4xl text-slate-300">
          🪷
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row">
        <button
          id={id}
          type="button"
          onClick={takePhoto}
          disabled={preparing}
          aria-describedby={describedBy}
          className={buttonPrimary}
        >
          <span aria-hidden="true">📷</span> Take a photo
        </button>
        <button type="button" onClick={() => fileInputRef.current?.click()} disabled={preparing} className={buttonSecondary}>
          <span aria-hidden="true">🖼️</span> {previewUrl && !invalid ? 'Choose a different photo' : 'Choose a photo'}
        </button>
        {preparing && (
          <p role="status" className="self-center text-sm text-text-medium">
            Preparing your photo…
          </p>
        )}
      </div>

      {/* Hidden inputs: capture="user" opens the front camera on phones */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="user"
        tabIndex={-1}
        aria-hidden="true"
        className="hidden"
        onChange={(e) => {
          void handleFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        tabIndex={-1}
        aria-hidden="true"
        className="hidden"
        onChange={(e) => {
          void handleFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      <WebcamDialog open={webcamOpen} onClose={() => setWebcamOpen(false)} onCapture={(file) => onPhoto(file, null)} />
    </div>
  );
}
