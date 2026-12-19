import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut as fbSignOut,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  updateProfile,
  sendPasswordResetEmail
} from 'firebase/auth';
import { auth } from '../firebase';
import { getHumanReadableErrorMessage } from '../firebaseErrors';
import { getStaffPermissions } from '../services/staffService';
import { StaffMember } from '../types';
import {
  PRIMARY_MERCHANT_ID,
  OWNER_EMAIL,
  resolveActiveMerchantPath,
} from '../services/merchantResolver';

interface AuthContextType {
  currentUser: User | null;
  staffMember: StaffMember | null;
  activeMerchantId: string;
  resolvingMerchant: boolean;
  authorizingStaff: boolean;
  merchantPermissionError: string | null;
  loading: boolean;
  authError: string | null;
  clearError: () => void;
  loginWithEmail: (email: string, pass: string) => Promise<void>;
  registerWithEmail: (email: string, pass: string, displayName?: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [staffMember, setStaffMember] = useState<StaffMember | null>(null);
  const [activeMerchantId, setActiveMerchantId] = useState<string>(PRIMARY_MERCHANT_ID);
  const [resolvingMerchant, setResolvingMerchant] = useState<boolean>(false);
  const [authorizingStaff, setAuthorizingStaff] = useState<boolean>(false);
  const [merchantPermissionError, setMerchantPermissionError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const cachedStaff = localStorage.getItem('su_cached_staff_member');
      if (cachedStaff) {
        const parsed = JSON.parse(cachedStaff);
        if (parsed) {
          setStaffMember(parsed);
          if (parsed.merchantId) {
            setActiveMerchantId(parsed.merchantId);
          }
        }
      }
    } catch {}

    let isDisposed = false;

    // Complete any pending mobile redirect sign-in cleanly on standalone browsers
    getRedirectResult(auth).catch((err) => {
      if (!isDisposed && err) {
        const code = String((err as any)?.code || '');
        if (code && code !== 'auth/no-auth-event') {
          setAuthError(getHumanReadableErrorMessage(err));
        }
      }
    });

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (isDisposed) return;
      setMerchantPermissionError(null);

      if (user) {
        const isKnownOwner = user.email?.toLowerCase().trim() === OWNER_EMAIL;
        const isMerchantAccount = user.uid === PRIMARY_MERCHANT_ID;
        const isSuperAdmin = isKnownOwner || isMerchantAccount;

        let initialStaff: StaffMember | null = null;

        if (isSuperAdmin) {
          initialStaff = {
            id: user.uid,
            userId: user.uid,
            email: user.email || OWNER_EMAIL,
            name: user.displayName || 'Business Owner',
            role: 'SuperAdmin',
            merchantId: PRIMARY_MERCHANT_ID,
            permissions: {
              dashboard: true,
              products: true,
              inventory: true,
              sales: true,
              onlineOrders: true,
              onlineStorefront: true,
              customers: true,
              debts: true,
              expenses: true,
              profitLoss: true,
              movements: true,
              restocking: true,
              reports: true,
              settings: true,
              staffManagement: true,
            }
          };
          setStaffMember(initialStaff);
          setActiveMerchantId(PRIMARY_MERCHANT_ID);
          setAuthorizingStaff(false);
          setCurrentUser(user);
          setLoading(false);
          try {
            localStorage.setItem('su_cached_staff_member', JSON.stringify(initialStaff));
          } catch {}
        } else {
          setAuthorizingStaff(true);
          setCurrentUser(user);
          setLoading(false);
          try {
            const permissions = await getStaffPermissions(user.uid, user.email);
            if (isDisposed) return;
            if (permissions) {
              if (!permissions.merchantId) {
                permissions.merchantId = PRIMARY_MERCHANT_ID;
              }
              initialStaff = permissions;
              setStaffMember(permissions);
              setActiveMerchantId(permissions.merchantId);
              try {
                localStorage.setItem('su_cached_staff_member', JSON.stringify(permissions));
              } catch {}
            } else {
              setStaffMember(null);
              try {
                localStorage.removeItem('su_cached_staff_member');
              } catch {}
            }
          } catch (err) {
            console.error('Error fetching staff permissions:', err);
          } finally {
            if (!isDisposed) setAuthorizingStaff(false);
          }
        }

        // Read-only resolution of the store's authentic Firestore data path
        if (isSuperAdmin || initialStaff) {
          setResolvingMerchant(true);
          try {
            const resolved = await resolveActiveMerchantPath({
              userUid: user.uid,
              staffMerchantId: initialStaff?.merchantId || PRIMARY_MERCHANT_ID,
            });
            if (isDisposed) return;
            setActiveMerchantId(resolved.merchantId);
            setMerchantPermissionError(resolved.permissionError);

            if (initialStaff && initialStaff.merchantId !== resolved.merchantId) {
              const updatedStaff = { ...initialStaff, merchantId: resolved.merchantId };
              setStaffMember(updatedStaff);
              try {
                localStorage.setItem('su_cached_staff_member', JSON.stringify(updatedStaff));
              } catch {}
            }
          } catch (err) {
            console.warn('Could not resolve merchant data path:', err);
          } finally {
            if (!isDisposed) setResolvingMerchant(false);
          }
        }
      } else {
        setCurrentUser(null);
        setStaffMember(null);
        setActiveMerchantId(PRIMARY_MERCHANT_ID);
        setAuthorizingStaff(false);
        setResolvingMerchant(false);
        setMerchantPermissionError(null);
        setLoading(false);
        try {
          localStorage.removeItem('su_cached_staff_member');
        } catch {}
      }
    });

    return () => {
      isDisposed = true;
      unsubscribe();
    };
  }, []);

  const clearError = () => setAuthError(null);

  const loginWithEmail = async (email: string, pass: string) => {
    setAuthError(null);
    try {
      const normalizedEmail = email.trim().toLowerCase();
      await signInWithEmailAndPassword(auth, normalizedEmail, pass);
    } catch (err) {
      const msg = getHumanReadableErrorMessage(err);
      setAuthError(msg);
      throw new Error(msg);
    }
  };

  const registerWithEmail = async (email: string, pass: string, displayName?: string) => {
    setAuthError(null);
    try {
      const normalizedEmail = email.trim().toLowerCase();
      const cred = await createUserWithEmailAndPassword(auth, normalizedEmail, pass);
      if (displayName && cred.user) {
        await updateProfile(cred.user, { displayName: displayName.trim() });
      }
    } catch (err) {
      const msg = getHumanReadableErrorMessage(err);
      setAuthError(msg);
      throw new Error(msg);
    }
  };

  const resetPassword = async (email: string) => {
    setAuthError(null);
    try {
      const normalizedEmail = email.trim().toLowerCase();
      await sendPasswordResetEmail(auth, normalizedEmail);
    } catch (err) {
      const msg = getHumanReadableErrorMessage(err);
      setAuthError(msg);
      throw new Error(msg);
    }
  };

  const loginWithGoogle = async () => {
    setAuthError(null);
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (err: any) {
      const code = String(err?.code || '');
      const isTopWindow = typeof window !== 'undefined' && window.self === window.top;
      const shouldFallbackToRedirect =
        isTopWindow &&
        (code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment' ||
          code === 'auth/cancelled-popup-request');

      if (shouldFallbackToRedirect) {
        try {
          await signInWithRedirect(auth, provider);
          return;
        } catch (redirectErr) {
          const msg = getHumanReadableErrorMessage(redirectErr);
          setAuthError(msg);
          throw new Error(msg);
        }
      }

      const msg = getHumanReadableErrorMessage(err);
      setAuthError(msg);
      throw new Error(msg);
    }
  };

  const logout = async () => {
    setAuthError(null);
    try {
      await fbSignOut(auth);
    } catch (err) {
      const msg = getHumanReadableErrorMessage(err);
      setAuthError(msg);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        staffMember,
        activeMerchantId,
        resolvingMerchant,
        authorizingStaff,
        merchantPermissionError,
        loading,
        authError,
        clearError,
        loginWithEmail,
        registerWithEmail,
        resetPassword,
        loginWithGoogle,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
