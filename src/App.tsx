import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { TypographyProvider, useAppSettings } from './context/TypographyContext';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import { AuthCard } from './components/AuthCard';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { CustomerDebtSection } from './components/CustomerDebtSection';
import { InventorySection } from './components/InventorySection';
import { DashboardOverview } from './components/DashboardOverview';
import { StockHistorySection } from './components/StockHistorySection';
import { ExpensesSection } from './components/ExpensesSection';
import { ProfitLossSection } from './components/ProfitLossSection';
import { SettingsSection } from './components/SettingsSection';
import { OnlineOrdersSection } from './components/OnlineOrdersSection';
import { SuppliersSection } from './components/SuppliersSection';
import { PurchasePlannerSection } from './components/PurchasePlannerSection';
import { BulkProductImagesSection } from './components/BulkProductImagesSection';
import { PublicStorefront } from './components/storefront/PublicStorefront';
import { CustomerServiceSection } from './components/CustomerServiceSection';
import { TransactionSearchSection } from './components/TransactionSearchSection';
import { QuickSalesSection } from './components/QuickSalesSection';
import { DiagnosticAuditSection } from './components/DiagnosticAuditSection';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { AppUpdateProvider } from './components/AppUpdateWidget';
import { BrandLogo } from './components/BrandLogo';
import { FirestoreQuotaBanner } from './components/FirestoreQuotaBanner';
import { ThemeSelector } from './components/ThemeSelector';
import { LanguageSelector } from './components/LanguageSelector';
import { useNotifications } from './hooks/useNotifications';
import { NotificationCenterModal } from './components/NotificationCenterModal';
import {
  subscribeToUserProducts,
  subscribeToPublicProducts,
} from './services/inventoryService';
import { subscribeToMerchantOnlineOrders } from './services/onlineOrderService';
import { Product, OnlineOrder, ReceiptData } from './types';
import {
  Store,
  LogOut,
  Sliders,
  Boxes,
  Users,
  History,
  Receipt,
  Scale,
  ShoppingBag,
  ShoppingCart,
  PackagePlus,
  AlertTriangle,
  TrendingUp,
  LayoutDashboard,
  X
} from 'lucide-react';

import {
  PRIMARY_MERCHANT_ID,
  OWNER_EMAIL,
} from './services/merchantResolver';
export { PRIMARY_MERCHANT_ID };

import { usePermission } from './hooks/usePermission';

type AdminTab =
  | 'dashboard'
  | 'products'
  | 'product-images'
  | 'inventory'
  | 'sales'
  | 'sales-history'
  | 'transaction-search'
  | 'purchases'
  | 'purchase-planner'
  | 'suppliers'
  | 'customers'
  | 'debts'
  | 'quick-debt'
  | 'movements'
  | 'expenses'
  | 'reports'
  | 'settings'
  | 'profile'
  | 'payment-settings'
  | 'security'
  | 'staff'
  | 'orders'
  | 'storefront'
  | 'invoices'
  | 'receipts'
  | 'quick-sales'
  | 'customer-service'
  | 'diagnostic';

const VALID_ADMIN_TABS = new Set<AdminTab>([
  'dashboard',
  'products',
  'product-images',
  'inventory',
  'sales',
  'sales-history',
  'quick-sales',
  'transaction-search',
  'purchases',
  'purchase-planner',
  'suppliers',
  'customers',
  'customer-service',
  'debts',
  'quick-debt',
  'movements',
  'expenses',
  'reports',
  'settings',
  'profile',
  'payment-settings',
  'security',
  'staff',
  'orders',
  'storefront',
  'invoices',
  'receipts',
  'diagnostic',
]);

function readBrowserLocation() {
  if (typeof window === 'undefined') {
    return { pathname: '/', search: '', hash: '' };
  }
  return {
    pathname: window.location.pathname || '/',
    search: window.location.search || '',
    hash: window.location.hash || '',
  };
}

function resolveAdminTabFromLocation(loc: { pathname: string; search: string; hash: string }): AdminTab | null {
  const path = loc.pathname.toLowerCase().replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(loc.search);
  const hash = loc.hash.toLowerCase();

  const tabParam = (params.get('tab') || '').toLowerCase() as AdminTab;
  if (VALID_ADMIN_TABS.has(tabParam)) {
    return tabParam;
  }

  for (const prefix of ['/dashboard/', '/admin/']) {
    if (path.startsWith(prefix)) {
      const candidate = path.slice(prefix.length).split('/')[0] as AdminTab;
      if (VALID_ADMIN_TABS.has(candidate)) {
        return candidate;
      }
      return 'dashboard';
    }
  }

  for (const hashPrefix of ['#/dashboard/', '#/admin/']) {
    if (hash.startsWith(hashPrefix)) {
      const candidate = hash.slice(hashPrefix.length).split(/[/?]/)[0] as AdminTab;
      if (VALID_ADMIN_TABS.has(candidate)) {
        return candidate;
      }
      return 'dashboard';
    }
  }

  const directSegment = path.slice(1).split('/')[0] as AdminTab;
  if (directSegment && VALID_ADMIN_TABS.has(directSegment)) {
    return directSegment;
  }

  if (path === '/dashboard' || path === '/admin' || hash === '#/dashboard' || hash === '#/admin') {
    return 'dashboard';
  }

  return null;
}

