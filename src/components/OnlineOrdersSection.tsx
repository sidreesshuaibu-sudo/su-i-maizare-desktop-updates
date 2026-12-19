import React, { useState, useEffect } from 'react';
import { OnlineOrder, OnlineOrderStatus } from '../types';
import { subscribeToMerchantOnlineOrders, updateOnlineOrderStatus } from '../services/onlineOrderService';
import { cloneCatalogToSandbox, clearAllSandboxData } from '../services/sandboxService';
import {
  ShoppingBag,
  Truck,
  CheckCircle2,
  XCircle,
  Clock,
  Phone,
  MapPin,
  Search,
  Filter,
  Check,
  AlertCircle,
  Loader2,
  ChevronRight,
  User,
  CreditCard,
  Building2,
  FileText,
  RotateCcw,
  Copy,
  Trash2,
  Sparkles,
  Share2,
  ExternalLink
} from 'lucide-react';
import { ShareShopModal, getPublicShopShareUrl } from './storefront/ShareShopModal';

interface OnlineOrdersSectionProps {
  merchantId: string;
}

export const OnlineOrdersSection: React.FC<OnlineOrdersSectionProps> = ({ merchantId }) => {
  // Mode state: false = Real Production Orders, true = Test Mode Sandbox Orders
  const [isAdminTestMode, setIsAdminTestMode] = useState<boolean>(false);

  const [orders, setOrders] = useState<OnlineOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filter & Search states
  const [selectedStatusTab, setSelectedStatusTab] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);

  // Sandbox tools state
  const [isCloning, setIsCloning] = useState(false);
  const [cloneSuccessMsg, setCloneSuccessMsg] = useState<string | null>(null);
  const [isClearModalOpen, setIsClearModalOpen] = useState(false);
  const [clearInput, setClearInput] = useState('');
  const [isClearing, setIsClearing] = useState(false);
  const [clearSuccessMsg, setClearSuccessMsg] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [isShareShopOpen, setIsShareShopOpen] = useState(false);

  const showStatusBanner = (type: 'success' | 'error', message: string) => {
    setStatusBanner({ type, message });
    setTimeout(() => {
      setStatusBanner((prev) => (prev?.message === message ? null : prev));
    }, 6000);
  };

  useEffect(() => {
    if (!merchantId) return;

    setLoading(true);
    const unsubscribe = subscribeToMerchantOnlineOrders(
      merchantId,
      (fetchedOrders) => {
        setOrders(fetchedOrders);
        setLoading(false);
      },
      (err) => {
        setError(err.message || 'Failed to load online orders.');
        setLoading(false);
      },
      isAdminTestMode
    );

    return () => unsubscribe();
  }, [merchantId, isAdminTestMode]);

  const handleCloneCatalog = async () => {
    try {
      setIsCloning(true);
      setCloneSuccessMsg(null);
      const res = await cloneCatalogToSandbox(merchantId);
      setCloneSuccessMsg(`Successfully synced ${res.count} products to the Sandbox Catalog.`);
      setTimeout(() => setCloneSuccessMsg(null), 4000);
    } catch (err: any) {
      showStatusBanner('error', err.message || 'Failed to sync catalog to sandbox.');
    } finally {
      setIsCloning(false);
    }
  };

  const handleClearSandboxData = async () => {
    if (clearInput !== 'CLEAR') return;
    try {
      setIsClearing(true);
      const res = await clearAllSandboxData(merchantId, 'CLEAR');
      setClearSuccessMsg(`Purged ${res.totalDeleted} sandbox records safely. Real store records were 100% untouched.`);
      setIsClearModalOpen(false);
      setClearInput('');
      setTimeout(() => setClearSuccessMsg(null), 5000);
    } catch (err: any) {
      showStatusBanner('error', err.message || 'Failed to clear sandbox data.');
    } finally {
      setIsClearing(false);
    }
  };

  const handleStatusUpdate = async (order: OnlineOrder, newStatus: OnlineOrderStatus) => {
    try {
      setUpdatingOrderId(order.id);
      await updateOnlineOrderStatus(merchantId, order, newStatus);
      if (isAdminTestMode || order.isTest) {
        if (newStatus === 'Completed') {
          showStatusBanner(
            'success',
            `Test Order #${order.orderNumber} Completed! Simulated stock was deducted from the Sandbox inventory and a simulated sale was logged to the Sandbox P&L. Real store records remain 100% untouched.`
          );
        } else if (newStatus === 'Cancelled') {
          showStatusBanner(
            'success',
            `Test Order #${order.orderNumber} Cancelled! Simulated stock has been restored to the Sandbox inventory and simulated revenue/COGS reversed in Sandbox P&L.`
          );
        } else {
          showStatusBanner(
            'success',
            `Test Order #${order.orderNumber} updated to "${newStatus}". (Sandbox mode: no real store records affected).`
          );
        }
      }
    } catch (err: any) {
      showStatusBanner('error', err.message || 'Failed to update order status.');
    } finally {
      setUpdatingOrderId(null);
    }
  };

  // Filtered orders
  const filteredOrders = orders.filter((order) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      order.orderNumber.toLowerCase().includes(q) ||
      order.customerName.toLowerCase().includes(q) ||
      order.customerPhone.toLowerCase().includes(q);

    const matchesStatus = selectedStatusTab === 'All' || order.status === selectedStatusTab;

    return matchesSearch && matchesStatus;
  });

  // Analytics stats
  const totalOrdersCount = orders.length;
  const pendingCount = orders.filter((o) => o.status !== 'Completed' && o.status !== 'Cancelled').length;
  const completedValue = orders
    .filter((o) => o.status === 'Completed')
    .reduce((sum, o) => sum + o.totalAmount, 0);

  const statusTabs = [
    { label: 'All', count: orders.length },
    { label: 'Received', count: orders.filter((o) => o.status === 'Received').length },
    { label: 'Processing', count: orders.filter((o) => o.status === 'Processing').length },
    { label: 'Ready for Pickup', count: orders.filter((o) => o.status === 'Ready for Pickup').length },
    { label: 'Out for Delivery', count: orders.filter((o) => o.status === 'Out for Delivery').length },
    { label: 'Completed', count: orders.filter((o) => o.status === 'Completed').length },
    { label: 'Cancelled', count: orders.filter((o) => o.status === 'Cancelled').length },
  ];

  return (
    <div className="space-y-6 sm:space-y-8 max-w-7xl mx-auto">
      {/* Sandbox Banner when in Test Mode */}
      {isAdminTestMode && (
        <div className="p-4 bg-amber-500 text-navy-950 rounded-lg font-bold flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 shadow-sm border border-amber-600">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-navy-950/10 rounded-md shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-widest font-bold opacity-80 mb-0.5">
                Sandbox Environment Active
              </div>
              <div className="text-sm font-bold">
                Viewing test orders only. Real inventory and financial records remain 100% untouched.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsAdminTestMode(false)}
            className="px-4 py-2 bg-navy-950 text-white text-xs font-bold rounded-md hover:bg-navy-900 transition-colors shadow-sm shrink-0 whitespace-nowrap"
          >
            Switch to Production
          </button>
        </div>
      )}

      {/* Mode Switcher Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-navy-950/50 rounded-xl border border-slate-200 dark:border-navy-800 w-full sm:w-fit max-w-full overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => setIsAdminTestMode(false)}
          className={`flex-1 sm:flex-initial px-4 py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
            !isAdminTestMode
              ? 'bg-white dark:bg-navy-900 text-navy-950 dark:text-white shadow-sm border border-slate-200 dark:border-navy-800'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          Real Production
        </button>

        <button
          type="button"
          onClick={() => setIsAdminTestMode(true)}
          className={`flex-1 sm:flex-initial px-4 py-2 text-xs font-semibold rounded-lg transition-all flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer ${
            isAdminTestMode
              ? 'bg-amber-500 text-navy-950 shadow-sm'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          {isAdminTestMode && <span className="w-1.5 h-1.5 rounded-full bg-navy-950 animate-pulse" />}
          Test Sandbox
        </button>
      </div>

      {/* Top Header Card */}
      <div className="bg-white dark:bg-navy-900 rounded-xl border border-slate-200 dark:border-navy-800 shadow-sm overflow-hidden">
        <div className="p-4 sm:p-6 md:p-8 space-y-5 sm:space-y-6">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 sm:gap-6">
            <div className="flex items-center gap-3 sm:gap-4 min-w-0">
              <div className="p-3 sm:p-3.5 bg-navy-950 text-amber-500 rounded-xl shadow-inner border border-navy-800 shrink-0">
                <ShoppingBag className="w-6 h-6 sm:w-7 sm:h-7" />
              </div>
              <div className="min-w-0 flex-1">
                <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight truncate">
                  {isAdminTestMode ? 'Test Mode Ledger' : 'Online Orders'}
                </h1>
                <p className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400 mt-1">
                  {isAdminTestMode
                    ? 'Isolated simulation for end-to-end storefront testing.'
                    : 'Manage customer fulfillment, delivery logistics, and sales conversion.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsShareShopOpen(true)}
                className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-navy-950 text-xs font-extrabold rounded-xl shadow-sm flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Share2 className="w-4 h-4" />
                <span>Share Customer Shop Link</span>
              </button>
              <a
                href={getPublicShopShareUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-2 bg-slate-100 dark:bg-navy-950 hover:bg-slate-200 dark:hover:bg-navy-800 text-slate-700 dark:text-amber-300 border border-slate-200 dark:border-navy-800 text-xs font-bold rounded-xl flex items-center gap-1.5 transition-colors"
              >
                <span>Open /shop</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            <div className="flex gap-3 sm:gap-4 w-full md:w-auto">
              <div className="flex-1 md:flex-none px-4 sm:px-6 py-3 bg-slate-50 dark:bg-navy-950/50 rounded-xl border border-slate-100 dark:border-navy-800/50 min-w-0">
                <div className="text-[10px] uppercase text-slate-500 dark:text-slate-400 font-bold tracking-wider mb-1">Active</div>
                <div className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tabular-nums">{pendingCount}</div>
              </div>
              <div className="flex-1 md:flex-none px-4 sm:px-6 py-3 bg-slate-50 dark:bg-navy-950/50 rounded-xl border border-slate-100 dark:border-navy-800/50 min-w-0">
                <div className="text-[10px] uppercase text-slate-500 dark:text-slate-400 font-bold tracking-wider mb-1">
                  {isAdminTestMode ? 'Sim. Revenue' : 'Revenue'}
                </div>
                <div className="text-xl sm:text-2xl font-bold text-amber-600 dark:text-amber-500 tabular-nums truncate">₦{completedValue.toLocaleString()}</div>
              </div>
            </div>
          </div>

          {/* Sandbox Management Tools (Only shown in Sandbox Mode) */}
          {isAdminTestMode && (
            <div className="p-4 bg-amber-50/50 dark:bg-amber-500/5 border border-amber-200 dark:border-amber-500/20 rounded-xl flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-amber-600 mt-0.5 shrink-0" />
                <div>
                  <div className="text-xs font-bold text-amber-900 dark:text-amber-400">Simulation Controls</div>
                  <p className="text-[11px] font-medium text-amber-800/70 dark:text-amber-400/60 mt-0.5">
                    Test orders simulate stock flow and P&L metrics in the sandbox environment.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 w-full lg:w-auto">
                <button
                  type="button"
                  onClick={handleCloneCatalog}
                  disabled={isCloning}
                  className="flex-1 lg:flex-none px-4 py-2 bg-navy-950 text-white text-xs font-bold rounded-lg hover:bg-navy-900 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
                >
                  {isCloning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
                  <span>Sync Catalog</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setClearInput('');
                    setIsClearModalOpen(true);
                  }}
                  className="flex-1 lg:flex-none px-4 py-2 bg-white dark:bg-navy-950 text-rose-600 border border-rose-200 dark:border-rose-900/50 text-xs font-bold rounded-lg hover:bg-rose-50 transition-colors flex items-center justify-center gap-2"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Purge Data</span>
                </button>
              </div>
            </div>
          )}

          {cloneSuccessMsg && (
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/5 p-3 rounded-lg border border-emerald-100 dark:border-emerald-500/20">
              <Check className="w-4 h-4" />
              <span>{cloneSuccessMsg}</span>
            </div>
          )}

          {clearSuccessMsg && (
            <div className="flex items-center gap-2 text-xs font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/5 p-3 rounded-lg border border-amber-100 dark:border-amber-500/20">
              <Check className="w-4 h-4" />
              <span>{clearSuccessMsg}</span>
            </div>
          )}

          {statusBanner && (
            <div
              className={`flex items-center justify-between gap-3 text-xs font-bold p-3 rounded-lg border ${
                statusBanner.type === 'error'
                  ? 'text-rose-600 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-500/30'
                  : 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30'
              }`}
            >
              <div className="flex items-center gap-2">
                {statusBanner.type === 'error' ? (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                )}
                <span>{statusBanner.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setStatusBanner(null)}
                className="text-[10px] uppercase tracking-wider opacity-70 hover:opacity-100 cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          <div className="space-y-4 pt-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search order #, customer name, or phone..."
                className="w-full pl-11 pr-4 py-3 bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-xl text-sm font-medium text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-navy-500 dark:focus:ring-amber-500 transition-all shadow-sm"
              />
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-2 -mx-2 px-2 no-scrollbar">
              {statusTabs.map((tab) => (
                <button
                  key={tab.label}
                  type="button"
                  onClick={() => setSelectedStatusTab(tab.label)}
                  className={`px-4 py-2 text-xs font-bold rounded-lg whitespace-nowrap shrink-0 transition-all flex items-center gap-2 ${
                    selectedStatusTab === tab.label
                      ? 'bg-navy-950 text-white shadow-md'
                      : 'bg-white dark:bg-navy-950 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-navy-800 hover:border-slate-300 dark:hover:border-navy-700'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                    selectedStatusTab === tab.label ? 'bg-white/20 text-white' : 'bg-slate-100 dark:bg-navy-900 text-slate-500 dark:text-slate-400'
                  }`}>
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 dark:bg-rose-500/5 border border-rose-100 dark:border-rose-500/20 rounded-xl flex items-start gap-3 text-rose-700 dark:text-rose-400 text-sm font-medium">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>{error}</div>
        </div>
      )}

      {/* Orders List */}
      {loading ? (
        <div className="py-20 flex flex-col items-center justify-center space-y-4">
          <Loader2 className="w-8 h-8 animate-spin text-navy-500 dark:text-amber-500" />
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">Syncing order data...</p>
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="py-24 flex flex-col items-center justify-center text-center px-6">
          <div className="p-6 bg-slate-50 dark:bg-navy-950 rounded-full mb-6">
            <ShoppingBag className="w-12 h-12 text-slate-300 dark:text-navy-800" />
          </div>
          <h3 className="text-lg font-bold text-slate-900 dark:text-white">No orders found</h3>
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400 max-w-xs mt-2">
            {selectedStatusTab === 'All'
              ? 'New storefront orders will appear here automatically.'
              : `There are currently no orders with the status "${selectedStatusTab}".`}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6">
          {filteredOrders.map((order) => {
            const isUpdating = updatingOrderId === order.id;

            return (
              <div
                key={order.id}
                className="bg-white dark:bg-navy-900 rounded-xl border border-slate-200 dark:border-navy-800 shadow-sm overflow-hidden group hover:border-slate-300 dark:hover:border-navy-700 transition-all"
              >
                {/* Header Section */}
                <div className="p-5 md:p-6 border-b border-slate-100 dark:border-navy-800/50 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                  <div className="flex items-center gap-4">
                    <div className="flex flex-col">
                      <div className="flex items-center gap-3">
                        <span className="text-lg font-bold font-mono text-slate-900 dark:text-white tracking-tight">
                          #{order.orderNumber}
                        </span>
                        {(order.isTest || order.orderNumber.startsWith('TEST-')) && (
                          <span className="px-2 py-0.5 bg-amber-100 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 text-[10px] font-bold uppercase tracking-wider rounded border border-amber-200 dark:border-amber-500/20">
                            Sandbox
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                        {new Date(order.createdAt).toLocaleString(undefined, { 
                          dateStyle: 'medium', 
                          timeStyle: 'short' 
                        })}
                      </div>
                    </div>
                    <div className={`px-3 py-1 rounded-md text-[11px] font-bold uppercase tracking-wider ${
                      order.status === 'Completed'
                        ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-500/20'
                        : order.status === 'Cancelled'
                        ? 'bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-100 dark:border-rose-500/20'
                        : 'bg-navy-50 dark:bg-navy-950 text-navy-600 dark:text-amber-500 border border-navy-100 dark:border-navy-800'
                    }`}>
                      {order.status}
                    </div>
                  </div>

                  <div className="flex items-center gap-6">
                    <div className="text-right hidden sm:block">
                      <div className="text-[10px] uppercase text-slate-500 font-bold tracking-wider mb-0.5">Payment Status</div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white capitalize">
                        {order.paymentPreference.replace(/_/g, ' ')}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] uppercase text-slate-500 font-bold tracking-wider mb-0.5">Total Value</div>
                      <div className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                        ₦{order.totalAmount.toLocaleString()}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Content Grid */}
                <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-8">
                  {/* Left Column: Customer & Delivery */}
                  <div className="lg:col-span-4 space-y-6">
                    <div>
                      <h4 className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mb-3">Customer Profile</h4>
                      <div className="space-y-3">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-navy-950 flex items-center justify-center text-slate-400 border border-slate-200 dark:border-navy-800">
                            <User className="w-5 h-5" />
                          </div>
                          <div>
                            <div className="text-sm font-bold text-slate-900 dark:text-white leading-tight">{order.customerName}</div>
                            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-0.5">{order.customerPhone}</div>
                          </div>
                        </div>
                        <a
                          href={`tel:${order.customerPhone}`}
                          className="flex items-center justify-center gap-2 w-full py-2 bg-slate-50 dark:bg-navy-950 hover:bg-slate-100 dark:hover:bg-navy-800 text-navy-600 dark:text-amber-500 text-xs font-bold rounded-lg border border-slate-200 dark:border-navy-800 transition-colors"
                        >
                          <Phone className="w-3.5 h-3.5" />
                          <span>Contact Customer</span>
                        </a>
                      </div>
                    </div>

                    <div>
                      <h4 className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mb-3">Logistics</h4>
                      <div className="p-4 bg-slate-50 dark:bg-navy-950 rounded-xl border border-slate-100 dark:border-navy-800/50 space-y-3">
                        <div className="flex items-center gap-2.5">
                          <Truck className="w-4 h-4 text-slate-400" />
                          <span className="text-xs font-bold text-slate-900 dark:text-white capitalize">
                            {order.fulfillmentType === 'delivery' ? 'Standard Delivery' : 'Shop Pickup'}
                          </span>
                        </div>
                        {order.deliveryAddress && (
                          <div className="flex items-start gap-2.5 pt-3 border-t border-slate-200/60 dark:border-navy-800/60">
                            <MapPin className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400 leading-relaxed">
                              {order.deliveryAddress}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Middle Column: Items */}
                  <div className="lg:col-span-5 border-t lg:border-t-0 lg:border-l border-slate-100 dark:border-navy-800 lg:pl-8 pt-6 lg:pt-0">
                    <h4 className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mb-4 flex justify-between items-center">
                      <span>Order Composition</span>
                      <span className="text-slate-500">{order.items.length} {order.items.length === 1 ? 'Item' : 'Items'}</span>
                    </h4>
                    <div className="space-y-3">
                      {order.items.map((item, idx) => (
                        <div key={idx} className="flex justify-between items-start group/item">
                          <div className="space-y-0.5">
                            <div className="text-sm font-bold text-slate-900 dark:text-white group-hover/item:text-navy-600 dark:group-hover/item:text-amber-500 transition-colors">
                              {item.productName}
                            </div>
                            <div className="flex items-center gap-2 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                              <span>Qty: {item.quantity} {item.unit || 'pcs'}</span>
                              <span>·</span>
                              <span>₦{item.unitPrice.toLocaleString()} / unit</span>
                              {item.colour && (
                                <>
                                  <span>·</span>
                                  <span className="text-slate-400">{item.colour}</span>
                                </>
                              )}
                            </div>
                          </div>
                          <div className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                            ₦{item.totalPrice.toLocaleString()}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Right Column: Actions */}
                  <div className="lg:col-span-3 border-t lg:border-t-0 lg:border-l border-slate-100 dark:border-navy-800 lg:pl-8 pt-6 lg:pt-0">
                    <h4 className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mb-4">Operations</h4>
                    <div className="space-y-2">
                      {order.status === 'Received' && (
                        <button
                          type="button"
                          onClick={() => handleStatusUpdate(order, 'Processing')}
                          disabled={isUpdating}
                          className="w-full py-2.5 bg-navy-950 dark:bg-navy-800 text-white text-xs font-bold rounded-lg hover:bg-navy-900 transition-colors flex items-center justify-center gap-2 shadow-sm"
                        >
                          {isUpdating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Clock className="w-3.5 h-3.5" />}
                          <span>Process Order</span>
                        </button>
                      )}

                      {(order.status === 'Received' || order.status === 'Processing') && (
                        <button
                          type="button"
                          onClick={() =>
                            handleStatusUpdate(
                              order,
                              order.fulfillmentType === 'pickup' ? 'Ready for Pickup' : 'Out for Delivery'
                            )
                          }
                          disabled={isUpdating}
                          className="w-full py-2.5 bg-amber-500 text-navy-950 text-xs font-bold rounded-lg hover:bg-amber-400 transition-colors flex items-center justify-center gap-2 shadow-sm"
                        >
                          {isUpdating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Truck className="w-3.5 h-3.5" />}
                          <span>{order.fulfillmentType === 'pickup' ? 'Ready for Pickup' : 'Dispatch Order'}</span>
                        </button>
                      )}

                      {order.status !== 'Completed' && order.status !== 'Cancelled' && (
                        <button
                          type="button"
                          onClick={() => handleStatusUpdate(order, 'Completed')}
                          disabled={isUpdating}
                          className="w-full py-2.5 bg-emerald-600 text-white text-xs font-bold rounded-lg hover:bg-emerald-500 transition-colors flex items-center justify-center gap-2 shadow-sm"
                        >
                          {isUpdating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                          <span>Fulfill & Close Sale</span>
                        </button>
                      )}

                      {order.status !== 'Cancelled' && order.status !== 'Completed' && (
                        <button
                          type="button"
                          onClick={() => handleStatusUpdate(order, 'Cancelled')}
                          disabled={isUpdating}
                          className="w-full py-2.5 bg-white dark:bg-navy-950 text-rose-600 border border-rose-200 dark:border-rose-900/50 text-xs font-bold rounded-lg hover:bg-rose-50 transition-colors flex items-center justify-center gap-2"
                        >
                          {isUpdating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <XCircle className="w-3.5 h-3.5" />}
                          <span>Void Order</span>
                        </button>
                      )}

                      <div className="pt-4 mt-4 border-t border-slate-100 dark:border-navy-800/50">
                        <div className="flex items-center gap-2 text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">
                          <FileText className="w-3.5 h-3.5" />
                          <span>Audit Trail</span>
                        </div>
                        <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400 flex flex-col gap-1">
                          <div className="flex justify-between">
                            <span>Inventory Deducted:</span>
                            <span className={order.stockDeducted ? 'text-emerald-500' : 'text-slate-400'}>
                              {order.stockDeducted ? 'Yes' : 'No'}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span>Simulation ID:</span>
                            <span className="font-mono text-[9px]">{order.id.slice(0, 8)}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Clear Sandbox Data Confirmation Modal */}
      {isClearModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-950/80 backdrop-blur-sm">
          <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 rounded-2xl max-w-md w-full overflow-hidden shadow-2xl animate-in fade-in zoom-in duration-200">
            <div className="p-6 text-center">
              <div className="w-16 h-16 bg-rose-50 dark:bg-rose-500/10 rounded-full flex items-center justify-center mx-auto mb-4 border border-rose-100 dark:border-rose-500/20">
                <Trash2 className="w-8 h-8 text-rose-600" />
              </div>
              <h3 className="text-xl font-bold text-slate-900 dark:text-white">Purge Sandbox Data?</h3>
              <p className="text-sm font-medium text-slate-500 dark:text-slate-400 mt-2">
                This will permanently delete all test orders and simulated inventory movements.
              </p>
            </div>

            <div className="px-6 py-4 bg-slate-50 dark:bg-navy-950/50 border-y border-slate-100 dark:border-navy-800/50">
              <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400 text-center">
                Production data and live records are 100% safe.
              </p>
            </div>

            <div className="p-6 space-y-4">
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">
                  Type <span className="font-mono text-rose-600 dark:text-rose-400">CLEAR</span> to confirm
                </label>
                <input
                  type="text"
                  value={clearInput}
                  onChange={(e) => setClearInput(e.target.value.toUpperCase())}
                  placeholder="CLEAR"
                  className="w-full px-4 py-3 bg-white dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-xl text-sm font-bold text-slate-900 dark:text-white placeholder-slate-300 focus:outline-none focus:ring-2 focus:ring-rose-500 transition-all"
                />
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setIsClearModalOpen(false);
                    setClearInput('');
                  }}
                  disabled={isClearing}
                  className="flex-1 px-4 py-3 text-xs font-bold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
                >
                  Cancel
                </button>

                <button
                  type="button"
                  onClick={handleClearSandboxData}
                  disabled={clearInput !== 'CLEAR' || isClearing}
                  className="flex-1 px-4 py-3 bg-rose-600 text-white text-xs font-bold rounded-xl shadow-lg hover:bg-rose-700 disabled:opacity-40 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2"
                >
                  {isClearing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                  <span>{isClearing ? 'Purging...' : 'Confirm Reset'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ShareShopModal isOpen={isShareShopOpen} onClose={() => setIsShareShopOpen(false)} />
    </div>
  );
};
