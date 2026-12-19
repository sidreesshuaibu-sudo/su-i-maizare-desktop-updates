import { useState, useEffect, useCallback } from 'react';
import {
  ShopNotification,
  NotificationPreferences,
  getNotifications,
  getNotificationPreferences,
  saveNotificationPreferences,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  deleteNotification,
  registerPushNotifications,
  createNotification
} from '../services/notificationService';

export function useNotifications(userId?: string) {
  const [notifications, setNotifications] = useState<ShopNotification[]>([]);
  const [preferences, setPreferences] = useState<NotificationPreferences>({
    lowStock: true,
    outOfStock: true,
    newSales: true,
    debtReminders: true,
    debtPayments: true,
    restocking: true,
    businessAlerts: true,
    pushEnabled: false,
  });
  const [loading, setLoading] = useState(true);

  const fetchNotificationsData = useCallback(async () => {
    if (!userId) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const [notifs, prefs] = await Promise.all([
        getNotifications(userId),
        getNotificationPreferences(userId),
      ]);
      setNotifications(notifs);
      setPreferences(prefs);
    } catch (err) {
      console.warn('Failed to load notifications data:', err);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    fetchNotificationsData();
    const interval = setInterval(() => {
      if (userId) {
        getNotifications(userId).then(setNotifications).catch(() => {});
      }
    }, 30000); // Poll every 30 seconds for live background sync
    return () => clearInterval(interval);
  }, [userId, fetchNotificationsData]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleMarkAsRead = async (id: string) => {
    if (!userId) return;
    await markNotificationAsRead(userId, id);
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  };

  const handleMarkAllAsRead = async () => {
    if (!userId) return;
    await markAllNotificationsAsRead(userId);
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const handleDelete = async (id: string) => {
    if (!userId) return;
    await deleteNotification(userId, id);
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  };

  const handleUpdatePreferences = async (newPrefs: NotificationPreferences) => {
    if (!userId) return;
    setPreferences(newPrefs);
    await saveNotificationPreferences(userId, newPrefs);
  };

  const handleRequestPush = async () => {
    if (!userId) return false;
    const success = await registerPushNotifications(userId);
    if (success) {
      setPreferences((prev) => ({ ...prev, pushEnabled: true }));
    }
    return success;
  };

  const triggerAlert = async (
    category: ShopNotification['category'],
    title: string,
    message: string,
    targetPath?: string,
    metadata?: Record<string, any>
  ) => {
    if (!userId) return;
    const notif = await createNotification(userId, category, title, message, targetPath, metadata);
    if (notif) {
      setNotifications((prev) => [notif, ...prev]);
    }
  };

  return {
    notifications,
    unreadCount,
    preferences,
    loading,
    markAsRead: handleMarkAsRead,
    markAllAsRead: handleMarkAllAsRead,
    deleteNotification: handleDelete,
    updatePreferences: handleUpdatePreferences,
    requestPush: handleRequestPush,
    triggerAlert,
    refresh: fetchNotificationsData,
  };
}
