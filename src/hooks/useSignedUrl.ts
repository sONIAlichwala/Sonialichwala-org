import { useEffect, useState } from 'react';
import { getSignedPhotoUrl } from '../lib/storage';

export function useSignedUrl(storagePath: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!storagePath) {
      setUrl(null);
      return;
    }
    getSignedPhotoUrl(storagePath).then((res) => {
      if (active) setUrl(res);
    });
    return () => {
      active = false;
    };
  }, [storagePath]);

  return url;
}
