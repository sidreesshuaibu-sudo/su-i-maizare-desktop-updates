import React, { useState, useEffect, useMemo } from 'react';
import { ref, getDownloadURL, getStorage } from 'firebase/storage';
import { app, storage } from '../../firebase';
import { ShoppingBag } from 'lucide-react';

interface ProductImageFrameProps {
  src?: string;
  alt: string;
  priority?: boolean;
  fit?: 'cover' | 'contain';
  className?: string;
}

const LOCAL_ASSET_PREFIXES = ['/assets/', '/pwa-', '/icon', '/apple-touch-icon', '/favicon'];

function normalizeImageSource(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';

  if (trimmed.startsWith('data:image')) {
    return trimmed.replace(/[\r\n\s]+/g, '');
  }
  if (trimmed.startsWith('/9j/')) {
    return `data:image/jpeg;base64,${trimmed.replace(/[\r\n\s]+/g, '')}`;
  }
  if (trimmed.startsWith('iVBORw0KGgo')) {
    return `data:image/png;base64,${trimmed.replace(/[\r\n\s]+/g, '')}`;
  }
  if (trimmed.startsWith('UklGR')) {
    return `data:image/webp;base64,${trimmed.replace(/[\r\n\s]+/g, '')}`;
  }
  if (trimmed.startsWith('//')) {
    return `https:${trimmed}`;
  }
  return trimmed;
}

function isLocalPublicAsset(src: string): boolean {
  return LOCAL_ASSET_PREFIXES.some((prefix) => src.startsWith(prefix));
}

function isDirectBrowserUrl(src: string): boolean {
  return (
    src.startsWith('http://') ||
    src.startsWith('https://') ||
    src.startsWith('data:') ||
    src.startsWith('blob:') ||
    isLocalPublicAsset(src)
  );
}

interface StorageRefTarget {
  bucket?: string;
  path: string;
}

/**
 * Extracts bucket & object path from gs:// URIs, Firebase Storage HTTPS download URLs,
 * Google Cloud Storage URLs, or relative storage paths.
 */
function parseFirebaseStorageTarget(src: string): StorageRefTarget | null {
  if (!src) return null;

  // 1. gs://bucket/path/to/file
  if (src.startsWith('gs://')) {
    const withoutScheme = src.slice(5);
    const firstSlash = withoutScheme.indexOf('/');
    if (firstSlash === -1) return null;
    const bucket = withoutScheme.slice(0, firstSlash);
    const path = withoutScheme.slice(firstSlash + 1);
    return path ? { bucket, path } : null;
  }

  // 2. https://firebasestorage.googleapis.com/v0/b/<bucket>/o/<encodedPath>...
  if (src.includes('firebasestorage.googleapis.com')) {
    try {
      const parsed = new URL(src);
      const match = parsed.pathname.match(/\/v0\/b\/([^/]+)\/o\/(.+)/);
      if (match && match[1] && match[2]) {
        return {
          bucket: match[1],
          path: decodeURIComponent(match[2]),
        };
      }
    } catch {}
  }

  // 3. https://<bucket>.firebasestorage.app/o/<encodedPath> or https://storage.googleapis.com/<bucket>/<path>
  if (src.includes('firebasestorage.app') || src.includes('storage.googleapis.com')) {
    try {
      const parsed = new URL(src);
      if (parsed.hostname.endsWith('firebasestorage.app')) {
        const match = parsed.pathname.match(/\/o\/(.+)/);
        if (match && match[1]) {
          return {
            bucket: parsed.hostname,
            path: decodeURIComponent(match[1]),
          };
        }
      } else if (parsed.hostname === 'storage.googleapis.com') {
        const parts = parsed.pathname.replace(/^\/+/, '').split('/');
        if (parts.length >= 2) {
          return {
            bucket: parts[0],
            path: decodeURIComponent(parts.slice(1).join('/')),
          };
        }
      }
    } catch {}
  }

  // 4. Relative storage path (e.g. users/.../products/...)
  if (!isDirectBrowserUrl(src)) {
    const cleanPath = src.replace(/^\/+/, '');
    if (cleanPath) {
      return { path: cleanPath };
    }
  }

  return null;
}

