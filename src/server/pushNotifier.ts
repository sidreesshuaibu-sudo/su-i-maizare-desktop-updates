import { initializeApp, getApps, cert, App } from 'firebase-admin/app';
import { getFirestore, DocumentReference } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import firebaseConfig from '../../firebase-applet-config.json';

// Initialize Firebase Admin SDK strictly server-side
let adminApp: App | null = null;

try {
  if (!getApps().length) {
    const serviceAccountEnv = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
    if (serviceAccountEnv) {
      const serviceAccount = JSON.parse(serviceAccountEnv);
      adminApp = initializeApp({
        credential: cert(serviceAccount),
        projectId: firebaseConfig.projectId,
      });
    } else {
      adminApp = initializeApp({
        projectId: firebaseConfig.projectId,
      });
    }
  } else {
    adminApp = getApps()[0];
  }
} catch (err) {
  console.warn('Firebase Admin SDK initialization notice (server push disabled until service account configured):', err);
}

const adminDb = adminApp ? getFirestore() : null;
const adminMessaging = adminApp ? getMessaging() : null;

/**
 * Server-side function to send background push notifications to all registered devices of a user
 */
export async function sendPushNotificationToUser(
  userId: string,
  title: string,
  body: string,
  targetPath: string = '/dashboard',
  metadata?: Record<string, any>
): Promise<{ success: boolean; sentCount: number; error?: string }> {
  if (!adminDb || !adminMessaging) {
    return { success: false, sentCount: 0, error: 'Firebase Admin SDK is not initialized. FIREBASE_SERVICE_ACCOUNT_KEY environment variable required.' };
  }

  if (!userId) {
    return { success: false, sentCount: 0, error: 'userId is required for push dispatch.' };
  }

  try {
    // 1. Fetch registered FCM tokens for user
    const tokensRef = adminDb.collection('users').doc(userId).collection('fcm_tokens');
    const snapshot = await tokensRef.get();

    if (snapshot.empty) {
      return { success: true, sentCount: 0, error: 'No registered device tokens found for this user.' };
    }

    const tokens: string[] = [];
    const staleTokenRefs: DocumentReference[] = [];

    snapshot.forEach((docSnap) => {
      const data = docSnap.data();
      if (data && data.token) {
        tokens.push(data.token);
      }
    });

    if (tokens.length === 0) {
      return { success: true, sentCount: 0, error: 'No active tokens.' };
    }

    // 2. Construct Multicast Message
    const message = {
      tokens,
      notification: {
        title,
        body,
      },
      data: {
        targetPath: targetPath || '/dashboard',
        ...(metadata || {}),
      },
      webpush: {
        fcmOptions: {
          link: targetPath || '/dashboard',
        },
      },
    };

    // 3. Send via Firebase Admin Messaging
    const response = await adminMessaging.sendEachForMulticast(message);
    let sentCount = response.successCount;

    // Clean up stale or invalid tokens
    response.responses.forEach((resp, idx) => {
      if (!resp.success) {
        const errCode = resp.error?.code;
        if (
          errCode === 'messaging/registration-token-not-registered' ||
          errCode === 'messaging/invalid-registration-token'
        ) {
          const staleToken = tokens[idx];
          staleTokenRefs.push(tokensRef.doc(staleToken));
        }
      }
    });

    if (staleTokenRefs.length > 0) {
      const batch = adminDb.batch();
      staleTokenRefs.forEach((ref) => batch.delete(ref));
      await batch.commit().catch(() => {});
    }

    return { success: true, sentCount };
  } catch (err: any) {
    console.error('Server push notification dispatch error:', err);
    return { success: false, sentCount: 0, error: err?.message || String(err) };
  }
}
