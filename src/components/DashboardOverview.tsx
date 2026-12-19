import React, { useState, useEffect, useMemo } from 'react';
import {
  Product,
  Customer,
  StockMovement,
  Expense,
  RecordSaleInput,
  RecordRestockInput,
  ReceiptData,
} from '../types';
import {
  subscribeToUserProducts,
  subscribeToStockMovements,
  executeSaleTransaction,
  executeRestockTransaction,
} from '../services/inventoryService';
import { subscribeToUserCustomers } from '../services/customerService';
import { subscribeToUserExpenses } from '../services/expenseService';
import { useAppSettings } from '../context/TypographyContext';
import { SalesAnalyticsChart } from './SalesAnalyticsChart';
import { RecordSaleModal } from './RecordSaleModal';
import { RecordRestockModal } from './RecordRestockModal';
import { CreateInvoiceModal } from './CreateInvoiceModal';
import { ReceiptModal } from './ReceiptModal';
import { getHumanReadableErrorMessage } from '../firebaseErrors';
import { useLanguage } from '../context/LanguageContext';
import { translatePaymentMethod } from '../i18n';
import { buildSaleReceiptFromMovements, roundMoney } from '../utils/saleReceiptBuilder';
import { calculateProfitLoss, getDateRangeForPreset } from '../utils/profitLossCalculator';
import {
  ShoppingCart,
  PackagePlus,
  Package,
  Boxes,
  TrendingUp,
  Scale,
  Receipt,
  AlertTriangle,
  Users,
  PlusCircle,
  ArrowRight,
  Sliders,
  CheckCircle2,
  Printer,
  Layers,
  Sparkles,
  ShoppingBag,
  RotateCcw,
  SlidersHorizontal,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Search,
  Percent,
  Banknote
} from 'lucide-react';

