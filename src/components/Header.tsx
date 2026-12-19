import React, { useState, useRef, useEffect } from 'react';
import {
  Search,
  Bell,
  Store,
  Menu,
  X,
  LogOut,
  AlertTriangle,
  Boxes,
  PlusCircle,
  Sliders,
  CheckCircle2,
  ChevronRight,
  Barcode,
  Printer,
} from 'lucide-react';
import { Product } from '../types';
import { PWAInstallButton } from './PWAInstallButton';
import { AppUpdateWidget, useAppUpdate } from './AppUpdateWidget';
import { BrandLogo } from './BrandLogo';
import { ThemeSelector } from './ThemeSelector';
import { LanguageSelector } from './LanguageSelector';
import { useLanguage } from '../context/LanguageContext';

interface HeaderProps {
  currentUser: any;
  logout: () => void;
  activePageTitle?: string;
  activeTabId?: string;
  setViewMode?: (mode: 'admin' | 'auth') => void;
  onOpenAuthModal?: () => void;
  onToggleMobileNav?: () => void;
  isMobileNavOpen?: boolean;
  lowStockProducts?: Product[];
  userDefinedThreshold?: number;
  onUpdateThreshold?: (newThreshold: number) => void;
  onSelectProductToRestock?: (product: Product) => void;
  onNavigateToInventory?: (filter?: 'all' | 'low') => void;
  onGlobalSearch?: (query: string) => void;
  onNavigateTab?: (tab: string) => void;
  onOpenPublicShop?: () => void;
  onOpenNotificationCenter?: () => void;
  unreadNotificationCount?: number;
}

