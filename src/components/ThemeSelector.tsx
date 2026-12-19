import React, { useState, useRef, useEffect } from 'react';
import { Palette, Check, ChevronDown, X, Sparkles } from 'lucide-react';
import { useAppSettings, AppTheme } from '../context/TypographyContext';
import { useLanguage } from '../context/LanguageContext';

export interface ThemeOption {
  id: AppTheme;
  name: string;
  shortName: string;
  badge?: string;
  description: string;
  previewColors: {
    bg: string;
    card: string;
    accent: string;
    border: string;
    text: string;
  };
}

export const THEME_OPTIONS: ThemeOption[] = [
  {
    id: 'white',
    name: 'FARI (White)',
    shortName: 'Fari',
    description: 'Clean pure white background with sharp dark readable text',
    previewColors: {
      bg: '#FFFFFF',
      card: '#F8FAFC',
      accent: '#D4AF37',
      border: '#E2E8F0',
      text: '#0F172A',
    },
  },
  {
    id: 'lightgold',
    name: 'LIGHT GOLD',
    shortName: 'Gold',
    badge: 'NEW',
    description: 'Light gold canvas (#F5E6B8), cards (#F8EDCE), highlights (#D4AF37) & text (#5B3516)',
    previewColors: {
      bg: '#F5E6B8',
      card: '#F8EDCE',
      accent: '#D4AF37',
      border: '#D4AF37',
      text: '#5B3516',
    },
  },
  {
    id: 'bright',
    name: 'HASH (Ash Grey)',
    shortName: 'Hash',
    description: 'Bright ash and light grey background with strong text contrast',
    previewColors: {
      bg: '#E5E7EB',
      card: '#F8FAFC',
      accent: '#D4AF37',
      border: '#94A3B8',
      text: '#0F172A',
    },
  },
  {
    id: 'black',
    name: 'BAKI (Black)',
    shortName: 'Baki',
    description: 'True black and dark background with clear white text',
    previewColors: {
      bg: '#000000',
      card: '#0C0C0E',
      accent: '#D4AF37',
      border: '#3F3F46',
      text: '#FFFFFF',
    },
  },
  {
    id: 'navy',
    name: 'NAVY BLUE',
    shortName: 'Navy',
    badge: 'DEFAULT',
    description: 'Deep royal navy background with Royal Gold accents and high readability',
    previewColors: {
      bg: '#070B14',
      card: '#0B132B',
      accent: '#D4AF37',
      border: 'rgba(212, 175, 55, 0.5)',
      text: '#F8FAFC',
    },
  },
];

interface ThemeSelectorProps {
  className?: string;
  align?: 'left' | 'right' | 'start' | 'end';
  placement?: 'down' | 'up';
  showLabelOnMobile?: boolean;
}

