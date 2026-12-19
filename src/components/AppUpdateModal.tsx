import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  RefreshCw,
  Download,
  CheckCircle2,
  AlertCircle,
  ArrowUpCircle,
  X,
  Clock,
  Smartphone,
  Monitor,
  Globe,
  Sparkles,
} from 'lucide-react';
import { formatVersionDisplay } from '../utils/appVersion';

export type AppUpdateState =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'available'
  | 'downloading'
  | 'ready'
  | 'applying'
  | 'error';

export type AppUpdatePlatform = 'electron' | 'pwa' | 'web';

export interface AppUpdateStatus {
  state: AppUpdateState;
  platform: AppUpdatePlatform;
  isChecking: boolean;
  updateAvailable: boolean;
  downloadProgress: number;
  downloadStage?: string | null;
  downloading: boolean;
  downloadComplete: boolean;
  errorMessage: string | null;
  statusMessage: string | null;
  currentVersion: string;
  latestVersion: string | null;
  lastCheckedAt: string | null;
  remoteBuildTime?: string | null;
  releaseNotes?: string[];
  hasWaitingWorker?: boolean;
}

function formatLastChecked(iso: string | null): string {
  if (!iso) return 'Not checked yet';
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return 'Not checked yet';
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return 'Not checked yet';
  }
}

function getPlatformMeta(platform: AppUpdatePlatform) {
  if (platform === 'electron') {
    return { label: 'Desktop App (Electron)', Icon: Monitor };
  }
  if (platform === 'pwa') {
    return { label: 'Installed App (PWA)', Icon: Smartphone };
  }
  return { label: 'Web App (Browser)', Icon: Globe };
}

function getStatusHeadline(state: AppUpdateState): string {
  switch (state) {
    case 'checking':
      return 'Checking for Updates...';
    case 'available':
      return 'Update Available';
    case 'downloading':
      return 'Downloading Update...';
    case 'ready':
      return 'Update Ready to Install';
    case 'applying':
      return 'Applying Update...';
    case 'up-to-date':
      return 'Already Up to Date';
    case 'error':
      return 'Update Check Failed';
    default:
      return 'Ready to Check';
  }
}

