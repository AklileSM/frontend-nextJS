'use client';

import { useEffect, useState } from 'react';
import { getAccessToken } from '@/auth/authSession';

/** Annotation attachments are served by `/api/annotations/{id}/attachment`, which
 *  requires the bearer token. A plain `<img src>` can't send it (401), so fetch the
 *  image with the token and hand back a local object URL. Returns null while loading
 *  or on failure; the object URL is revoked when the source changes or on unmount. */
export function useAuthedImageUrl(url: string | null | undefined): { src: string | null; failed: boolean } {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setSrc(null);
    setFailed(false);
    if (!url) return;
    let objectUrl: string | null = null;
    let cancelled = false;
    const token = getAccessToken();
    fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then((res) => (res.ok ? res.blob() : Promise.reject(new Error(String(res.status)))))
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url]);

  return { src, failed };
}
