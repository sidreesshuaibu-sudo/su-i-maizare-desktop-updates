import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { RefreshCw } from 'lucide-react';
import { AppUpdateModal, AppUpdatePlatform, AppUpdateStatus } from './AppUpdateModal';
import {
  INSTALLED_APP_VERSION,
  compareVersions,
  fetchRemoteVersionManifest,
  isNewerVersion,
  normalizeVersion,
} from '../utils/appVersion';
import { ElectronUpdateStatusPayload } from '../vite-env';

const PWA_UPDATE_EVENT = 'su-pwa-update-available';

interface AppUpdateContextValue {
  status: AppUpdateStatus;
  isModalOpen: boolean;
  openUpdateModal: () => void;
  closeUpdateModal: () => void;
  checkForUpdates: () => Promise<void>;
  downloadAndUpdate: () => Promise<void>;
  restartAndInstall: () => Promise<void>;
}

function detectPlatform(): AppUpdatePlatform {
  if (typeof window === 'undefined') return 'web';
  if (window.electronAPI) return 'electron';
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return isStandalone ? 'pwa' : 'web';
}

function createInitialStatus(): AppUpdateStatus {
  return {
    state: 'idle',
    platform: detectPlatform(),
    isChecking: false,
    updateAvailable: false,
    downloadProgress: 0,
    downloadStage: null,
    downloading: false,
    downloadComplete: false,
    errorMessage: null,
    statusMessage: null,
    currentVersion: INSTALLED_APP_VERSION || '0.0.0',
    latestVersion: null,
    lastCheckedAt: null,
    remoteBuildTime: null,
    releaseNotes: [],
    hasWaitingWorker: false,
  };
}

function waitForWorkerInstalled(
  worker: ServiceWorker,
  onProgress: (pct: number, stage: string) => void,
  timeoutMs = 20000
): Promise<'installed' | 'redundant' | 'timeout'> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: 'installed' | 'redundant' | 'timeout') => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      worker.removeEventListener('statechange', handleStateChange);
      resolve(result);
    };

    const handleStateChange = () => {
      if (worker.state === 'installing') {
        onProgress(45, 'Downloading updated app files...');
      } else if (worker.state === 'installed') {
        onProgress(100, 'Update package downloaded and verified.');
        finish('installed');
      } else if (worker.state === 'activated') {
        onProgress(100, 'New version activated.');
        finish('installed');
      } else if (worker.state === 'redundant') {
        finish('redundant');
      }
    };

    const timeoutId = window.setTimeout(() => finish('timeout'), timeoutMs);
    worker.addEventListener('statechange', handleStateChange);

    if (worker.state === 'installed' || worker.state === 'activated') {
      onProgress(100, 'Update package downloaded and verified.');
      finish('installed');
    } else if (worker.state === 'redundant') {
      finish('redundant');
    } else if (worker.state === 'installing') {
      onProgress(40, 'Downloading updated app files...');
    }
  });
}

async function clearWorkboxPrecacheOnly(): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const keys = await window.caches.keys();
    const precacheKeys = keys.filter(
      (key) => key.startsWith('workbox-precache') || key.includes('precache')
    );
    await Promise.all(precacheKeys.map((key) => window.caches.delete(key)));
  } catch {
    // Non-fatal: reload will still fetch fresh network HTML
  }
}

const AppUpdateContext = createContext<AppUpdateContextValue | null>(null);

