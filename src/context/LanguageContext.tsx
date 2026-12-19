import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  DEFAULT_LANGUAGE,
  LANGUAGE_CONFIGS,
  LanguageCode,
  LanguageConfig,
  TextDirection,
  TranslationDictionary,
  formatTemplate,
  getDictionary,
  getIntlLocale,
  getLanguageConfig,
  translate,
} from '../i18n';
import {
  fetchUserLanguageFromFirestore,
  getLocalLanguagePreference,
  normalizeLanguageCode,
  saveLocalLanguagePreference,
  saveUserLanguageToFirestore,
} from '../services/languagePreferenceService';
import { useAuth } from './AuthContext';

interface LanguageContextType {
  language: LanguageCode;
  dir: TextDirection;
  isRtl: boolean;
  config: LanguageConfig;
  languages: LanguageConfig[];
  t: TranslationDictionary;
  tr: (path: string, params?: Record<string, string | number>) => string;
  fmt: (template: string, params?: Record<string, string | number>) => string;
  setLanguage: (lang: LanguageCode) => void;
  formatDate: (date: Date | string | number, options?: Intl.DateTimeFormatOptions) => string;
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

function applyDocumentLanguageAttributes(lang: LanguageCode, dir: TextDirection): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.lang = lang;
  root.dir = dir;
  root.setAttribute('data-lang', lang);
  root.setAttribute('data-dir', dir);
  if (dir === 'rtl') {
    root.classList.add('rtl');
    root.classList.remove('ltr');
  } else {
    root.classList.add('ltr');
    root.classList.remove('rtl');
  }
  if (document.body) {
    document.body.dir = dir;
  }
}

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser } = useAuth();
  const uid = currentUser?.uid ?? null;

  const [language, setLanguageState] = useState<LanguageCode>(() => {
    const initial = getLocalLanguagePreference(uid);
    applyDocumentLanguageAttributes(initial, getLanguageConfig(initial).dir);
    return initial;
  });

  // Track latest active language via ref so async Firestore reads never overwrite a fresh manual tap
  const userManuallyChangedDuringUidRef = useRef<string | null>(null);
  const previousUidRef = useRef<string | null>(uid);

  const config = useMemo(() => getLanguageConfig(language), [language]);
  const dir = config.dir;
  const isRtl = dir === 'rtl';
  const t = useMemo(() => getDictionary(language), [language]);

  // Apply DOM dir/lang attributes immediately whenever language changes
  useEffect(() => {
    applyDocumentLanguageAttributes(language, dir);
  }, [language, dir]);

  // Sync user's saved language preference when signing in or switching users.
  // Note: On logout (uid becomes null), NEVER reset to English — preserve last active language!
  useEffect(() => {
    const prevUid = previousUidRef.current;
    previousUidRef.current = uid;

    if (!uid) {
      userManuallyChangedDuringUidRef.current = null;
      return;
    }

    // If user just signed in (or switched account), hydrate per-user preference
    if (prevUid !== uid) {
      userManuallyChangedDuringUidRef.current = null;
      const localPerUserOrActive = getLocalLanguagePreference(uid);
      if (localPerUserOrActive !== language) {
        setLanguageState(localPerUserOrActive);
        applyDocumentLanguageAttributes(
          localPerUserOrActive,
          getLanguageConfig(localPerUserOrActive).dir
        );
      }
    }

    let cancelled = false;
    fetchUserLanguageFromFirestore(uid).then((remoteLang) => {
      if (cancelled) return;
      // Do not clobber if the user manually picked a language in this session right after sign-in
      if (userManuallyChangedDuringUidRef.current === uid) return;

      if (remoteLang) {
        setLanguageState(remoteLang);
        saveLocalLanguagePreference(remoteLang, uid);
      } else {
        // First time this account signs in without a remote preference: persist current local choice to Firestore
        const currentLocal = getLocalLanguagePreference(uid);
        saveUserLanguageToFirestore(uid, currentLocal);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [uid]);

  // Listen to storage updates from other tabs so language stays synchronized across tabs
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'su_maizare_lang_active' && e.newValue) {
        const nextLang = normalizeLanguageCode(e.newValue);
        if (nextLang && nextLang !== language) {
          setLanguageState(nextLang);
        }
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [language]);

  const setLanguage = useCallback(
    (nextLang: LanguageCode) => {
      const normalized = normalizeLanguageCode(nextLang) || DEFAULT_LANGUAGE;
      if (uid) {
        userManuallyChangedDuringUidRef.current = uid;
      }
      setLanguageState(normalized);
      applyDocumentLanguageAttributes(normalized, getLanguageConfig(normalized).dir);
      saveLocalLanguagePreference(normalized, uid);
      if (uid) {
        saveUserLanguageToFirestore(uid, normalized);
      }
    },
    [uid]
  );

  const tr = useCallback(
    (path: string, params?: Record<string, string | number>) => translate(t, path, params),
    [t]
  );

  const fmt = useCallback(
    (template: string, params?: Record<string, string | number>) => formatTemplate(template, params),
    []
  );

  const formatDate = useCallback(
    (date: Date | string | number, options?: Intl.DateTimeFormatOptions) => {
      try {
        const d = date instanceof Date ? date : new Date(date);
        if (Number.isNaN(d.getTime())) return String(date);
        return new Intl.DateTimeFormat(getIntlLocale(language), options).format(d);
      } catch {
        return String(date);
      }
    },
    [language]
  );

  const formatNumber = useCallback(
    (value: number, options?: Intl.NumberFormatOptions) => {
      try {
        return new Intl.NumberFormat('en-NG', options).format(value);
      } catch {
        return String(value);
      }
    },
    []
  );

  const value = useMemo<LanguageContextType>(
    () => ({
      language,
      dir,
      isRtl,
      config,
      languages: LANGUAGE_CONFIGS,
      t,
      tr,
      fmt,
      setLanguage,
      formatDate,
      formatNumber,
    }),
    [language, dir, isRtl, config, t, tr, fmt, setLanguage, formatDate, formatNumber]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export function useLanguage(): LanguageContextType {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return ctx;
}