async function resolveStorageDownloadUrl(target: StorageRefTarget): Promise<string> {
  const candidateStorages = [storage];

  if (target.bucket) {
    const cleanBucket = target.bucket.replace(/^gs:\/\//, '');
    try {
      candidateStorages.unshift(getStorage(app, `gs://${cleanBucket}`));
    } catch {}

    // Also try toggling .appspot.com <-> .firebasestorage.app if bucket domain migrated
    if (cleanBucket.endsWith('.appspot.com')) {
      const altBucket = cleanBucket.replace(/\.appspot\.com$/, '.firebasestorage.app');
      try {
        candidateStorages.push(getStorage(app, `gs://${altBucket}`));
      } catch {}
    } else if (cleanBucket.endsWith('.firebasestorage.app')) {
      const altBucket = cleanBucket.replace(/\.firebasestorage\.app$/, '.appspot.com');
      try {
        candidateStorages.push(getStorage(app, `gs://${altBucket}`));
      } catch {}
    }
  }

  let lastErr: unknown;
  for (const st of candidateStorages) {
    try {
      const url = await getDownloadURL(ref(st, target.path));
      if (url) return url;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('Unable to resolve Firebase Storage URL');
}

/**
 * Resolves and displays actual Firebase product images (HTTPS download URLs,
 * gs:// Storage URIs, relative storage paths, or embedded data:image URLs)
 * with automatic Storage URL recovery before falling back to a clean placeholder.
 */
export const ProductImageFrame: React.FC<ProductImageFrameProps> = ({
  src,
  alt,
  priority = false,
  fit = 'cover',
  className = '',
}) => {
  const cleanSrc = useMemo(() => normalizeImageSource(src), [src]);
  const directInitially = useMemo(() => isDirectBrowserUrl(cleanSrc), [cleanSrc]);

  const [resolvedSrc, setResolvedSrc] = useState<string>(() => (directInitially ? cleanSrc : ''));
  const [isResolving, setIsResolving] = useState<boolean>(() => Boolean(cleanSrc && !directInitially));
  const [retryCount, setRetryCount] = useState(0);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setRetryCount(0);
    setHasError(false);

    if (!cleanSrc) {
      setResolvedSrc('');
      setIsResolving(false);
      return;
    }

    if (isDirectBrowserUrl(cleanSrc)) {
      // Ensure Firebase Storage API URLs include ?alt=media so browser fetches image bytes instead of JSON metadata
      let finalDirect = cleanSrc;
      if (
        finalDirect.includes('firebasestorage.googleapis.com') &&
        finalDirect.includes('/o/') &&
        !finalDirect.includes('alt=media')
      ) {
        finalDirect += (finalDirect.includes('?') ? '&' : '?') + 'alt=media';
      }
      setResolvedSrc(finalDirect);
      setIsResolving(false);
      return;
    }

    // Asynchronous Firebase Storage resolution (gs:// or relative storage object path)
    setResolvedSrc('');
    setIsResolving(true);
    const target = parseFirebaseStorageTarget(cleanSrc);
    if (!target) {
      setIsResolving(false);
      setHasError(true);
      return;
    }

    resolveStorageDownloadUrl(target)
      .then((url) => {
        if (!cancelled) {
          setHasError(false);
          setRetryCount(0);
          setResolvedSrc(url);
          setIsResolving(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setResolvedSrc('');
          setHasError(true);
          setIsResolving(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [cleanSrc]);

  // Show subtle neutral loading skeleton while resolving a Storage URI (never flash error placeholder prematurely)
  if (isResolving) {
    return (
      <div
        className={`w-full h-full bg-slate-100 dark:bg-[#0B132B] animate-pulse flex items-center justify-center ${className}`}
        aria-label={`Loading ${alt}`}
      />
    );
  }

  // Clean, attractive placeholder ONLY when product genuinely has no image or failed unrecoverably
  if (!resolvedSrc || hasError) {
    return (
      <div
        className={`w-full h-full flex flex-col items-center justify-center p-4 text-center bg-gradient-to-br from-slate-100 via-slate-50 to-amber-50/50 dark:from-[#0B132B] dark:via-[#0B132B] dark:to-[#070B14] ${className}`}
      >
        <div className="w-12 h-12 rounded-2xl bg-[#0B132B] dark:bg-amber-500/15 border border-amber-500/40 flex items-center justify-center mb-2.5 shadow-sm">
          <ShoppingBag className="w-5 h-5 text-amber-400" />
        </div>
        <span className="text-xs font-extrabold text-[#070B14] dark:text-amber-200 line-clamp-2 max-w-[150px] leading-snug">
          {alt}
        </span>
        <span className="text-[10px] font-semibold text-slate-400 dark:text-slate-500 mt-1">
          No image uploaded
        </span>
      </div>
    );
  }

  const isDataOrBlob = resolvedSrc.startsWith('data:') || resolvedSrc.startsWith('blob:');
  const isFirebaseHost =
    resolvedSrc.includes('firebasestorage.googleapis.com') ||
    resolvedSrc.includes('firebasestorage.app') ||
    resolvedSrc.includes('storage.googleapis.com');

  const handleImageError = async () => {
    if (retryCount === 0 && !isDataOrBlob) {
      setRetryCount(1);
      const storageTarget = parseFirebaseStorageTarget(resolvedSrc);
      if (storageTarget) {
        try {
          setIsResolving(true);
          const freshUrl = await resolveStorageDownloadUrl(storageTarget);
          if (freshUrl && freshUrl !== resolvedSrc) {
            setHasError(false);
            setResolvedSrc(freshUrl);
            setIsResolving(false);
            return;
          }
        } catch {
          // Fall through to standard retry / placeholder
        } finally {
          setIsResolving(false);
        }
      }
      return;
    }
    setHasError(true);
  };

  return (
    <img
      key={`${resolvedSrc.slice(0, 64)}-${retryCount}`}
      src={resolvedSrc}
      alt={alt}
      loading={priority || isDataOrBlob ? 'eager' : 'lazy'}
      decoding="async"
      referrerPolicy={isDataOrBlob || isFirebaseHost || retryCount > 0 ? undefined : 'no-referrer'}
      onError={handleImageError}
      className={`w-full h-full ${fit === 'contain' ? 'object-contain' : 'object-cover'} ${className}`}
    />
  );
};