export const AppUpdateProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [status, setStatus] = useState<AppUpdateStatus>(createInitialStatus);
  const checkInFlightRef = useRef(false);
  const downloadTimeoutRef = useRef<number | null>(null);
  const currentVersionRef = useRef<string>(INSTALLED_APP_VERSION);
  const updateStateRef = useRef<AppUpdateStatus['state']>('idle');

  useEffect(() => {
    currentVersionRef.current = status.currentVersion;
  }, [status.currentVersion]);

  useEffect(() => {
    updateStateRef.current = status.state;
  }, [status.state]);

  const clearDownloadTimeout = useCallback(() => {
    if (downloadTimeoutRef.current !== null) {
      window.clearTimeout(downloadTimeoutRef.current);
      downloadTimeoutRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearDownloadTimeout();
  }, [clearDownloadTimeout]);

  // Shared listener for Electron IPC events and waiting PWA service worker detection
  useEffect(() => {
    const platform = detectPlatform();
    const api = window.electronAPI;
    let cleanupElectronListener: (() => void) | undefined;

    if (api) {
      if (api.onUpdateStatus) {
        const maybeUnsub = api.onUpdateStatus((eventData: ElectronUpdateStatusPayload) => {
          if (!eventData) return;

          if (
            eventData.downloading === false ||
            eventData.downloadComplete ||
            eventData.errorMessage
          ) {
            clearDownloadTimeout();
          }

          setStatus((prev) => {
            const nextVersion = eventData.currentVersion
              ? normalizeVersion(eventData.currentVersion)
              : prev.currentVersion;
            const nextLatest = eventData.latestVersion
              ? normalizeVersion(eventData.latestVersion)
              : prev.latestVersion;

            let nextState = prev.state;
            if (eventData.errorMessage) {
              nextState = 'error';
            } else if (eventData.downloadComplete) {
              nextState = 'ready';
            } else if (eventData.downloading) {
              nextState = 'downloading';
            } else if (eventData.isChecking) {
              nextState = 'checking';
            } else if (eventData.updateAvailable) {
              nextState = 'available';
            }

            return {
              ...prev,
              platform: 'electron',
              state: nextState,
              currentVersion: nextVersion,
              latestVersion: nextLatest,
              isChecking: eventData.isChecking ?? prev.isChecking,
              updateAvailable: eventData.updateAvailable ?? prev.updateAvailable,
              downloading: eventData.downloading ?? prev.downloading,
              downloadComplete: eventData.downloadComplete ?? prev.downloadComplete,
              downloadProgress:
                typeof eventData.downloadProgress === 'number'
                  ? eventData.downloadProgress
                  : prev.downloadProgress,
              errorMessage:
                eventData.errorMessage !== undefined ? eventData.errorMessage : prev.errorMessage,
              statusMessage:
                eventData.statusMessage !== undefined
                  ? eventData.statusMessage
                  : prev.statusMessage,
              releaseNotes: Array.isArray(eventData.releaseNotes)
                ? eventData.releaseNotes
                : prev.releaseNotes,
            };
          });
        });
        if (typeof maybeUnsub === 'function') {
          cleanupElectronListener = maybeUnsub;
        }
      }

      if (api.getAppVersion) {
        api
          .getAppVersion()
          .then((ver) => {
            const normalized = normalizeVersion(ver);
            if (normalized) {
              currentVersionRef.current = normalized;
              setStatus((prev) => ({
                ...prev,
                platform: 'electron',
                currentVersion: normalized,
              }));
            }
          })
          .catch(() => {
            // Keep build-time package.json version
          });
      }

      return () => {
        if (cleanupElectronListener) cleanupElectronListener();
      };
    }

    const markWaitingWorkerReady = () => {
      setStatus((prev) => {
        if (prev.state === 'downloading' || prev.state === 'applying') return prev;
        const targetVersion = prev.latestVersion || prev.currentVersion;
        return {
          ...prev,
          platform,
          state: 'ready',
          updateAvailable: true,
          downloadComplete: true,
          downloadProgress: 100,
          hasWaitingWorker: true,
          latestVersion: targetVersion,
          errorMessage: null,
          statusMessage: `A new update (v${targetVersion}) is downloaded and ready to install.`,
        };
      });
    };

    const handlePwaUpdateEvent = () => {
      markWaitingWorkerReady();
    };

    window.addEventListener(PWA_UPDATE_EVENT, handlePwaUpdateEvent);

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistration()
        .then((reg) => {
          if (reg?.waiting) {
            markWaitingWorkerReady();
          }
        })
        .catch(() => {});
    }

    return () => {
      window.removeEventListener(PWA_UPDATE_EVENT, handlePwaUpdateEvent);
    };
  }, [clearDownloadTimeout]);

  const checkForUpdates = useCallback(async () => {
    if (checkInFlightRef.current) return;
    checkInFlightRef.current = true;

    const platform = detectPlatform();
    const api = window.electronAPI;
    const nowIso = new Date().toISOString();

    setStatus((prev) => ({
      ...prev,
      platform,
      state: 'checking',
      isChecking: true,
      errorMessage: null,
      statusMessage: 'Checking for the latest released version...',
    }));

    try {
      // Electron Desktop path via existing IPC bridge
      if (api?.checkForUpdates) {
        let installedVersion = currentVersionRef.current;
        if (api.getAppVersion) {
          try {
            const ver = normalizeVersion(await api.getAppVersion());
            if (ver) installedVersion = ver;
          } catch {
            // Keep existing installedVersion
          }
        }

        const res = await api.checkForUpdates();
        if (res?.error) {
          setStatus((prev) => ({
            ...prev,
            platform: 'electron',
            state: 'error',
            isChecking: false,
            currentVersion: installedVersion,
            lastCheckedAt: nowIso,
            errorMessage: res.error || 'Could not reach the desktop update server.',
            statusMessage: null,
          }));
          return;
        }

        const remoteVer = normalizeVersion(res?.latestVersion) || installedVersion;
        const reportedCurrent = normalizeVersion(res?.currentVersion) || installedVersion;
        const hasNewer =
          Boolean(res?.updateAvailable) || isNewerVersion(remoteVer, reportedCurrent);
        const notes = Array.isArray(res?.releaseNotes)
          ? res.releaseNotes
          : typeof res?.releaseNotes === 'string' && res.releaseNotes.trim()
          ? [res.releaseNotes.trim()]
          : [];

        setStatus((prev) => ({
          ...prev,
          platform: 'electron',
          state: hasNewer ? 'available' : 'up-to-date',
          isChecking: false,
          updateAvailable: hasNewer,
          downloadComplete: false,
          downloadProgress: 0,
          currentVersion: reportedCurrent,
          latestVersion: remoteVer,
          lastCheckedAt: nowIso,
          releaseNotes: notes,
          errorMessage: null,
          statusMessage: hasNewer
            ? `Version v${remoteVer} is available to download and install.`
            : `You are running the latest desktop version (v${reportedCurrent}).`,
        }));
        return;
      }

      // Mobile PWA & Web path: fetch app-version.json (no-store) + check Service Worker
      const installedVersion = currentVersionRef.current;
      let hasWaitingWorker = false;
      let swCheckPromise: Promise<ServiceWorkerRegistration | undefined> =
        Promise.resolve(undefined);

      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        swCheckPromise = navigator.serviceWorker
          .getRegistration()
          .then(async (reg) => {
            if (!reg) return undefined;
            try {
              await reg.update();
            } catch {
              // Network/SW update check failure is handled alongside manifest fetch below
            }
            if (reg.waiting) {
              hasWaitingWorker = true;
            }
            return reg;
          })
          .catch(() => undefined);
      }

      const [manifestResult, swReg] = await Promise.allSettled([
        fetchRemoteVersionManifest({ timeoutMs: 12000 }),
        swCheckPromise,
      ]);

      const registration = swReg.status === 'fulfilled' ? swReg.value : undefined;
      if (registration?.waiting) {
        hasWaitingWorker = true;
      }

      // If a new SW is actively installing, give it a brief moment to settle
      if (registration?.installing && !hasWaitingWorker) {
        const result = await waitForWorkerInstalled(
          registration.installing,
          () => {},
          5000
        );
        if (result === 'installed' || registration.waiting) {
          hasWaitingWorker = true;
        }
      }

      if (manifestResult.status === 'rejected') {
        const reason =
          manifestResult.reason instanceof Error
            ? manifestResult.reason.message
            : 'Unable to reach the update server.';

        if (hasWaitingWorker) {
          setStatus((prev) => ({
            ...prev,
            platform,
            state: 'ready',
            isChecking: false,
            updateAvailable: true,
            downloadComplete: true,
            downloadProgress: 100,
            hasWaitingWorker: true,
            latestVersion: prev.latestVersion || installedVersion,
            lastCheckedAt: nowIso,
            errorMessage: null,
            statusMessage:
              'A downloaded service worker update is ready to install. Remote version metadata could not be reached right now.',
          }));
          return;
        }

        setStatus((prev) => ({
          ...prev,
          platform,
          state: 'error',
          isChecking: false,
          updateAvailable: false,
          downloadComplete: false,
          latestVersion: null,
          lastCheckedAt: nowIso,
          errorMessage: reason,
          statusMessage: null,
        }));
        return;
      }

      const remoteManifest = manifestResult.value;
      const versionDiff = compareVersions(remoteManifest.version, installedVersion);
      const isRemoteNewer = versionDiff > 0;

      if (isRemoteNewer) {
        setStatus((prev) => ({
          ...prev,
          platform,
          state: hasWaitingWorker ? 'ready' : 'available',
          isChecking: false,
          updateAvailable: true,
          downloadComplete: hasWaitingWorker,
          downloadProgress: hasWaitingWorker ? 100 : 0,
          hasWaitingWorker,
          currentVersion: installedVersion,
          latestVersion: remoteManifest.version,
          remoteBuildTime: remoteManifest.buildTime || null,
          releaseNotes: remoteManifest.releaseNotes || [],
          lastCheckedAt: nowIso,
          errorMessage: null,
          statusMessage: hasWaitingWorker
            ? `Version v${remoteManifest.version} is downloaded and ready to activate.`
            : `Version v${remoteManifest.version} is available (currently on v${installedVersion}).`,
        }));
        return;
      }

      if (hasWaitingWorker) {
        setStatus((prev) => ({
          ...prev,
          platform,
          state: 'ready',
          isChecking: false,
          updateAvailable: true,
          downloadComplete: true,
          downloadProgress: 100,
          hasWaitingWorker: true,
          currentVersion: installedVersion,
          latestVersion: remoteManifest.version,
          remoteBuildTime: remoteManifest.buildTime || null,
          releaseNotes: remoteManifest.releaseNotes || [],
          lastCheckedAt: nowIso,
          errorMessage: null,
          statusMessage: `A newer build of v${remoteManifest.version} is downloaded and ready to activate.`,
        }));
        return;
      }

      setStatus((prev) => ({
        ...prev,
        platform,
        state: 'up-to-date',
        isChecking: false,
        updateAvailable: false,
        downloadComplete: false,
        downloadProgress: 0,
        hasWaitingWorker: false,
        currentVersion: installedVersion,
        latestVersion: remoteManifest.version,
        remoteBuildTime: remoteManifest.buildTime || null,
        releaseNotes: remoteManifest.releaseNotes || [],
        lastCheckedAt: nowIso,
        errorMessage: null,
        statusMessage: `You are running the latest version (v${installedVersion}).`,
      }));
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Unexpected error while checking for updates.';
      setStatus((prev) => ({
        ...prev,
        platform,
        state: 'error',
        isChecking: false,
        latestVersion: null,
        lastCheckedAt: nowIso,
        errorMessage: message,
        statusMessage: null,
      }));
    } finally {
      checkInFlightRef.current = false;
    }
  }, []);

  const downloadAndUpdate = useCallback(async () => {
    clearDownloadTimeout();
    const api = window.electronAPI;
    const platform = detectPlatform();

    setStatus((prev) => ({
      ...prev,
      platform,
      state: 'downloading',
      downloading: true,
      downloadComplete: false,
      downloadProgress: 10,
      downloadStage: 'Preparing update download...',
      errorMessage: null,
      statusMessage: 'Downloading the latest update package...',
    }));

    try {
      // Electron Desktop path: progress driven strictly by real Electron IPC events
      if (api?.downloadUpdate) {
        downloadTimeoutRef.current = window.setTimeout(() => {
          setStatus((prev) => {
            if (!prev.downloading) return prev;
            return {
              ...prev,
              state: 'error',
              downloading: false,
              downloadStage: null,
              errorMessage:
                'Desktop updater did not report download progress in time. Please retry or check your internet connection.',
            };
          });
        }, 30000);

        await api.downloadUpdate();
        return;
      }

      // Mobile PWA / Web path: real Service Worker update download + verification
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) {
          if (reg.waiting) {
            setStatus((prev) => ({
              ...prev,
              downloadProgress: 75,
              downloadStage: 'Verifying cached app package...',
            }));
            await new Promise((r) => window.setTimeout(r, 250));
            setStatus((prev) => ({
              ...prev,
              state: 'ready',
              downloading: false,
              downloadComplete: true,
              downloadProgress: 100,
              downloadStage: null,
              hasWaitingWorker: true,
              errorMessage: null,
              statusMessage: 'Update is downloaded and ready. Tap below to activate and reload.',
            }));
            return;
          }

          setStatus((prev) => ({
            ...prev,
            downloadProgress: 25,
            downloadStage: 'Contacting server for new service worker...',
          }));

          await reg.update();

          if (reg.installing) {
            const outcome = await waitForWorkerInstalled(reg.installing, (pct, stage) => {
              setStatus((prev) => ({
                ...prev,
                downloadProgress: Math.max(prev.downloadProgress, pct),
                downloadStage: stage,
              }));
            });

            if (outcome === 'redundant') {
              throw new Error('Service worker installation was interrupted. Please retry.');
            }
          }

          if (reg.waiting) {
            setStatus((prev) => ({
              ...prev,
              state: 'ready',
              downloading: false,
              downloadComplete: true,
              downloadProgress: 100,
              downloadStage: null,
              hasWaitingWorker: true,
              errorMessage: null,
              statusMessage: 'Update downloaded and ready. Tap below to activate and reload.',
            }));
            return;
          }
        }
      }

      // Fallback when remote app-version.json is newer without a waiting SW (e.g. browser/iOS cache)
      setStatus((prev) => ({
        ...prev,
        downloadProgress: 60,
        downloadStage: 'Fetching latest app shell...',
      }));

      const res = await fetch(`/?_update=${Date.now()}`, {
        method: 'GET',
        cache: 'reload',
      });
      if (!res.ok) {
        throw new Error(`Failed to fetch latest application bundle (HTTP ${res.status}).`);
      }

      setStatus((prev) => ({
        ...prev,
        state: 'ready',
        downloading: false,
        downloadComplete: true,
        downloadProgress: 100,
        downloadStage: null,
        errorMessage: null,
        statusMessage: 'Latest version is ready. Tap below to reload and apply.',
      }));
    } catch (err: unknown) {
      clearDownloadTimeout();
      setStatus((prev) => ({
        ...prev,
        state: 'error',
        downloading: false,
        downloadComplete: false,
        downloadStage: null,
        errorMessage:
          err instanceof Error ? err.message : 'Failed to download the update package.',
        statusMessage: null,
      }));
    }
  }, [clearDownloadTimeout]);

  const restartAndInstall = useCallback(async () => {
    const api = window.electronAPI;
    setStatus((prev) => ({
      ...prev,
      state: 'applying',
      downloadStage: 'Activating new version...',
      statusMessage:
        api?.quitAndInstall
          ? 'Closing app to install the update...'
          : 'Activating update and reloading...',
      errorMessage: null,
    }));

    try {
      if (api?.quitAndInstall) {
        await api.quitAndInstall();
        return;
      }

      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg?.waiting) {
          let reloaded = false;
          const performReload = () => {
            if (reloaded) return;
            reloaded = true;
            window.location.reload();
          };

          navigator.serviceWorker.addEventListener('controllerchange', performReload, {
            once: true,
          });
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          window.setTimeout(performReload, 1500);
          return;
        }
      }

      // Only remove Workbox precache caches — preserve Firestore IndexedDB, Auth & localStorage
      await clearWorkboxPrecacheOnly();
      window.location.reload();
    } catch (err: unknown) {
      setStatus((prev) => ({
        ...prev,
        state: 'error',
        downloadStage: null,
        errorMessage:
          err instanceof Error ? err.message : 'Could not apply update. Please reload manually.',
      }));
    }
  }, []);

  const openUpdateModal = useCallback(() => setIsModalOpen(true), []);
  const closeUpdateModal = useCallback(() => {
    if (updateStateRef.current === 'downloading' || updateStateRef.current === 'applying') {
      return;
    }
    setIsModalOpen(false);
  }, []);

  return (
    <AppUpdateContext.Provider
      value={{
        status,
        isModalOpen,
        openUpdateModal,
        closeUpdateModal,
        checkForUpdates,
        downloadAndUpdate,
        restartAndInstall,
      }}
    >
      {children}
      <AppUpdateModal
        isOpen={isModalOpen}
        onClose={closeUpdateModal}
        status={status}
        onCheckForUpdates={checkForUpdates}
        onDownloadAndUpdate={downloadAndUpdate}
        onRestartAndInstall={restartAndInstall}
      />
    </AppUpdateContext.Provider>
  );
};

