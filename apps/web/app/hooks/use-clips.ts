import { useEffect, useState } from 'react';
import type { Clip } from '@nomol/core/recording/clip';
import { deleteClip, loadClips, saveClip } from '~/lib/recording/clip-store.client';

/**
 * All clips, newest first: kept in IndexedDB until deleted by hand (they're test footage too).
 */
export default function useClips() {
  const [clips, setClips] = useState<Clip[]>([]);

  useEffect(() => {
    let cancelled = false;
    // Otherwise the browser may clear the clips when the device runs low on space.
    void navigator.storage?.persist?.().catch(() => {});
    loadClips()
      .then((stored) => {
        if (cancelled) return stored.forEach((clip) => URL.revokeObjectURL(clip.url));
        // Clips recorded while loading come first; the list stays newest-first.
        setClips((recorded) => [...recorded, ...stored]);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  function add(clip: Clip, video: Blob) {
    setClips((previous) => [clip, ...previous]);
    // A full or blocked storage only means the clip won't survive a reload.
    void saveClip(clip, video).catch(() => {});
  }

  /** Returns the clips left. */
  function remove(clip: Clip): Clip[] {
    const remaining = clips.filter((other) => other.id !== clip.id);
    URL.revokeObjectURL(clip.url);
    void deleteClip(clip.id).catch(() => {});
    setClips(remaining);
    return remaining;
  }

  function removeAll() {
    for (const clip of clips) {
      URL.revokeObjectURL(clip.url);
      void deleteClip(clip.id).catch(() => {});
    }
    setClips([]);
  }

  return { clips, add, remove, removeAll };
}
