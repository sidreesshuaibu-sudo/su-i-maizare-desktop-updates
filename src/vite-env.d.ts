/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

export interface ElectronUpdateStatusPayload {
  isChecking?: boolean;
  updateAvailable?: boolean;
  downloadProgress?: number;
  downloading?: boolean;
  downloadComplete?: boolean;
  errorMessage?: string | null;
  statusMessage?: string | null;
  currentVersion?: string;
  latestVersion?: string;
  releaseNotes?: string[];
}

export interface ElectronUpdateCheckResult {
  updateAvailable?: boolean;
  currentVersion?: string;
  latestVersion?: string;
  releaseNotes?: string | string[];
  error?: string | null;
}

export interface ElectronAPI {
  getAppVersion?: () => Promise<string>;
  checkForUpdates?: () => Promise<ElectronUpdateCheckResult>;
  downloadUpdate?: () => Promise<void> | void;
  quitAndInstall?: () => Promise<void> | void;
  onUpdateStatus?: (
    callback: (eventData: ElectronUpdateStatusPayload) => void
  ) => (() => void) | void;
}

declare global {
  const __APP_VERSION__: string;
  const __APP_BUILD_TIME__: string;

  interface Window {
    electronAPI?: ElectronAPI;
  }
}

export {};