export const useAppUpdate = () => {
  const ctx = useContext(AppUpdateContext);
  if (!ctx) {
    throw new Error('useAppUpdate must be used within AppUpdateProvider');
  }
  return ctx;
};

interface AppUpdateWidgetProps {
  variant?: 'header' | 'sidebar' | 'settings' | 'compact';
  className?: string;
  onOpen?: () => void;
}

export const AppUpdateWidget: React.FC<AppUpdateWidgetProps> = ({
  variant = 'header',
  className = '',
  onOpen,
}) => {
  const { status, openUpdateModal } = useAppUpdate();
  const hasReadyUpdate = status.updateAvailable || status.downloadComplete;

  const handleOpen = () => {
    openUpdateModal();
    if (onOpen) {
      onOpen();
    }
  };

  if (variant === 'sidebar') {
    return (
      <button
        type="button"
        onClick={handleOpen}
        data-testid="sidebar-system-update-btn"
        className={`su-sidebar-update-btn w-full min-h-[46px] flex items-center justify-between gap-2.5 px-4 py-3 rounded-xl text-[14px] sm:text-[15px] font-extrabold bg-[#131C38] hover:bg-[#1C2541] border border-amber-400/50 text-amber-300 shadow-sm transition-all cursor-pointer group active:scale-95 opacity-100 visible ${className}`}
        title="System Updates & Check"
        aria-label="System Update"
      >
        <span className="flex items-center gap-3 min-w-0">
          <RefreshCw
            className={`w-5 h-5 shrink-0 text-amber-400 transition-transform duration-500 ${
              status.isChecking || status.downloading
                ? 'animate-spin'
                : 'group-hover:rotate-180'
            }`}
          />
          <span className="tracking-wide font-black uppercase whitespace-nowrap truncate">
            System Update
          </span>
        </span>
        {hasReadyUpdate && (
          <span className="px-1.5 py-0.5 rounded-md bg-amber-500 text-navy-950 text-[9px] font-black uppercase tracking-wider shrink-0">
            New
          </span>
        )}
      </button>
    );
  }

  if (variant === 'settings') {
    return (
      <button
        type="button"
        onClick={handleOpen}
        className={`px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-navy-950 font-black text-xs uppercase tracking-wider flex items-center gap-2 shadow-md transition-all cursor-pointer active:scale-95 ${className}`}
      >
        <RefreshCw className={`w-4 h-4 ${status.isChecking ? 'animate-spin' : ''}`} />
        <span>Check for Updates</span>
      </button>
    );
  }

  if (variant === 'compact') {
    return (
      <button
        type="button"
        onClick={handleOpen}
        className={`relative p-2 rounded-xl bg-[#131C38] hover:bg-[#1C2541] border border-amber-500/30 text-amber-300 font-black text-[11px] uppercase tracking-wider flex items-center gap-1.5 shadow-sm transition-all cursor-pointer active:scale-95 shrink-0 ${className}`}
        title="Check for Updates"
        aria-label="Check for Updates"
      >
        <RefreshCw className={`w-4 h-4 text-amber-400 ${status.isChecking ? 'animate-spin' : ''}`} />
        {hasReadyUpdate && (
          <span className="absolute -top-0.5 -end-0.5 w-2.5 h-2.5 rounded-full bg-amber-400 animate-ping" />
        )}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleOpen}
      className={`relative px-3.5 py-2 rounded-xl bg-[#131C38] hover:bg-[#1C2541] border border-amber-500/30 text-amber-300 font-black text-xs uppercase tracking-wider flex items-center gap-2 shadow-sm transition-all cursor-pointer active:scale-95 shrink-0 ${className}`}
      title="System Update Center"
      aria-label="Update App"
    >
      <RefreshCw className={`w-4 h-4 text-amber-400 ${status.isChecking ? 'animate-spin' : ''}`} />
      <span>Update App</span>
      {hasReadyUpdate && (
        <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
      )}
    </button>
  );
};
