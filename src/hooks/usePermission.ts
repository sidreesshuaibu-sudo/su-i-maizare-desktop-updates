import { useAuth } from '../context/AuthContext';
import { useAppSettings } from '../context/TypographyContext';
import { Permissions } from '../types';
import { OWNER_EMAIL, PRIMARY_MERCHANT_ID } from '../services/merchantResolver';

export const usePermission = () => {
  const { currentUser, staffMember } = useAuth();
  const { settings } = useAppSettings();

  const canAccess = (permission: keyof Permissions | string): boolean => {
    if (!currentUser) return false;
    const isOwnerAccount =
      currentUser.email?.toLowerCase().trim() === OWNER_EMAIL ||
      currentUser.uid === PRIMARY_MERCHANT_ID;
    if (isOwnerAccount) return true;
    if (!staffMember) return false;
    if (staffMember.role === 'SuperAdmin') return true;
    const perms = staffMember.permissions as unknown as Record<string, boolean> | undefined;
    return Boolean(perms && perms[permission]);
  };

  const hasRole = (role: string): boolean => {
    return Boolean(currentUser && staffMember?.role === role);
  };

  const isStaffMode = settings.security.isStaffModeActive;

  return { canAccess, hasRole, staffMember, isStaffMode };
};
