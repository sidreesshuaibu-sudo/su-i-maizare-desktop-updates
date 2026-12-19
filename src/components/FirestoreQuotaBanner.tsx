import React, { useState, useEffect } from 'react';
import {
  FIRESTORE_QUOTA_EVENT,
  isQuotaExhaustedError,
  isQuotaExhaustedSession,
  clearQuotaExhaustedSession,
  notifyQuotaExhausted,
} from '../firebaseErrors';
import { AlertOctagon, ExternalLink, X, ShieldCheck } from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import { useLanguage } from '../context/LanguageContext';

export const FirestoreQuotaBanner: React.FC = () => {
  const { t } = useLanguage();
  const [isExhausted, setIsExhausted] = useState<boolean>(() => isQuotaExhaustedSession());
  const [metricDetail, setMetricDetail] = useState<string>(
    'Free daily write units per project (free tier database)'
  );
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    // 1. Listen for internal quota dispatched events
    const handleQuotaEvent = (e: Event) => {
      const customEvent = e as CustomEvent<{ metric?: string; message?: string }>;
      if (customEvent.detail?.metric) {
        setMetricDetail(customEvent.detail.metric);
      }
      setIsExhausted(true);
      setDismissed(false);
    };

    window.addEventListener(FIRESTORE_QUOTA_EVENT, handleQuotaEvent);

    // 2. Catch global unhandled promise rejections from Firebase SDK background backoffs
    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      if (isQuotaExhaustedError(reason)) {
        notifyQuotaExhausted({
          metric: 'Free daily write units per project (free tier database)',
          message: reason instanceof Error ? reason.message : String(reason),
        });
        setIsExhausted(true);
        setDismissed(false);
      }
    };

    window.addEventListener('unhandledrejection', handleUnhandledRejection);

    return () => {
      window.removeEventListener(FIRESTORE_QUOTA_EVENT, handleQuotaEvent);
      window.removeEventListener('unhandledrejection', handleUnhandledRejection);
    };
  }, []);

  if (!isExhausted || dismissed) {
    return null;
  }

  const projectId = firebaseConfig.projectId || 'su-i-maizare-3fc63';
  const databaseId = firebaseConfig.firestoreDatabaseId || 'ai-studio-5e8de769-5054-4b50-a01e-3a3d087448ef';
  const upgradeUrl = `https://console.firebase.google.com/project/${projectId}/firestore/databases/${databaseId}/data?openUpgradeDialog=true`;
  const pricingUrl = 'https://firebase.google.com/pricing#cloud-firestore';

  const handleDismiss = () => {
    setDismissed(true);
    clearQuotaExhaustedSession();
  };

  return (
    <aside
      aria-label="Database Quota Notice"
      className="relative z-40 w-full border-b border-amber-500/40 bg-gradient-to-r from-amber-950/95 via-amber-900/90 to-yellow-950/95 text-amber-100 px-4 py-3 sm:px-6 shadow-xl backdrop-blur-md animate-in slide-in-from-top duration-300"
    >
      <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center shrink-0 mt-0.5">
            <AlertOctagon className="w-5 h-5 text-amber-400 animate-pulse" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-black uppercase tracking-wider text-amber-300 bg-amber-500/20 px-2 py-0.5 rounded-md border border-amber-500/30">
                {t.common.quotaBannerTitle}
              </span>
            </div>
            <p className="text-xs text-amber-100/90 mt-1 leading-relaxed">
              {t.errors.quotaExceeded}
            </p>
            <div className="flex items-center gap-2 mt-1.5 text-[11px] text-emerald-300 font-medium">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{t.common.quotaBannerDesc}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-stretch md:self-auto justify-end shrink-0 pt-1 md:pt-0">
          <a
            href={upgradeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-md transition-colors"
          >
            <span>Firebase Console</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <button
            onClick={handleDismiss}
            aria-label={t.common.dismiss}
            className="p-1.5 rounded-lg hover:bg-white/10 text-amber-200 hover:text-white transition-colors cursor-pointer"
            title={t.common.dismiss}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
  );
};
