import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Globe, Languages, ShieldCheck } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { LanguageCode } from '../i18n';

interface LanguageSelectorProps {
  variant?: 'compact' | 'panel';
  align?: 'start' | 'end';
  contextLabel?: string;
  onLanguageChanged?: (lang: LanguageCode) => void;
  className?: string;
}

export const LanguageSelector: React.FC<LanguageSelectorProps> = ({
  variant = 'compact',
  align = 'end',
  contextLabel,
  onLanguageChanged,
  className = '',
}) => {
  const { language, config, languages, t, fmt, setLanguage } = useLanguage();
  const [open, setOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onEscape);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onEscape);
    };
  }, [open]);

  const handleSelect = (code: LanguageCode, nativeName: string) => {
    setLanguage(code);
    setOpen(false);
    setToastMsg(fmt(t.language.switchedToast, { language: nativeName }));
    setTimeout(() => setToastMsg(null), 2600);
    onLanguageChanged?.(code);
  };

  if (variant === 'panel') {
    return (
      <div
        className={`rounded-2xl border border-slate-200 dark:border-navy-800 bg-white dark:bg-[#0B132B] p-4 sm:p-6 shadow-sm ${className}`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-500 shrink-0">
              <Languages className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                {contextLabel || t.language.sectionTitle}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-0.5">
                {t.language.sectionSubtitle}
              </p>
            </div>
          </div>

          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-navy-950/5 dark:bg-navy-950 border border-amber-500/30 self-start sm:self-center shrink-0">
            <Globe className="w-4 h-4 text-amber-500" />
            <span className="text-xs font-bold text-slate-800 dark:text-amber-300">
              {t.language.activeLanguage}: {config.nativeName} ({config.dir.toUpperCase()})
            </span>
          </div>
        </div>

        {toastMsg && (
          <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs sm:text-sm font-bold flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{toastMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {languages.map((item) => {
            const isActive = item.code === language;
            return (
              <button
                key={item.code}
                type="button"
                onClick={() => handleSelect(item.code, item.nativeName)}
                aria-pressed={isActive}
                className={`group text-start rounded-xl p-3.5 border transition-all cursor-pointer relative ${
                  isActive
                    ? 'bg-gradient-to-br from-amber-500/20 via-amber-500/10 to-navy-900/40 border-amber-500 shadow-lg shadow-amber-500/15 ring-1 ring-amber-400/50'
                    : 'bg-slate-50 dark:bg-navy-950/70 border-slate-200 dark:border-navy-800 hover:border-amber-500/50 hover:bg-amber-500/5'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-black tracking-wider ${
                      isActive
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-200 dark:bg-navy-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {item.shortLabel} · {item.badge}
                  </span>

                  {isActive && (
                    <span className="w-5 h-5 rounded-full bg-amber-500 text-slate-950 flex items-center justify-center shadow-sm">
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                    </span>
                  )}
                </div>

                <p className="text-base font-extrabold text-slate-900 dark:text-white leading-snug">
                  {item.nativeName}
                </p>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                  {item.name}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2 leading-relaxed">
                  {item.description}
                </p>
              </button>
            );
          })}
        </div>

        <div className="mt-4 pt-3.5 border-t border-slate-200 dark:border-navy-800 grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs text-slate-600 dark:text-slate-300">
          <div className="flex items-center gap-2">
            <Check className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <span>{t.language.instantSwitchNotice}</span>
          </div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span>{t.language.persistedUserNotice}</span>
          </div>
          <div className="flex items-center gap-2">
            <Globe className="w-3.5 h-3.5 text-sky-500 shrink-0" />
            <span>
              {config.dir === 'rtl' ? t.language.rtlActiveNotice : t.language.financialPreservationNotice}
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div ref={dropdownRef} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t.language.selectorLabel}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-900 text-slate-800 dark:text-slate-100 hover:border-amber-500/60 hover:bg-amber-500/10 transition-colors cursor-pointer text-xs font-bold shadow-xs"
      >
        <Globe className="w-4 h-4 text-amber-500 shrink-0" />
        <span className="font-extrabold tracking-wide">{config.shortLabel}</span>
        <span className="hidden lg:inline text-slate-600 dark:text-slate-300 font-semibold">
          {config.nativeName}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={t.language.selectorLabel}
          className={`absolute ${
            align === 'start' ? 'start-0' : 'end-0'
          } mt-2 w-60 rounded-2xl border border-slate-200 dark:border-navy-700 bg-white dark:bg-[#0B132B] shadow-2xl z-50 overflow-hidden`}
        >
          <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-navy-800 bg-slate-50 dark:bg-navy-950/80 flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-amber-400">
              {t.language.selectorLabel}
            </span>
            <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
              {config.dir.toUpperCase()}
            </span>
          </div>
          <div className="p-1.5 space-y-1">
            {languages.map((item) => {
              const isActive = item.code === language;
              return (
                <button
                  key={item.code}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  onClick={() => handleSelect(item.code, item.nativeName)}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-start transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-amber-500/15 border border-amber-500/40 text-amber-700 dark:text-amber-300 font-bold'
                      : 'hover:bg-slate-100 dark:hover:bg-navy-800/70 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-black text-amber-600 dark:text-amber-400 w-6">
                        {item.shortLabel}
                      </span>
                      <span className="text-sm font-bold truncate">{item.nativeName}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 ps-8">
                      {item.name} {item.dir === 'rtl' ? '· RTL' : ''}
                    </p>
                  </div>
                  {isActive && <Check className="w-4 h-4 text-amber-500 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
