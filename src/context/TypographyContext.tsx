import React, { createContext, useContext, useState, useEffect } from 'react';

export type AppTheme = 'white' | 'lightgold' | 'bright' | 'black' | 'navy' | 'light' | 'gray';
export type ThemeMode = AppTheme | 'dark' | 'system';
export type FontSizeOption = 'small' | 'medium' | 'large' | 'xlarge' | 'xxlarge';
export type FontFamilyOption = 'jakarta' | 'system' | 'inter' | 'serif' | 'mono';
export type FontWeightOption = 'normal' | 'medium' | 'semibold' | 'bold';
export type BrandColorOption = 
  | 'gold' | 'amber' | 'emerald' | 'sapphire' | 'burgundy' | 'amethyst' | 'slate'
  | 'navy_gold' | 'teal' | 'copper' | 'rose_gold' | 'forest' | 'midnight'
  | 'graphite' | 'champagne' | 'ocean' | 'ruby' | 'custom';

export interface BrandPalette {
  id: string;
  name: string;
  primary: string;
  hover: string;
  dark: string;
  lightBg: string;
  subtleBg: string;
  textLight: string;
  textDark: string;
  buttonText: string;
  border: string;
  rgb: string;
}

export interface BusinessProfile {
  shopName: string;
  tagline: string;
  phoneNumber: string;
  address: string;
  email: string;
  currencySymbol: string;
  logoUrl: string;
}

export interface SecuritySettings {
  isPinEnabled: boolean;
  staffPin: string;
  isStaffModeActive: boolean;
}

export interface ReceiptPreferences {
  thermalPaperWidth: '58mm' | '80mm';
  showLogoOnReceipt: boolean;
  receiptFooterNote: string;
}

export interface AppSettings {
  themeMode: ThemeMode;
  fontSize: FontSizeOption;
  globalFontSize: number;
  fontFamily: FontFamilyOption;
  fontWeight: FontWeightOption;
  brandColor: BrandColorOption;
  customPalette?: BrandPalette;
  savedPalettes: BrandPalette[];
  businessProfile: BusinessProfile;
  dateFormat: 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD';
  timeFormat: '12h' | '24h';
  security: SecuritySettings;
  receipt: ReceiptPreferences;
  defaultLowStockThreshold: number;
}

export type TypographySettings = Pick<AppSettings, 'fontSize' | 'fontFamily' | 'fontWeight'>;

interface AppSettingsContextType {
  settings: AppSettings;
  theme: AppTheme;
  setTheme: (theme: AppTheme) => void;
  updateSettings: (newSettings: Partial<AppSettings>) => void;
  updateBusinessProfile: (newProfile: Partial<BusinessProfile>) => void;
  updateSecurity: (newSecurity: Partial<SecuritySettings>) => void;
  updateReceipt: (newReceipt: Partial<ReceiptPreferences>) => void;
  resetSettings: () => void;
  toggleStaffMode: (pinEntered?: string) => boolean;
  saveCustomPalette: (palette: BrandPalette) => void;
  deleteCustomPalette: (id: string) => void;
}

const STORAGE_KEY = 'su_maizare_app_settings_v3';
export const THEME_STORAGE_KEY = 'su_maizare_active_theme';

const DEFAULT_SETTINGS: AppSettings = {
  themeMode: 'navy',
  fontSize: 'medium',
  globalFontSize: 16,
  fontFamily: 'jakarta',
  fontWeight: 'semibold',
  brandColor: 'gold',
  savedPalettes: [],
  businessProfile: {
    shopName: 'SU & I NIGERIA LIMITED – MAIZARE K_AREWA',
    tagline: 'Textile Merchants, Fabrics & General Contractors',
    phoneNumber: '08063585078 / 07080020071',
    address: 'K/Arewa, Hadejia, Jigawa State, Nigeria.',
    email: 'info@sumaizare.com',
    currencySymbol: '₦',
    logoUrl: '',
  },
  dateFormat: 'DD/MM/YYYY',
  timeFormat: '12h',
  security: {
    isPinEnabled: false,
    staffPin: '1234',
    isStaffModeActive: false,
  },
  receipt: {
    thermalPaperWidth: '58mm',
    showLogoOnReceipt: true,
    receiptFooterNote: 'Thank you for patronizing SU & I MAIZARE! Goods sold are non-refundable.',
  },
  defaultLowStockThreshold: 5,
};

