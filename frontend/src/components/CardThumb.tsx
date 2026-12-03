import { useState } from 'react';

/** Scryfall serves several sizes at the same path; thumbnails use the small one. */
export function cardImage(url: string | null | undefined, size: 'small' | 'normal' | 'large') {
  if (!url) return null;
  return url.replace('cards.scryfall.io/normal/', `cards.scryfall.io/${size}/`);
}

/**
 * Card picture with a plain placeholder when there is no image or it fails to load.
 * Give it a key of the image URL so a new card resets the failed state.
 */
export function CardThumb({
  url,
  name,
  className,
}: {
  url: string | null | undefined;
  name: string;
  className: string;
}) {
  const [failed, setFailed] = useState(false);
  const src = cardImage(url, 'small');
  if (!src || failed) {
    return (
      <div
        aria-hidden="true"
        className={`${className} flex items-center justify-center rounded-md border border-line bg-white/5 font-display text-lg text-subtle`}
      >
        {name.charAt(0)}
      </div>
    );
  }
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className={`${className} rounded-md bg-[#121318] object-cover`}
    />
  );
}
