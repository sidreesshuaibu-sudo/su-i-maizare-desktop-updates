import React, { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Download } from 'lucide-react';
import { PWAInstallModal } from './PWAInstallModal';
import { useLanguage } from '../context/LanguageContext';

interface PWAInstallButtonProps {
  variant?: 'header' | 'sidebar' | 'settings' | 'banner' | 'compact';
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'header',
  className = '',
}) => {
  const {
    isInstallable,
    isInstalled,
    isIOS,
    isInIframe,
    directDashboardUrl,
    install,
  } = usePWAInstall();
  const { t } = useLanguage();
  const [isModalOpen, setIsModalOpen] = useState(false);

  // If already running inside installed standalone PWA window, hide button
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInIframe) {
      setIsModalOpen(true);
      return;
    }

    if (isInstallable) {
      const success = await install();
      if (!success) {
        setIsModalOpen(true);
      }
    } else {
      setIsModalOpen(true);
    }
  };

  return (
    <>
      {variant === 'sidebar' ? (
        <button
          type="button"
          onClick={handleClick}
          className={`w-full flex items-center gap-3.5 px-4 py-3 rounded-xl text-[15px] font-extrabold bg-gradient-to-r from-amber-500 via-amber-400 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-navy-950 shadow-md transition-all cursor-pointer group active:scale-95 ${className}`}
          title={t.settings.pwaTitle}
        >
          <Download className="w-5 h-5 shrink-0 text-navy-950 stroke-[2.5]" />
          <span className="tracking-wide font-black uppercase">{t.common.installApp}</span>
        </button>
      ) : variant === 'settings' ? (
        <button
          type="button"
          onClick={handleClick}
          className={`px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 via-amber-400 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-navy-950 font-black text-xs uppercase tracking-wider flex items-center gap-2 shadow-md transition-all cursor-pointer active:scale-95 ${className}`}
        >
          <Download className="w-4 h-4 stroke-[2.5]" />
          <span>{t.common.installApp}</span>
        </button>
      ) : variant === 'compact' ? (
        <button
          type="button"
          onClick={handleClick}
          className={`p-2 sm:px-3 sm:py-1.5 rounded-xl bg-gradient-to-r from-amber-500 via-amber-400 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-navy-950 font-black text-[11px] uppercase tracking-wider flex items-center gap-1.5 shadow-sm transition-all cursor-pointer active:scale-95 shrink-0 ${className}`}
          title={t.settings.pwaTitle}
          aria-label={t.common.installApp}
        >
          <Download className="w-4 h-4 stroke-[2.5]" />
          <span className="hidden xs:inline sm:inline">{t.common.installApp}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className={`px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-gradient-to-r from-amber-500 via-amber-400 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-navy-950 font-black text-xs uppercase tracking-wider flex items-center gap-2 shadow-sm transition-all cursor-pointer active:scale-95 shrink-0 ${className}`}
          title={t.settings.pwaTitle}
        >
          <Download className="w-4 h-4 stroke-[2.5]" />
          <span>{t.common.installApp}</span>
        </button>
      )}

      <PWAInstallModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        isInstallable={isInstallable}
        isIOS={isIOS}
        isInIframe={isInIframe}
        directDashboardUrl={directDashboardUrl}
        onNativeInstall={install}
      />
    </>
  );
};
