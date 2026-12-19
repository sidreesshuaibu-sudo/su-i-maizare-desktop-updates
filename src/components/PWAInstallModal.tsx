import React, { useState } from 'react';
import { X, Download, CheckCircle2, ExternalLink, Copy, Check, Smartphone } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

interface PWAInstallModalProps {
  isOpen: boolean;
  onClose: () => void;
  isInstallable: boolean;
  isIOS: boolean;
  isInIframe?: boolean;
  directDashboardUrl?: string;
  onNativeInstall: () => Promise<boolean>;
}

export const PWAInstallModal: React.FC<PWAInstallModalProps> = ({
  isOpen,
  onClose,
  isInstallable,
  isIOS,
  isInIframe = false,
  directDashboardUrl = '/dashboard',
  onNativeInstall,
}) => {
  const { t } = useLanguage();
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (!isOpen) return null;

  const handlePrimaryClick = async () => {
    if (isInstallable) {
      const success = await onNativeInstall();
      if (success) {
        onClose();
      }
    }
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(directDashboardUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      // Clipboard fallback not critical
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#070B14]/85 backdrop-blur-sm p-4 overflow-y-auto animate-in fade-in duration-200">
      <div
        className="w-full max-w-md my-auto rounded-3xl border border-amber-500/45 p-5 sm:p-7 shadow-2xl relative space-y-4"
        style={{
          backgroundColor: 'var(--bg-card, #0B132B)',
          color: 'var(--text-main, #F8FAFC)',
        }}
      >
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 end-4 p-2 rounded-xl text-slate-400 hover:text-amber-400 hover:bg-amber-500/10 transition-colors cursor-pointer"
          aria-label={t.common.close}
        >
          <X className="w-5 h-5" />
        </button>

        {/* Branded Header */}
        <div className="flex items-center gap-3.5 pe-8">
          <img
            src="/pwa-192x192.png"
            alt="SU & I MAIZARE Icon"
            className="w-12 h-12 rounded-2xl border border-amber-400/60 shadow-lg shrink-0 object-cover"
          />
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-black uppercase tracking-tight leading-tight">
              {t.settings.pwaTitle}
            </h3>
            <p className="text-[11px] text-amber-500 dark:text-amber-400 font-extrabold uppercase tracking-wide mt-0.5">
              Opens Directly to Dashboard · Offline Ready
            </p>
          </div>
        </div>

        {/* Iframe Warning & Direct Dashboard Launcher (prevents installing Google AI Studio wrapper) */}
        {isInIframe && (
          <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/45 space-y-3">
            <div className="flex items-start gap-2.5">
              <Smartphone className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-xs font-black text-amber-600 dark:text-amber-400 uppercase tracking-wider">
                  Open Direct App Before Installing
                </p>
                <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-secondary, #CBD5E1)' }}>
                  You are inside an embedded preview frame. Open the standalone{' '}
                  <strong>SU &amp; I MAIZARE Dashboard</strong> link first so your home screen icon opens your shop directly (not Google AI Studio).
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <a
                href={directDashboardUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 py-2.5 px-3.5 rounded-xl bg-gradient-to-r from-amber-500 via-amber-400 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-[#070B14] font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-md transition-all"
              >
                <ExternalLink className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>Open Direct App</span>
              </a>
              <button
                type="button"
                onClick={handleCopyUrl}
                className="py-2.5 px-3.5 rounded-xl border border-amber-500/40 hover:bg-amber-500/10 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                style={{ color: 'var(--text-main, #F8FAFC)' }}
              >
                {copiedUrl ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-400">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-amber-400" />
                    <span>Copy Link</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Native 1-Click Install Button (if beforeinstallprompt is active & top-level) */}
        {isInstallable && !isInIframe && (
          <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/35 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-black text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>One-Tap Install Ready</span>
            </div>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary, #CBD5E1)' }}>
              Install <strong>SU &amp; I MAIZARE</strong> directly to your home screen in standalone full-screen mode.
            </p>
            <button
              type="button"
              onClick={handlePrimaryClick}
              className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-amber-500 via-amber-400 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-[#070B14] font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-md cursor-pointer transition-all active:scale-95"
            >
              <Download className="w-4 h-4 stroke-[2.5]" />
              <span>Install App Now</span>
            </button>
          </div>
        )}

        {/* Browser Guided Installation Instructions */}
        <div className="space-y-3">
          <div className="flex items-center justify-between border-b border-amber-500/20 pb-2">
            <h4 className="text-xs font-black uppercase tracking-wider">
              {isIOS ? 'iPhone / iPad (Safari Guide)' : 'Android / Chrome / Desktop Guide'}
            </h4>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-500 font-mono">
              Standalone PWA
            </span>
          </div>

          {isIOS ? (
            /* iOS Safari Instructions */
            <div
              className="space-y-2.5 text-xs p-4 rounded-2xl border border-amber-500/20"
              style={{
                backgroundColor: 'var(--bg-card-secondary, #131C38)',
                color: 'var(--text-secondary, #CBD5E1)',
              }}
            >
              <div className="flex items-start gap-3">
                <span className="w-5 h-5 rounded-full bg-amber-500 text-[#070B14] font-black text-[11px] flex items-center justify-center shrink-0 mt-0.5">1</span>
                <p>Open the direct <strong>/dashboard</strong> URL in <strong>Safari</strong> on iPhone or iPad.</p>
              </div>
              <div className="flex items-start gap-3">
                <span className="w-5 h-5 rounded-full bg-amber-500 text-[#070B14] font-black text-[11px] flex items-center justify-center shrink-0 mt-0.5">2</span>
                <p>Tap the <strong>Share</strong> button <span className="font-mono text-amber-500 font-bold">[⎋]</span> in the Safari toolbar.</p>
              </div>
              <div className="flex items-start gap-3">
                <span className="w-5 h-5 rounded-full bg-amber-500 text-[#070B14] font-black text-[11px] flex items-center justify-center shrink-0 mt-0.5">3</span>
                <p>Scroll down and tap <strong>&ldquo;Add to Home Screen&rdquo;</strong>.</p>
              </div>
              <div className="flex items-start gap-3">
                <span className="w-5 h-5 rounded-full bg-amber-500 text-[#070B14] font-black text-[11px] flex items-center justify-center shrink-0 mt-0.5">4</span>
                <p>Tap <strong>&ldquo;Add&rdquo;</strong> to launch SU &amp; I MAIZARE directly as a full-screen app.</p>
              </div>
            </div>
          ) : (
            /* Android / Chrome / Desktop Instructions */
            <div
              className="space-y-2.5 text-xs p-4 rounded-2xl border border-amber-500/20"
              style={{
                backgroundColor: 'var(--bg-card-secondary, #131C38)',
                color: 'var(--text-secondary, #CBD5E1)',
              }}
            >
              <div className="flex items-start gap-3">
                <span className="w-5 h-5 rounded-full bg-amber-500 text-[#070B14] font-black text-[11px] flex items-center justify-center shrink-0 mt-0.5">1</span>
                <p>Open the direct <strong>/dashboard</strong> URL in <strong>Google Chrome</strong> or Microsoft Edge.</p>
              </div>
              <div className="flex items-start gap-3">
                <span className="w-5 h-5 rounded-full bg-amber-500 text-[#070B14] font-black text-[11px] flex items-center justify-center shrink-0 mt-0.5">2</span>
                <p>Tap the <strong>3 dots menu</strong> <span className="font-mono text-amber-500 font-bold">[⋮]</span> (or the address-bar install icon on desktop).</p>
              </div>
              <div className="flex items-start gap-3">
                <span className="w-5 h-5 rounded-full bg-amber-500 text-[#070B14] font-black text-[11px] flex items-center justify-center shrink-0 mt-0.5">3</span>
                <p>Select <strong>&ldquo;Install app&rdquo;</strong> or <strong>&ldquo;Add to Home screen&rdquo;</strong>.</p>
              </div>
              <div className="flex items-start gap-3">
                <span className="w-5 h-5 rounded-full bg-amber-500 text-[#070B14] font-black text-[11px] flex items-center justify-center shrink-0 mt-0.5">4</span>
                <p>Confirm <strong>&ldquo;Install&rdquo;</strong> to launch directly into your Shop Dashboard.</p>
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 rounded-xl border border-amber-500/25 hover:bg-amber-500/10 font-bold text-xs uppercase tracking-wider transition-all cursor-pointer"
          style={{
            backgroundColor: 'var(--bg-card-secondary, #131C38)',
            color: 'var(--text-main, #F8FAFC)',
          }}
        >
          {t.common.close}
        </button>
      </div>
    </div>
  );
};