const AppSettingsContext = createContext<AppSettingsContextType>({
  settings: DEFAULT_SETTINGS,
  theme: 'navy',
  setTheme: () => {},
  updateSettings: () => {},
  updateBusinessProfile: () => {},
  updateSecurity: () => {},
  updateReceipt: () => {},
  resetSettings: () => {},
  toggleStaffMode: () => false,
  saveCustomPalette: () => {},
  deleteCustomPalette: () => {},
});

/**
 * Calculates whether black or white text provides optimal contrast against any background color (WCAG AAA).
 */
export function calculateContrastingTextColor(hexColor: string): string {
  if (!hexColor) return '#0F172A';
  let hex = hexColor.trim().replace('#', '');
  if (hex.length === 3) {
    hex = hex.split('').map((c) => c + c).join('');
  }
  if (hex.length !== 6) return '#FFFFFF';
  const r = parseInt(hex.substring(0, 2), 16) || 0;
  const g = parseInt(hex.substring(2, 4), 16) || 0;
  const b = parseInt(hex.substring(4, 6), 16) || 0;
  // Perceived brightness formula (BT.709)
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  // If light background (> 0.58), use ultra-dark text (#070B14) for maximum legibility. Otherwise white (#FFFFFF).
  return luminance > 0.58 ? '#070B14' : '#FFFFFF';
}