export const AppUpdateModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  status: AppUpdateStatus;
  onCheckForUpdates: () => void;
  onDownloadAndUpdate: () => void;
  onRestartAndInstall: () => void;
}> = ({
  isOpen,
  onClose,
  status,
  onCheckForUpdates,
  onDownloadAndUpdate,
  onRestartAndInstall,
}) => {
  const isBusy =
    status.state === 'checking' ||
    status.state === 'downloading' ||
    status.state === 'applying';
  const preventDismiss = status.state === 'downloading' || status.state === 'applying';

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isBusy) {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isBusy, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  const { label: platformLabel, Icon: PlatformIcon } = getPlatformMeta(status.platform);
  const headline = getStatusHeadline(status.state);

  const availableVersionDisplay = (() => {
    if (status.state === 'checking') return 'Checking...';
    if (status.latestVersion) return formatVersionDisplay(status.latestVersion);
    if (status.state === 'error') return 'Unavailable';
    return 'Not checked';
  })();

  const bannerToneClass = (() => {
    if (status.state === 'error') {
      return 'bg-rose-500/10 border-rose-500/35 text-rose-700 dark:text-rose-300';
    }
    if (status.state === 'up-to-date' || status.state === 'ready') {
      return 'bg-emerald-500/10 border-emerald-500/35 text-emerald-700 dark:text-emerald-300';
    }
    if (
      status.state === 'checking' ||
      status.state === 'available' ||
      status.state === 'downloading' ||
      status.state === 'applying'
    ) {
      return 'bg-amber-500/12 border-amber-500/40 text-amber-800 dark:text-amber-300';
    }
    return 'bg-slate-500/10 border-slate-500/25';
  })();

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-[#070B14]/80 backdrop-blur-md animate-in fade-in duration-200"
      style={{
        paddingTop: 'max(1rem, env(safe-area-inset-top))',
        paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-update-modal-title"
      aria-busy={isBusy}
    >
      <div
        className="max-w-md w-full max-h-[90dvh] overflow-y-auto border-2 border-amber-500/45 rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4 relative"
        style={{
          backgroundColor: 'var(--bg-modal, var(--bg-card, #0B132B))',
          color: 'var(--text-main, #F8FAFC)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/40 flex items-center justify-center shrink-0 shadow-md">
            {status.state === 'error' ? (
              <AlertCircle className="w-6 h-6 text-rose-500" />
            ) : status.state === 'up-to-date' || status.state === 'ready' ? (
              <CheckCircle2 className="w-6 h-6 text-emerald-500" />
            ) : (
              <ArrowUpCircle
                className={`w-6 h-6 ${status.isChecking ? 'animate-bounce' : ''}`}
              />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h3
              id="app-update-modal-title"
              className="text-base font-black uppercase tracking-tight text-amber-600 dark:text-amber-400"
            >
              System Update Center
            </h3>
            <p
              className="text-xs font-bold mt-0.5 truncate"
              style={{ color: 'var(--text-secondary, #CBD5E1)' }}
            >
              SU &amp; I MAIZARE Shop Management
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={preventDismiss}
            className="p-1.5 rounded-xl border border-transparent hover:border-amber-500/30 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0"
            style={{ color: 'var(--text-muted, #94A3B8)' }}
            aria-label="Close update dialog"
            title={preventDismiss ? 'Please wait until update finishes' : 'Close'}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Version & Platform Details */}
        <div
          className="p-4 rounded-2xl border space-y-2.5 text-xs"
          style={{
            backgroundColor: 'var(--bg-card-secondary, #070B14)',
            borderColor: 'var(--border-subtle, rgba(212, 175, 55, 0.25))',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold" style={{ color: 'var(--text-muted, #94A3B8)' }}>
              Installed Version:
            </span>
            <span
              className="font-mono font-black"
              style={{ color: 'var(--text-main, #FFFFFF)' }}
            >
              {formatVersionDisplay(status.currentVersion)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="font-bold" style={{ color: 'var(--text-muted, #94A3B8)' }}>
              Available Version:
            </span>
            <span
              className={`font-mono font-black ${
                status.state === 'available' || status.state === 'ready'
                  ? 'text-amber-600 dark:text-amber-400'
                  : status.state === 'error'
                  ? 'text-rose-500'
                  : status.state === 'up-to-date'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : ''
              }`}
              style={
                status.state === 'idle' || status.state === 'checking'
                  ? { color: 'var(--text-secondary, #CBD5E1)' }
                  : undefined
              }
            >
              {availableVersionDisplay}
            </span>
          </div>

          <div
            className="flex items-center justify-between gap-2 pt-2 border-t"
            style={{ borderColor: 'var(--border-subtle, rgba(212, 175, 55, 0.18))' }}
          >
            <span
              className="font-bold flex items-center gap-1.5"
              style={{ color: 'var(--text-muted, #94A3B8)' }}
            >
              <PlatformIcon className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              Platform:
            </span>
            <span
              className="font-bold text-end"
              style={{ color: 'var(--text-secondary, #E2E8F0)' }}
            >
              {platformLabel}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span
              className="font-bold flex items-center gap-1.5"
              style={{ color: 'var(--text-muted, #94A3B8)' }}
            >
              <Clock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              Last Checked:
            </span>
            <span
              className="font-mono font-semibold"
              style={{ color: 'var(--text-secondary, #CBD5E1)' }}
            >
              {formatLastChecked(status.lastCheckedAt)}
            </span>
          </div>
        </div>

        {/* Status Banner */}
        <div
          className={`p-3 rounded-2xl border flex items-start gap-2.5 text-xs ${bannerToneClass}`}
          role="status"
          aria-live="polite"
        >
          {status.state === 'checking' || status.state === 'downloading' || status.state === 'applying' ? (
            <RefreshCw className="w-4 h-4 shrink-0 mt-0.5 animate-spin" />
          ) : status.state === 'error' ? (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          ) : status.state === 'up-to-date' || status.state === 'ready' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <Sparkles className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
          )}
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="font-black uppercase tracking-wide text-[11px]">{headline}</div>
            <div className="font-semibold leading-relaxed break-words">
              {status.errorMessage ||
                status.statusMessage ||
                'Tap Check For Updates to compare your installed version against the latest deployed release.'}
            </div>
          </div>
        </div>

        {/* Release Notes */}
        {status.releaseNotes &&
          status.releaseNotes.length > 0 &&
          (status.state === 'available' || status.state === 'downloading' || status.state === 'ready') && (
            <div
              className="p-3.5 rounded-2xl border space-y-2 text-xs"
              style={{
                backgroundColor: 'var(--bg-card-secondary, #070B14)',
                borderColor: 'var(--border-subtle, rgba(212, 175, 55, 0.22))',
              }}
            >
              <div className="text-[10px] font-black uppercase tracking-wider text-amber-600 dark:text-amber-400">
                What&apos;s New in {formatVersionDisplay(status.latestVersion)}
              </div>
              <ul
                className="space-y-1 list-disc list-inside leading-relaxed font-medium"
                style={{ color: 'var(--text-secondary, #CBD5E1)' }}
              >
                {status.releaseNotes.slice(0, 5).map((note, idx) => (
                  <li key={`${idx}-${note.slice(0, 12)}`}>{note}</li>
                ))}
              </ul>
            </div>
          )}

        {/* Download Progress Bar */}
        {(status.downloading || status.state === 'applying') && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs font-bold">
              <span className="text-amber-600 dark:text-amber-400 truncate">
                {status.downloadStage ||
                  (status.state === 'applying'
                    ? 'Activating new version...'
                    : 'Downloading update package...')}
              </span>
              <span className="font-mono shrink-0">{Math.round(status.downloadProgress)}%</span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden border border-amber-500/30">
              <div
                className="h-full bg-gradient-to-r from-amber-500 to-amber-400 transition-all duration-300 rounded-full"
                style={{ width: `${Math.max(5, Math.min(100, status.downloadProgress))}%` }}
              />
            </div>
          </div>
        )}

        {/* Safe Data Notice */}
        <p
          className="text-[11px] font-medium text-center leading-snug"
          style={{ color: 'var(--text-muted, #94A3B8)' }}
        >
          Updates never delete your Firebase account, products, sales, debts, or images.
        </p>

        {/* Actions */}
        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          {(status.state === 'idle' ||
            status.state === 'checking' ||
            status.state === 'up-to-date' ||
            status.state === 'error') && (
            <button
              type="button"
              onClick={onCheckForUpdates}
              disabled={status.isChecking}
              className="flex-1 py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-[#070B14] font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md"
            >
              <RefreshCw className={`w-4 h-4 shrink-0 ${status.isChecking ? 'animate-spin' : ''}`} />
              <span>
                {status.isChecking
                  ? 'Checking...'
                  : status.state === 'error'
                  ? 'Retry Check'
                  : status.state === 'up-to-date'
                  ? 'Check Again'
                  : 'Check For Updates'}
              </span>
            </button>
          )}

          {status.state === 'available' && !status.downloading && (
            <button
              type="button"
              onClick={onDownloadAndUpdate}
              className="flex-1 py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#070B14] font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Download &amp; Prepare Update</span>
            </button>
          )}

          {(status.state === 'ready' || status.state === 'applying') && (
            <button
              type="button"
              onClick={onRestartAndInstall}
              disabled={status.state === 'applying'}
              className="flex-1 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md"
            >
              {status.state === 'applying' ? (
                <RefreshCw className="w-4 h-4 shrink-0 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              )}
              <span>
                {status.state === 'applying'
                  ? 'Restarting...'
                  : status.platform === 'electron'
                  ? 'Restart & Install Update'
                  : 'Activate Update & Reload'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            disabled={preventDismiss}
            className="py-3 px-4 rounded-xl border font-bold text-xs cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed hover:border-amber-500/45"
            style={{
              borderColor: 'var(--border-subtle, rgba(212, 175, 55, 0.3))',
              color: 'var(--text-main, #F8FAFC)',
              backgroundColor: 'transparent',
            }}
          >
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
