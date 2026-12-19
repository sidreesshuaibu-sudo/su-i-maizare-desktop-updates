import {
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  limit,
  serverTimestamp,
  addDoc
} from 'firebase/firestore';
import { db, app } from '../firebase';
import { getMessaging, getToken, onMessage } from 'firebase/messaging';

export interface ShopNotification {
  id: string;
  userId: string;
  category: 'lowStock' | 'outOfStock' | 'newSales' | 'debtReminders' | 'debtPayments' | 'restocking' | 'businessAlerts';
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
  targetPath?: string;
  metadata?: Record<string, any>;
}

export interface NotificationPreferences {
  lowStock: boolean;
  outOfStock: boolean;
  newSales: boolean;
  debtReminders: boolean;
  debtPayments: boolean;
  restocking: boolean;
  businessAlerts: boolean;
  pushEnabled: boolean;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPreferences = {
  lowStock: true,
  outOfStock: true,
  newSales: true,
  debtReminders: true,
  debtPayments: true,
  restocking: true,
  businessAlerts: true,
  pushEnabled: true,
};

/**
 * Fetch notification preferences for merchant
 */
export async function getNotificationPreferences(userId: string): Promise<NotificationPreferences> {
  if (!userId) return DEFAULT_NOTIFICATION_PREFS;
  try {
    const prefRef = doc(db, 'users', userId, 'settings', 'notifications');
    const snap = await getDoc(prefRef);
    if (snap.exists()) {
      return { ...DEFAULT_NOTIFICATION_PREFS, ...snap.data() } as NotificationPreferences;
    }
  } catch (err) {
    console.warn('Failed to fetch notification preferences:', err);
  }
  return DEFAULT_NOTIFICATION_PREFS;
}

/**
 * Save notification preferences for merchant
 */
export async function saveNotificationPreferences(userId: string, prefs: NotificationPreferences): Promise<void> {
  if (!userId) return;
  const prefRef = doc(db, 'users', userId, 'settings', 'notifications');
  await setDoc(prefRef, { ...prefs, updatedAt: new Date().toISOString() }, { merge: true });
}

/**
 * Fetch all notifications for merchant
 */
export async function getNotifications(userId: string): Promise<ShopNotification[]> {
  if (!userId) return [];
  try {
    const notifCol = collection(db, 'users', userId, 'notifications');
    const q = query(notifCol, orderBy('createdAt', 'desc'), limit(100));
    const snapshot = await getDocs(q);
    const list: ShopNotification[] = [];
    snapshot.forEach((d) => {
      list.push({ id: d.id, ...d.data() } as ShopNotification);
    });
    return list;
  } catch (err) {
    console.warn('Failed to fetch notifications from Firestore, falling back to local storage:', err);
    try {
      const local = localStorage.getItem(`su_maizare_notifications_${userId}`);
      if (local) {
        return JSON.parse(local);
      }
    } catch {}
    return [];
  }
}

/**
 * Create a new notification event
 */
export async function createNotification(
  userId: string,
  category: ShopNotification['category'],
  title: string,
  message: string,
  targetPath?: string,
  metadata?: Record<string, any>
): Promise<ShopNotification | null> {
  if (!userId) return null;

  try {
    // Check preferences first
    const prefs = await getNotificationPreferences(userId);
    const categoryKeyMap: Record<ShopNotification['category'], keyof NotificationPreferences> = {
      lowStock: 'lowStock',
      outOfStock: 'outOfStock',
      newSales: 'newSales',
      debtReminders: 'debtReminders',
      debtPayments: 'debtPayments',
      restocking: 'restocking',
      businessAlerts: 'businessAlerts',
    };

    const prefKey = categoryKeyMap[category];
    if (prefKey && prefs[prefKey] === false) {
      // Category is disabled by owner
      return null;
    }

    const nowIso = new Date().toISOString();
    const notifData: Omit<ShopNotification, 'id'> = {
      userId,
      category,
      title,
      message,
      read: false,
      createdAt: nowIso,
      targetPath: targetPath || '/dashboard',
      metadata: metadata || {},
    };

    const notifRef = doc(collection(db, 'users', userId, 'notifications'));
    const fullNotif: ShopNotification = { id: notifRef.id, ...notifData };

    await setDoc(notifRef, fullNotif);

    // Save copy in localStorage for instant offline access
    try {
      const key = `su_maizare_notifications_${userId}`;
      const existingStr = localStorage.getItem(key);
      const existing: ShopNotification[] = existingStr ? JSON.parse(existingStr) : [];
      const updated = [fullNotif, ...existing].slice(0, 100);
      localStorage.setItem(key, JSON.stringify(updated));
    } catch {}

    // Trigger Browser Local Notification if permission granted and page in background or active
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      try {
        const notification = new Notification(title, {
          body: message,
          icon: '/pwa-192x192.png',
          badge: '/favicon.ico',
          tag: category,
          data: { targetPath: targetPath || '/dashboard' },
        });

        notification.onclick = (event) => {
          event.preventDefault();
          window.focus();
          notification.close();
          if (targetPath) {
            window.location.href = targetPath;
          }
        };
      } catch (e) {
        console.warn('Browser local notification dispatch note:', e);
      }
    }

    return fullNotif;
  } catch (err) {
    console.error('Failed to create notification:', err);
    return null;
  }
}

