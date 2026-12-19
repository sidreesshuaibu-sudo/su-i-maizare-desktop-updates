import React from 'react';
import {
  Store,
  Boxes,
  History,
  Receipt,
  Users,
  Sliders,
  ShoppingBag,
  LayoutDashboard,
  X,
  ShoppingCart,
  PackagePlus,
  AlertTriangle,
  TrendingUp,
  Building2,
  Printer,
  Package,
  Banknote,
  Layers,
  ShieldCheck,
  ClipboardList,
  CreditCard,
  FileText,
  Images,
  Search,
  ExternalLink,
  LifeBuoy,
  Zap,
  Activity,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import { AppUpdateWidget } from './AppUpdateWidget';
import { BrandLogo } from './BrandLogo';
import { ThemeSelector } from './ThemeSelector';
import { useLanguage } from '../context/LanguageContext';

interface SidebarProps {
  activeTab: string;
  setActiveTab: (tab: any) => void;
  canAccess: (permission: any) => boolean;
  isOpen?: boolean;
  onClose?: () => void;
  setViewMode?: (mode: 'admin' | 'auth') => void;
  onOpenPublicShop?: () => void;
  lowStockCount?: number;
  pendingOrdersCount?: number;
  missingImagesCount?: number;
  isShopOwner?: boolean;
}

interface SidebarGroup {
  title: string;
  items: {
    id: string;
    label: string;
    icon: React.FC<{ className?: string }>;
    permission: string;
    ownerOnly?: boolean;
  }[];
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  setActiveTab,
  canAccess,
  isOpen = false,
  onClose,
  onOpenPublicShop,
  lowStockCount = 0,
  pendingOrdersCount = 0,
  missingImagesCount = 0,
  isShopOwner = false,
}) => {
  const { t } = useLanguage();

  const menuGroups: SidebarGroup[] = [
    {
      title: t.nav.groupMain,
      items: [
        { id: 'dashboard', label: t.nav.adminDashboard, icon: LayoutDashboard, permission: 'dashboard' },
        { id: 'products', label: t.nav.products, icon: Package, permission: 'products' },
        { id: 'product-images', label: t.nav.productImages, icon: Images, permission: 'products' },
        { id: 'inventory', label: t.nav.inventory, icon: Boxes, permission: 'inventory' },
        { id: 'purchases', label: t.nav.purchases, icon: PackagePlus, permission: 'restocking' },
        { id: 'suppliers', label: t.nav.suppliers, icon: Building2, permission: 'restocking' },
        { id: 'purchase-planner', label: t.nav.purchasePlanner, icon: ClipboardList, permission: 'restocking' },
        { id: 'movements', label: t.nav.movements, icon: Layers, permission: 'inventory' },
      ],
    },
    {
      title: t.nav.groupSales,
      items: [
        { id: 'sales', label: t.nav.sales, icon: ShoppingCart, permission: 'sales' },
        { id: 'quick-sales', label: t.nav.quickSales, icon: Zap, permission: 'sales' },
        { id: 'sales-history', label: t.nav.salesHistory, icon: History, permission: 'sales' },
        { id: 'transaction-search', label: t.nav.transactionSearch, icon: Search, permission: 'sales' },
        { id: 'invoices', label: t.nav.invoices, icon: FileText, permission: 'sales' },
        { id: 'receipts', label: t.nav.receipts, icon: Printer, permission: 'sales' },
        { id: 'storefront', label: t.nav.previewStorefront, icon: Store, permission: 'onlineStorefront' },
        { id: 'orders', label: t.nav.orders, icon: ShoppingBag, permission: 'onlineOrders' },
      ],
    },
    {
      title: t.nav.groupCustomersFinance,
      items: [
        { id: 'customers', label: t.nav.customers, icon: Users, permission: 'customers' },
        { id: 'customer-service', label: t.nav.customerService, icon: LifeBuoy, permission: 'customers' },
        { id: 'debts', label: t.nav.debts, icon: AlertTriangle, permission: 'debts' },
        { id: 'quick-debt', label: t.nav.quickDebt, icon: Banknote, permission: 'debts' },
        { id: 'expenses', label: t.nav.expenses, icon: Receipt, permission: 'expenses' },
        { id: 'reports', label: t.nav.reports, icon: TrendingUp, permission: 'profitLoss' },
      ],
    },
    {
      title: t.nav.groupSettings,
      items: [
        { id: 'settings', label: t.nav.settings, icon: Sliders, permission: 'settings' },
        { id: 'profile', label: t.nav.profile, icon: Building2, permission: 'settings' },
        { id: 'payment-settings', label: t.nav.paymentSettings, icon: CreditCard, permission: 'settings' },
        { id: 'security', label: t.nav.security, icon: ShieldCheck, permission: 'settings' },
        { id: 'diagnostic', label: t.nav.diagnosticShort, icon: Activity, permission: 'settings', ownerOnly: true },
      ],
    },
  ];

  const handleSelectTab = (tabId: string) => {
    setActiveTab(tabId);
    if (onClose) {
      onClose();
    }
  };

  return (
    <>
      {/* Backdrop when slide-out drawer is open on mobile */}
      {isOpen && (
        <div
          onClick={onClose}
          className="fixed inset-0 bg-[#070B14]/75 backdrop-blur-sm z-40 md:hidden transition-opacity duration-200"
          aria-label={t.nav.closeMenu}
        />
      )}

      {/* Collapsible hamburger drawer on mobile, fixed vertical start sidebar on tablet & desktop */}
      <aside
        data-testid="app-sidebar"
        className={`w-72 max-w-[85vw] sm:max-w-none md:w-64 lg:w-72 flex flex-col h-screen h-[100dvh] fixed start-0 top-0 z-50 transition-all duration-200 ease-out border-e shadow-2xl md:shadow-none ${
          isOpen
            ? 'translate-x-0'
            : '-translate-x-full rtl:translate-x-full md:translate-x-0 md:rtl:translate-x-0'
        }`}
        style={{
          backgroundColor: 'var(--bg-sidebar, #070B14)',
          borderColor: 'var(--border-subtle, rgba(212, 175, 55, 0.2))',
          color: 'var(--text-main, #FFFFFF)',
        }}
        aria-label={t.nav.groupMain}
      >
        {/* Top Royal Gold Accent Hairline */}
        <div className="h-0.5 w-full bg-gradient-to-r from-amber-500/20 via-amber-400 to-amber-500/20 shrink-0" />

        {/* Sidebar Brand Header */}
        <div
          className="px-4 lg:px-5 pb-3.5 pt-[max(1rem,env(safe-area-inset-top))] flex items-center justify-between border-b shrink-0 transition-colors duration-200"
          style={{
            backgroundColor: 'var(--bg-sidebar-header, #0B132B)',
            borderColor: 'var(--border-subtle, rgba(212, 175, 55, 0.2))',
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo size="md" />
            <div className="min-w-0">
              <h1
                className="font-black text-sm lg:text-base tracking-tight truncate uppercase"
                style={{ color: 'var(--text-main, #FFFFFF)' }}
              >
                {t.common.appName}
              </h1>
              <span className="text-[10px] font-bold text-amber-500 dark:text-amber-400 tracking-wider uppercase block mt-0.5 truncate">
                {t.header.adminConsole}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="md:hidden p-2 rounded-xl text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-navy-900 transition-colors cursor-pointer"
            aria-label={t.nav.closeMenu}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Pinned Quick Actions: Install App & System Update (always visible on mobile hamburger menu & desktop) */}
        <div
          data-testid="sidebar-quick-actions"
          className="px-3.5 py-2.5 border-b shrink-0 flex flex-col gap-2"
          style={{
            backgroundColor: 'var(--bg-sidebar, #070B14)',
            borderColor: 'var(--border-subtle, rgba(212, 175, 55, 0.18))',
          }}
        >
          <PWAInstallButton variant="sidebar" />
          <AppUpdateWidget variant="sidebar" onOpen={onClose} />
        </div>

        {/* Scrollable Left Vertical Navigation */}
        <nav className="flex-1 px-3 py-3.5 space-y-5 overflow-y-auto overscroll-contain custom-scrollbar">

          {menuGroups.map((group) => {
            const visibleItems = group.items.filter((item) =>
              item.ownerOnly ? isShopOwner : canAccess(item.permission)
            );
            if (visibleItems.length === 0) return null;

            return (
              <div key={group.title} className="space-y-1">
                <div className="px-3 pb-1.5 flex items-center gap-2">
                  <span className="text-[10px] font-extrabold text-amber-600 dark:text-amber-400/90 uppercase tracking-wider">
                    {group.title}
                  </span>
                </div>

                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const isActive =
                    activeTab === item.id || (item.id === 'security' && activeTab === 'staff');
                  const hasInventoryAlert = item.id === 'inventory' && lowStockCount > 0;
                  const hasPendingOrders = item.id === 'orders' && pendingOrdersCount > 0;
                  const hasMissingImages = item.id === 'product-images' && missingImagesCount > 0;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectTab(item.id)}
                      className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs sm:text-[13px] font-bold transition-all cursor-pointer group ${
                        isActive
                          ? 'bg-gradient-to-r from-amber-500 to-amber-400 text-navy-950 shadow-lg shadow-amber-500/20 font-extrabold'
                          : 'hover:bg-slate-100 dark:hover:bg-navy-900/80 border border-transparent hover:border-amber-500/20'
                      }`}
                      style={!isActive ? { color: 'var(--text-secondary, #94A3B8)' } : undefined}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 transition-transform group-hover:scale-105 ${
                          isActive
                            ? 'text-navy-950'
                            : 'text-amber-500 dark:text-amber-400/85 group-hover:text-amber-500'
                        }`}
                      />
                      <span className="truncate whitespace-nowrap flex-1 text-start">
                        {item.label}
                      </span>

                      {hasInventoryAlert && (
                        <span
                          className={`ms-auto px-2 py-0.5 rounded-md text-[10px] font-mono font-black tabular-nums border shrink-0 ${
                            isActive
                              ? 'bg-navy-950 text-rose-400 border-navy-900'
                              : 'bg-rose-500/15 text-rose-400 border-rose-500/35'
                          }`}
                        >
                          {lowStockCount}
                        </span>
                      )}

                      {hasPendingOrders && (
                        <span
                          className={`ms-auto px-2 py-0.5 rounded-md text-[10px] font-mono font-black tabular-nums border shrink-0 ${
                            isActive
                              ? 'bg-navy-950 text-amber-300 border-navy-900'
                              : 'bg-amber-500/15 text-amber-400 border-amber-500/35'
                          }`}
                        >
                          {pendingOrdersCount}
                        </span>
                      )}

                      {hasMissingImages && (
                        <span
                          className={`ms-auto px-2 py-0.5 rounded-md text-[10px] font-mono font-black tabular-nums border shrink-0 ${
                            isActive
                              ? 'bg-navy-950 text-amber-300 border-navy-900'
                              : 'bg-amber-500/15 text-amber-400 border-amber-500/35'
                          }`}
                        >
                          {missingImagesCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}

          {onOpenPublicShop && (
            <div className="pt-2 border-t border-amber-500/15">
              <button
                type="button"
                onClick={() => {
                  if (onClose) onClose();
                  onOpenPublicShop();
                }}
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-xs font-extrabold border border-amber-500/35 text-amber-500 dark:text-amber-400 hover:bg-amber-500/10 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Store className="w-4 h-4 shrink-0" />
                  <span className="truncate">{t.nav.openPublicShop}</span>
                </span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              </button>
            </div>
          )}
        </nav>

        {/* Sidebar Footer with Workspace Theme & Brand Badge */}
        <div
          className="p-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t shrink-0 transition-colors duration-200"
          style={{
            backgroundColor: 'var(--bg-sidebar-header, #0B132B)',
            borderColor: 'var(--border-subtle, rgba(212, 175, 55, 0.2))',
          }}
        >
          <div
            className="px-3 py-2.5 rounded-xl border"
            style={{
              backgroundColor: 'var(--bg-app, #070B14)',
              borderColor: 'var(--border-subtle, rgba(212, 175, 55, 0.25))',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-extrabold uppercase tracking-wide truncate" style={{ color: 'var(--text-main, #FFFFFF)' }}>
                {t.common.appName}
              </p>
              <span className="text-[9px] font-black uppercase px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-500 dark:text-amber-400 border border-amber-500/30">
                {t.common.proBadge}
              </span>
            </div>
            <p className="text-[11px] font-semibold text-amber-500 dark:text-amber-400 truncate mt-0.5">
              {t.common.terminalTagline}
            </p>

            <div className="mt-2.5 pt-2 border-t border-amber-500/15">
              <ThemeSelector align="start" placement="up" showLabelOnMobile={true} className="w-full" />
            </div>
          </div>
        </div>
      </aside>
    </>
  );
};
