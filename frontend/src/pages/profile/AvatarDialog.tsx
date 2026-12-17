import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { FormError } from '../../auth/AuthUi';

const ACCEPTED = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_INPUT_BYTES = 10 * 1024 * 1024; // the picked file; it is shrunk before upload
const OUTPUT_SIZE = 256; // pixels; avatars are never shown larger than this

async function toSquareBlob(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    const side = Math.min(bitmap.width, bitmap.height);
    const sx = (bitmap.width - side) / 2;
    const sy = (bitmap.height - side) / 2;
    const canvas = document.createElement('canvas');
    canvas.width = OUTPUT_SIZE;
    canvas.height = OUTPUT_SIZE;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas is not available.');
    context.drawImage(bitmap, sx, sy, side, side, 0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('Could not encode the image.'))),
        'image/webp',
        0.85,
      ),
    );
  } finally {
    bitmap.close();
  }
}

interface AvatarDialogProps {
  open: boolean;
  onClose: () => void;
  current: ReactNode;
  hasPhoto: boolean;
  busy: boolean;
  error: string | null;
  onUpload: (image: Blob) => void;
  onRemove: () => void;
}

export function AvatarDialog({
  open,
  onClose,
  current,
  hasPhoto,
  busy,
  error,
  onUpload,
  onRemove,
}: AvatarDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<{ blob: Blob; url: string } | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  // Pressing escape to close
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  // Free the preview image whenever it is replaced or the dialog goes away.
  useEffect(() => {
    if (!picked) return;
    return () => URL.revokeObjectURL(picked.url);
  }, [picked]);

  function handleClosed() {
    setPicked(null);
    setLocalError(null);
    onClose();
  }

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ''; // lets the same file be chosen again after an error
    if (!file) return;
    setLocalError(null);
    if (!ACCEPTED.includes(file.type)) {
      setLocalError('Choose a PNG, JPEG or WebP image.');
      return;
    }
    if (file.size > MAX_INPUT_BYTES) {
      setLocalError('That image is larger than 10 MB. Choose a smaller one.');
      return;
    }
    try {
      const blob = await toSquareBlob(file);
      setPicked({ blob, url: URL.createObjectURL(blob) });
    } catch {
      setLocalError('That image could not be read. Try a different file.');
    }
  }

  const message = localError ?? error;

  return (
    <dialog
      ref={dialog}
      aria-labelledby="avatar-dialog-title"
      onClose={handleClosed}
      onCancel={(event) => {
        if (busy) event.preventDefault(); // Esc does nothing mid-upload
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) event.currentTarget.close();
      }}
      className="m-auto w-[min(92vw,26rem)] rounded-[22px] border border-line bg-[rgba(11,12,17,.86)] p-0 text-ink shadow-[0_28px_72px_rgba(0,0,0,.5)] backdrop-blur-xl backdrop:bg-black/50 backdrop:backdrop-blur-sm"
    >
      <div className="p-6">
        <h2 id="avatar-dialog-title" className="font-display text-xl font-bold tracking-tight">
          Profile photo
        </h2>
        <p className="mt-1 text-sm text-muted">
          PNG, JPEG or WebP. Other players see your photo in trades and chats.
        </p>

        <div className="mt-6 flex justify-center">
          {picked ? (
            <img
              src={picked.url}
              alt="Preview of your new profile photo"
              className="h-36 w-36 rounded-full object-cover"
            />
          ) : (
            current
          )}
        </div>

        <input
          ref={input}
          type="file"
          accept={ACCEPTED.join(',')}
          hidden
          onChange={(event) => void pick(event)}
        />

        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {picked ? (
            <button
              type="button"
              disabled={busy}
              className="button button-primary disabled:cursor-not-allowed"
              onClick={() => onUpload(picked.blob)}
            >
              {busy ? 'Saving…' : 'Save photo'}
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              className="button button-primary disabled:cursor-not-allowed"
              onClick={() => input.current?.click()}
            >
              Choose photo
            </button>
          )}
          {picked && (
            <button
              type="button"
              disabled={busy}
              className="button button-secondary disabled:cursor-not-allowed"
              onClick={() => input.current?.click()}
            >
              Choose a different photo
            </button>
          )}
          {hasPhoto && !picked && (
            <button
              type="button"
              disabled={busy}
              className="button button-secondary disabled:cursor-not-allowed"
              onClick={onRemove}
            >
              {busy ? 'Removing…' : 'Remove photo'}
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            className="button button-secondary disabled:cursor-not-allowed"
            onClick={() => dialog.current?.close()}
          >
            Cancel
          </button>
        </div>

        {message && (
          <div className="mt-4" role="alert">
            <FormError>
              <span key={message}>{message}</span>
            </FormError>
          </div>
        )}
      </div>
    </dialog>
  );
}
