export interface AppVersionManifest {
  version: string;
  buildTime?: string;
  channel?: string;
  minSupportedVersion?: string;
  mandatory?: boolean;
  hostingUrl?: string;
  releaseNotes?: string[];
  sourceUrl?: string;
}

const RAW_INSTALLED_VERSION =
  typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '';
const RAW_BUILD_TIME =
  typeof __APP_BUILD_TIME__ !== 'undefined' ? __APP_BUILD_TIME__ : '';

export const INSTALLED_APP_VERSION = normalizeVersion(RAW_INSTALLED_VERSION);
export const INSTALLED_BUILD_TIME = RAW_BUILD_TIME;

export const REMOTE_VERSION_ENDPOINT = '/app-version.json';
export const FIREBASE_HOSTING_VERSION_URL =
  'https://su-i-maizare-3fc63.web.app/app-version.json';

export function normalizeVersion(value: string | null | undefined): string {
  if (!value || typeof value !== 'string') return '';
  return value.trim().replace(/^v/i, '');
}

export function isValidVersion(value: string | null | undefined): boolean {
  const clean = normalizeVersion(value);
  return /^\d+(\.\d+){1,2}(-[0-9A-Za-z.-]+)?$/.test(clean);
}

export function formatVersionDisplay(value: string | null | undefined): string {
  const clean = normalizeVersion(value);
  if (!clean) return '—';
  return isValidVersion(clean) ? `v${clean}` : clean;
}

/**
 * Compares two semantic version strings (e.g. "1.2.0" vs "1.10.0").
 * Returns > 0 if a > b, < 0 if a < b, and 0 if equal.
 */
export function compareVersions(a: string, b: string): number {
  const cleanA = normalizeVersion(a);
  const cleanB = normalizeVersion(b);

  const [coreA, preA] = cleanA.split('-', 2);
  const [coreB, preB] = cleanB.split('-', 2);

  const partsA = coreA.split('.').map((p) => Number.parseInt(p, 10) || 0);
  const partsB = coreB.split('.').map((p) => Number.parseInt(p, 10) || 0);
  const maxLen = Math.max(partsA.length, partsB.length);

  for (let i = 0; i < maxLen; i++) {
    const segA = partsA[i] ?? 0;
    const segB = partsB[i] ?? 0;
    if (segA > segB) return 1;
    if (segA < segB) return -1;
  }

  // Handle prerelease ordering (1.0.0 > 1.0.0-beta.1)
  if (!preA && preB) return 1;
  if (preA && !preB) return -1;
  if (preA && preB) {
    if (preA > preB) return 1;
    if (preA < preB) return -1;
  }

  return 0;
}

export function isNewerVersion(remoteVersion: string, installedVersion: string): boolean {
  if (!isValidVersion(remoteVersion) || !isValidVersion(installedVersion)) {
    return false;
  }
  return compareVersions(remoteVersion, installedVersion) > 0;
}

async function fetchManifestFromUrl(
  url: string,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<AppVersionManifest> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

  const handleExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', handleExternalAbort, { once: true });
    }
  }

  try {
    const separator = url.includes('?') ? '&' : '?';
    const bustUrl = `${url}${separator}_t=${Date.now()}`;

    const response = await fetch(bustUrl, {
      method: 'GET',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`Version server returned HTTP ${response.status}.`);
    }

    const contentType = response.headers.get('content-type') || '';
    const text = await response.text();
    const trimmed = text.trim();

    if (
      !contentType.toLowerCase().includes('application/json') &&
      (trimmed.startsWith('<!doctype') || trimmed.startsWith('<html') || trimmed.startsWith('<'))
    ) {
      throw new Error(
        'app-version.json is not yet deployed on this host (received HTML fallback instead of JSON).'
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error('Remote version manifest contains invalid JSON.');
    }

    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Remote version manifest format is invalid.');
    }

    const record = parsed as Record<string, unknown>;
    const version = normalizeVersion(typeof record.version === 'string' ? record.version : '');

    if (!isValidVersion(version)) {
      throw new Error('Remote version manifest is missing a valid version number.');
    }

    return {
      version,
      buildTime: typeof record.buildTime === 'string' ? record.buildTime : undefined,
      channel: typeof record.channel === 'string' ? record.channel : undefined,
      minSupportedVersion:
        typeof record.minSupportedVersion === 'string' ? record.minSupportedVersion : undefined,
      mandatory: Boolean(record.mandatory),
      hostingUrl: typeof record.hostingUrl === 'string' ? record.hostingUrl : undefined,
      releaseNotes: Array.isArray(record.releaseNotes)
        ? record.releaseNotes.filter((n): n is string => typeof n === 'string' && n.trim().length > 0)
        : [],
      sourceUrl: url,
    };
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Update check timed out. Please verify your internet connection.');
    }
    throw err instanceof Error ? err : new Error('Failed to fetch remote version manifest.');
  } finally {
    window.clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', handleExternalAbort);
    }
  }
}

/**
 * Fetches the latest app-version.json with cache: 'no-store'.
 * Checks same-origin /app-version.json first, and falls back to the
 * Firebase Hosting URL only if the current host does not yet serve JSON.
 */
export async function fetchRemoteVersionManifest(options?: {
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<AppVersionManifest> {
  const timeoutMs = options?.timeoutMs ?? 12000;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('No internet connection detected. Reconnect and retry checking for updates.');
  }

  try {
    return await fetchManifestFromUrl(REMOTE_VERSION_ENDPOINT, timeoutMs, options?.signal);
  } catch (sameOriginError) {
    const isSameOriginHosting =
      typeof window !== 'undefined' &&
      window.location.origin === 'https://su-i-maizare-3fc63.web.app';

    if (!isSameOriginHosting) {
      try {
        return await fetchManifestFromUrl(FIREBASE_HOSTING_VERSION_URL, timeoutMs, options?.signal);
      } catch {
        throw sameOriginError;
      }
    }

    throw sameOriginError;
  }
}