/**
 * Mark a single notification as read
 */
export async function markNotificationAsRead(userId: string, notificationId: string): Promise<void> {
  if (!userId || !notificationId) return;
  try {
    const notifRef = doc(db, 'users', userId, 'notifications', notificationId);
    await updateDoc(notifRef, { read: true });
  } catch (err) {
    console.warn('Failed to update notification in Firestore:', err);
  }

  // Update local storage
  try {
    const key = `su_maizare_notifications_${userId}`;
    const existingStr = localStorage.getItem(key);
    if (existingStr) {
      const list: ShopNotification[] = JSON.parse(existingStr);
      const updated = list.map((n) => (n.id === notificationId ? { ...n, read: true } : n));
      localStorage.setItem(key, JSON.stringify(updated));
    }
  } catch {}
}

/**
 * Mark all notifications as read
 */
export async function markAllNotificationsAsRead(userId: string): Promise<void> {
  if (!userId) return;
  try {
    const notifCol = collection(db, 'users', userId, 'notifications');
    const snapshot = await getDocs(notifCol);
    const promises: Promise<any>[] = [];
    snapshot.forEach((d) => {
      promises.push(updateDoc(d.ref, { read: true }));
    });
    await Promise.all(promises);
  } catch (err) {
    console.warn('Failed to mark all notifications as read in Firestore:', err);
  }

  try {
    const key = `su_maizare_notifications_${userId}`;
    const existingStr = localStorage.getItem(key);
    if (existingStr) {
      const list: ShopNotification[] = JSON.parse(existingStr);
      const updated = list.map((n) => ({ ...n, read: true }));
      localStorage.setItem(key, JSON.stringify(updated));
    }
  } catch {}
}

/**
 * Delete a notification
 */
export async function deleteNotification(userId: string, notificationId: string): Promise<void> {
  if (!userId || !notificationId) return;
  try {
    const notifRef = doc(db, 'users', userId, 'notifications', notificationId);
    await deleteDoc(notifRef);
  } catch (err) {
    console.warn('Failed to delete notification in Firestore:', err);
  }

  try {
    const key = `su_maizare_notifications_${userId}`;
    const existingStr = localStorage.getItem(key);
    if (existingStr) {
      const list: ShopNotification[] = JSON.parse(existingStr);
      const updated = list.filter((n) => n.id !== notificationId);
      localStorage.setItem(key, JSON.stringify(updated));
    }
  } catch {}
}

/**
 * Request Push Notification Permission & Register FCM Token
 */
export async function registerPushNotifications(userId: string): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }

  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      return false;
    }

    // Save push preference
    await saveNotificationPreferences(userId, {
      ...(await getNotificationPreferences(userId)),
      pushEnabled: true,
    });

    // Try registering FCM messaging token if supported
    try {
      const messaging = getMessaging(app);
      const token = await getToken(messaging, {
        vapidKey: 'BEl42iUQLhVAL_X5_l_zZ7oR4g4C0qW8Yx8C2G1L_pQ5kZ8yX3v_b_N9m_K_L_Z7oR4g4C0qW8Yx8C2G1L_pQ', // fallback or config VAPID
      }).catch(() => null);

      if (token) {
        const tokenRef = doc(db, 'users', userId, 'fcm_tokens', token);
        await setDoc(tokenRef, {
          token,
          createdAt: new Date().toISOString(),
          userAgent: navigator.userAgent,
        }, { merge: true });
      }
    } catch (fcmErr) {
      console.warn('FCM token registration notice (standard Web Push active):', fcmErr);
    }

    return true;
  } catch (err) {
    console.error('Failed to register push notifications:', err);
    return false;
  }
}