export const ThemeSelector: React.FC<ThemeSelectorProps> = ({
  className = '',
  align = 'end',
  placement = 'down',
  showLabelOnMobile = false,
}) => {
  const { theme, setTheme } = useAppSettings();
  const { t } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const isStartAligned = align === 'left' || align === 'start';

  const activeThemeConfig =
    THEME_OPTIONS.find((t) => t.id === theme) ||
    THEME_OPTIONS.find(
      (t) =>
        (theme === 'light' && t.id === 'white') ||
        (theme === 'gray' && t.id === 'bright')
    ) ||
    THEME_OPTIONS[4];

  // Close popup on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleSelectTheme = (themeId: AppTheme) => {
    setTheme(themeId);
    setIsOpen(false);
  };

  return (
    <div className={`relative ${className}`} ref={containerRef}>
      {/* Top Header Theme Dropdown Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className={`h-9 sm:h-10 px-2.5 sm:px-3 rounded-xl border flex items-center gap-1.5 sm:gap-2 transition-all cursor-pointer select-none shadow-sm ${
          isOpen
            ? 'border-amber-400 bg-amber-500/15 text-amber-500 shadow-amber-500/10'
            : 'border-amber-500/35 hover:border-amber-400'
        }`}
        style={{
          backgroundColor: isOpen ? 'var(--bg-card, #0B132B)' : 'var(--bg-card-secondary, #131C38)',
          borderColor: isOpen ? 'var(--accent-gold, #D4AF37)' : 'var(--border-subtle, rgba(212, 175, 55, 0.35))',
          color: 'var(--text-main, #FFFFFF)',
        }}
        aria-label="Choose workspace theme"
        aria-expanded={isOpen}
        aria-haspopup="true"
        title={`Active Theme: ${activeThemeConfig.name}`}
      >
        {/* Circular Color Swatch Icon Preview */}
        <span
          className="w-4 h-4 sm:w-4.5 sm:h-4.5 rounded-full border-2 flex items-center justify-center shrink-0 shadow-inner"
          style={{
            backgroundColor: activeThemeConfig.previewColors.bg,
            borderColor: activeThemeConfig.previewColors.border,
          }}
        >
          <span
            className="w-1.5 h-1.5 rounded-full"
            style={{ backgroundColor: activeThemeConfig.previewColors.accent }}
          />
        </span>

        {/* Text Label */}
        <span
          className={`${
            showLabelOnMobile ? 'inline' : 'hidden sm:inline'
          } font-extrabold text-xs sm:text-sm tracking-tight truncate`}
          style={{ color: 'var(--text-main)' }}
        >
          {showLabelOnMobile ? activeThemeConfig.name : activeThemeConfig.shortName}
        </span>

        {/* Mobile current name indicator */}
        {!showLabelOnMobile && (
          <span className="sm:hidden font-extrabold text-[11px] tracking-tight whitespace-nowrap" style={{ color: 'var(--text-main)' }}>
            {activeThemeConfig.shortName}
          </span>
        )}

        {/* Dropdown Chevron Arrow */}
        <ChevronDown
          className={`w-3.5 h-3.5 text-amber-500 dark:text-amber-400 transition-transform duration-200 ms-auto shrink-0 ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {/* Choose Theme Popup Dialog */}
      {isOpen && (
        <div
          role="menu"
          aria-label={t.header.chooseTheme}
          className={`${
            placement === 'up'
              ? `absolute bottom-full mb-2.5 ${isStartAligned ? 'start-0' : 'end-0'} w-full min-w-[260px] sm:w-[320px]`
              : `fixed sm:absolute ${isStartAligned ? 'start-2 sm:start-0' : 'end-2 sm:end-0'} top-[4.25rem] sm:top-full sm:mt-2.5 w-[calc(100vw-1rem)] sm:w-[350px]`
          } max-w-sm rounded-2xl border-2 border-amber-500/40 shadow-2xl backdrop-blur-xl z-50 overflow-hidden animate-in fade-in duration-150`}
          style={{
            backgroundColor: 'var(--bg-modal, var(--bg-card, #0B132B))',
            borderColor: 'var(--border-strong, rgba(212, 175, 55, 0.45))',
            color: 'var(--text-main, #F8FAFC)',
          }}
        >
          {/* Top Royal Gold Accent Hairline */}
          <div className="h-1 w-full bg-gradient-to-r from-amber-500/20 via-amber-400 to-amber-500/20 shrink-0" />

          {/* Popup Header */}
          <div
            className="p-3.5 sm:p-4 border-b flex items-center justify-between"
            style={{
              borderColor: 'var(--border-subtle, rgba(212, 175, 55, 0.2))',
              backgroundColor: 'var(--bg-card-secondary, rgba(255, 255, 255, 0.03))',
            }}
          >
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center border border-amber-500/30 shrink-0 shadow-sm">
                <Palette className="w-4 h-4 text-amber-400" />
              </div>
              <div>
                <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider" style={{ color: 'var(--text-main)' }}>
                  {t.header.chooseTheme}
                </h3>
                <p className="text-[10px] font-bold" style={{ color: 'var(--text-muted, #94A3B8)' }}>
                  {t.header.selectAppearance}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-navy-800 transition-colors cursor-pointer"
              aria-label={t.common.close}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Theme Options Stack */}
          <div className="p-2.5 sm:p-3 space-y-2 max-h-[70vh] overflow-y-auto custom-scrollbar">
            {THEME_OPTIONS.map((themeOption) => {
              const isSelected =
                theme === themeOption.id ||
                (theme === 'light' && themeOption.id === 'white') ||
                (theme === 'gray' && themeOption.id === 'bright');

              return (
                <button
                  key={themeOption.id}
                  type="button"
                  onClick={() => handleSelectTheme(themeOption.id)}
                  className={`w-full p-2.5 sm:p-3 rounded-xl border text-start flex items-center justify-between gap-3 transition-all cursor-pointer group ${
                    isSelected
                      ? 'border-amber-400 bg-amber-500/15 shadow-md ring-1 ring-amber-400/50'
                      : 'hover:border-amber-500/40'
                  }`}
                  style={{
                    backgroundColor: isSelected
                      ? 'rgba(212, 175, 55, 0.12)'
                      : 'var(--bg-card, #0B132B)',
                    borderColor: isSelected
                      ? 'var(--accent-gold, #D4AF37)'
                      : 'var(--border-subtle, rgba(212, 175, 55, 0.2))',
                    color: 'var(--text-main, #F8FAFC)',
                  }}
                  role="menuitem"
                  aria-checked={isSelected}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {/* Circular Color Preview with outer ring and royal gold center dot */}
                    <div
                      className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full border-2 flex items-center justify-center shrink-0 shadow-md transition-transform group-hover:scale-105 ${
                        isSelected ? 'ring-2 ring-amber-400 ring-offset-2' : ''
                      }`}
                      style={{
                        backgroundColor: themeOption.previewColors.bg,
                        borderColor: themeOption.previewColors.border,
                      }}
                    >
                      {/* Secondary surface inset circle */}
                      <div
                        className="w-5 h-5 rounded-full border flex items-center justify-center shadow-inner"
                        style={{
                          backgroundColor: themeOption.previewColors.card,
                          borderColor: 'rgba(212, 175, 55, 0.4)',
                        }}
                      >
                        {/* Royal gold center badge */}
                        <div
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: themeOption.previewColors.accent }}
                        />
                      </div>
                    </div>

                    {/* Theme Name, Badge & Short Description */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span
                          className={`text-xs sm:text-sm font-black tracking-tight ${
                            isSelected
                              ? 'text-amber-500 dark:text-amber-400'
                              : ''
                          }`}
                          style={{
                            color: isSelected ? 'var(--accent-gold, #D4AF37)' : 'var(--text-main)',
                          }}
                        >
                          {themeOption.name}
                        </span>
                        {themeOption.badge && (
                          <span className="text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/40">
                            {themeOption.badge}
                          </span>
                        )}
                      </div>
                      <p
                        className="text-[11px] font-medium line-clamp-1 leading-tight"
                        style={{ color: 'var(--text-secondary, #94A3B8)' }}
                      >
                        {themeOption.description}
                      </p>
                    </div>
                  </div>

                  {/* Gold Checkmark for active theme */}
                  <div className="shrink-0 ps-1">
                    {isSelected ? (
                      <div className="w-6 h-6 rounded-full bg-gradient-to-br from-amber-400 to-amber-500 text-navy-950 flex items-center justify-center shadow-md">
                        <Check className="w-3.5 h-3.5 stroke-[3] text-navy-950" />
                      </div>
                    ) : (
                      <div
                        className="w-5 h-5 rounded-full border opacity-30 group-hover:opacity-70 transition-opacity"
                        style={{ borderColor: 'var(--border-subtle, #94A3B8)' }}
                      />
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Footer note */}
          <div
            className="px-4 py-2.5 border-t flex items-center justify-between text-[11px] font-bold"
            style={{
              borderColor: 'var(--border-subtle, rgba(212, 175, 55, 0.2))',
              backgroundColor: 'var(--bg-card-secondary, rgba(255, 255, 255, 0.02))',
              color: 'var(--text-muted, #94A3B8)',
            }}
          >
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-3 h-3 text-amber-400" />
              <span>{t.header.instantThemeSync}</span>
            </div>
            <span className="text-amber-500 dark:text-amber-400 font-black">{t.header.savedToDevice}</span>
          </div>
        </div>
      )}
    </div>
  );
};
