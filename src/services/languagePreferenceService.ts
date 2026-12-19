import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { DEFAULT_LANGUAGE, LanguageCode } from '../i18n/types';

export const ACTIVE_LANGUAGE_STORAGE_KEY = 'su_maizare_lang_active';
export const USER_LANGUAGE_STORAGE_PREFIX = 'su_maizare_lang_uid_';
const PREF_DOC_ID = 'language';

const VALID_LANGUAGES = new Set<LanguageCode>(['en', 'ha', 'ar', 'fr']);

export function normalizeLanguageCode(raw: unknown): LanguageCode | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toLowerCase() as LanguageCode;
  return VALID_LANGUAGES.has(cleaned) ? cleaned : null;
}

/**
 * Reads the persisted language synchronously from localStorage so there is
 * zero layout flash on startup and the last choice remains remembered
 * even across logout / login / app restart.
 */
export function getLocalLanguagePreference(uid?: string | null): LanguageCode {
  if (typeof window === 'undefined') return DEFAULT_LANGUAGE;
  try {
    if (uid) {
      const perUser = normalizeLanguageCode(
        localStorage.getItem(`${USER_LANGUAGE_STORAGE_PREFIX}${uid}`)
      );
      if (perUser) return perUser;
    }
    const active = normalizeLanguageCode(localStorage.getItem(ACTIVE_LANGUAGE_STORAGE_KEY));
    if (active) return active;
  } catch {
    // Ignore storage read restrictions
  }
  return DEFAULT_LANGUAGE;
}

/**
 * Persists language synchronously in localStorage for both the active session
 * and the specific user UID (if signed in). Never cleared on logout.
 */
export function saveLocalLanguagePreference(lang: LanguageCode, uid?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(ACTIVE_LANGUAGE_STORAGE_KEY, lang);
    if (uid) {
      localStorage.setItem(`${USER_LANGUAGE_STORAGE_PREFIX}${uid}`, lang);
    }
  } catch {
    // Ignore storage write restrictions
  }
}

/**
 * Fetches the signed-in user's saved language preference from Firestore:
 * `/users/${uid}/preferences/language`.
 * Safe fallback to localStorage if offline or permission-restricted.
 */
export async function fetchUserLanguageFromFirestore(uid: string): Promise<LanguageCode | null> {
  if (!uid) return null;
  try {
    const prefRef = doc(db, 'users', uid, 'preferences', PREF_DOC_ID);
    const snap = await getDoc(prefRef);
    if (snap.exists()) {
      const data = snap.data();
      const lang = normalizeLanguageCode(data?.language);
      if (lang) {
        saveLocalLanguagePreference(lang, uid);
        return lang;
      }
    }
  } catch (err) {
    // Graceful non-blocking fallback to localStorage if offline or unverified
    console.warn('[languagePreferenceService] Firestore read fallback:', err);
  }
  return null;
}

/**
 * Persists the user's language choice to Firestore (`/users/${uid}/preferences/language`)
 * so preferences roam cleanly across devices and survive logout/login cycles.
 */
export async function saveUserLanguageToFirestore(uid: string, lang: LanguageCode): Promise<void> {
  if (!uid) return;
  saveLocalLanguagePreference(lang, uid);
  try {
    const prefRef = doc(db, 'users', uid, 'preferences', PREF_DOC_ID);
    await setDoc(
      prefRef,
      {
        userId: uid,
        language: lang,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  } catch (err) {
    // Keep local preference working seamlessly even when offline or quota-limited
    console.warn('[languagePreferenceService] Firestore write fallback:', err);
  }
}
