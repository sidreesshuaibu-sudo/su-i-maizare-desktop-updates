import { auth } from './firebase';
import { getDictionary, LanguageCode } from './i18n';
import { getLocalLanguagePreference } from './services/languagePreferenceService';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export const FIRESTORE_QUOTA_EVENT = 'su_firestore_quota_exhausted';
const QUOTA_STORAGE_KEY = 'su_maizare_firestore_quota_exhausted';

export function isQuotaExhaustedError(error: unknown): boolean {
  if (!error) return false;
  const str = error instanceof Error ? error.message : String(error);
  const code = (error as any)?.code ? String((error as any).code) : '';
  const combined = `${code} ${str}`.toLowerCase();
  return (
    code === 'resource-exhausted' ||
    combined.includes('resource-exhausted') ||
    combined.includes('quota limit exceeded') ||
    combined.includes('quota exceeded') ||
    combined.includes('free daily write units') ||
    combined.includes('free daily read units') ||
    combined.includes('maximum backoff delay to prevent overloading')
  );
}

export function notifyQuotaExhausted(detail?: { metric?: string; message?: string }) {
  if (typeof window !== 'undefined') {
    try {
      sessionStorage.setItem(
        QUOTA_STORAGE_KEY,
        JSON.stringify({
          timestamp: Date.now(),
          message: detail?.message || 'Firestore daily write limit exceeded.',
          metric: detail?.metric || 'Free daily write units per project (free tier database)',
        })
      );
    } catch {}

    window.dispatchEvent(
      new CustomEvent(FIRESTORE_QUOTA_EVENT, {
        detail: detail || {
          message: 'Firestore free daily write units limit reached.',
          metric: 'Free daily write units per project (free tier database)',
        },
      })
    );
  }
}

export function isQuotaExhaustedSession(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = sessionStorage.getItem(QUOTA_STORAGE_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw);
    // Active for 12 hours unless dismissed
    return Boolean(data && Date.now() - data.timestamp < 12 * 60 * 60 * 1000);
  } catch {
    return false;
  }
}

export function clearQuotaExhaustedSession() {
  if (typeof window !== 'undefined') {
    try {
      sessionStorage.removeItem(QUOTA_STORAGE_KEY);
    } catch {}
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  if (isQuotaExhaustedError(error)) {
    notifyQuotaExhausted({
      metric: 'Free daily write units per project (free tier database)',
      message: error instanceof Error ? error.message : String(error),
    });
  }

  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function getHumanReadableErrorMessage(error: unknown, lang?: LanguageCode): string {
  const errDict = getDictionary(lang || getLocalLanguagePreference(auth.currentUser?.uid)).errors;
  if (!error) return errDict.unexpected;
  const str = error instanceof Error ? error.message : String(error);
  const code = (error as any)?.code ? String((error as any).code) : '';

  try {
    const parsed = JSON.parse(str);
    if (parsed && typeof parsed.error === 'string') {
      if (isQuotaExhaustedError(parsed.error)) {
        return errDict.quotaExceeded;
      }
      if (parsed.error.includes('permission-denied') || parsed.error.includes('Missing or insufficient permissions')) {
        return errDict.accessDenied;
      }
      if (parsed.error.includes('unavailable') || parsed.error.includes('Could not reach Cloud Firestore backend') || parsed.error.includes('code=unavailable')) {
        return errDict.offlineMode;
      }
      return parsed.error;
    }
  } catch {
    // not JSON
  }

  if (isQuotaExhaustedError(error)) {
    return errDict.quotaExceeded;
  }

  const combined = `${code} ${str}`.toLowerCase();

  if (combined.includes('unavailable') || combined.includes('could not reach cloud firestore backend') || combined.includes('code=unavailable')) {
    return errDict.offlineMode;
  }
  if (combined.includes('auth/invalid-credential') || combined.includes('invalid_login_credentials') || combined.includes('auth/wrong-password')) {
    return errDict.invalidCredential;
  }
  if (combined.includes('auth/user-not-found')) {
    return errDict.userNotFound;
  }
  if (combined.includes('auth/email-already-in-use')) {
    return errDict.emailInUse;
  }
  if (combined.includes('auth/weak-password')) {
    return errDict.weakPassword;
  }
  if (combined.includes('auth/invalid-email')) {
    return errDict.invalidEmail;
  }
  if (combined.includes('auth/operation-not-allowed')) {
    return errDict.operationNotAllowed;
  }
  if (combined.includes('auth/too-many-requests')) {
    return errDict.tooManyRequests;
  }
  if (combined.includes('auth/user-disabled')) {
    return errDict.userDisabled;
  }
  if (combined.includes('auth/network-request-failed')) {
    return errDict.networkFailed;
  }
  if (combined.includes('auth/popup-closed-by-user')) {
    return errDict.popupClosed;
  }
  if (combined.includes('auth/popup-blocked')) {
    return errDict.popupBlocked;
  }
  if (combined.includes('auth/unauthorized-domain')) {
    return errDict.unauthorizedDomain;
  }
  if (combined.includes('auth/account-exists-with-different-credential')) {
    return errDict.differentCredential;
  }
  if (combined.includes('auth/requires-recent-login')) {
    return errDict.requiresRecentLogin;
  }
  if (combined.includes('permission-denied') || combined.includes('missing or insufficient permissions')) {
    return errDict.insufficientPermissions;
  }
  return str;
}