export const TypographyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<AppSettings>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        const rawAddress = parsed.businessProfile?.address;
        const sanitizedAddress =
          !rawAddress || rawAddress.includes('Kano') || rawAddress.includes('Abuja')
            ? 'K/Arewa, Hadejia, Jigawa State, Nigeria.'
            : rawAddress;

        const rawPhone = parsed.businessProfile?.phoneNumber;
        const sanitizedPhone =
          !rawPhone || rawPhone.includes('803 000') || !rawPhone.includes('08063585078')
            ? '08063585078, 07080020071'
            : rawPhone;

        let initialThemeMode: ThemeMode = 'navy';
        const explicitStoredTheme = localStorage.getItem(THEME_STORAGE_KEY) as string | null;
        if (explicitStoredTheme === 'system' || (!explicitStoredTheme && parsed.themeMode === 'system')) {
          initialThemeMode = 'system';
        } else if (
          explicitStoredTheme === 'white' ||
          explicitStoredTheme === 'lightgold' ||
          explicitStoredTheme === 'bright' ||
          explicitStoredTheme === 'black' ||
          explicitStoredTheme === 'navy' ||
          explicitStoredTheme === 'light' ||
          explicitStoredTheme === 'gray' ||
          explicitStoredTheme === 'dark'
        ) {
          if (explicitStoredTheme === 'white' || explicitStoredTheme === 'light') {
            initialThemeMode = 'white';
          } else if (explicitStoredTheme === 'lightgold') {
            initialThemeMode = 'lightgold';
          } else if (explicitStoredTheme === 'bright' || explicitStoredTheme === 'gray') {
            initialThemeMode = 'bright';
          } else if (explicitStoredTheme === 'black') {
            initialThemeMode = 'black';
          } else {
            initialThemeMode = 'navy';
          }
        } else if (parsed.themeMode === 'white' || parsed.themeMode === 'light') {
          initialThemeMode = 'white';
        } else if (parsed.themeMode === 'lightgold') {
          initialThemeMode = 'lightgold';
        } else if (parsed.themeMode === 'bright' || parsed.themeMode === 'gray') {
          initialThemeMode = 'bright';
        } else if (parsed.themeMode === 'black') {
          initialThemeMode = 'black';
        } else if (parsed.themeMode === 'system') {
          initialThemeMode = 'system';
        } else {
          initialThemeMode = 'navy';
        }

        return {
          ...DEFAULT_SETTINGS,
          ...parsed,
          themeMode: initialThemeMode,
          fontSize: (parsed.fontSize === 'small' ? 'medium' : parsed.fontSize) || 'medium',
          globalFontSize:
            typeof parsed.globalFontSize === 'number' && parsed.globalFontSize >= 12 && parsed.globalFontSize <= 24
              ? parsed.globalFontSize
              : 16,
          brandColor: parsed.brandColor || 'gold',
          businessProfile: {
            ...DEFAULT_SETTINGS.businessProfile,
            ...parsed.businessProfile,
            address: sanitizedAddress,
            phoneNumber: sanitizedPhone,
          },
          security: { ...DEFAULT_SETTINGS.security, ...parsed.security },
          receipt: { ...DEFAULT_SETTINGS.receipt, ...parsed.receipt },
          savedPalettes: parsed.savedPalettes || [],
          defaultLowStockThreshold:
            typeof parsed.defaultLowStockThreshold === 'number' && parsed.defaultLowStockThreshold >= 0
              ? parsed.defaultLowStockThreshold
              : 5,
        };
      }

      const standaloneStoredTheme = localStorage.getItem(THEME_STORAGE_KEY) as string | null;
      if (standaloneStoredTheme) {
        let resolvedStoredMode: ThemeMode = 'navy';
        if (standaloneStoredTheme === 'system') resolvedStoredMode = 'system';
        else if (standaloneStoredTheme === 'lightgold') resolvedStoredMode = 'lightgold';
        else if (standaloneStoredTheme === 'white' || standaloneStoredTheme === 'light') resolvedStoredMode = 'white';
        else if (standaloneStoredTheme === 'bright' || standaloneStoredTheme === 'gray') resolvedStoredMode = 'bright';
        else if (standaloneStoredTheme === 'black') resolvedStoredMode = 'black';
        return {
          ...DEFAULT_SETTINGS,
          themeMode: resolvedStoredMode,
        };
      }
    } catch {
      // Fallback if localStorage corrupt
    }
    return DEFAULT_SETTINGS;
  });

  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return true;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    if (mq.addEventListener) {
      mq.addEventListener('change', handler);
      return () => mq.removeEventListener('change', handler);
    }
    mq.addListener(handler);
    return () => mq.removeListener(handler);
  }, []);

  const resolveActiveTheme = (mode: ThemeMode | string): AppTheme => {
    if (mode === 'system') {
      return systemPrefersDark ? 'navy' : 'white';
    }
    if (mode === 'dark' || mode === 'navy') return 'navy';
    if (mode === 'lightgold') return 'lightgold';
    if (mode === 'light' || mode === 'white') return 'white';
    if (mode === 'bright' || mode === 'gray') return 'bright';
    if (mode === 'black') return 'black';
    return 'navy';
  };

  const currentTheme: AppTheme = resolveActiveTheme(settings.themeMode);

  const setTheme = (newTheme: AppTheme) => {
    const resolved = resolveActiveTheme(newTheme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, resolved);
    } catch {}
    updateSettings({ themeMode: resolved });
  };

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
      localStorage.setItem(THEME_STORAGE_KEY, settings.themeMode === 'system' ? 'system' : currentTheme);
    } catch {
      // Ignore storage write errors
    }

    const root = document.documentElement;

    const applyAppTheme = (theme: AppTheme) => {
      const activeTheme = resolveActiveTheme(theme);
      root.classList.remove('theme-navy', 'theme-light', 'theme-gray', 'theme-black', 'theme-white', 'theme-bright', 'theme-lightgold', 'dark');
      document.body.classList.remove('theme-navy', 'theme-light', 'theme-gray', 'theme-black', 'theme-white', 'theme-bright', 'theme-lightgold', 'light-theme');
      root.setAttribute('data-theme', activeTheme);
      document.body.setAttribute('data-theme', activeTheme);

      if (activeTheme === 'navy') {
        root.classList.add('dark', 'theme-navy');
        document.body.classList.add('theme-navy');
        root.style.setProperty('--bg-app', '#070B14');
        root.style.setProperty('--bg-primary', '#070B14');
        root.style.setProperty('--bg-card', '#0B132B');
        root.style.setProperty('--card-bg', '#0B132B');
        root.style.setProperty('--bg-card-secondary', '#131C38');
        root.style.setProperty('--bg-sidebar', '#070B14');
        root.style.setProperty('--bg-sidebar-header', '#0B132B');
        root.style.setProperty('--bg-header', 'rgba(11, 19, 43, 0.95)');
        root.style.setProperty('--bg-input', '#070B14');
        root.style.setProperty('--bg-dropdown', '#0B132B');
        root.style.setProperty('--bg-modal', '#0B132B');
        root.style.setProperty('--text-main', '#FFFFFF');
        root.style.setProperty('--text-primary', '#F8FAFC');
        root.style.setProperty('--text-secondary', '#CBD5E1');
        root.style.setProperty('--text-muted', '#94A3B8');
        root.style.setProperty('--card-border', 'rgba(217, 119, 6, 0.25)');
        root.style.setProperty('--border-subtle', 'rgba(217, 119, 6, 0.2)');
        root.style.setProperty('--border-color', 'rgba(217, 119, 6, 0.25)');
        root.style.setProperty('--border-strong', 'rgba(217, 119, 6, 0.45)');
        root.style.setProperty('--accent-gold', '#D4AF37');
        root.style.setProperty('--accent-gold-hover', '#B59226');
        root.style.backgroundColor = '#070B14';
        document.body.style.backgroundColor = '#070B14';
        document.body.style.color = '#F8FAFC';
      } else if (activeTheme === 'lightgold') {
        root.classList.add('theme-lightgold');
        document.body.classList.add('light-theme', 'theme-lightgold');
        root.style.setProperty('--bg-app', '#F5E6B8');
        root.style.setProperty('--bg-primary', '#F5E6B8');
        root.style.setProperty('--bg-card', '#F8EDCE');
        root.style.setProperty('--card-bg', '#F8EDCE');
        root.style.setProperty('--bg-card-secondary', '#F2E0B0');
        root.style.setProperty('--bg-sidebar', '#F8EDCE');
        root.style.setProperty('--bg-sidebar-header', '#F5E6B8');
        root.style.setProperty('--bg-header', 'rgba(245, 230, 184, 0.98)');
        root.style.setProperty('--bg-input', '#F8EDCE');
        root.style.setProperty('--bg-dropdown', '#F8EDCE');
        root.style.setProperty('--bg-modal', '#F8EDCE');
        root.style.setProperty('--text-main', '#5B3516');
        root.style.setProperty('--text-primary', '#5B3516');
        root.style.setProperty('--text-secondary', '#5B3516');
        root.style.setProperty('--text-muted', '#7A4B23');
        root.style.setProperty('--card-border', '#D4AF37');
        root.style.setProperty('--border-subtle', 'rgba(212, 175, 55, 0.55)');
        root.style.setProperty('--border-color', '#D4AF37');
        root.style.setProperty('--border-strong', '#D4AF37');
        root.style.setProperty('--accent-gold', '#D4AF37');
        root.style.setProperty('--accent-gold-hover', '#B59226');
        root.style.backgroundColor = '#F5E6B8';
        document.body.style.backgroundColor = '#F5E6B8';
        document.body.style.color = '#5B3516';
      } else if (activeTheme === 'white') {
        root.classList.add('theme-white', 'theme-light');
        document.body.classList.add('light-theme', 'theme-white', 'theme-light');
        root.style.setProperty('--bg-app', '#FFFFFF');
        root.style.setProperty('--bg-primary', '#FFFFFF');
        root.style.setProperty('--bg-card', '#FFFFFF');
        root.style.setProperty('--card-bg', '#FFFFFF');
        root.style.setProperty('--bg-card-secondary', '#F8FAFC');
        root.style.setProperty('--bg-sidebar', '#FFFFFF');
        root.style.setProperty('--bg-sidebar-header', '#F8FAFC');
        root.style.setProperty('--bg-header', 'rgba(255, 255, 255, 0.98)');
        root.style.setProperty('--bg-input', '#FFFFFF');
        root.style.setProperty('--bg-dropdown', '#FFFFFF');
        root.style.setProperty('--bg-modal', '#FFFFFF');
        root.style.setProperty('--text-main', '#0F172A');
        root.style.setProperty('--text-primary', '#0F172A');
        root.style.setProperty('--text-secondary', '#334155');
        root.style.setProperty('--text-muted', '#64748B');
        root.style.setProperty('--card-border', '#E2E8F0');
        root.style.setProperty('--border-subtle', '#E2E8F0');
        root.style.setProperty('--border-color', '#E2E8F0');
        root.style.setProperty('--border-strong', 'rgba(212, 175, 55, 0.45)');
        root.style.setProperty('--accent-gold', '#D4AF37');
        root.style.setProperty('--accent-gold-hover', '#B59226');
        root.style.backgroundColor = '#FFFFFF';
        document.body.style.backgroundColor = '#FFFFFF';
        document.body.style.color = '#0F172A';
      } else if (activeTheme === 'bright') {
        root.classList.add('theme-bright', 'theme-gray');
        document.body.classList.add('light-theme', 'theme-bright', 'theme-gray');
        root.style.setProperty('--bg-app', '#E5E7EB');
        root.style.setProperty('--bg-primary', '#E5E7EB');
        root.style.setProperty('--bg-card', '#F8FAFC');
        root.style.setProperty('--card-bg', '#F8FAFC');
        root.style.setProperty('--bg-card-secondary', '#E2E8F0');
        root.style.setProperty('--bg-sidebar', '#F1F5F9');
        root.style.setProperty('--bg-sidebar-header', '#E2E8F0');
        root.style.setProperty('--bg-header', 'rgba(241, 245, 249, 0.96)');
        root.style.setProperty('--bg-input', '#FFFFFF');
        root.style.setProperty('--bg-dropdown', '#F8FAFC');
        root.style.setProperty('--bg-modal', '#F8FAFC');
        root.style.setProperty('--text-main', '#09090B');
        root.style.setProperty('--text-primary', '#0F172A');
        root.style.setProperty('--text-secondary', '#1E293B');
        root.style.setProperty('--text-muted', '#475569');
        root.style.setProperty('--card-border', '#CBD5E1');
        root.style.setProperty('--border-subtle', '#CBD5E1');
        root.style.setProperty('--border-color', '#CBD5E1');
        root.style.setProperty('--border-strong', 'rgba(212, 175, 55, 0.5)');
        root.style.setProperty('--accent-gold', '#D4AF37');
        root.style.setProperty('--accent-gold-hover', '#B59226');
        root.style.backgroundColor = '#E5E7EB';
        document.body.style.backgroundColor = '#E5E7EB';
        document.body.style.color = '#09090B';
      } else if (activeTheme === 'black') {
        root.classList.add('dark', 'theme-black');
        document.body.classList.add('theme-black');
        root.style.setProperty('--bg-app', '#000000');
        root.style.setProperty('--bg-primary', '#000000');
        root.style.setProperty('--bg-card', '#0C0C0E');
        root.style.setProperty('--card-bg', '#0C0C0E');
        root.style.setProperty('--bg-card-secondary', '#141416');
        root.style.setProperty('--bg-sidebar', '#000000');
        root.style.setProperty('--bg-sidebar-header', '#080809');
        root.style.setProperty('--bg-header', 'rgba(0, 0, 0, 0.95)');
        root.style.setProperty('--bg-input', '#000000');
        root.style.setProperty('--bg-dropdown', '#0C0C0E');
        root.style.setProperty('--bg-modal', '#0C0C0E');
        root.style.setProperty('--text-main', '#FFFFFF');
        root.style.setProperty('--text-primary', '#FFFFFF');
        root.style.setProperty('--text-secondary', '#E4E4E7');
        root.style.setProperty('--text-muted', '#A1A1AA');
        root.style.setProperty('--card-border', '#27272A');
        root.style.setProperty('--border-subtle', '#27272A');
        root.style.setProperty('--border-color', '#27272A');
        root.style.setProperty('--border-strong', 'rgba(217, 119, 6, 0.45)');
        root.style.setProperty('--accent-gold', '#D4AF37');
        root.style.setProperty('--accent-gold-hover', '#F59E0B');
        root.style.backgroundColor = '#000000';
        document.body.style.backgroundColor = '#000000';
        document.body.style.color = '#FFFFFF';
      }

      const metaThemeColorMap: Record<AppTheme, string> = {
        navy: '#070B14',
        lightgold: '#F5E6B8',
        white: '#FFFFFF',
        light: '#FFFFFF',
        bright: '#E5E7EB',
        gray: '#E5E7EB',
        black: '#000000',
      };
      const metaThemeEl = document.querySelector('meta[name="theme-color"]');
      if (metaThemeEl) {
        metaThemeEl.setAttribute('content', metaThemeColorMap[activeTheme] || '#070B14');
      }
    };

    applyAppTheme(currentTheme);

    // 2. Font Scale (Strict adherence: keep standard size intact, 1.0 baseline)
    let scale = '1';
    if (settings.fontSize === 'small') scale = '0.92';
    if (settings.fontSize === 'medium') scale = '1';
    if (settings.fontSize === 'large') scale = '1.08';
    if (settings.fontSize === 'xlarge') scale = '1.16';
    if (settings.fontSize === 'xxlarge') scale = '1.25';
    root.style.setProperty('--app-font-scale', scale);

    // 2b. Global Base Font Size in Pixels (default 16px standard, not artificially inflated)
    const baseFontSizePx =
      typeof settings.globalFontSize === 'number' && settings.globalFontSize >= 12 && settings.globalFontSize <= 24
        ? settings.globalFontSize
        : 16;
    root.style.setProperty('--app-base-font-size', `${baseFontSizePx}px`);
    root.style.setProperty('--app-font-size', `${baseFontSizePx}px`);
    root.style.fontSize = `${baseFontSizePx}px`;

    // 3. Font Family
    let family = "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif";
    if (settings.fontFamily === 'system') family = "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
    if (settings.fontFamily === 'inter') family = "'Inter', system-ui, sans-serif";
    if (settings.fontFamily === 'serif') family = "'Playfair Display', Georgia, serif";
    if (settings.fontFamily === 'mono') family = "'JetBrains Mono', monospace";
    root.style.setProperty('--app-font-family', family);
    root.style.setProperty('--app-font', family);

    // 4. Font Weight Base (500 clean crisp body weight)
    let weight = '500';
    if (settings.fontWeight === 'normal') weight = '500';
    if (settings.fontWeight === 'medium') weight = '550';
    if (settings.fontWeight === 'semibold') weight = '600';
    if (settings.fontWeight === 'bold') weight = '700';
    root.style.setProperty('--app-font-weight-body', weight);

    // 5. Brand Accent Colors & Data Attributes
    root.setAttribute('data-brand', settings.brandColor);

    const brandPalettes: Record<string, BrandPalette> = {
      gold: {
        id: 'gold', name: 'Royal Gold & Navy', primary: '#D4AF37', hover: '#B59226', dark: '#B45309', lightBg: '#FFFBEB', subtleBg: '#FEF3C7', textLight: '#92400E', textDark: '#FDE047', buttonText: '#070B14', border: 'rgba(212, 175, 55, 0.4)', rgb: '212, 175, 55',
      },
      amber: {
        id: 'amber', name: 'Amber Orange', primary: '#f59e0b', hover: '#d97706', dark: '#b45309', lightBg: '#FFFBEB', subtleBg: '#FEF3C7', textLight: '#92400E', textDark: '#FCD34D', buttonText: '#070B14', border: 'rgba(245, 158, 11, 0.45)', rgb: '245, 158, 11',
      },
      emerald: {
        id: 'emerald', name: 'Emerald Mint', primary: '#10B981', hover: '#059669', dark: '#047857', lightBg: '#ECFDF5', subtleBg: '#D1FAE5', textLight: '#065F46', textDark: '#6EE7B7', buttonText: '#FFFFFF', border: 'rgba(16, 185, 129, 0.4)', rgb: '16, 185, 129',
      },
      sapphire: {
        id: 'sapphire', name: 'Sapphire Blue', primary: '#2563EB', hover: '#1D4ED8', dark: '#1E40AF', lightBg: '#EFF6FF', subtleBg: '#DBEAFE', textLight: '#1E40AF', textDark: '#93C5FD', buttonText: '#FFFFFF', border: 'rgba(37, 99, 235, 0.4)', rgb: '37, 99, 235',
      },
      burgundy: {
        id: 'burgundy', name: 'Burgundy Wine', primary: '#BE123C', hover: '#9F1239', dark: '#881337', lightBg: '#FFF1F2', subtleBg: '#FFE4E6', textLight: '#881337', textDark: '#FDA4AF', buttonText: '#FFFFFF', border: 'rgba(190, 18, 60, 0.4)', rgb: '190, 18, 60',
      },
      amethyst: {
        id: 'amethyst', name: 'Amethyst Purple', primary: '#8B5CF6', hover: '#7C3AED', dark: '#6D28D9', lightBg: '#F5F3FF', subtleBg: '#EDE9FE', textLight: '#5B21B6', textDark: '#C4B5FD', buttonText: '#FFFFFF', border: 'rgba(139, 92, 246, 0.4)', rgb: '139, 92, 246',
      },
      slate: {
        id: 'slate', name: 'Slate Charcoal', primary: '#475569', hover: '#334155', dark: '#1E293B', lightBg: '#F8FAFC', subtleBg: '#F1F5F9', textLight: '#1E293B', textDark: '#E2E8F0', buttonText: '#FFFFFF', border: 'rgba(71, 85, 105, 0.4)', rgb: '71, 85, 105',
      },
      navy_gold: {
        id: 'navy_gold', name: 'Royal Navy & Gold', primary: '#1E293B', hover: '#0F172A', dark: '#020617', lightBg: '#F8FAFC', subtleBg: '#F1F5F9', textLight: '#0F172A', textDark: '#FDE047', buttonText: '#FFFFFF', border: 'rgba(30, 41, 59, 0.4)', rgb: '30, 41, 59',
      },
      teal: {
        id: 'teal', name: 'Modern Teal', primary: '#0D9488', hover: '#0F766E', dark: '#115E59', lightBg: '#F0FDFA', subtleBg: '#CCFBF1', textLight: '#115E59', textDark: '#5EEAD4', buttonText: '#FFFFFF', border: 'rgba(13, 148, 136, 0.4)', rgb: '13, 148, 136',
      },
      copper: {
        id: 'copper', name: 'Burnt Copper', primary: '#B45309', hover: '#92400E', dark: '#78350F', lightBg: '#FFFBEB', subtleBg: '#FEF3C7', textLight: '#78350F', textDark: '#FDE047', buttonText: '#FFFFFF', border: 'rgba(180, 83, 9, 0.4)', rgb: '180, 83, 9',
      },
      rose_gold: {
        id: 'rose_gold', name: 'Rose Gold', primary: '#FB7185', hover: '#F43F5E', dark: '#E11D48', lightBg: '#FFF1F2', subtleBg: '#FFE4E6', textLight: '#9F1239', textDark: '#FFE4E6', buttonText: '#070B14', border: 'rgba(251, 113, 133, 0.4)', rgb: '251, 113, 133',
      },
      forest: {
        id: 'forest', name: 'Forest Green', primary: '#15803D', hover: '#166534', dark: '#14532D', lightBg: '#F0FDF4', subtleBg: '#DCFCE7', textLight: '#14532D', textDark: '#86EFAC', buttonText: '#FFFFFF', border: 'rgba(21, 128, 61, 0.4)', rgb: '21, 128, 61',
      },
      midnight: {
        id: 'midnight', name: 'Midnight Blue', primary: '#1E1B4B', hover: '#312E81', dark: '#0F0E2A', lightBg: '#EEF2FF', subtleBg: '#E0E7FF', textLight: '#312E81', textDark: '#A5B4FC', buttonText: '#FFFFFF', border: 'rgba(30, 27, 75, 0.4)', rgb: '30, 27, 75',
      },
      graphite: {
        id: 'graphite', name: 'Graphite', primary: '#27272A', hover: '#18181B', dark: '#09090B', lightBg: '#F9FAFB', subtleBg: '#F3F4F6', textLight: '#18181B', textDark: '#E4E4E7', buttonText: '#FFFFFF', border: 'rgba(39, 39, 42, 0.4)', rgb: '39, 39, 42',
      },
      champagne: {
        id: 'champagne', name: 'Champagne Gold', primary: '#FCD34D', hover: '#FBBF24', dark: '#D97706', lightBg: '#FFFBEB', subtleBg: '#FEF3C7', textLight: '#92400E', textDark: '#FDE68A', buttonText: '#070B14', border: 'rgba(252, 211, 77, 0.4)', rgb: '252, 211, 77',
      },
      ocean: {
        id: 'ocean', name: 'Ocean Deep', primary: '#0284C7', hover: '#0369A1', dark: '#075985', lightBg: '#F0F9FF', subtleBg: '#E0F2FE', textLight: '#0369A1', textDark: '#7DD3FC', buttonText: '#FFFFFF', border: 'rgba(2, 132, 199, 0.4)', rgb: '2, 132, 199',
      },
      ruby: {
        id: 'ruby', name: 'Ruby Red', primary: '#9F1239', hover: '#881337', dark: '#4C0519', lightBg: '#FFF1F2', subtleBg: '#FFE4E6', textLight: '#881337', textDark: '#FDA4AF', buttonText: '#FFFFFF', border: 'rgba(159, 18, 57, 0.4)', rgb: '159, 18, 57',
      },
    };

    let activePalette = brandPalettes[settings.brandColor];
    if (settings.brandColor === 'custom' && settings.customPalette) {
      activePalette = settings.customPalette;
    }
    if (!activePalette) activePalette = brandPalettes.gold;

    const calculatedBtnText = activePalette.buttonText || calculateContrastingTextColor(activePalette.primary);

    const isLightGoldMode = currentTheme === 'lightgold';
    const effectiveBtnText =
      isLightGoldMode && (settings.brandColor === 'gold' || settings.brandColor === 'amber' || settings.brandColor === 'champagne')
        ? '#5B3516'
        : calculatedBtnText;

    root.style.setProperty('--accent-color', isLightGoldMode && settings.brandColor === 'gold' ? '#D4AF37' : activePalette.primary);
    root.style.setProperty('--app-brand-accent', isLightGoldMode && settings.brandColor === 'gold' ? '#D4AF37' : activePalette.primary);
    root.style.setProperty('--app-brand-accent-hover', activePalette.hover);
    root.style.setProperty('--app-brand-accent-dark', activePalette.dark);
    root.style.setProperty('--app-brand-accent-50', isLightGoldMode ? '#F8EDCE' : activePalette.lightBg);
    root.style.setProperty('--app-brand-accent-100', isLightGoldMode ? '#F5E6B8' : activePalette.subtleBg);
    root.style.setProperty('--app-brand-text-light', isLightGoldMode ? '#5B3516' : activePalette.textLight);
    root.style.setProperty('--app-brand-text-dark', isLightGoldMode ? '#5B3516' : activePalette.textDark);
    root.style.setProperty('--app-brand-btn-text', effectiveBtnText);
    root.style.setProperty('--app-brand-border', isLightGoldMode ? '#D4AF37' : activePalette.border);
    root.style.setProperty('--app-brand-rgb', isLightGoldMode ? '212, 175, 55' : activePalette.rgb);

    const isDark = currentTheme === 'navy' || currentTheme === 'black';
    const adaptiveAccentText = isDark ? activePalette.textDark : isLightGoldMode ? '#5B3516' : activePalette.textLight;
    root.style.setProperty('--app-brand-text-adaptive', adaptiveAccentText);
  }, [settings, currentTheme]);

  const updateSettings = (newSettings: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...newSettings }));
  };

  const updateBusinessProfile = (newProfile: Partial<BusinessProfile>) => {
    setSettings((prev) => ({
      ...prev,
      businessProfile: { ...prev.businessProfile, ...newProfile },
    }));
  };

  const updateSecurity = (newSecurity: Partial<SecuritySettings>) => {
    setSettings((prev) => ({
      ...prev,
      security: { ...prev.security, ...newSecurity },
    }));
  };

  const updateReceipt = (newReceipt: Partial<ReceiptPreferences>) => {
    setSettings((prev) => ({
      ...prev,
      receipt: { ...prev.receipt, ...newReceipt },
    }));
  };

  const resetSettings = () => {
    setSettings(DEFAULT_SETTINGS);
  };

  const saveCustomPalette = (palette: BrandPalette) => {
    setSettings(prev => ({
      ...prev,
      savedPalettes: [...prev.savedPalettes.filter(p => p.id !== palette.id), palette]
    }));
  };

  const deleteCustomPalette = (id: string) => {
    setSettings(prev => ({
      ...prev,
      savedPalettes: prev.savedPalettes.filter(p => p.id !== id)
    }));
  };

  const toggleStaffMode = (pinEntered?: string): boolean => {
    if (settings.security.isStaffModeActive) {
      if (settings.security.isPinEnabled && settings.security.staffPin) {
        if (pinEntered === settings.security.staffPin) {
          updateSecurity({ isStaffModeActive: false });
          return true;
        }
        return false;
      }
      updateSecurity({ isStaffModeActive: false });
      return true;
    } else {
      updateSecurity({ isStaffModeActive: true });
      return true;
    }
  };

  return (
    <AppSettingsContext.Provider
      value={{
        settings,
        theme: currentTheme,
        setTheme,
        updateSettings,
        updateBusinessProfile,
        updateSecurity,
        updateReceipt,
        resetSettings,
        toggleStaffMode,
        saveCustomPalette,
        deleteCustomPalette,
      }}
    >
      {children}
    </AppSettingsContext.Provider>
  );
};

export const useAppSettings = () => useContext(AppSettingsContext);
export const useTypography = () => {
  const { settings, updateSettings, resetSettings } = useContext(AppSettingsContext);
  return {
    settings: {
      fontSize: settings.fontSize,
      fontFamily: settings.fontFamily,
      fontWeight: settings.fontWeight,
    },
    updateSettings: (newSettings: Partial<TypographySettings>) => updateSettings(newSettings),
    resetSettings,
  };
};