export const Header: React.FC<HeaderProps> = ({
  currentUser,
  logout,
  activePageTitle = 'Dashboard',
  activeTabId = 'dashboard',
  setViewMode,
  onOpenAuthModal,
  onToggleMobileNav,
  isMobileNavOpen = false,
  lowStockProducts = [],
  userDefinedThreshold = 5,
  onUpdateThreshold,
  onSelectProductToRestock,
  onNavigateToInventory,
  onGlobalSearch,
  onNavigateTab,
  onOpenPublicShop,
  onOpenNotificationCenter,
  unreadNotificationCount = 0,
}) => {
  const { t, fmt, isRtl } = useLanguage();
  const { status: updateStatus } = useAppUpdate();
  const hasReadyUpdate = updateStatus.updateAvailable || updateStatus.downloadComplete;
  const [isNotificationOpen, setIsNotificationOpen] = useState(false);
  const [globalSearchTerm, setGlobalSearchTerm] = useState('');
  const notificationRef = useRef<HTMLDivElement>(null);

  // Close notifications on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (notificationRef.current && !notificationRef.current.contains(event.target as Node)) {
        setIsNotificationOpen(false);
      }
    };
    if (isNotificationOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isNotificationOpen]);

  const flaggedCount = lowStockProducts.length;

  const handleGlobalSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setGlobalSearchTerm(val);
    if (onGlobalSearch) {
      onGlobalSearch(val);
    }
  };

  const handleGlobalSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (onNavigateToInventory) {
      onNavigateToInventory('all');
    }
  };

  return (
    <header
      className="backdrop-blur-md border-b h-16 sm:h-20 flex items-center justify-between gap-2 sm:gap-4 px-3 sm:px-6 lg:px-8 xl:px-10 fixed top-0 inset-x-0 md:start-64 lg:start-72 z-30 transition-colors duration-200 shadow-sm"
      style={{
        backgroundColor: 'var(--bg-header, rgba(11, 19, 43, 0.95))',
        borderColor: 'var(--border-subtle, rgba(212, 175, 55, 0.2))',
        color: 'var(--text-main, #F8FAFC)',
      }}
    >
      {/* Start Zone: Mobile Menu Toggle & Brand Indicator / Search */}
      <div className="flex items-center gap-2 sm:gap-4 flex-1 min-w-0">
        {/* Mobile Hamburger Drawer Trigger & Compact Brand */}
        <button
          type="button"
          onClick={onToggleMobileNav}
          className="relative md:hidden p-2 -ms-1 rounded-xl text-slate-700 dark:text-slate-200 hover:text-amber-500 hover:bg-slate-100 dark:hover:bg-navy-800 transition-colors cursor-pointer shrink-0"
          aria-label={isMobileNavOpen ? t.nav.closeMenu : t.nav.openMenu}
        >
          {isMobileNavOpen ? <X className="w-5 h-5 sm:w-6 sm:h-6" /> : <Menu className="w-5 h-5 sm:w-6 sm:h-6" />}
          {hasReadyUpdate && !isMobileNavOpen && (
            <span
              className="absolute top-1.5 end-1.5 w-2.5 h-2.5 rounded-full bg-amber-400 border-2 border-[#0B132B] animate-pulse"
              aria-hidden="true"
            />
          )}
        </button>

        {/* Mobile Brand + Active Title */}
        <div className="flex md:hidden items-center gap-2 min-w-0 flex-1">
          <BrandLogo size="sm" className="hidden sm:flex" />
          <div className="min-w-0 flex-1">
            <span className="font-black text-xs sm:text-sm text-slate-900 dark:text-white tracking-tight uppercase block truncate leading-tight" style={{ color: 'var(--text-main)' }}>
              {t.common.appName}
            </span>
            <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 block truncate leading-tight mt-0.5">
              {activePageTitle}
            </span>
          </div>
        </div>

        {/* Tablet & Desktop Breadcrumb Context */}
        <div className="hidden md:flex items-center gap-2 min-w-0">
          <span className="hidden lg:inline text-[11px] font-black text-amber-600 dark:text-amber-400 uppercase tracking-wider whitespace-nowrap shrink-0">
            {t.header.adminConsole}
          </span>
          <span className="hidden lg:inline text-slate-300 dark:text-navy-700 shrink-0">/</span>
          <h2 className="text-sm lg:text-base font-black tracking-tight truncate" style={{ color: 'var(--text-main)' }}>
            {activePageTitle}
          </h2>
        </div>

        {/* Desktop Global Catalog Search Bar */}
        <form onSubmit={handleGlobalSearchSubmit} className="hidden lg:block relative flex-1 max-w-xs xl:max-w-md ms-2 min-w-[160px]">
          <Search className="w-4 h-4 text-amber-500/80 absolute start-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={globalSearchTerm}
            onChange={handleGlobalSearchChange}
            placeholder={t.header.searchPlaceholder}
            className="w-full ps-10 pe-4 py-2 rounded-xl text-xs xl:text-sm font-bold border transition-all shadow-inner focus:outline-none focus:border-amber-500"
            style={{
              backgroundColor: 'var(--bg-input, #070B14)',
              borderColor: 'var(--border-subtle, rgba(212, 175, 55, 0.2))',
              color: 'var(--text-main, #F8FAFC)',
            }}
          />
        </form>
      </div>

      {/* End Zone: Public Shop Switch, Language Switcher, Theme Selector, Notification, User Badge & Logout */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 lg:gap-3 shrink-0">
        {onNavigateTab && activeTabId !== 'dashboard' && (
          <button
            type="button"
            onClick={() => onNavigateTab('dashboard')}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-extrabold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 hover:bg-amber-500/25 transition-colors cursor-pointer whitespace-nowrap"
            title={t.nav.adminDashboard}
          >
            <span>{t.nav.dashboard}</span>
          </button>
        )}

        {onOpenPublicShop && (
          <button
            type="button"
            onClick={onOpenPublicShop}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 lg:px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap hover:border-amber-500/50"
            style={{
              backgroundColor: 'var(--bg-card-secondary, #131C38)',
              borderColor: 'var(--border-subtle, rgba(212, 175, 55, 0.25))',
              color: 'var(--text-main, #F8FAFC)',
            }}
            title={t.nav.openPublicShop}
          >
            <Store className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <span className="hidden xl:inline">{t.header.publicShop}</span>
            <span className="xl:hidden">{t.header.shopShort}</span>
          </button>
        )}

        {/* Instant Multi-Language Switcher */}
        <LanguageSelector variant="compact" align="end" />

        {/* System App Update Widget (Desktop/Tablet header; Mobile accesses SYSTEM UPDATE directly inside hamburger menu) */}
        <AppUpdateWidget className="hidden sm:inline-flex" />

        {/* Workspace Theme Dropdown Selector */}
        <ThemeSelector />

        {/* Notification Bell with Notification Center & Replenishment Indicator */}
        <div className="relative" ref={notificationRef}>
          <button
            type="button"
            onClick={() => {
              if (onOpenNotificationCenter) {
                onOpenNotificationCenter();
              } else {
                setIsNotificationOpen((prev) => !prev);
              }
            }}
            className="relative p-2 sm:p-2.5 rounded-xl border text-slate-500 dark:text-slate-300 border-transparent hover:border-amber-500/25 hover:text-navy-950 dark:hover:text-amber-400 transition-all cursor-pointer"
            aria-label="Notification Center"
            title="Notification Center &amp; Stock Alerts"
          >
            <Bell className="w-5 h-5" />
            {(flaggedCount > 0 || unreadNotificationCount > 0) ? (
              <span className="absolute -top-1 -end-1 px-1 min-w-[1.2rem] h-[1.2rem] rounded-full bg-rose-600 text-white font-mono font-black tabular-nums text-[9px] flex items-center justify-center border-2 border-white dark:border-[#0B132B] shadow-sm">
                {flaggedCount + unreadNotificationCount}
              </span>
            ) : (
              <span className="sr-only">All optimal</span>
            )}
          </button>

          {/* Replenishment Notification Dropdown (fallback if notification center modal not wired) */}
          {!onOpenNotificationCenter && isNotificationOpen && (
            <div className="fixed sm:absolute end-3 sm:end-0 top-[4.25rem] sm:top-auto sm:mt-3 w-[calc(100vw-1.5rem)] sm:w-96 max-w-md bg-white dark:bg-navy-950 rounded-2xl border border-slate-200 dark:border-navy-800 shadow-2xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
              {/* Header */}
              <div className="p-4 bg-slate-50 dark:bg-navy-900 border-b border-slate-200 dark:border-navy-800 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                      flaggedCount > 0
                        ? 'bg-rose-500/10 text-rose-500'
                        : 'bg-emerald-500/10 text-emerald-500'
                    }`}
                  >
                    {flaggedCount > 0 ? (
                      <AlertTriangle className="w-4 h-4" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4" />
                    )}
                  </div>
                  <div>
                    <h4 className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white">
                      {t.header.stockReplenishment}
                    </h4>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 font-bold">
                      {flaggedCount > 0
                        ? fmt(
                            flaggedCount === 1
                              ? t.header.itemNeedsReplenishment
                              : t.header.itemsNeedReplenishment,
                            { count: flaggedCount }
                          )
                        : t.header.allOptimal}
                    </p>
                  </div>
                </div>

                <span
                  className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                    flaggedCount > 0
                      ? 'bg-rose-100 dark:bg-rose-950/80 text-rose-700 dark:text-rose-400 border border-rose-300 dark:border-rose-800'
                      : 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-800'
                  }`}
                >
                  {flaggedCount > 0
                    ? fmt(t.header.alertsBadge, { count: flaggedCount })
                    : t.header.healthyBadge}
                </span>
              </div>

              {/* User-Defined Threshold Control Banner */}
              <div className="px-4 py-2.5 bg-amber-500/5 border-b border-slate-100 dark:border-navy-800/60 flex items-center justify-between text-xs">
                <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-bold text-[11px]">
                  <Sliders className="w-3.5 h-3.5 text-amber-500" />
                  <span>{t.header.alertThreshold}</span>
                  <span className="font-mono font-black text-amber-600 dark:text-amber-400">
                    {fmt(t.header.unitsValue, { count: userDefinedThreshold })}
                  </span>
                </div>

                {onUpdateThreshold && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onUpdateThreshold(Math.max(0, userDefinedThreshold - 1))}
                      className="w-5 h-5 rounded bg-slate-200 dark:bg-navy-800 hover:bg-slate-300 dark:hover:bg-navy-700 text-slate-800 dark:text-white flex items-center justify-center font-bold text-xs cursor-pointer"
                      title="Decrease threshold"
                    >
                      -
                    </button>
                    <span className="font-mono font-black text-xs px-1.5 text-slate-900 dark:text-white">
                      {userDefinedThreshold}
                    </span>
                    <button
                      type="button"
                      onClick={() => onUpdateThreshold(userDefinedThreshold + 1)}
                      className="w-5 h-5 rounded bg-slate-200 dark:bg-navy-800 hover:bg-slate-300 dark:hover:bg-navy-700 text-slate-800 dark:text-white flex items-center justify-center font-bold text-xs cursor-pointer"
                      title="Increase threshold"
                    >
                      +
                    </button>
                  </div>
                )}
              </div>

              {/* Items List */}
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-navy-800/60 custom-scrollbar">
                {flaggedCount === 0 ? (
                  <div className="p-6 text-center text-slate-500 dark:text-slate-400">
                    <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                    <p className="text-xs font-bold text-slate-900 dark:text-white">{t.header.noReorderNeeded}</p>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      {fmt(t.header.allAboveThreshold, { count: userDefinedThreshold })}
                    </p>
                  </div>
                ) : (
                  lowStockProducts.map((p) => {
                    const isOut = p.quantity <= 0;
                    return (
                      <div
                        key={p.id}
                        className="p-3.5 hover:bg-slate-50 dark:hover:bg-navy-900/60 transition-colors flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 mb-0.5">
                            <span className="font-black text-xs text-slate-900 dark:text-white truncate">
                              {p.name}
                            </span>
                            {p.sku && (
                              <span className="font-mono text-[9px] px-1.5 py-0.2 rounded bg-slate-100 dark:bg-navy-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-navy-700 shrink-0 uppercase">
                                {p.sku}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-[10px]">
                            <span
                              className={`font-mono font-black ${
                                isOut
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              {fmt(t.header.leftLabel, { qty: p.quantity, unit: p.unit })}
                            </span>
                            <span className="text-slate-400">•</span>
                            <span className="text-slate-500 dark:text-slate-400 font-bold">
                              {isOut
                                ? t.common.depleted
                                : fmt(t.header.belowThreshold, { count: userDefinedThreshold })}
                            </span>
                          </div>
                        </div>

                        {onSelectProductToRestock && (
                          <button
                            type="button"
                            onClick={() => {
                              onSelectProductToRestock(p);
                              setIsNotificationOpen(false);
                            }}
                            className="px-2.5 py-1.5 rounded-lg text-[10px] font-black bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-1 shrink-0 transition-all cursor-pointer shadow-sm"
                            title={t.header.restockBtn}
                          >
                            <PlusCircle className="w-3 h-3" />
                            <span>{t.header.restockBtn}</span>
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Footer */}
              {onNavigateToInventory && (
                <div className="p-3 bg-slate-50 dark:bg-navy-900 border-t border-slate-200 dark:border-navy-800">
                  <button
                    type="button"
                    onClick={() => {
                      onNavigateToInventory(flaggedCount > 0 ? 'low' : 'all');
                      setIsNotificationOpen(false);
                    }}
                    className="w-full py-2 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-navy-950 font-black text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-sm"
                  >
                    <span>
                      {flaggedCount > 0 ? t.header.reviewLowStock : t.header.viewInventoryDirectory}
                    </span>
                    <ChevronRight className={`w-3.5 h-3.5 ${isRtl ? 'rotate-180' : ''}`} />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* PWA Install Button (compact icon on small screens, labeled button on sm+ and inside sidebar) */}
        <PWAInstallButton variant="compact" className="sm:hidden" />
        <PWAInstallButton className="hidden sm:inline-flex" />

        {/* User Profile Info & Session Control */}
        <div className="flex items-center gap-1.5 sm:gap-3 border-s border-slate-100 dark:border-navy-800 ps-2 sm:ps-4">
          {currentUser ? (
            <>
              <div className="hidden xl:flex flex-col items-end">
                <span className="text-xs xl:text-sm font-extrabold text-slate-900 dark:text-white uppercase tracking-tight truncate max-w-[140px] 2xl:max-w-[180px]">
                  {currentUser.displayName || currentUser.email || t.header.storeOwner}
                </span>
                <span className="text-[10px] font-extrabold text-amber-500 dark:text-amber-400 uppercase tracking-wide">
                  {t.header.primaryAccount}
                </span>
              </div>

              <div className="hidden sm:flex w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-navy-950 text-amber-500 font-extrabold text-xs sm:text-base items-center justify-center border border-navy-800 shadow-inner shrink-0">
                {(currentUser.displayName || currentUser.email || 'A')[0].toUpperCase()}
              </div>

              <button
                type="button"
                onClick={logout}
                className="p-2 sm:p-2.5 rounded-xl text-rose-500 hover:bg-rose-500/10 transition-all cursor-pointer shrink-0"
                title={t.header.terminateSession}
                aria-label={t.header.terminateSession}
              >
                <LogOut className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
            </>
          ) : (
            <div className="flex items-center gap-2 sm:gap-3">
              <div className="hidden xl:flex flex-col items-end">
                <span className="text-xs font-extrabold text-slate-900 dark:text-white uppercase tracking-tight whitespace-nowrap">
                  {t.common.appName}
                </span>
                <span className="text-[10px] font-extrabold text-amber-500 dark:text-amber-400 tracking-wider uppercase whitespace-nowrap">
                  {t.common.terminalTagline}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (onOpenAuthModal) onOpenAuthModal();
                  else if (setViewMode) setViewMode('auth');
                }}
                className="px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-xl text-xs sm:text-sm font-extrabold bg-amber-500 hover:bg-amber-400 text-navy-950 transition-all cursor-pointer shadow-sm flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <span>{t.header.signIn}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};

