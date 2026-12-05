'use client';

import { useEffect, useRef, useState } from 'react';
import { shrinkToJpeg } from '@/lib/photo-capture';

type Props = {
  open: boolean;
  onClose: () => void;
  onCapture: (file: File) => void;
};

type Stage = 'starting' | 'live' | 'taken' | 'error';

const buttonPrimary =
  'px-5 py-2.5 rounded-full font-bold border-2 border-primary-blue bg-primary-blue text-white hover:bg-primary-blue/90 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-blue';
const buttonSecondary =
  'px-5 py-2.5 rounded-full font-bold border-2 border-primary-blue text-primary-blue hover:bg-primary-blue/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-blue';

/** Explains a camera error in plain words. */
function cameraErrorMessage(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return 'Camera access was blocked. Allow the camera in your browser settings, or close this and use “Choose a photo”.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError')
    return 'No camera was found on this device. Close this and use “Choose a photo” instead.';
  if (name === 'NotReadableError') return 'The camera is being used by another app. Close that app and try again.';
  return 'The camera could not be started. Close this and use “Choose a photo” instead.';
}

/**
 * Webcam window for laptops and desktops: live preview, take a photo, retake
 * or use it. The camera is switched off whenever the window closes.
 */
export function WebcamDialog({ open, onClose, onCapture }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [stage, setStage] = useState<Stage>('starting');
  const [error, setError] = useState('');
  const [shot, setShot] = useState<{ file: File; url: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Open/close the native dialog and start/stop the camera with it
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!open) {
      if (dialog.open) dialog.close();
      return;
    }
    if (!dialog.open) dialog.showModal();

    let cancelled = false;
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;
        setStage('live');
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(cameraErrorMessage(err));
        setStage('error');
      });

    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setStage('starting');
      setError('');
      setShot((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return null;
      });
    };
  }, [open]);

  const takePhoto = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    setBusy(true);
    const result = await shrinkToJpeg(video, video.videoWidth, video.videoHeight, 'webcam-photo.jpg');
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      setStage('error');
      return;
    }
    setShot({ file: result.file, url: URL.createObjectURL(result.file) });
    setStage('taken');
  };

  const retake = () => {
    setShot((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return null;
    });
    setStage('live');
  };

  const usePhoto = () => {
    if (!shot) return;
    onCapture(shot.file);
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="webcam-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="fixed inset-0 m-auto h-fit max-h-[95vh] overflow-y-auto w-[min(92vw,640px)] rounded-2xl p-0 shadow-xl backdrop:bg-black/60"
    >
      <div className="p-5 space-y-4">
        <h2 id="webcam-title" className="text-lg font-bold text-text-dark">
          Take a photo
        </h2>
        <p className="text-sm text-text-medium">Face the camera in good light, with your face clearly visible.</p>

        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-slate-900">
          {/* Mirrored like a mirror while live; the saved photo is not mirrored */}
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            aria-label="Live camera preview"
            className={`h-full w-full object-cover -scale-x-100 ${stage === 'live' ? '' : 'invisible'}`}
          />
          {stage === 'taken' && shot && (
            // eslint-disable-next-line @next/next/no-img-element -- local preview of the captured photo
            <img src={shot.url} alt="The photo you just took" className="absolute inset-0 h-full w-full object-cover" />
          )}
          {stage === 'starting' && (
            <p className="absolute inset-0 flex items-center justify-center text-white">Starting the camera…</p>
          )}
        </div>

        <div aria-live="polite">
          {stage === 'error' && (
            <p role="alert" className="text-base text-red-800">
              {error}
            </p>
          )}
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
          <button type="button" onClick={onClose} className={buttonSecondary}>
            Cancel
          </button>
          {stage === 'live' && (
            <button type="button" onClick={takePhoto} disabled={busy} className={buttonPrimary}>
              {busy ? 'Saving…' : 'Take photo'}
            </button>
          )}
          {stage === 'taken' && (
            <>
              <button type="button" onClick={retake} className={buttonSecondary}>
                Retake
              </button>
              <button type="button" onClick={usePhoto} className={buttonPrimary}>
                Use this photo
              </button>
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}