interface DashboardOverviewProps {
  userId: string;
  merchantPermissionError?: string | null;
  onNavigateTab: (
    tab:
      | 'dashboard'
      | 'products'
      | 'inventory'
      | 'sales'
      | 'sales-history'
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
      | 'orders'
      | 'storefront'
      | 'invoices'
      | 'receipts',
    filter?: string
  ) => void;
}

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({
  userId,
  merchantPermissionError,
  onNavigateTab,
}) => {
  const { settings, updateSettings, theme } = useAppSettings();
  const { t, fmt, language, dir } = useLanguage();
  const isLightGold = theme === 'lightgold';
  const userDefinedThreshold = settings.defaultLowStockThreshold ?? 5;

  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Expandable Section Toggles
  const [isHeaderDetailsOpen, setIsHeaderDetailsOpen] = useState(false);
  const [isKpiDetailsOpen, setIsKpiDetailsOpen] = useState(false);

  // Modals
  const [isCreateInvoiceModalOpen, setIsCreateInvoiceModalOpen] = useState(false);
  const [createInvoiceInitialMode, setCreateInvoiceInitialMode] = useState<'invoice' | 'debt'>('invoice');
  const [isSaleModalOpen, setIsSaleModalOpen] = useState(false);
  const [saleProduct, setSaleProduct] = useState<Product | null>(null);
  const [saleLoading, setSaleLoading] = useState(false);
  const [saleError, setSaleError] = useState<string | null>(null);

  const [isRestockModalOpen, setIsRestockModalOpen] = useState(false);
  const [restockProduct, setRestockProduct] = useState<Product | null>(null);
  const [restockLoading, setRestockLoading] = useState(false);
  const [restockError, setRestockError] = useState<string | null>(null);

  const [selectedReceipt, setSelectedReceipt] = useState<ReceiptData | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Real-time Subscriptions to Firebase Firestore
  useEffect(() => {
    setLoading(true);
    setError(null);

    const handleSubError = (err: Error, label: string) => {
      const msg = getHumanReadableErrorMessage(err, language);
      if (msg.toLowerCase().includes('offline')) {
        console.warn(`[DashboardOverview] ${label} offline cache mode:`, msg);
        return;
      }
      setError((prev) => prev || `${label}: ${msg}`);
    };

    // 1. Subscribe to Products
    const unsubProducts = subscribeToUserProducts(
      userId,
      (list) => {
        setProducts(list);
        setLoading(false);
      },
      (err) => {
        handleSubError(err, 'Inventory');
        setLoading(false);
      }
    );

    // 2. Subscribe to Customers
    const unsubCustomers = subscribeToUserCustomers(
      userId,
      (list) => setCustomers(list),
      (err) => handleSubError(err, 'Customers & Debts')
    );

    // 3. Subscribe to Stock Movements (Sales, Restocks, Adjustments, Returns) - full ledger for exact All-Time P&L parity
    const unsubMovements = subscribeToStockMovements(
      userId,
      (list) => setMovements(list),
      (err) => handleSubError(err, 'Sales & Stock Movements'),
      0
    );

    // 4. Subscribe to Expenses
    const unsubExpenses = subscribeToUserExpenses(
      userId,
      (list) => setExpenses(list),
      (err) => handleSubError(err, 'Expenses')
    );

    return () => {
      unsubProducts();
      unsubCustomers();
      unsubMovements();
      unsubExpenses();
    };
  }, [userId]);

  // Product Map lookup
  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  // Filtered Movements
  const salesMovements = useMemo(() => movements.filter((m) => m.type === 'sale'), [movements]);
  const restockMovements = useMemo(() => movements.filter((m) => m.type === 'restock'), [movements]);
  const adjustmentMovements = useMemo(() => movements.filter((m) => m.type === 'adjustment'), [movements]);
  const returnMovements = useMemo(() => movements.filter((m) => m.type === 'return'), [movements]);

  // ==========================================
  // AUDITED P&L METRICS (Matches Profit & Loss Page All-Time Exact Figures)
  // ==========================================
  const allTimePL = useMemo(
    () =>
      calculateProfitLoss(
        movements,
        expenses,
        [],
        customers,
        getDateRangeForPreset('all_time'),
        products
      ),
    [movements, expenses, customers, products]
  );

  // ==========================================
  // 1. TOTAL SALES REVENUE & COMPLETED ORDERS
  // ==========================================
  const grossSalesRevenue = allTimePL.grossSalesRevenue;
  const returnsRevenue = allTimePL.salesReturns;
  const totalSalesRevenue = allTimePL.netSalesRevenue;
  const totalSalesCount = allTimePL.salesCount;

  // ==========================================
  // 2. TOTAL PURCHASES
  // ==========================================
  const totalPurchases = useMemo(() => {
    return roundMoney(
      restockMovements.reduce((sum, m) => {
        const explicitTotal = typeof m.totalAmount === 'number' && m.totalAmount > 0 ? m.totalAmount : 0;
        if (explicitTotal > 0) return sum + explicitTotal;
        const unitCost =
          typeof m.purchaseCost === 'number' && m.purchaseCost > 0
            ? m.purchaseCost
            : typeof m.unitPrice === 'number' && m.unitPrice > 0
            ? m.unitPrice
            : 0;
        const qty = typeof m.quantityChanged === 'number' && m.quantityChanged > 0 ? m.quantityChanged : 0;
        return sum + qty * unitCost;
      }, 0)
    );
  }, [restockMovements]);

  const totalUnitsPurchased = useMemo(
    () => restockMovements.reduce((sum, m) => sum + (m.quantityChanged || 0), 0),
    [restockMovements]
  );

  // ==========================================
  // 3. ACTIVE PRODUCTS & TOTAL STOCK VALUE
  // ==========================================
  const totalStockItems = products.length;
  const totalUnitsInStock = useMemo(
    () => products.reduce((sum, p) => sum + (p.quantity || 0), 0),
    [products]
  );
  const totalStockValuationAtCost = useMemo(
    () => roundMoney(products.reduce((sum, p) => sum + (p.quantity || 0) * (p.costPrice || 0), 0)),
    [products]
  );
  const totalStockValuationAtRetail = useMemo(
    () => roundMoney(products.reduce((sum, p) => sum + (p.quantity || 0) * (p.sellingPrice || 0), 0)),
    [products]
  );

  // ==========================================
  // 4. GROSS PROFIT & PROFIT MARGIN
  // ==========================================
  const totalCOGS = allTimePL.costOfGoodsSold;
  const grossProfit = allTimePL.grossProfit;
  const grossMarginPercent = allTimePL.grossProfitMargin;

  // ==========================================
  // 5. TOTAL EXPENSES & RECORDS FOUND
  // ==========================================
  const totalOperatingExpenses = allTimePL.totalOperatingExpenses;
  const totalExpensesCount = allTimePL.expensesCount;

  // ==========================================
  // 6. NET PROFIT (RIBA)
  // ==========================================
  const netProfit = allTimePL.netProfit;
  const netMarginPercent = allTimePL.netProfitMargin;

  // ==========================================
  // 7. OUTSTANDING CUSTOMER DEBTS & CUSTOMERS
  // ==========================================
  const totalOutstandingDebt = useMemo(
    () => customers.reduce((sum, c) => sum + (c.outstandingDebt || 0), 0),
    [customers]
  );
  const debtorsCount = useMemo(
    () => customers.filter((c) => (c.outstandingDebt || 0) > 0).length,
    [customers]
  );
  const totalCustomersCount = customers.length;

  // ==========================================
  // TOP SELLING PRODUCTS CALCULATION
  // ==========================================
  const topSellingProducts = useMemo(() => {
    const productStats = new Map<
      string,
      { product: Product | null; name: string; quantitySold: number; totalRevenue: number }
    >();

    salesMovements.forEach((m) => {
      const prod = productMap.get(m.productId) || null;
      const name = m.productName || prod?.name || 'Unknown Product';
      const qty = m.quantityChanged || 0;
      const rev = m.totalAmount || 0;

      if (!productStats.has(m.productId)) {
        productStats.set(m.productId, {
          product: prod,
          name,
          quantitySold: qty,
          totalRevenue: rev,
        });
      } else {
        const existing = productStats.get(m.productId)!;
        existing.quantitySold += qty;
        existing.totalRevenue += rev;
      }
    });

    const sorted = Array.from(productStats.values()).sort((a, b) => b.totalRevenue - a.totalRevenue);
    return sorted.slice(0, 5);
  }, [salesMovements, productMap]);

  const maxTopProductRevenue = topSellingProducts[0]?.totalRevenue || 1;

  // ==========================================
  // INVENTORY REPLENISHMENT ALERT CALCULATIONS
  // ==========================================
  const getEffectiveThreshold = (p: Product) =>
    typeof p.lowStockThreshold === 'number' && p.lowStockThreshold > 0
      ? p.lowStockThreshold
      : userDefinedThreshold;

  const replenishmentNeededProducts = useMemo(() => {
    return products
      .filter((p) => p.quantity <= getEffectiveThreshold(p))
      .sort((a, b) => a.quantity - b.quantity);
  }, [products, userDefinedThreshold]);

  const outOfStockProducts = useMemo(
    () => replenishmentNeededProducts.filter((p) => p.quantity <= 0),
    [replenishmentNeededProducts]
  );

  const criticallyLowProducts = useMemo(
    () => replenishmentNeededProducts.filter((p) => p.quantity > 0),
    [replenishmentNeededProducts]
  );

  // Update threshold handler
  const handleUpdateThreshold = (newVal: number) => {
    const clamped = Math.max(0, Math.min(100, newVal));
    updateSettings({ defaultLowStockThreshold: clamped });
    showToast(`${t.header.alertThreshold} ${fmt(t.header.unitsValue, { count: clamped })}`);
  };

  // Quick Sale Submit
  const handleSaleSubmit = async (saleInput: RecordSaleInput) => {
    setSaleLoading(true);
    setSaleError(null);
    try {
      const receipt = await executeSaleTransaction(userId, saleInput);
      setIsSaleModalOpen(false);
      setSaleProduct(null);
      setSelectedReceipt(receipt);
      showToast(t.quickSales.saleSuccessTitle);
    } catch (err) {
      setSaleError(getHumanReadableErrorMessage(err, language));
    } finally {
      setSaleLoading(false);
    }
  };

  // Quick Restock Submit
  const handleRestockSubmit = async (restockInput: RecordRestockInput) => {
    setRestockLoading(true);
    setRestockError(null);
    try {
      await executeRestockTransaction(userId, restockInput);
      setIsRestockModalOpen(false);
      setRestockProduct(null);
      showToast(t.common.success);
    } catch (err) {
      setRestockError(getHumanReadableErrorMessage(err, language));
    } finally {
      setRestockLoading(false);
    }
  };

  // Build Receipt Data from StockMovement
  const handleViewReceipt = (movement: StockMovement) => {
    const cust = movement.customerId ? customers.find((c) => c.id === movement.customerId) || null : null;
    const related = movement.invoiceNumber
      ? movements.filter((other) => other.type === 'sale' && other.invoiceNumber === movement.invoiceNumber)
      : [movement];
    const targetMovements = related.length > 0 ? related : [movement];
    setSelectedReceipt(
      buildSaleReceiptFromMovements(targetMovements, cust, movement.invoiceNumber || movement.id)
    );
  };

  return (
    <div dir={dir} className="space-y-6 sm:space-y-8">
      {/* Toast Alert */}
      {toastMessage && (
        <div className="fixed bottom-6 end-6 z-50 bg-[#0B132B] text-emerald-100 border border-amber-500/40 px-5 py-3 rounded-2xl shadow-2xl flex items-center gap-3 text-xs font-bold animate-in slide-in-from-bottom duration-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Error Alert if connection or permission issues */}
      {(error || merchantPermissionError) && (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-center gap-3 text-xs sm:text-sm font-bold text-rose-700 dark:text-rose-300">
          <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0" />
          <span>{error || merchantPermissionError}</span>
        </div>
      )}

      {/* ============================================================== */}
      {/* 1. EXECUTIVE COMMAND HEADER: Brand, Context & Quick Actions     */}
      {/* ============================================================== */}
      <div className="bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-amber-500/30 rounded-2xl sm:rounded-3xl p-4 sm:p-6 lg:p-7 shadow-sm dark:shadow-xl transition-all relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-amber-500/30 via-amber-400 to-amber-500/30" />

        <div className="flex flex-col space-y-5 sm:space-y-6">
          {/* Top: Spacious Full-Width Title & Description */}
          <div className="w-full min-w-0 space-y-2">
            <div className="flex items-center gap-2 flex-wrap text-xs">
              <span className="font-black tracking-wider text-amber-600 dark:text-amber-400 uppercase">
                {t.common.appName}
              </span>
              <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
              <span className="font-bold text-slate-500 dark:text-slate-300 uppercase tracking-wider">
                {t.common.terminalTagline}
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black text-slate-900 dark:text-white tracking-tight uppercase">
              {t.dashboard.businessOverview}
            </h1>

            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 font-medium leading-relaxed max-w-2xl">
              {t.dashboard.subtitle}
            </p>

            {isHeaderDetailsOpen ? (
              <div className="mt-3 p-4 rounded-2xl bg-slate-50 dark:bg-[#070B14]/90 border border-slate-200 dark:border-navy-800 text-xs sm:text-sm text-slate-600 dark:text-slate-300 space-y-1.5 max-w-3xl">
                <p className="font-bold text-slate-900 dark:text-amber-300">{t.dashboard.executiveConsole}</p>
                <p className="text-slate-500 dark:text-slate-400 leading-relaxed">
                  {t.dashboard.executiveConsoleDesc}
                </p>
                <button
                  type="button"
                  onClick={() => setIsHeaderDetailsOpen(false)}
                  className="mt-1 text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>{t.common.showLess}</span>
                  <ChevronUp className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setIsHeaderDetailsOpen(true)}
                className="mt-1 text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <span>{t.common.viewMore}</span>
                <ChevronDown className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Bottom: Quick Action Hub in a clean mobile-friendly grid layout */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3 w-full pt-1">
            <button
              type="button"
              onClick={() => {
                setCreateInvoiceInitialMode('invoice');
                setIsCreateInvoiceModalOpen(true);
              }}
              disabled={products.length === 0}
              className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-amber-500 via-amber-400 to-amber-600 hover:from-amber-400 hover:to-amber-500 disabled:opacity-50 text-navy-950 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2.5 transition-all cursor-pointer shadow-md shadow-amber-500/20 active:scale-[0.99] text-center min-h-[48px]"
            >
              <ShoppingCart className="w-4 h-4 stroke-[2.5] shrink-0" />
              <span className="leading-tight truncate">{t.dashboard.newSaleInvoice}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setCreateInvoiceInitialMode('debt');
                setIsCreateInvoiceModalOpen(true);
              }}
              className={`w-full py-3.5 px-4 rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2.5 transition-all cursor-pointer shadow-md active:scale-[0.99] text-center min-h-[48px] ${
                isLightGold
                  ? 'bg-[#F8EDCE] hover:bg-[#EFE0B0] border-2 border-[#D4AF37] text-[#5B3516]'
                  : 'bg-navy-900 hover:bg-navy-800 dark:bg-[#070B14] dark:hover:bg-navy-800 border-2 border-amber-500/70 text-amber-400 hover:text-amber-300'
              }`}
            >
              <Banknote className="w-4 h-4 stroke-[2.2] shrink-0" />
              <span className="leading-tight truncate">{t.dashboard.addDebtNoItems}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSaleProduct(null);
                setIsSaleModalOpen(true);
              }}
              disabled={products.length === 0}
              className={`w-full py-3.5 px-4 rounded-xl disabled:opacity-50 font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2.5 transition-all cursor-pointer active:scale-[0.99] text-center min-h-[48px] ${
                isLightGold
                  ? 'bg-[#F8EDCE] hover:bg-[#F5E6B8] border-2 border-[#D4AF37] text-[#5B3516] shadow-sm'
                  : 'bg-slate-100 hover:bg-slate-200 dark:bg-[#070B14] dark:hover:bg-navy-800 border border-slate-200 dark:border-amber-500/25 text-slate-800 dark:text-slate-100'
              }`}
            >
              <PlusCircle className="w-4 h-4 text-amber-500 shrink-0" />
              <span className="leading-tight truncate">{t.dashboard.quickItemSale}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setRestockProduct(products[0] || null);
                setIsRestockModalOpen(true);
              }}
              disabled={products.length === 0}
              className={`w-full py-3.5 px-4 rounded-xl disabled:opacity-50 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2.5 transition-all cursor-pointer active:scale-[0.99] text-center min-h-[48px] ${
                isLightGold
                  ? 'bg-[#D4AF37] hover:bg-[#C49B27] text-[#5B3516] border border-[#D4AF37] shadow-md'
                  : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm'
              }`}
            >
              <PackagePlus className="w-4 h-4 stroke-[2.5] shrink-0" />
              <span className="leading-tight truncate">{t.dashboard.recordPurchase}</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('products')}
              className={`w-full py-3.5 px-4 rounded-xl font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2.5 transition-all cursor-pointer active:scale-[0.99] text-center min-h-[48px] ${
                isLightGold
                  ? 'bg-[#F8EDCE] hover:bg-[#F5E6B8] border-2 border-[#D4AF37] text-[#5B3516] shadow-sm'
                  : 'bg-slate-100 hover:bg-slate-200 dark:bg-[#070B14] dark:hover:bg-navy-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-navy-800'
              }`}
            >
              <Package className="w-4 h-4 text-amber-500 shrink-0" />
              <span className="leading-tight truncate">{t.dashboard.productsCatalog}</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('invoices')}
              className={`w-full py-3.5 px-4 rounded-xl font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2.5 transition-all cursor-pointer active:scale-[0.99] text-center min-h-[48px] ${
                isLightGold
                  ? 'bg-[#F8EDCE] hover:bg-[#F5E6B8] border-2 border-[#D4AF37] text-[#5B3516] shadow-sm'
                  : 'bg-slate-100 hover:bg-slate-200 dark:bg-[#070B14] dark:hover:bg-navy-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-navy-800'
              }`}
            >
              <Printer className="w-4 h-4 text-amber-500 shrink-0" />
              <span className="leading-tight truncate">{t.dashboard.invoicesReceipts}</span>
            </button>
          </div>
        </div>
      </div>

      {/* ============================================================== */}
      {/* 2. BUSINESS FINANCIAL OVERVIEW: 8 LIVE DATABASE KPI CARDS      */}
      {/* ============================================================== */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5 px-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-sm sm:text-base font-black tracking-wide uppercase text-slate-900 dark:text-white">
              {t.dashboard.financialOverview}
            </h2>
            <button
              type="button"
              onClick={() => setIsKpiDetailsOpen(!isKpiDetailsOpen)}
              className="text-[11px] font-bold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-0.5 cursor-pointer whitespace-nowrap"
            >
              <span>{isKpiDetailsOpen ? t.dashboard.hideGuide : t.dashboard.metricGuide}</span>
              {isKpiDetailsOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>

          <div className="flex items-center gap-2 text-[11px] font-mono font-bold text-slate-500 dark:text-amber-300/90 tabular-nums">
            <span>{fmt(t.dashboard.activeProductsCount, { count: totalStockItems })}</span>
            <span aria-hidden="true">·</span>
            <span>{fmt(t.dashboard.unitsInStockCount, { count: totalUnitsInStock.toLocaleString() })}</span>
          </div>
        </div>

        {isKpiDetailsOpen && (
          <div className="mb-4 p-4 rounded-2xl bg-slate-50 dark:bg-[#0B132B] border border-slate-200 dark:border-amber-500/20 text-xs text-slate-600 dark:text-slate-300 space-y-2">
            <p className="font-bold text-slate-900 dark:text-white">{t.dashboard.guideTitle}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <div>{fmt(t.dashboard.guideTotalSales, { count: totalSalesCount })}</div>
              <div>{fmt(t.dashboard.guideExpenses, { count: totalExpensesCount })}</div>
              <div>{fmt(t.dashboard.guideGrossProfit, { pct: grossMarginPercent.toFixed(1) })}</div>
              <div>{fmt(t.dashboard.guideNetProfit, { pct: netMarginPercent.toFixed(1) })}</div>
              <div>{fmt(t.dashboard.guideActiveProducts, { count: totalStockItems })}</div>
              <div>{fmt(t.dashboard.guideOutstandingDebts, { count: debtorsCount })}</div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 sm:gap-5">
          {/* Card 1: Total Sales & Completed Orders */}
          <div
            onClick={() => onNavigateTab('sales-history')}
            className="bg-white dark:bg-[#0B132B] p-4 sm:p-5 lg:p-6 rounded-2xl border border-slate-200 dark:border-amber-500/20 shadow-sm hover:shadow-xl hover:border-amber-400/60 transition-all cursor-pointer flex flex-col justify-between group min-w-0"
          >
            <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-300 truncate">
                {t.dashboard.totalSales}
              </span>
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-500 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                <ShoppingCart className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
            </div>
            <div className="min-w-0">
              <div dir="ltr" className="text-xl sm:text-2xl 2xl:text-3xl font-black font-mono tracking-tight tabular-nums text-slate-900 dark:text-white truncate text-start">
                {loading ? '—' : `₦${totalSalesRevenue.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`}
              </div>
              <div className="pt-3 mt-3 border-t border-slate-100 dark:border-navy-800/80 flex items-center justify-between gap-2 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-medium">
                <span className="truncate font-semibold">
                  {fmt(t.dashboard.completedOrders, { count: totalSalesCount })}
                </span>
                <span className="text-amber-600 dark:text-amber-400 font-bold transition-transform flex items-center gap-0.5 shrink-0 whitespace-nowrap">
                  {t.dashboard.ledgerLink} <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
                </span>
              </div>
            </div>
          </div>

          {/* Card 2: Expenses & Records Found */}
          <div
            onClick={() => onNavigateTab('expenses')}
            className="bg-white dark:bg-[#0B132B] p-4 sm:p-5 lg:p-6 rounded-2xl border border-slate-200 dark:border-amber-500/20 shadow-sm hover:shadow-xl hover:border-rose-400/50 transition-all cursor-pointer flex flex-col justify-between group min-w-0"
          >
            <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-300 truncate">
                {t.dashboard.expenses}
              </span>
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-500 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                <Receipt className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
            </div>
            <div className="min-w-0">
              <div dir="ltr" className="text-xl sm:text-2xl 2xl:text-3xl font-black font-mono tracking-tight tabular-nums text-rose-600 dark:text-rose-400 truncate text-start">
                {loading ? '—' : `₦${totalOperatingExpenses.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`}
              </div>
              <div className="pt-3 mt-3 border-t border-slate-100 dark:border-navy-800/80 flex items-center justify-between gap-2 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-medium">
                <span className="truncate font-semibold">
                  {t.dashboard.recordsFoundLabel} <strong className="font-mono tabular-nums text-slate-900 dark:text-white">{totalExpensesCount}</strong>
                </span>
                <span className="text-rose-600 dark:text-rose-400 font-bold transition-transform flex items-center gap-0.5 shrink-0 whitespace-nowrap">
                  {t.dashboard.expenses} <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
                </span>
              </div>
            </div>
          </div>

          {/* Card 3: Gross Profit & Profit Margin */}
          <div
            onClick={() => onNavigateTab('reports')}
            className="bg-white dark:bg-[#0B132B] p-4 sm:p-5 lg:p-6 rounded-2xl border border-slate-200 dark:border-amber-500/20 shadow-sm hover:shadow-xl hover:border-emerald-400/50 transition-all cursor-pointer flex flex-col justify-between group min-w-0"
          >
            <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-300 truncate">
                {t.dashboard.grossProfit}
              </span>
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-500 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                <TrendingUp className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
            </div>
            <div className="min-w-0">
              <div dir="ltr" className="text-xl sm:text-2xl 2xl:text-3xl font-black font-mono tracking-tight tabular-nums text-emerald-600 dark:text-emerald-400 truncate text-start">
                {loading ? '—' : `₦${grossProfit.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`}
              </div>
              <div className="pt-3 mt-3 border-t border-slate-100 dark:border-navy-800/80 flex items-center justify-between gap-2 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-medium">
                <span className="truncate font-semibold">
                  {fmt(t.dashboard.profitMargin, { pct: grossMarginPercent.toFixed(1) })}
                </span>
                <span className="text-emerald-600 dark:text-emerald-400 font-bold transition-transform flex items-center gap-0.5 shrink-0 whitespace-nowrap">
                  {t.dashboard.reportLink} <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
                </span>
              </div>
            </div>
          </div>

          {/* Card 4: Net Profit (Riba) & Net Margin - Featured Royal Gold Card */}
          <div
            onClick={() => onNavigateTab('reports')}
            className="bg-gradient-to-br from-amber-500 via-amber-400 to-amber-600 text-navy-950 p-4 sm:p-5 lg:p-6 rounded-2xl border border-amber-300 shadow-lg shadow-amber-500/15 hover:shadow-xl hover:scale-[1.01] transition-all cursor-pointer flex flex-col justify-between group min-w-0"
          >
            <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4">
              <span className="text-[11px] font-black uppercase tracking-wider text-navy-950/90 truncate">
                {t.dashboard.netProfit}
              </span>
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-navy-950/15 text-navy-950 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                <Scale className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.5]" />
              </div>
            </div>
            <div className="min-w-0">
              <div dir="ltr" className="text-xl sm:text-2xl 2xl:text-3xl font-black font-mono tracking-tight tabular-nums text-navy-950 truncate text-start">
                {loading ? '—' : `₦${netProfit.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`}
              </div>
              <div className="pt-3 mt-3 border-t border-navy-950/15 flex items-center justify-between gap-2 text-[11px] sm:text-xs font-black text-navy-950/90">
                <span className="truncate flex items-center gap-1">
                  <Percent className="w-3 h-3 shrink-0" />
                  <span>{fmt(t.dashboard.netMargin, { pct: netMarginPercent.toFixed(1) })}</span>
                </span>
                <span className="flex items-center gap-0.5 shrink-0 whitespace-nowrap">
                  {t.dashboard.plLink} <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
                </span>
              </div>
            </div>
          </div>

          {/* Card 5: Active Products & Stock Valuation */}
          <div
            onClick={() => onNavigateTab('products')}
            className="bg-white dark:bg-[#0B132B] p-4 sm:p-5 lg:p-6 rounded-2xl border border-slate-200 dark:border-amber-500/20 shadow-sm hover:shadow-xl hover:border-sky-400/50 transition-all cursor-pointer flex flex-col justify-between group min-w-0"
          >
            <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-300 truncate">
                {t.dashboard.activeProducts}
              </span>
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-sky-500/10 border border-sky-500/25 text-sky-500 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                <Boxes className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
            </div>
            <div className="min-w-0">
              <div className="flex items-baseline gap-2 min-w-0">
                <span dir="ltr" className="text-xl sm:text-2xl 2xl:text-3xl font-black font-mono tracking-tight tabular-nums text-slate-900 dark:text-white truncate">
                  {loading ? '—' : totalStockItems}
                </span>
                <span className="text-xs font-bold text-sky-600 dark:text-sky-400 font-mono tabular-nums truncate">
                  ({totalUnitsInStock.toLocaleString()} {t.common.units})
                </span>
              </div>
              <div className="pt-3 mt-3 border-t border-slate-100 dark:border-navy-800/80 flex items-center justify-between gap-2 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-medium">
                <span className="truncate font-semibold">
                  {t.dashboard.costValuation}: <strong dir="ltr" className="font-mono tabular-nums text-slate-900 dark:text-white">₦{totalStockValuationAtCost.toLocaleString(undefined, { maximumFractionDigits: 0 })}</strong>
                </span>
                <span className="text-sky-600 dark:text-sky-400 font-bold transition-transform flex items-center gap-0.5 shrink-0 whitespace-nowrap">
                  {t.dashboard.catalogLink} <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
                </span>
              </div>
            </div>
          </div>

          {/* Card 6: Restocking & Total Purchases */}
          <div
            onClick={() => onNavigateTab('purchases')}
            className="bg-white dark:bg-[#0B132B] p-4 sm:p-5 lg:p-6 rounded-2xl border border-slate-200 dark:border-amber-500/20 shadow-sm hover:shadow-xl hover:border-teal-400/50 transition-all cursor-pointer flex flex-col justify-between group min-w-0"
          >
            <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-300 truncate">
                {t.dashboard.totalPurchases}
              </span>
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-teal-500/10 border border-teal-500/25 text-teal-500 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                <PackagePlus className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
            </div>
            <div className="min-w-0">
              <div dir="ltr" className="text-xl sm:text-2xl 2xl:text-3xl font-black font-mono tracking-tight tabular-nums text-slate-900 dark:text-white truncate text-start">
                {loading ? '—' : `₦${totalPurchases.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`}
              </div>
              <div className="pt-3 mt-3 border-t border-slate-100 dark:border-navy-800/80 flex items-center justify-between gap-2 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-medium">
                <span className="truncate font-semibold">
                  {fmt(t.dashboard.restocksSummary, { count: restockMovements.length, units: totalUnitsPurchased })}
                </span>
                <span className="text-teal-600 dark:text-teal-400 font-bold transition-transform flex items-center gap-0.5 shrink-0 whitespace-nowrap">
                  {t.dashboard.restockLink} <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
                </span>
              </div>
            </div>
          </div>

          {/* Card 7: Outstanding Debts (Bashi) */}
          <div
            onClick={() => onNavigateTab('debts')}
            className="bg-white dark:bg-[#0B132B] p-4 sm:p-5 lg:p-6 rounded-2xl border border-slate-200 dark:border-amber-500/20 shadow-sm hover:shadow-xl hover:border-amber-400/60 transition-all cursor-pointer flex flex-col justify-between group min-w-0"
          >
            <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-300 truncate">
                {t.dashboard.outstandingDebts}
              </span>
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-500 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                <AlertTriangle className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
            </div>
            <div className="min-w-0">
              <div dir="ltr" className="text-xl sm:text-2xl 2xl:text-3xl font-black font-mono tracking-tight tabular-nums text-amber-600 dark:text-amber-400 truncate text-start">
                {loading ? '—' : `₦${totalOutstandingDebt.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`}
              </div>
              <div className="pt-3 mt-3 border-t border-slate-100 dark:border-navy-800/80 flex items-center justify-between gap-2 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-medium">
                <span className="truncate font-semibold">
                  {fmt(t.dashboard.debtorsCount, { count: debtorsCount })}
                </span>
                <span className="text-amber-600 dark:text-amber-400 font-bold transition-transform flex items-center gap-0.5 shrink-0 whitespace-nowrap">
                  {t.dashboard.bashiLink} <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
                </span>
              </div>
            </div>
          </div>

          {/* Card 8: Customers Directory */}
          <div
            onClick={() => onNavigateTab('customers')}
            className="bg-white dark:bg-[#0B132B] p-4 sm:p-5 lg:p-6 rounded-2xl border border-slate-200 dark:border-amber-500/20 shadow-sm hover:shadow-xl hover:border-indigo-400/50 transition-all cursor-pointer flex flex-col justify-between group min-w-0"
          >
            <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-300 truncate">
                {t.dashboard.customers}
              </span>
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-indigo-500/10 border border-indigo-500/25 text-indigo-500 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                <Users className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
            </div>
            <div className="min-w-0">
              <div dir="ltr" className="text-xl sm:text-2xl 2xl:text-3xl font-black font-mono tracking-tight tabular-nums text-slate-900 dark:text-white truncate text-start">
                {loading ? '—' : totalCustomersCount}
              </div>
              <div className="pt-3 mt-3 border-t border-slate-100 dark:border-navy-800/80 flex items-center justify-between gap-2 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-medium">
                <span className="truncate font-semibold">
                  {fmt(t.dashboard.clearedAccounts, { count: Math.max(0, totalCustomersCount - debtorsCount) })}
                </span>
                <span className="text-indigo-600 dark:text-indigo-400 font-bold transition-transform flex items-center gap-0.5 shrink-0 whitespace-nowrap">
                  {t.dashboard.directoryLink} <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ============================================================== */}
      {/* 3. INVENTORY REPLENISHMENT ALERT: OUT OF STOCK & CRITICALLY LOW */}
      {/* ============================================================== */}
      <div className="rounded-2xl sm:rounded-3xl border shadow-sm dark:shadow-xl overflow-hidden transition-all bg-white dark:bg-[#0B132B] border-slate-200 dark:border-amber-500/30">
        {replenishmentNeededProducts.length > 0 ? (
          <div className="p-4 sm:p-6 lg:p-7 space-y-5 bg-gradient-to-br from-amber-500/5 via-transparent to-transparent dark:from-amber-500/10 dark:via-[#0B132B] dark:to-[#070B14]">
            {/* Alert Header & Threshold Adjuster */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 dark:border-amber-500/20 pb-5">
              <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-amber-500/15 text-amber-500 border border-amber-500/35 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h2 className="text-base sm:text-lg lg:text-xl font-black text-slate-900 dark:text-white tracking-tight">
                      {t.dashboard.replenishmentAlertTitle}
                    </h2>
                    <span className="text-xs font-mono font-black text-rose-600 dark:text-rose-400 uppercase tracking-wider">
                      · {fmt(t.dashboard.itemsFlagged, { count: replenishmentNeededProducts.length })}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-medium mt-0.5">
                    {fmt(t.dashboard.replenishmentAlertDesc, { threshold: userDefinedThreshold })}
                  </p>
                </div>
              </div>

              {/* Minimum Stock Threshold Control */}
              <div className="bg-slate-50 dark:bg-[#070B14] p-2.5 sm:p-3 rounded-2xl border border-slate-200 dark:border-amber-500/30 flex flex-wrap items-center gap-2.5 self-start lg:self-auto shrink-0">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
                  <Sliders className="w-4 h-4 text-amber-500" />
                  <span className="whitespace-nowrap">{t.dashboard.minThreshold}</span>
                </div>

                <div className="flex items-center gap-1.5" dir="ltr">
                  <button
                    type="button"
                    onClick={() => handleUpdateThreshold(userDefinedThreshold - 1)}
                    disabled={userDefinedThreshold <= 0}
                    className="w-8 h-8 rounded-lg bg-white dark:bg-[#0B132B] hover:bg-slate-100 dark:hover:bg-navy-800 disabled:opacity-40 text-slate-900 dark:text-white flex items-center justify-center font-black border border-slate-200 dark:border-navy-700 cursor-pointer"
                  >
                    -
                  </button>
                  <span className="font-mono font-black text-sm px-2 text-amber-600 dark:text-amber-400 tabular-nums">
                    {userDefinedThreshold}u
                  </span>
                  <button
                    type="button"
                    onClick={() => handleUpdateThreshold(userDefinedThreshold + 1)}
                    className="w-8 h-8 rounded-lg bg-white dark:bg-[#0B132B] hover:bg-slate-100 dark:hover:bg-navy-800 text-slate-900 dark:text-white flex items-center justify-center font-black border border-slate-200 dark:border-navy-700 cursor-pointer"
                  >
                    +
                  </button>
                </div>

                <div className="hidden sm:flex items-center gap-1 ps-2 border-s border-slate-200 dark:border-navy-800" dir="ltr">
                  {[3, 5, 10, 20].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => handleUpdateThreshold(val)}
                      className={`px-2 py-1 rounded-lg text-[10px] font-mono font-bold transition-colors cursor-pointer ${
                        userDefinedThreshold === val
                          ? 'bg-amber-500 text-navy-950 font-black'
                          : 'bg-white dark:bg-[#0B132B] text-slate-600 dark:text-slate-300 hover:text-amber-400 border border-slate-200 dark:border-navy-800'
                      }`}
                    >
                      {val}u
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Out of Stock & Critically Low Status Summary Row */}
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs font-bold">
              <div className="flex flex-wrap items-center gap-3">
                <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/25 font-mono tabular-nums">
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                  <span>{fmt(t.dashboard.outOfStockUnits, { count: outOfStockProducts.length })}</span>
                </div>
                <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/25 font-mono tabular-nums">
                  <Package className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span>{fmt(t.dashboard.criticallyLowUnits, { count: criticallyLowProducts.length, threshold: userDefinedThreshold })}</span>
                </div>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-medium hidden md:inline">
                {t.dashboard.restockHint}
              </span>
            </div>

            {/* Replenishment Product Alert Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {replenishmentNeededProducts.slice(0, 6).map((product) => {
                const isOut = product.quantity <= 0;
                const effectiveThresh = getEffectiveThreshold(product);
                const deficit = Math.max(1, effectiveThresh - product.quantity + 5);
                const fillPercent = effectiveThresh > 0 ? Math.min(100, Math.round((product.quantity / effectiveThresh) * 100)) : 0;

                return (
                  <div
                    key={product.id}
                    className="p-4 rounded-2xl bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-amber-500/25 hover:border-amber-400 transition-all flex flex-col justify-between gap-3 group min-w-0"
                  >
                    <div className="space-y-3 min-w-0">
                      {/* Title & Quantity Badge */}
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="min-w-0 flex-1">
                          <h3 className="font-black text-sm text-slate-900 dark:text-white truncate group-hover:text-amber-400 transition-colors">
                            {product.name}
                          </h3>
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                            {product.sku && (
                              <>
                                <span dir="ltr" className="font-mono font-bold text-slate-600 dark:text-slate-300 uppercase">
                                  {product.sku}
                                </span>
                                <span aria-hidden="true">·</span>
                              </>
                            )}
                            <span className="truncate">{product.category}</span>
                          </div>
                        </div>

                        <span
                          dir="ltr"
                          className={`px-2.5 py-1 rounded-xl font-mono font-black tabular-nums text-xs shrink-0 border ${
                            isOut
                              ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/35'
                              : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35'
                          }`}
                        >
                          {product.quantity} {product.unit}
                        </span>
                      </div>

                      {/* Stock Level vs Minimum Threshold Progress Bar */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] font-bold">
                          <span className={isOut ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400'}>
                            {isOut ? t.common.outOfStock : t.common.lowStock}
                          </span>
                          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {fmt(t.dashboard.minThresholdRatio, { qty: product.quantity, threshold: effectiveThresh })}
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-navy-900 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              isOut ? 'bg-rose-500' : 'bg-gradient-to-r from-amber-500 to-amber-400'
                            }`}
                            style={{ width: `${isOut ? 6 : Math.max(10, fillPercent)}%` }}
                          />
                        </div>
                      </div>

                      <p className="text-[11px] font-semibold text-slate-600 dark:text-amber-200/80">
                        {t.dashboard.recommendedRestock} <span dir="ltr" className="font-mono font-black tabular-nums">+{deficit} {product.unit}</span>
                      </p>
                    </div>

                    {/* Working Restock Now Action */}
                    <div className="flex items-center gap-2 pt-2.5 border-t border-slate-200/80 dark:border-navy-800">
                      <button
                        type="button"
                        onClick={() => {
                          setRestockProduct(product);
                          setIsRestockModalOpen(true);
                        }}
                        className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-sm active:scale-95 whitespace-nowrap"
                      >
                        <PlusCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{t.dashboard.restockNow}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onNavigateTab('inventory', 'replenish')}
                        className="py-2 px-3 rounded-xl bg-white dark:bg-[#0B132B] hover:bg-slate-100 dark:hover:bg-navy-800 border border-slate-200 dark:border-navy-700 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center justify-center transition-all cursor-pointer shrink-0"
                        title={t.dashboard.openFullReplenishment}
                      >
                        <Search className="w-3.5 h-3.5 text-amber-500" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Footer Navigation Link */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
              <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                {replenishmentNeededProducts.length > 6
                  ? fmt(t.dashboard.showingTopUrgent, { count: replenishmentNeededProducts.length })
                  : fmt(t.dashboard.belowThresholdCount, { count: replenishmentNeededProducts.length })}
              </span>

              <button
                type="button"
                onClick={() => onNavigateTab('inventory', 'replenish')}
                className="px-4 py-2 text-xs font-black text-navy-950 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 rounded-xl transition-all shrink-0 cursor-pointer shadow-md shadow-amber-500/20 flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <span>{t.dashboard.openFullReplenishment}</span>
                <ChevronRight className="w-4 h-4 rtl:rotate-180" />
              </button>
            </div>
          </div>
        ) : (
          <div className="p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-gradient-to-r from-emerald-500/5 via-transparent to-transparent dark:from-emerald-950/25 dark:via-[#0B132B] dark:to-[#070B14]">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight">
                  {t.dashboard.replenishmentOptimalTitle}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-medium mt-0.5">
                  {fmt(t.dashboard.replenishmentOptimalDesc, { count: products.length, threshold: userDefinedThreshold })}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 bg-slate-50 dark:bg-[#070B14] p-2.5 rounded-xl border border-slate-200 dark:border-navy-800 shrink-0 self-start md:self-auto">
              <span className="text-xs font-bold text-slate-600 dark:text-slate-400 whitespace-nowrap">
                {t.dashboard.minThreshold}
              </span>
              <div className="flex items-center gap-1.5" dir="ltr">
                <button
                  type="button"
                  onClick={() => handleUpdateThreshold(userDefinedThreshold - 1)}
                  disabled={userDefinedThreshold <= 0}
                  className="w-7 h-7 rounded-lg bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-navy-700 text-slate-900 dark:text-white flex items-center justify-center font-black text-xs cursor-pointer"
                >
                  -
                </button>
                <span className="font-mono font-black text-xs px-1.5 text-amber-600 dark:text-amber-400 tabular-nums">
                  {userDefinedThreshold}u
                </span>
                <button
                  type="button"
                  onClick={() => handleUpdateThreshold(userDefinedThreshold + 1)}
                  className="w-7 h-7 rounded-lg bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-navy-700 text-slate-900 dark:text-white flex items-center justify-center font-black text-xs cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ============================================================== */}
      {/* 4. MARKET INTELLIGENCE & STOCK MOVEMENT OVERVIEW               */}
      {/* ============================================================== */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 sm:gap-6">
        <div className="xl:col-span-2 min-w-0">
          <SalesAnalyticsChart movements={movements} expenses={expenses} products={products} />
        </div>

        <div className="bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-amber-500/20 rounded-2xl sm:rounded-3xl p-4 sm:p-6 lg:p-7 shadow-sm flex flex-col justify-between min-w-0">
          <div>
            <div className="flex flex-wrap items-start justify-between gap-2 mb-4 sm:mb-5">
              <div className="min-w-0">
                <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                  <Layers className="w-5 h-5 text-amber-500 shrink-0" />
                  <span>{t.dashboard.stockMovementOverview}</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t.dashboard.stockMovementSubtitle}
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-xl text-xs font-mono font-bold tabular-nums bg-slate-100 dark:bg-[#070B14] text-slate-700 dark:text-amber-300 border border-slate-200 dark:border-amber-500/25 shrink-0 whitespace-nowrap">
                {fmt(t.dashboard.totalCountBadge, { count: movements.length })}
              </span>
            </div>

            <div className="space-y-3 sm:space-y-3.5">
              <div
                onClick={() => onNavigateTab('sales')}
                className="p-3 sm:p-3.5 rounded-2xl bg-slate-50 dark:bg-[#070B14]/80 hover:border-amber-500/40 transition-all cursor-pointer border border-slate-100 dark:border-navy-800 flex items-center justify-between gap-2.5"
              >
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                  <div className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center shrink-0">
                    <ShoppingCart className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white truncate">{t.dashboard.customerSalesChannel}</h4>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 font-medium truncate">{t.dashboard.customerSalesSub}</p>
                  </div>
                </div>
                <div className="text-end shrink-0">
                  <div className="text-xs font-mono font-black text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                    {fmt(t.dashboard.ordersCountLabel, { count: salesMovements.length })}
                  </div>
                  <div dir="ltr" className="text-[10px] font-mono text-amber-600 dark:text-amber-400 font-bold tabular-nums whitespace-nowrap">
                    ₦{totalSalesRevenue.toLocaleString()}
                  </div>
                </div>
              </div>

              <div
                onClick={() => onNavigateTab('purchases')}
                className="p-3 sm:p-3.5 rounded-2xl bg-slate-50 dark:bg-[#070B14]/80 hover:border-emerald-500/40 transition-all cursor-pointer border border-slate-100 dark:border-navy-800 flex items-center justify-between gap-2.5"
              >
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                  <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
                    <PackagePlus className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white truncate">{t.dashboard.supplierPurchasesChannel}</h4>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 font-medium truncate">{t.dashboard.supplierPurchasesSub}</p>
                  </div>
                </div>
                <div className="text-end shrink-0">
                  <div className="text-xs font-mono font-black text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                    {fmt(t.dashboard.batchesCountLabel, { count: restockMovements.length })}
                  </div>
                  <div dir="ltr" className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 font-bold tabular-nums whitespace-nowrap">
                    ₦{totalPurchases.toLocaleString()}
                  </div>
                </div>
              </div>

              <div
                onClick={() => onNavigateTab('movements')}
                className="p-3 sm:p-3.5 rounded-2xl bg-slate-50 dark:bg-[#070B14]/80 hover:border-indigo-500/40 transition-all cursor-pointer border border-slate-100 dark:border-navy-800 flex items-center justify-between gap-2.5"
              >
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                  <div className="w-8 h-8 rounded-xl bg-indigo-500/10 text-indigo-500 flex items-center justify-center shrink-0">
                    <SlidersHorizontal className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white truncate">{t.dashboard.stockAdjustmentsChannel}</h4>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 font-medium truncate">{t.dashboard.stockAdjustmentsSub}</p>
                  </div>
                </div>
                <div className="text-end shrink-0">
                  <div className="text-xs font-mono font-black text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                    {fmt(t.dashboard.recordedCountLabel, { count: adjustmentMovements.length })}
                  </div>
                  <div className="text-[10px] font-mono text-indigo-600 dark:text-indigo-400 font-bold tabular-nums whitespace-nowrap">
                    {t.dashboard.manualAudits}
                  </div>
                </div>
              </div>

              <div
                onClick={() => onNavigateTab('sales')}
                className="p-3 sm:p-3.5 rounded-2xl bg-slate-50 dark:bg-[#070B14]/80 hover:border-sky-500/40 transition-all cursor-pointer border border-slate-100 dark:border-navy-800 flex items-center justify-between gap-2.5"
              >
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                  <div className="w-8 h-8 rounded-xl bg-sky-500/10 text-sky-500 flex items-center justify-center shrink-0">
                    <RotateCcw className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white truncate">{t.dashboard.customerReturnsChannel}</h4>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 font-medium truncate">{t.dashboard.customerReturnsSub}</p>
                  </div>
                </div>
                <div className="text-end shrink-0">
                  <div className="text-xs font-mono font-black text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                    {fmt(t.dashboard.returnsCountLabel, { count: returnMovements.length })}
                  </div>
                  <div dir="ltr" className="text-[10px] font-mono text-sky-600 dark:text-sky-400 font-bold tabular-nums whitespace-nowrap">
                    ₦{returnsRevenue.toLocaleString()}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-4 sm:pt-5 mt-4 sm:mt-5 border-t border-slate-100 dark:border-navy-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400 font-bold">{t.dashboard.retailValuation}:</span>
            <span dir="ltr" className="font-mono font-black text-slate-900 dark:text-amber-400 tabular-nums whitespace-nowrap">
              ₦{totalStockValuationAtRetail.toLocaleString()}
            </span>
          </div>
        </div>
      </div>

      {/* ============================================================== */}
      {/* 5. RECENT SALES TRANSACTIONS & RECENT PURCHASES                */}
      {/* ============================================================== */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 sm:gap-6">
        {/* Recent Sales Transactions */}
        <div className="bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-amber-500/20 rounded-2xl sm:rounded-3xl p-4 sm:p-6 lg:p-7 shadow-sm min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4 sm:mb-5">
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                <ShoppingCart className="w-5 h-5 text-amber-500 shrink-0" />
                <span>{t.dashboard.recentSales}</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t.dashboard.recentSalesSub}
              </p>
            </div>

            <button
              type="button"
              onClick={() => onNavigateTab('sales-history')}
              className="text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <span>{t.dashboard.viewAll}</span>
              <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
            </button>
          </div>

          {salesMovements.length === 0 ? (
            <div className="p-8 text-center text-slate-500 dark:text-slate-400">
              <ShoppingCart className="w-8 h-8 text-slate-400 mx-auto mb-2 opacity-50" />
              <p className="text-xs font-bold text-slate-900 dark:text-white">{t.dashboard.noSalesYet}</p>
              <p className="text-[10px] text-slate-500 mt-1">{t.dashboard.noSalesHint}</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-navy-800/80">
              {salesMovements.slice(0, 5).map((m) => (
                <div
                  key={m.id}
                  className="py-3 sm:py-3.5 flex items-center justify-between gap-2.5 sm:gap-3 hover:bg-slate-50 dark:hover:bg-[#070B14]/60 px-2 rounded-xl transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-black text-xs sm:text-sm text-slate-900 dark:text-white truncate">
                        {m.productName || t.common.appName}
                      </span>
                      <span dir="ltr" className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                        {m.quantityChanged} {m.unit || 'pcs'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-2 truncate">
                      <span>{m.customerName || t.common.walkInCustomer}</span>
                      <span>·</span>
                      <span dir="ltr">{m.createdAt ? m.createdAt.slice(0, 10) : ''}</span>
                    </div>
                  </div>

                  <div className="text-end shrink-0 flex items-center gap-2">
                    <div>
                      <div dir="ltr" className="font-mono font-black text-xs sm:text-sm text-slate-900 dark:text-white tabular-nums">
                        ₦{(m.totalAmount || 0).toLocaleString()}
                      </div>
                      <div className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                        {translatePaymentMethod(t, m.paymentMethod || 'Cash')}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleViewReceipt(m)}
                      className="p-2 rounded-xl bg-slate-100 dark:bg-[#070B14] hover:bg-amber-500 hover:text-navy-950 text-slate-600 dark:text-slate-300 transition-all cursor-pointer border border-slate-200 dark:border-navy-700"
                      title={t.dashboard.viewReceipt}
                    >
                      <Printer className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Purchases & Restocks */}
        <div className="bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-amber-500/20 rounded-2xl sm:rounded-3xl p-4 sm:p-6 lg:p-7 shadow-sm min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4 sm:mb-5">
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                <PackagePlus className="w-5 h-5 text-emerald-500 shrink-0" />
                <span>{t.dashboard.recentRestocksTitle}</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t.dashboard.recentRestocksSub}
              </p>
            </div>

            <button
              type="button"
              onClick={() => onNavigateTab('purchases')}
              className="text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <span>{t.dashboard.viewAll}</span>
              <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
            </button>
          </div>

          {restockMovements.length === 0 ? (
            <div className="p-8 text-center text-slate-500 dark:text-slate-400">
              <PackagePlus className="w-8 h-8 text-slate-400 mx-auto mb-2 opacity-50" />
              <p className="text-xs font-bold text-slate-900 dark:text-white">{t.dashboard.noRestocksYet}</p>
              <p className="text-[10px] text-slate-500 mt-1">{t.dashboard.noRestocksHint}</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-navy-800/80">
              {restockMovements.slice(0, 5).map((m) => {
                const restockTotal =
                  typeof m.totalAmount === 'number' && m.totalAmount > 0
                    ? m.totalAmount
                    : (m.quantityChanged || 0) * (m.purchaseCost || m.unitPrice || 0);

                return (
                  <div
                    key={m.id}
                    className="py-3 sm:py-3.5 flex items-center justify-between gap-2.5 sm:gap-3 hover:bg-slate-50 dark:hover:bg-[#070B14]/60 px-2 rounded-xl transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-black text-xs sm:text-sm text-slate-900 dark:text-white truncate">
                          {m.productName || t.common.appName}
                        </span>
                        <span dir="ltr" className="px-2 py-0.5 rounded-md text-[10px] font-mono font-black bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                          +{m.quantityChanged} {m.unit || 'pcs'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-2 truncate">
                        <span>{m.supplierName || t.dashboard.directSupplier}</span>
                        <span>·</span>
                        <span dir="ltr">{m.createdAt ? m.createdAt.slice(0, 10) : ''}</span>
                      </div>
                    </div>

                    <div className="text-end shrink-0">
                      <div dir="ltr" className="font-mono font-black text-xs sm:text-sm text-slate-900 dark:text-white tabular-nums">
                        ₦{restockTotal.toLocaleString()}
                      </div>
                      <div dir="ltr" className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                        ₦{(m.purchaseCost || m.unitPrice || 0).toLocaleString()} / {m.unit || 'unit'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* ============================================================== */}
      {/* 6. TOP SELLING PRODUCTS & CATEGORY PERFORMANCE                 */}
      {/* ============================================================== */}
      <div className="bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-amber-500/20 rounded-2xl sm:rounded-3xl p-4 sm:p-6 lg:p-7 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4 sm:mb-5">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-amber-500 shrink-0" />
              <span>{t.dashboard.topSellingProducts}</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t.dashboard.topSellingSub}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab('reports')}
            className="text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
          >
            <span>{t.dashboard.fullReport}</span>
            <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
          </button>
        </div>

        {topSellingProducts.length === 0 ? (
          <div className="p-8 text-center text-slate-500 dark:text-slate-400">
            <Sparkles className="w-8 h-8 text-slate-400 mx-auto mb-2 opacity-50" />
            <p className="text-xs font-bold text-slate-900 dark:text-white">{t.dashboard.noTopSellingYet}</p>
            <p className="text-[10px] text-slate-500 mt-1">{t.dashboard.noTopSellingHint}</p>
          </div>
        ) : (
          <div className="space-y-4">
            {topSellingProducts.map((item, index) => {
              const percentage = Math.round((item.totalRevenue / maxTopProductRevenue) * 100);

              return (
                <div key={index} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <div className="flex items-center gap-2 truncate">
                      <span dir="ltr" className="w-5 h-5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 font-mono text-[10px] flex items-center justify-center shrink-0">
                        #{index + 1}
                      </span>
                      <span className="text-slate-900 dark:text-white truncate">{item.name}</span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 font-mono">
                      <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                        {fmt(t.dashboard.soldCount, { count: item.quantitySold })}
                      </span>
                      <span dir="ltr" className="font-black text-amber-600 dark:text-amber-400 tabular-nums">
                        ₦{item.totalRevenue.toLocaleString()}
                      </span>
                    </div>
                  </div>

                  <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-[#070B14] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-amber-500 to-amber-400 transition-all duration-500"
                      style={{ width: `${Math.max(8, percentage)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ============================================================== */}
      {/* MODALS: New Sale, Restock, Receipt                             */}
      {/* ============================================================== */}
      {isCreateInvoiceModalOpen && (
        <CreateInvoiceModal
          isOpen={isCreateInvoiceModalOpen}
          onClose={() => setIsCreateInvoiceModalOpen(false)}
          products={products}
          customers={customers}
          userId={userId}
          initialMode={createInvoiceInitialMode}
          onSaleSuccess={(receipt) => {
            setSelectedReceipt(receipt);
            setIsCreateInvoiceModalOpen(false);
            showToast(t.dashboard.invoiceRecordedToast);
          }}
          onDebtSuccess={(info) => {
            setIsCreateInvoiceModalOpen(false);
            showToast(fmt(t.dashboard.debtRecordedToast, { name: info.customerName, amount: info.amount.toLocaleString() }));
          }}
        />
      )}

      {isSaleModalOpen && (
        <RecordSaleModal
          isOpen={isSaleModalOpen}
          onClose={() => {
            setIsSaleModalOpen(false);
            setSaleProduct(null);
          }}
          userId={userId}
          product={saleProduct}
          products={products}
          customers={customers}
          loading={saleLoading}
          error={saleError}
          onSaleCompleted={handleSaleSubmit}
        />
      )}

      {isRestockModalOpen && (
        <RecordRestockModal
          isOpen={isRestockModalOpen}
          onClose={() => {
            setIsRestockModalOpen(false);
            setRestockProduct(null);
          }}
          product={restockProduct}
          products={products}
          suppliers={[]}
          loading={restockLoading}
          error={restockError}
          onRestockCompleted={handleRestockSubmit}
        />
      )}

      {selectedReceipt && (
        <ReceiptModal
          receipt={selectedReceipt}
          onClose={() => setSelectedReceipt(null)}
        />
      )}
    </div>
  );
};