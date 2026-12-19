import React, { useState } from 'react';
import {
  Bell,
  X,
  Check,
  CheckCheck,
  Trash2,
  Sliders,
  AlertTriangle,
  ShoppingBag,
  CreditCard,
  Boxes,
  ShieldAlert,
  ChevronRight,
  Smartphone,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import { ShopNotification, NotificationPreferences } from '../services/notificationService';
import { useLanguage } from '../context/LanguageContext';

interface NotificationCenterModalProps {
  isOpen: boolean;
  onClose: () => void;
  notifications: ShopNotification[];
  unreadCount: number;
  preferences: NotificationPreferences;
  onMarkAsRead: (id: string) => void;
  onMarkAllAsRead: () => void;
  onDelete: (id: string) => void;
  onUpdatePreferences: (prefs: NotificationPreferences) => void;
  onRequestPush: () => Promise<boolean>;
  onNavigateTab?: (tabId: string) => void;
}

export const NotificationCenterModal: React.FC<NotificationCenterModalProps> = ({
  isOpen,
  onClose,
  notifications,
  unreadCount,
  preferences,
  onMarkAsRead,
  onMarkAllAsRead,
  onDelete,
  onUpdatePreferences,
  onRequestPush,
  onNavigateTab,
}) => {
  const { t, isRtl } = useLanguage();
  const [activeTab, setActiveTab] = useState<'feed' | 'preferences'>('feed');
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [pushLoading, setPushLoading] = useState(false);

  if (!isOpen) return null;

  const filteredNotifications = notifications.filter((n) => {
    if (filterCategory === 'all') return true;
    if (filterCategory === 'unread') return !n.read;
    return n.category === filterCategory;
  });

  const getCategoryIcon = (category: ShopNotification['category']) => {
    switch (category) {
      case 'lowStock':
      case 'outOfStock':
        return <Boxes className="w-4 h-4 text-amber-500" />;
      case 'newSales':
        return <ShoppingBag className="w-4 h-4 text-emerald-500" />;
      case 'debtReminders':
      case 'debtPayments':
        return <CreditCard className="w-4 h-4 text-blue-500" />;
      case 'restocking':
        return <RefreshCw className="w-4 h-4 text-purple-500" />;
      case 'businessAlerts':
      default:
        return <AlertTriangle className="w-4 h-4 text-rose-500" />;
    }
  };

  const handlePushToggle = async () => {
    setPushLoading(true);
    try {
      const success = await onRequestPush();
      if (success) {
        alert('Push notifications enabled successfully on this device!');
      } else {
        alert('Notification permission was denied or is not supported by your browser.');
      }
    } catch (err: any) {
      alert('Failed to enable push notifications: ' + err.message);
    } finally {
      setPushLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200">
      <div className="bg-white dark:bg-navy-950 border border-slate-200 dark:border-amber-500/30 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        
        {/* Header */}
        <div className="p-4 sm:p-5 bg-slate-50 dark:bg-navy-900 border-b border-slate-200 dark:border-navy-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-500 border border-amber-500/30 flex items-center justify-center shrink-0">
              <Bell className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white uppercase tracking-tight">
                Notification Center
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                {unreadCount > 0 ? `${unreadCount} unread shop alerts` : 'All alerts read'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-navy-800 transition-colors cursor-pointer"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Sub-Tabs: Feed vs Preferences */}
        <div className="px-4 py-2 bg-slate-100 dark:bg-navy-900/60 border-b border-slate-200 dark:border-navy-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('feed')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'feed'
                  ? 'bg-amber-500 text-navy-950 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-navy-800'
              }`}
            >
              Notifications History ({notifications.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('preferences')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'preferences'
                  ? 'bg-amber-500 text-navy-950 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-navy-800'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Preferences &amp; Push</span>
            </button>
          </div>

          {activeTab === 'feed' && notifications.length > 0 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onMarkAllAsRead}
                className="text-[10px] font-bold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Mark all read</span>
              </button>
            </div>
          )}
        </div>

        {/* Content Body */}
        {activeTab === 'feed' ? (
          <div className="flex flex-col flex-1 overflow-hidden">
            {/* Category Filter Pills */}
            <div className="p-3 bg-white dark:bg-navy-950 border-b border-slate-200 dark:border-navy-800 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0 text-xs">
              {[
                { id: 'all', label: 'All' },
                { id: 'unread', label: `Unread (${unreadCount})` },
                { id: 'lowStock', label: 'Low Stock' },
                { id: 'newSales', label: 'Sales' },
                { id: 'debtReminders', label: 'Debts' },
                { id: 'restocking', label: 'Restocking' },
                { id: 'businessAlerts', label: 'Alerts' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilterCategory(f.id)}
                  className={`px-2.5 py-1 rounded-lg font-bold whitespace-nowrap transition-colors cursor-pointer ${
                    filterCategory === f.id
                      ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/40'
                      : 'bg-slate-100 dark:bg-navy-900 text-slate-600 dark:text-slate-400 border border-transparent'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {/* List */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-navy-800/60 custom-scrollbar">
              {filteredNotifications.length === 0 ? (
                <div className="p-12 text-center text-slate-400">
                  <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto mb-3 opacity-80" />
                  <p className="text-sm font-bold text-slate-900 dark:text-white">No notifications found</p>
                  <p className="text-xs text-slate-500 mt-1">
                    New sales, low stock warnings, and debt alerts will appear here automatically.
                  </p>
                </div>
              ) : (
                filteredNotifications.map((notif) => (
                  <div
                    key={notif.id}
                    className={`p-4 transition-colors flex items-start gap-3.5 ${
                      notif.read
                        ? 'bg-white dark:bg-navy-950 opacity-85'
                        : 'bg-amber-500/5 dark:bg-amber-500/[0.04] border-s-4 border-amber-500'
                    }`}
                  >
                    <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-navy-900 border border-slate-200 dark:border-navy-800 shrink-0 mt-0.5">
                      {getCategoryIcon(notif.category)}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-tight truncate">
                          {notif.title}
                        </h4>
                        <span className="text-[10px] font-mono text-slate-400 shrink-0">
                          {new Date(notif.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • {new Date(notif.createdAt).toLocaleDateString()}
                        </span>
                      </div>

                      <p className="text-xs text-slate-600 dark:text-slate-300 font-medium leading-relaxed">
                        {notif.message}
                      </p>

                      <div className="flex items-center gap-3 pt-1">
                        {notif.targetPath && onNavigateTab && (
                          <button
                            type="button"
                            onClick={() => {
                              onNavigateTab(notif.targetPath || 'dashboard');
                              onMarkAsRead(notif.id);
                              onClose();
                            }}
                            className="text-[11px] font-bold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1 cursor-pointer"
                          >
                            <span>Open details</span>
                            <ChevronRight className={`w-3 h-3 ${isRtl ? 'rotate-180' : ''}`} />
                          </button>
                        )}

                        {!notif.read && (
                          <button
                            type="button"
                            onClick={() => onMarkAsRead(notif.id)}
                            className="text-[11px] font-bold text-slate-500 hover:text-slate-900 dark:hover:text-white flex items-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Mark read</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onDelete(notif.id)}
                          className="text-[11px] font-bold text-rose-500 hover:underline flex items-center gap-1 cursor-pointer ms-auto"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : (
          /* PREFERENCES & PUSH CONFIG TAB */
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
            {/* Real Background Push Setup Card */}
            <div className="p-5 rounded-xl bg-gradient-to-r from-navy-900 to-navy-950 border border-amber-500/30 text-white space-y-4 shadow-lg">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500 text-navy-950 font-black flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black uppercase tracking-wider">
                    Real Background Push Notifications
                  </h3>
                  <p className="text-xs text-slate-300 font-medium mt-0.5">
                    Receive urgent sale alerts, low stock warnings, and debt reminders when the app is closed on Android &amp; iPhone Home Screen PWA.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-navy-800">
                <div className="text-xs">
                  <span className="text-slate-400">Push Status: </span>
                  <strong className={preferences.pushEnabled ? 'text-emerald-400' : 'text-amber-400'}>
                    {preferences.pushEnabled ? 'Enabled & Active' : 'Not Configured on this Device'}
                  </strong>
                </div>

                <button
                  type="button"
                  onClick={handlePushToggle}
                  disabled={pushLoading}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-navy-950 font-black text-xs transition-all cursor-pointer shadow-sm disabled:opacity-50"
                >
                  {pushLoading ? 'Enabling...' : preferences.pushEnabled ? 'Re-Verify Push' : 'Enable Push Notifications'}
                </button>
              </div>
            </div>

            {/* Notification Categories Toggles */}
            <div className="space-y-4">
              <h4 className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white">
                Enable / Disable Notification Categories
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Choose which shop activities trigger instant notifications and background alerts.
              </p>

              <div className="space-y-2.5">
                {[
                  { id: 'lowStock', title: 'Low Stock Alerts', desc: 'Notify when product stock falls below alert threshold.' },
                  { id: 'outOfStock', title: 'Out-of-Stock Products', desc: 'Notify immediately when any item quantity reaches zero.' },
                  { id: 'newSales', title: 'New Sales', desc: 'Instant notification whenever a new sale is recorded.' },
                  { id: 'debtReminders', title: 'Customer Debt Reminders', desc: 'Alerts regarding outstanding customer debt balances.' },
                  { id: 'debtPayments', title: 'Debt Payment Received', desc: 'Notify when a customer pays off or reduces debt.' },
                  { id: 'restocking', title: 'Restocking Reminders', desc: 'Reminders for incoming stock replenishment plans.' },
                  { id: 'businessAlerts', title: 'Important Business Alerts', desc: 'System audits, security, and Moniepoint terminal status.' },
                ].map((item) => {
                  const isChecked = Boolean((preferences as any)[item.id]);
                  return (
                    <label
                      key={item.id}
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-navy-800 bg-slate-50 dark:bg-navy-900 flex items-center justify-between gap-4 cursor-pointer hover:border-amber-500/40 transition-colors"
                    >
                      <div className="space-y-0.5">
                        <span className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-tight block">
                          {item.title}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium block">
                          {item.desc}
                        </span>
                      </div>

                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => {
                          onUpdatePreferences({
                            ...preferences,
                            [item.id]: e.target.checked,
                          });
                        }}
                        className="w-4 h-4 accent-amber-500 rounded cursor-pointer"
                      />
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
};
