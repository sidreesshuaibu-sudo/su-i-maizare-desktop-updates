import { collection, getDocs, limit, query } from 'firebase/firestore';
import { db } from '../firebase';

export const PRIMARY_MERCHANT_ID = 'wITcLP3h63T0DAtQTOWRhdhlspS2';
export const OWNER_EMAIL = 'sidreesshuaibu@gmail.com';

const PROBE_COLLECTIONS = ['products', 'stock_movements', 'customers', 'expenses'] as const;

export interface MerchantPathProbeResult {
  candidateId: string;
  hasData: boolean;
  permissionDenied: boolean;
  errorMessage: string | null;
}

export interface ResolvedMerchantSession {
  merchantId: string;
  source: 'primary' | 'staff' | 'user_uid' | 'fallback';
  permissionError: string | null;
}

async function probeMerchantCandidate(candidateId: string): Promise<MerchantPathProbeResult> {
  let hasData = false;
  let permissionDenied = false;
  let errorMessage: string | null = null;

  for (const colName of PROBE_COLLECTIONS) {
    try {
      const q = query(collection(db, 'users', candidateId, colName), limit(1));
      const snap = await getDocs(q);
      if (!snap.empty) {
        hasData = true;
        break;
      }
    } catch (err: any) {
      const code = String(err?.code || '').toLowerCase();
      const msg = String(err?.message || err || '').toLowerCase();
      if (code.includes('permission-denied') || msg.includes('permission') || msg.includes('insufficient')) {
        permissionDenied = true;
        errorMessage = err?.message || 'Missing or insufficient Firestore permissions.';
      }
    }
  }

  return {
    candidateId,
    hasData,
    permissionDenied,
    errorMessage,
  };
}

/**
 * Strictly read-only resolver that locates the authentic store ledger path
 * without ever creating a new empty ledger or mutating existing Firestore documents.
 */
export async function resolveActiveMerchantPath(params: {
  userUid: string;
  staffMerchantId?: string | null;
}): Promise<ResolvedMerchantSession> {
  const { userUid, staffMerchantId } = params;
  const preferredId = (staffMerchantId && staffMerchantId.trim()) || PRIMARY_MERCHANT_ID;

  if (userUid === preferredId) {
    const check = await probeMerchantCandidate(preferredId);
    return {
      merchantId: preferredId,
      source: staffMerchantId ? 'staff' : 'primary',
      permissionError: check.permissionDenied ? check.errorMessage : null,
    };
  }

  // Probe both the primary/staff merchant ledger and the signed-in user's own UID ledger (read-only)
  const [preferredProbe, userUidProbe] = await Promise.all([
    probeMerchantCandidate(preferredId),
    probeMerchantCandidate(userUid),
  ]);

  if (preferredProbe.hasData) {
    return {
      merchantId: preferredId,
      source: staffMerchantId ? 'staff' : 'primary',
      permissionError: null,
    };
  }

  if (userUidProbe.hasData) {
    return {
      merchantId: userUid,
      source: 'user_uid',
      permissionError: null,
    };
  }

  if (preferredProbe.permissionDenied) {
    return {
      merchantId: preferredId,
      source: staffMerchantId ? 'staff' : 'primary',
      permissionError:
        preferredProbe.errorMessage ||
        `Firestore denied read access to store path users/${preferredId}. Please sign in with the verified owner Google account (${OWNER_EMAIL}) or an authorized staff account (${userUid}).`,
    };
  }

  return {
    merchantId: preferredId,
    source: 'fallback',
    permissionError: null,
  };
}