function getRouteFlags(loc: { pathname: string; search: string; hash: string }) {
  const path = loc.pathname.toLowerCase().replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(loc.search);
  const hash = loc.hash.toLowerCase();

  const isExplicitShopRoute =
    path === '/shop' ||
    path.startsWith('/shop/') ||
    path === '/store' ||
    path.startsWith('/store/') ||
    path === '/online-shop' ||
    params.get('shop') === '1' ||
    params.get('view') === 'shop' ||
    hash.startsWith('#/shop');

  const directTab = resolveAdminTabFromLocation(loc);

  const isExplicitAdminRoute =
    !isExplicitShopRoute &&
    (path === '/dashboard' ||
      path.startsWith('/dashboard/') ||
      path === '/admin' ||
      path.startsWith('/admin/') ||
      params.get('admin') === '1' ||
      hash.startsWith('#/admin') ||
      hash.startsWith('#/dashboard') ||
      directTab !== null);

  return { isExplicitShopRoute, isExplicitAdminRoute, resolvedTab: directTab || 'dashboard' };
}

const ShopApp = () => {
  const {
    currentUser,
    staffMember,
    activeMerchantId,
    resolvingMerchant,
    authorizingStaff,
    merchantPermissionError,
    loading,
    logout,
  } = useAuth();
  const { settings, updateSettings } = useAppSettings();
  const { t, fmt, isRtl } = useLanguage();
  const userDefinedThreshold = settings.defaultLowStockThreshold ?? 5;

  const [browserLoc, setBrowserLoc] = useState(readBrowserLocation);

  const { isExplicitShopRoute, isExplicitAdminRoute } = useMemo(
    () => getRouteFlags(browserLoc),
    [browserLoc]
  );

  // Strict authorization gate for admin console and private business collections
  const isShopOwner = Boolean(
    currentUser &&
      (currentUser.email?.toLowerCase().trim() === OWNER_EMAIL ||
        currentUser.uid === PRIMARY_MERCHANT_ID)
  );

  const isAuthorizedAdmin = Boolean(isShopOwner || (currentUser && staffMember));

  // View Mode: 'admin' (Dashboard Console) or 'auth' (Sign In Card)
  const [viewMode, setViewMode] = useState<'admin' | 'auth'>('admin');
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);

  // Admin tab navigation (restores direct URL route on load and refresh)
  const [activeTab, setActiveTabState] = useState<AdminTab>(() => {
    const flags = getRouteFlags(readBrowserLocation());
    return flags.isExplicitShopRoute ? 'dashboard' : flags.resolvedTab;
  });

  useEffect(() => {
    const onPopState = () => {
      const loc = readBrowserLocation();
      setBrowserLoc(loc);
      const flags = getRouteFlags(loc);
      if (!flags.isExplicitShopRoute) {
        setActiveTabState(flags.resolvedTab);
      }
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('hashchange', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('hashchange', onPopState);
    };
  }, []);

  const navigateRoute = useCallback((targetPath: string, options?: { replace?: boolean }) => {
    if (typeof window !== 'undefined') {
      if (options?.replace) {
        window.history.replaceState({}, '', targetPath);
      } else {
        window.history.pushState({}, '', targetPath);
      }
      setBrowserLoc(readBrowserLocation());
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const setActiveTab = useCallback(
    (nextTab: AdminTab) => {
      const targetTab = VALID_ADMIN_TABS.has(nextTab) ? nextTab : 'dashboard';
      setActiveTabState(targetTab);
      const targetPath = targetTab === 'dashboard' ? '/dashboard' : `/dashboard/${targetTab}`;
      if (typeof window !== 'undefined' && window.location.pathname.toLowerCase() !== targetPath) {
        window.history.pushState({}, '', targetPath);
        setBrowserLoc(readBrowserLocation());
      }
    },
    []
  );

  const pageTitleMap: Record<string, string> = useMemo(() => ({
    dashboard: t.nav.dashboard,
    products: t.nav.productsManagement,
    'product-images': t.nav.productImages,
    inventory: t.nav.inventoryManagement,
    sales: t.nav.sales,
    'sales-history': t.nav.salesHistory,
    'transaction-search': t.nav.transactionSearch,
    purchases: t.nav.restocking,
    'purchase-planner': t.nav.purchasePlanner,
    suppliers: t.nav.suppliers,
    customers: t.nav.customers,
    debts: t.nav.debts,
    'quick-debt': t.nav.quickDebt,
    movements: t.nav.movements,
    expenses: t.nav.expenses,
    reports: t.nav.reports,
    settings: t.nav.settings,
    profile: t.nav.profile,
    'payment-settings': t.nav.paymentSettings,
    security: t.nav.security,
    staff: t.nav.security,
    orders: t.nav.orders,
    storefront: t.nav.storefront,
    invoices: t.nav.invoices,
    receipts: t.nav.receipts,
    'quick-sales': t.nav.quickSales,
    'customer-service': t.nav.customerService,
    diagnostic: t.nav.diagnostic,
  }), [t]);

  // Search and filter state passed down to Inventory
  const [inventoryFilter, setInventoryFilter] = useState<'all' | 'low' | 'out' | 'healthy' | 'replenish'>('all');
  const [inventorySearchTerm, setInventorySearchTerm] = useState('');

  // Mobile navigation slide-out drawer state
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);

  // Notifications and Push hook
  const {
    notifications,
    unreadCount,
    preferences,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    updatePreferences,
    requestPush,
    triggerAlert,
  } = useNotifications(activeMerchantId);

  const [isNotificationCenterOpen, setIsNotificationCenterOpen] = useState(false);

  // Auto-close mobile drawer when switching tabs
  useEffect(() => {
    setIsMobileNavOpen(false);
  }, [activeTab]);

  // Products cache: public storefront loads sanitized public cache only (no wholesale costPrice)
  const [products, setProducts] = useState<Product[]>(() => {
    try {
      const flags = getRouteFlags(readBrowserLocation());
      const cacheKey = flags.isExplicitAdminRoute
        ? 'su_cache_products_' + PRIMARY_MERCHANT_ID
        : 'su_cache_public_products_' + PRIMARY_MERCHANT_ID;
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return [];
  });
  const [onlineOrders, setOnlineOrders] = useState<OnlineOrder[]>([]);

  // Count of pending online orders
  const pendingOrdersCount = useMemo(() => {
    return onlineOrders.filter((o) => o.status === 'Received' || o.status === 'Processing').length;
  }, [onlineOrders]);

  // Flagged products below user-defined low stock threshold
  const lowStockProducts = useMemo(() => {
    return products.filter((p) => {
      const threshold =
        typeof p.lowStockThreshold === 'number' && p.lowStockThreshold > 0
          ? p.lowStockThreshold
          : userDefinedThreshold;
      return p.quantity <= threshold;
    });
  }, [products, userDefinedThreshold]);

  const missingImagesCount = useMemo(
    () => products.filter((p) => !p.imageUrl || !p.imageUrl.trim()).length,
    [products]
  );

  const shouldShowStandaloneStorefront = isExplicitShopRoute;

  // Public Storefront reads ONLY sanitized public_products (zero costPrice / private fields);
  // Authorized Admin Console reads full inventory without firing redundant startup bulk write syncs.
  useEffect(() => {
    const unsubId = activeMerchantId;

    if (shouldShowStandaloneStorefront || !isAuthorizedAdmin) {
      const unsubPublic = subscribeToPublicProducts(
        unsubId,
        (publicList) => {
          const mapped = publicList.map((p) => ({
            id: p.id,
            userId: p.userId,
            name: p.name,
            category: p.category,
            colour: p.colour || '',
            sku: p.sku || '',
            imageUrl: p.imageUrl || '',
            quantity: p.quantity,
            unit: p.unit,
            costPrice: 0,
            sellingPrice: p.sellingPrice,
            lowStockThreshold: 5,
            createdAt: p.updatedAt || new Date().toISOString(),
            updatedAt: p.updatedAt || new Date().toISOString(),
          }));
          setProducts(mapped);
          try {
            localStorage.setItem('su_cache_public_products_' + unsubId, JSON.stringify(mapped));
          } catch {}
        },
        (err) => console.warn('Could not load public storefront catalog', err)
      );
      return () => unsubPublic();
    }

    const unsubscribe = subscribeToUserProducts(
      unsubId,
      (fetchedProducts) => {
        setProducts(fetchedProducts);
        try {
          localStorage.setItem('su_cache_products_' + unsubId, JSON.stringify(fetchedProducts));
        } catch {
          try {
            localStorage.removeItem('su_cache_products_' + unsubId);
          } catch {}
        }
      },
      (err) => console.error('Error loading admin products:', err)
    );
    return () => unsubscribe();
  }, [activeMerchantId, shouldShowStandaloneStorefront, isAuthorizedAdmin]);

  // Real-time listener for online orders pending count (Authorized Admin only)
  useEffect(() => {
    if (!isAuthorizedAdmin || shouldShowStandaloneStorefront) {
      setOnlineOrders([]);
      return;
    }
    const unsubscribe = subscribeToMerchantOnlineOrders(
      activeMerchantId,
      (fetchedOrders) => setOnlineOrders(fetchedOrders),
      (err) => console.error('Error subscribing to online orders:', err)
    );
    return () => unsubscribe();
  }, [activeMerchantId, isAuthorizedAdmin, shouldShowStandaloneStorefront]);

  // Track login transitions so signing in from /shop, /, or auth screen always lands on /dashboard
  const pendingAdminRedirectRef = useRef(false);

  useEffect(() => {
    if (!loading && !currentUser) {
      pendingAdminRedirectRef.current = true;
      if (!isExplicitShopRoute && browserLoc.pathname === '/') {
        navigateRoute('/dashboard', { replace: true });
      }
    } else if (isAuthModalOpen || viewMode === 'auth') {
      pendingAdminRedirectRef.current = true;
    }
  }, [loading, currentUser, isAuthModalOpen, viewMode, isExplicitShopRoute, browserLoc.pathname, navigateRoute]);

  useEffect(() => {
    if (!currentUser || authorizingStaff) return;

    if (isAuthorizedAdmin) {
      setViewMode('admin');
      setIsAuthModalOpen(false);
      if (pendingAdminRedirectRef.current) {
        pendingAdminRedirectRef.current = false;
        if (isExplicitShopRoute || browserLoc.pathname === '/' || !isExplicitAdminRoute) {
          setActiveTabState('dashboard');
          navigateRoute('/dashboard', { replace: true });
        }
      } else if (!isExplicitShopRoute && browserLoc.pathname === '/') {
        // Keep root URL synchronized to /dashboard once authorized owner opens root
        const targetPath = activeTab === 'dashboard' ? '/dashboard' : `/dashboard/${activeTab}`;
        navigateRoute(targetPath, { replace: true });
      }
    } else {
      pendingAdminRedirectRef.current = false;
      if (isAuthModalOpen) {
        setIsAuthModalOpen(false);
      }
    }
  }, [
    currentUser,
    authorizingStaff,
    isAuthorizedAdmin,
    isExplicitShopRoute,
    isExplicitAdminRoute,
    browserLoc.pathname,
    isAuthModalOpen,
    activeTab,
    navigateRoute,
  ]);

  // Keep browser tab title synchronized with Admin Dashboard vs Public Online Shop
  useEffect(() => {
    if (shouldShowStandaloneStorefront) {
      document.title = `${t.common.appName} · ${t.header.publicShop}`;
    } else if (!currentUser || viewMode === 'auth') {
      document.title = `${t.common.appName} · ${t.auth.signInTab}`;
    } else {
      document.title = `${t.common.appName} · ${pageTitleMap[activeTab] || t.nav.adminDashboard}`;
    }
  }, [shouldShowStandaloneStorefront, currentUser, viewMode, activeTab, pageTitleMap, t]);

  const { canAccess } = usePermission();

  // 1. Standalone Public Online Shop (/shop, /store, etc.)
  if (shouldShowStandaloneStorefront) {
    return (
      <>
        <FirestoreQuotaBanner />
        <PublicStorefront
          merchantId={activeMerchantId}
          products={products}
          currentUser={currentUser}
          hasAdminSidebar={false}
          isAuthorizedAdmin={isAuthorizedAdmin}
          onOpenMerchantAdmin={() => {
            setViewMode('admin');
            setActiveTabState('dashboard');
            navigateRoute('/dashboard');
          }}
          onOpenAuthModal={() => setIsAuthModalOpen(true)}
          onLogout={logout}
        />

        {isAuthModalOpen && !currentUser && (
          <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-[#070B14]/85 backdrop-blur-sm overflow-y-auto animate-in fade-in duration-200">
            <div className="relative w-full max-w-md my-auto rounded-3xl border border-amber-500/35 shadow-2xl p-3 sm:p-4" style={{ backgroundColor: 'var(--bg-app, #070B14)' }}>
              <button
                type="button"
                onClick={() => setIsAuthModalOpen(false)}
                className="absolute top-3 end-3 p-2 rounded-full border border-amber-500/30 transition-all cursor-pointer z-20"
                style={{
                  backgroundColor: 'var(--bg-card, #0B132B)',
                  color: 'var(--text-main, #F8FAFC)',
                }}
                aria-label={t.common.close}
              >
                <X className="w-4 h-4" />
              </button>
              <AuthCard isModal onOpenPublicShop={() => setIsAuthModalOpen(false)} />
            </div>
          </div>
        )}
      </>
    );
  }

  // 2. Protected Admin Route Guard (/admin or unverified session)
  if ((loading && !currentUser) || authorizingStaff) {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center p-6 text-center space-y-4 transition-colors duration-200"
        style={{
          backgroundColor: 'var(--bg-app, #070B14)',
          color: 'var(--text-main, #F8FAFC)',
        }}
      >
        <BrandLogo size="lg" className="shadow-xl shadow-amber-500/20" />
        <div className="w-8 h-8 border-4 border-amber-500 border-t-transparent rounded-full animate-spin" />
        <div className="space-y-1">
          <h2 className="text-base font-black uppercase tracking-wide" style={{ color: 'var(--text-main, #FFFFFF)' }}>
            {t.common.appName}
          </h2>
          <p className="text-xs font-bold text-amber-500 dark:text-amber-400">{t.auth.verifyingSession}</p>
        </div>
      </div>
    );
  }

  if (!currentUser || viewMode === 'auth') {
    return (
      <div
        className="min-h-screen flex flex-col justify-center transition-colors duration-200"
        style={{
          backgroundColor: 'var(--bg-app, #070B14)',
          color: 'var(--text-main, #F8FAFC)',
        }}
      >
        <div className="max-w-md mx-auto w-full px-4 pt-6 flex items-center justify-between gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => navigateRoute('/shop')}
            className="text-xs font-extrabold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1.5 cursor-pointer"
          >
            <span>{isRtl ? '→' : '←'}</span>
            <span>{t.auth.openPublicShopHeader}</span>
          </button>
          <div className="flex items-center gap-2 ms-auto">
            <PWAInstallButton variant="compact" />
            <LanguageSelector variant="compact" align="end" />
            <ThemeSelector />
          </div>
        </div>
        <AuthCard onOpenPublicShop={() => navigateRoute('/shop')} />
      </div>
    );
  }

  if (!isAuthorizedAdmin) {
    return (
      <div
        className="min-h-screen flex items-center justify-center p-4 transition-colors duration-200"
        style={{
          backgroundColor: 'var(--bg-app, #070B14)',
          color: 'var(--text-main, #F8FAFC)',
        }}
      >
        <div
          className="max-w-md w-full border border-amber-500/35 rounded-2xl p-6 sm:p-8 text-center space-y-5 shadow-2xl"
          style={{
            backgroundColor: 'var(--bg-card, #0B132B)',
          }}
        >
          <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-500 dark:text-amber-400">
            <Store className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-black" style={{ color: 'var(--text-main, #FFFFFF)' }}>
              {t.auth.adminAccessRequired}
            </h1>
            <p className="text-xs font-medium leading-relaxed" style={{ color: 'var(--text-secondary, #CBD5E1)' }}>
              {fmt(t.auth.adminAccessBody, { email: currentUser.email || '' })}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={() => navigateRoute('/shop')}
              className="flex-1 py-3 px-4 bg-amber-500 hover:bg-amber-400 text-[#070B14] text-xs font-extrabold rounded-xl cursor-pointer transition-colors"
            >
              {t.auth.returnToOnlineShop}
            </button>
            <button
              type="button"
              onClick={logout}
              className="py-3 px-4 border text-xs font-bold rounded-xl cursor-pointer transition-colors"
              style={{
                backgroundColor: 'var(--bg-card-secondary, #131C38)',
                borderColor: 'var(--border-subtle, #334155)',
                color: 'var(--text-main, #E2E8F0)',
              }}
            >
              {t.auth.signOut}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="min-h-screen flex font-sans selection:bg-amber-500 selection:text-slate-950 overflow-x-hidden transition-colors duration-200"
      style={{
        backgroundColor: 'var(--bg-app, #070B14)',
        color: 'var(--text-main, #F8FAFC)',
      }}
    >
      {/* Offline Status & Auto-sync Indicator */}
      <OfflineIndicator />
      {(loading || resolvingMerchant) && (
        <div className="fixed top-2 end-4 z-50 bg-amber-500/90 text-navy-950 px-3 py-1.5 rounded-full shadow-lg text-[11px] font-bold flex items-center gap-2 animate-pulse">
          <div className="w-3 h-3 border-2 border-navy-950 border-t-transparent rounded-full animate-spin" />
          <span>{t.header.syncingSession}</span>
        </div>
      )}

      {/* Sidebar Navigation */}
      <Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        canAccess={canAccess}
        isOpen={isMobileNavOpen}
        onClose={() => setIsMobileNavOpen(false)}
        setViewMode={setViewMode}
        onOpenPublicShop={() => navigateRoute('/shop')}
        lowStockCount={lowStockProducts.length}
        pendingOrdersCount={pendingOrdersCount}
        missingImagesCount={missingImagesCount}
        isShopOwner={isShopOwner}
      />
      
      <div className="flex-1 w-full min-w-0 md:ms-64 lg:ms-72 flex flex-col">
        {/* Header Bar */}
        <Header
          currentUser={currentUser}
          logout={logout}
          activePageTitle={pageTitleMap[activeTab] || t.nav.dashboard}
          activeTabId={activeTab}
          setViewMode={setViewMode}
          onOpenAuthModal={() => setIsAuthModalOpen(true)}
          onToggleMobileNav={() => setIsMobileNavOpen((prev) => !prev)}
          isMobileNavOpen={isMobileNavOpen}
          lowStockProducts={lowStockProducts}
          userDefinedThreshold={userDefinedThreshold}
          onUpdateThreshold={(newThresh) => updateSettings({ defaultLowStockThreshold: newThresh })}
          onNavigateToInventory={(filter) => {
            setActiveTab('inventory');
            if (filter) setInventoryFilter(filter);
          }}
          onGlobalSearch={(q) => {
            setActiveTab('inventory');
            setInventorySearchTerm(q);
          }}
          onNavigateTab={(tab) => setActiveTab(tab as AdminTab)}
          onOpenPublicShop={() => navigateRoute('/shop')}
          onOpenNotificationCenter={() => setIsNotificationCenterOpen(true)}
          unreadNotificationCount={unreadCount}
        />

        {/* Notification Center Modal */}
        <NotificationCenterModal
          isOpen={isNotificationCenterOpen}
          onClose={() => setIsNotificationCenterOpen(false)}
          notifications={notifications}
          unreadCount={unreadCount}
          preferences={preferences}
          onMarkAsRead={markAsRead}
          onMarkAllAsRead={markAllAsRead}
          onDelete={deleteNotification}
          onUpdatePreferences={updatePreferences}
          onRequestPush={requestPush}
          onNavigateTab={(tab) => setActiveTab(tab as AdminTab)}
        />
        
        {/* Main Content Area - pt-24 sm:pt-28 lg:pt-32 prevents fixed header overlap */}
        <main
          className={`${
            activeTab === 'storefront'
              ? 'pt-16 sm:pt-20 pb-0 px-0 sm:px-4 lg:px-6 overflow-x-clip'
              : 'pt-24 sm:pt-28 lg:pt-32 pb-10 sm:pb-16 px-3 sm:px-6 lg:px-8 xl:px-10 overflow-x-hidden'
          } max-w-[1750px] mx-auto w-full flex-1 min-w-0`}
        >
          {/* 1. Dashboard Tab - Business Command Center */}
          {activeTab === 'dashboard' && (
            <DashboardOverview
              userId={activeMerchantId}
              merchantPermissionError={merchantPermissionError}
              onNavigateTab={(tab, filter) => {
                setActiveTab(tab as AdminTab);
                if (filter && tab === 'inventory') {
                  setInventoryFilter(filter as any);
                }
              }}
            />
          )}

          {/* 2. Product Management Tab */}
          {activeTab === 'products' && (
            <InventorySection
              key="products"
              userId={activeMerchantId}
              view="both"
              isProductManagementMode={true}
              titleOverride={t.inventory.catalogTitle}
              subtitleOverride={t.inventory.catalogSubtitle}
              initialStockFilter="all"
              initialSearchTerm={inventorySearchTerm}
              onOpenBulkImages={() => setActiveTab('product-images')}
            />
          )}

          {/* 2b. Bulk Product Image Management Tab */}
          {activeTab === 'product-images' && (
            <BulkProductImagesSection
              userId={activeMerchantId}
              products={products}
              onBackToProducts={() => setActiveTab('products')}
            />
          )}

          {/* 3. Inventory Tab */}
          {activeTab === 'inventory' && (
            <InventorySection
              key="inventory"
              userId={activeMerchantId}
              view="stock"
              isProductManagementMode={false}
              titleOverride={t.inventory.directoryTitle}
              subtitleOverride={t.inventory.directorySubtitle}
              initialStockFilter={inventoryFilter}
              initialSearchTerm={inventorySearchTerm}
              onOpenBulkImages={() => setActiveTab('product-images')}
            />
          )}

          {/* 4. Record Sales / POS Tab */}
          {activeTab === 'sales' && (
            <StockHistorySection
              key="sales"
              userId={activeMerchantId}
              initialTypeFilter="sale"
              titleOverride={t.stockHistory.salesTerminalTitle}
              subtitleOverride={t.stockHistory.salesTerminalSubtitle}
            />
          )}

          {/* 4b. Quick Sales Tab */}
          {activeTab === 'quick-sales' && (
            <QuickSalesSection
              key="quick-sales"
              userId={activeMerchantId}
              products={products}
              onSaleSuccess={() => {}}
              onNavigateTab={(tab) => setActiveTab(tab)}
            />
          )}

          {/* 5. Sales History Tab */}
          {activeTab === 'sales-history' && (
            <StockHistorySection
              key="sales-history"
              userId={activeMerchantId}
              initialTypeFilter="sale"
              titleOverride={t.nav.salesHistory}
              subtitleOverride={t.stockHistory.movementsSubtitle}
            />
          )}

          {/* 5b. Transaction Search Tab */}
          {activeTab === 'transaction-search' && (
            <TransactionSearchSection userId={activeMerchantId} />
          )}

          {/* 6. Restocking & Purchases Tab */}
          {activeTab === 'purchases' && (
            <StockHistorySection
              key="purchases"
              userId={activeMerchantId}
              initialTypeFilter="restock"
              titleOverride={t.stockHistory.purchasesTitle}
              subtitleOverride={t.stockHistory.purchasesSubtitle}
            />
          )}

          {/* 7. Suppliers Tab */}
          {activeTab === 'suppliers' && (
            <SuppliersSection userId={activeMerchantId} />
          )}

          {/* 8. Purchase Planner / Shopping List Tab */}
          {activeTab === 'purchase-planner' && (
            <PurchasePlannerSection userId={activeMerchantId} />
          )}

          {/* 9. Customers Tab */}
          {activeTab === 'customers' && (
            <CustomerDebtSection
              key="customers"
              userId={activeMerchantId}
              initialDebtFilter="all"
            />
          )}

          {/* 9b. Customer Service Tab */}
          {activeTab === 'customer-service' && (
            <CustomerServiceSection userId={activeMerchantId} />
          )}

          {/* 10. Debt Management & Quick Debt Payment Tabs */}
          {(activeTab === 'debts' || activeTab === 'quick-debt') && (
            <CustomerDebtSection
              key={activeTab}
              userId={activeMerchantId}
              initialDebtFilter="debt"
              quickPaymentMode={activeTab === 'quick-debt'}
            />
          )}

          {/* 11. Stock Movements Tab */}
          {activeTab === 'movements' && (
            <StockHistorySection
              key="movements"
              userId={activeMerchantId}
              initialTypeFilter="all"
              titleOverride={t.stockHistory.movementsTitle}
              subtitleOverride={t.stockHistory.movementsSubtitle}
            />
          )}

          {/* 12. Expenses Tab */}
          {activeTab === 'expenses' && (
            <ExpensesSection userId={activeMerchantId} />
          )}

          {/* 13. Profit & Loss Tab */}
          {activeTab === 'reports' && (
            <ProfitLossSection userId={activeMerchantId} />
          )}

          {/* 14. Settings Tabs (Shop Settings, Business Profile, Payment Settings, User & Security) */}
          {activeTab === 'settings' && (
            <SettingsSection key="settings" userId={activeMerchantId} initialSubTab="theme" />
          )}
          {activeTab === 'profile' && (
            <SettingsSection key="profile" userId={activeMerchantId} initialSubTab="profile" />
          )}
          {activeTab === 'payment-settings' && (
            <SettingsSection key="payment-settings" userId={activeMerchantId} initialSubTab="pos" />
          )}
          {(activeTab === 'security' || activeTab === 'staff') && (
            <SettingsSection key="security" userId={activeMerchantId} initialSubTab="security" />
          )}

          {/* 15. Customer Orders Tab */}
          {activeTab === 'orders' && (
            <OnlineOrdersSection merchantId={activeMerchantId} />
          )}

          {/* 16. Online Shop (Public Storefront Preview inside Admin Console) */}
          {activeTab === 'storefront' && (
            <PublicStorefront
              merchantId={activeMerchantId}
              products={products}
              currentUser={currentUser}
              hasAdminSidebar={true}
              isAuthorizedAdmin={isAuthorizedAdmin}
              onOpenMerchantAdmin={() => setActiveTab('dashboard')}
              onOpenPublicShop={() => navigateRoute('/shop')}
              onOpenAuthModal={() => setIsAuthModalOpen(true)}
              onLogout={logout}
            />
          )}

          {/* 17. Invoices & Receipt Printing Tabs */}
          {activeTab === 'invoices' && (
            <StockHistorySection
              key="invoices"
              userId={activeMerchantId}
              initialTypeFilter="sale"
              initialViewMode="invoice"
              titleOverride={t.stockHistory.invoicesTitle}
              subtitleOverride={t.stockHistory.invoicesSubtitle}
            />
          )}
          {activeTab === 'receipts' && (
            <StockHistorySection
              key="receipts"
              userId={activeMerchantId}
              initialTypeFilter="sale"
              initialViewMode="invoice"
              titleOverride={t.stockHistory.receiptsTitle}
              subtitleOverride={t.stockHistory.receiptsSubtitle}
            />
          )}

          {/* 18. Owner-Only Safe Read-Only Live Diagnostic Mode */}
          {activeTab === 'diagnostic' && (
            <DiagnosticAuditSection
              userId={activeMerchantId}
              ownerEmail={currentUser.email || OWNER_EMAIL}
              isShopOwner={isShopOwner}
              onNavigateTab={(tab) => setActiveTab(tab as AdminTab)}
            />
          )}
        </main>
      </div>

      {/* Auth Modal if triggered from Header in dashboard */}
      {isAuthModalOpen && !currentUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-950/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="relative w-full max-w-md">
            <button
              type="button"
              onClick={() => setIsAuthModalOpen(false)}
              className="absolute -top-12 end-0 p-2 rounded-full border transition-all cursor-pointer z-20"
              style={{
                backgroundColor: 'var(--bg-card, #0B132B)',
                borderColor: 'var(--border-subtle, #1C2541)',
                color: 'var(--text-main, #F8FAFC)',
              }}
              aria-label={t.common.close}
            >
              <X className="w-5 h-5" />
            </button>
            <AuthCard />
          </div>
        </div>
      )}
    </div>
  );
};

function getStandaloneReceiptData(): { receipt: ReceiptData; format: '58mm' | 'a4' } | null {
  if (typeof window === 'undefined') return null;

  try {
    const urlParams = new URLSearchParams(window.location.search);
    const isStandalone =
      urlParams.get('receipt_mode') === 'standalone' ||
      urlParams.has('standalone') ||
      window.location.hash.includes('receipt=');

    if (!isStandalone) return null;

    const format = (urlParams.get('format') === 'a4' ? 'a4' : '58mm') as '58mm' | 'a4';

    // 1. Try URL hash first
    const hash = window.location.hash;
    const match = hash.match(/receipt=([^&]+)/);
    if (match && match[1]) {
      const parsed = JSON.parse(decodeURIComponent(match[1]));
      if (parsed && parsed.id) {
        return { receipt: parsed, format };
      }
    }

    // 2. Try localStorage
    const stored = localStorage.getItem('su_standalone_receipt');
    if (stored) {
      const parsed = JSON.parse(stored);
      if (parsed?.receipt?.id) {
        return { receipt: parsed.receipt, format: parsed.format || format };
      }
    }
  } catch (e) {
    console.warn('Error reading standalone receipt data:', e);
  }

  return null;
}

import { StandaloneReceiptPage } from './components/StandaloneReceiptPage';

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; errorMessage: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, errorMessage: error?.message || 'Unexpected rendering error' };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Application ErrorBoundary caught error:', error, info);
  }

  handleReload = async () => {
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch {}
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="min-h-screen flex items-center justify-center p-6 text-center"
          style={{ backgroundColor: '#070B14', color: '#F8FAFC' }}
        >
          <div className="max-w-md w-full rounded-3xl border border-amber-500/40 bg-[#0B132B] p-7 space-y-4 shadow-2xl">
            <h1 className="text-lg font-black uppercase tracking-wide text-amber-400">
              SU &amp; I MAIZARE · Recovery Mode
            </h1>
            <p className="text-xs text-slate-300 leading-relaxed">
              Something interrupted rendering this view: <span className="font-mono text-rose-300">{this.state.errorMessage}</span>
            </p>
            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <button
                type="button"
                onClick={this.handleReload}
                className="flex-1 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#070B14] font-black text-xs uppercase tracking-wider cursor-pointer"
              >
                Reload App
              </button>
              <button
                type="button"
                onClick={() => {
                  window.location.href = '/shop';
                }}
                className="py-2.5 px-4 rounded-xl border border-amber-500/35 text-amber-300 font-bold text-xs cursor-pointer"
              >
                Open Online Shop
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [standaloneData] = useState(() => getStandaloneReceiptData());

  if (standaloneData) {
    return (
      <AppErrorBoundary>
        <AuthProvider>
          <LanguageProvider>
            <TypographyProvider>
              <StandaloneReceiptPage
                receipt={standaloneData.receipt}
                initialFormat={standaloneData.format}
                onBack={() => {
                  window.location.href = window.location.origin + window.location.pathname;
                }}
              />
            </TypographyProvider>
          </LanguageProvider>
        </AuthProvider>
      </AppErrorBoundary>
    );
  }

  return (
    <AppErrorBoundary>
      <AuthProvider>
        <LanguageProvider>
          <TypographyProvider>
            <AppUpdateProvider>
              <ShopApp />
            </AppUpdateProvider>
          </TypographyProvider>
        </LanguageProvider>
      </AuthProvider>
    </AppErrorBoundary>
  );
}