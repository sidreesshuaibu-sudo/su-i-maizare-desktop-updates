import React, { useState, useEffect, useMemo } from 'react';
import { StockMovement, Expense, DebtPayment, Customer, Product } from '../types';
import { subscribeToStockMovements, subscribeToUserProducts } from '../services/inventoryService';
import { subscribeToSandboxStockMovements, subscribeToSandboxProducts } from '../services/sandboxService';
import { subscribeToUserExpenses } from '../services/expenseService';
import { subscribeToUserDebtPayments } from '../services/debtPaymentService';
import { subscribeToUserCustomers } from '../services/customerService';
import {
  DatePreset,
  DateRange,
  getDateRangeForPreset,
  calculateProfitLoss,
  generateDailyReport,
  formatLocalDate,
} from '../utils/profitLossCalculator';
import { SalesAnalyticsChart } from './SalesAnalyticsChart';
import { getHumanReadableErrorMessage } from '../firebaseErrors';
import { useLanguage } from '../context/LanguageContext';
import { translatePaymentMethod } from '../i18n';
import {
  TrendingUp,
  TrendingDown,
  DollarSign,
  Calendar,
  Filter,
  FileSpreadsheet,
  Printer,
  Info,
  CreditCard,
  Banknote,
  ArrowRightLeft,
  ShoppingBag,
  Package,
  Layers,
  ArrowUpRight,
  ArrowDownRight,
  PieChart,
  BarChart3,
  Scale,
  ShieldCheck,
  RotateCcw
} from 'lucide-react';

interface ProfitLossSectionProps {
  userId: string;
}

export const ProfitLossSection: React.FC<ProfitLossSectionProps> = ({ userId }) => {
  const { t, fmt, language, dir } = useLanguage();
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [debtPayments, setDebtPayments] = useState<DebtPayment[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Production vs Sandbox P&L Mode
  const [isSandboxMode, setIsSandboxMode] = useState<boolean>(false);

  // Date Filtering
  const [datePreset, setDatePreset] = useState<DatePreset>('this_month');
  const [customRange, setCustomRange] = useState<DateRange>(() => {
    const today = formatLocalDate(new Date());
    return { startDate: today, endDate: today };
  });

  // Active calculated range
  const activeRange = useMemo(() => {
    return getDateRangeForPreset(datePreset, customRange);
  }, [datePreset, customRange]);

  // Subscribe to real-time collections (switches between Production and Sandbox)
  useEffect(() => {
    setLoading(true);
    setError(null);

    if (isSandboxMode) {
      // SANDBOX MODE: Read only from isolated test_* collections
      setExpenses([]);
      setDebtPayments([]);
      setCustomers([]);

      const unsubSandboxMovements = subscribeToSandboxStockMovements(
        userId,
        (list) => {
          setMovements(list);
          setLoading(false);
        },
        (err) => {
          setError(getHumanReadableErrorMessage(err, language));
          setLoading(false);
        }
      );

      const unsubSandboxProducts = subscribeToSandboxProducts(
        userId,
        (list) => setProducts(list),
        () => {}
      );

      return () => {
        unsubSandboxMovements();
        unsubSandboxProducts();
      };
    }

    // PRODUCTION MODE: Read from live production collections
    let loadedCount = 0;
    const checkAllLoaded = () => {
      loadedCount++;
      if (loadedCount >= 5) {
        setLoading(false);
      }
    };

    const unsubMovements = subscribeToStockMovements(
      userId,
      (list) => {
        setMovements(list);
        checkAllLoaded();
      },
      (err) => {
        setError(getHumanReadableErrorMessage(err, language));
        setLoading(false);
      },
      0
    );

    const unsubProducts = subscribeToUserProducts(
      userId,
      (list) => {
        setProducts(list);
        checkAllLoaded();
      },
      () => {
        checkAllLoaded();
      }
    );

    const unsubExpenses = subscribeToUserExpenses(
      userId,
      (list) => {
        setExpenses(list);
        checkAllLoaded();
      },
      (err) => {
        setError(getHumanReadableErrorMessage(err, language));
        setLoading(false);
      }
    );

    const unsubDebtPayments = subscribeToUserDebtPayments(
      userId,
      (list) => {
        setDebtPayments(list);
        checkAllLoaded();
      },
      (err) => {
        setError(getHumanReadableErrorMessage(err, language));
        setLoading(false);
      },
      0
    );

    const unsubCustomers = subscribeToUserCustomers(
      userId,
      (list) => {
        setCustomers(list);
        checkAllLoaded();
      },
      (err) => {
        setError(getHumanReadableErrorMessage(err, language));
        setLoading(false);
      }
    );

    return () => {
      unsubMovements();
      unsubProducts();
      unsubExpenses();
      unsubDebtPayments();
      unsubCustomers();
    };
  }, [userId, isSandboxMode]);

  // Perform Profit & Loss Calculations with products map for authentic unit purchase cost COGS
  const metrics = useMemo(() => {
    return calculateProfitLoss(movements, expenses, debtPayments, customers, activeRange, products);
  }, [movements, expenses, debtPayments, customers, activeRange, products]);

  // Daily Itemized Report Rows
  const dailyRows = useMemo(() => {
    return generateDailyReport(movements, expenses, debtPayments, activeRange, products);
  }, [movements, expenses, debtPayments, activeRange, products]);

  // Export P&L Report to CSV
  const exportToCSV = () => {
    const headers = [
      t.common.from,
      t.common.to,
      t.profitLoss.grossSalesRevenue,
      t.profitLoss.salesReturns,
      t.profitLoss.netSalesRevenue,
      t.profitLoss.costOfGoodsSold,
      t.profitLoss.grossProfitCard,
      t.dashboard.profitMargin,
      t.profitLoss.operatingExpenses,
      t.profitLoss.netProfitBanner,
      t.dashboard.netMargin,
      translatePaymentMethod(t, 'Cash'),
      translatePaymentMethod(t, 'Transfer'),
      translatePaymentMethod(t, 'POS'),
      translatePaymentMethod(t, 'Credit'),
      t.profitLoss.directCashFromSales,
      t.profitLoss.debtCollected,
      t.profitLoss.totalCashInflow,
      t.profitLoss.restockCapitalSpent,
      t.profitLoss.currentOutstandingDebt,
    ];

    const values = [
      activeRange.startDate,
      activeRange.endDate,
      metrics.grossSalesRevenue,
      metrics.salesReturns,
      metrics.netSalesRevenue,
      metrics.costOfGoodsSold,
      metrics.grossProfit,
      metrics.grossProfitMargin.toFixed(2),
      metrics.totalOperatingExpenses,
      metrics.netProfit,
      metrics.netProfitMargin.toFixed(2),
      metrics.cashSales,
      metrics.transferSales,
      metrics.posSales,
      metrics.creditSales,
      metrics.directCashReceivedFromSales,
      metrics.debtCollectedInPeriod,
      metrics.totalCashInflowCollected,
      metrics.totalStockPurchasesPaid,
      metrics.totalOutstandingDebtCurrent,
    ];

    const dailyHeaders = [
      t.common.date,
      t.profitLoss.salesCard,
      t.profitLoss.cogsCard,
      t.profitLoss.grossProfitCard,
      t.profitLoss.opExCard,
      t.profitLoss.netProfitBanner,
      t.profitLoss.directCashFromSales,
      translatePaymentMethod(t, 'Credit'),
      t.profitLoss.debtCollected,
    ];
    const dailyCSVRows = dailyRows.map((r) => [
      r.date,
      r.salesRevenue,
      r.cogs,
      r.grossProfit,
      r.expenses,
      r.netProfit,
      r.cashReceived,
      r.creditSales,
      r.debtCollected,
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,\uFEFF' +
      `${t.common.appName} - ${t.profitLoss.statementTitle}\n` +
      [headers.join(','), values.join(',')].join('\n') +
      `\n\n${t.profitLoss.dailyBreakdownTitle}\n` +
      [dailyHeaders.join(','), ...dailyCSVRows.map((e) => e.join(','))].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute(
      'download',
      `SU_MAIZARE_ProfitLoss_${activeRange.startDate}_to_${activeRange.endDate}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePrint = () => {
    window.print();
  };

  // Safe percentage helper
  const getPercent = (part: number, whole: number) => {
    if (!whole || whole <= 0) return 0;
    return Math.min(100, Math.round((part / whole) * 100));
  };

  return (
    <div dir={dir} className="space-y-6 animate-in fade-in duration-300 pb-16 print:p-0 print:space-y-4">
      {/* Mode Switcher Tabs: Live Store P&L vs Sandbox Simulation P&L */}
      <div className="flex items-center gap-2 sm:gap-3 p-1.5 bg-slate-200 dark:bg-navy-950 rounded-2xl border border-slate-300 dark:border-navy-800 w-full sm:w-fit max-w-full overflow-x-auto no-scrollbar print:hidden">
        <button
          type="button"
          onClick={() => setIsSandboxMode(false)}
          className={`flex-1 sm:flex-initial px-4 sm:px-5 py-2 text-xs font-black rounded-xl transition-all cursor-pointer whitespace-nowrap ${
            !isSandboxMode
              ? 'bg-navy-900 text-white shadow-md border border-navy-700'
              : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <span>{t.profitLoss.realStoreTab}</span>
        </button>

        <button
          type="button"
          onClick={() => setIsSandboxMode(true)}
          className={`flex-1 sm:flex-initial px-4 sm:px-5 py-2 text-xs font-black rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
            isSandboxMode
              ? 'bg-amber-400 text-navy-950 shadow-md font-extrabold border border-amber-500'
              : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <span>{t.profitLoss.sandboxTab}</span>
        </button>
      </div>

      {/* Sandbox Warning Banner */}
      {isSandboxMode && (
        <div className="p-4 bg-amber-500/15 border-2 border-amber-500/40 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-amber-200 shadow-lg">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 bg-amber-500/20 rounded-xl text-amber-400 border border-amber-500/30 shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-black text-amber-300">{t.profitLoss.sandboxBannerTitle}</div>
              <div className="text-xs text-amber-200/90 font-medium">
                {t.profitLoss.sandboxBannerDesc}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsSandboxMode(false)}
            className="px-3.5 py-1.5 bg-navy-950 hover:bg-navy-900 text-amber-300 border border-amber-500/40 text-xs font-bold rounded-xl cursor-pointer transition-colors shrink-0 self-start sm:self-auto whitespace-nowrap"
          >
            {t.profitLoss.switchToLive}
          </button>
        </div>
      )}

      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-[#0B132B] p-4 sm:p-6 rounded-2xl border border-slate-200 dark:border-amber-500/20 shadow-xs print:border-none print:shadow-none print:p-2 transition-colors">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-amber-600 text-navy-950 flex items-center justify-center shadow-sm shrink-0">
              <Scale className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white tracking-tight flex flex-wrap items-center gap-2">
                <span>{isSandboxMode ? t.profitLoss.sandboxStatementTitle : t.profitLoss.statementTitle}</span>
                <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full whitespace-nowrap ${
                  isSandboxMode ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800' : 'bg-indigo-50 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800'
                }`}>
                  {isSandboxMode ? t.profitLoss.sandboxBadge : t.profitLoss.statementBadge}
                </span>
              </h1>
              <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-300 font-medium mt-0.5">
                {t.profitLoss.statementSubtitle}
              </p>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2 self-start md:self-auto print:hidden shrink-0">
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-colors cursor-pointer border border-slate-300 dark:border-slate-700 shadow-2xs whitespace-nowrap"
            title={t.profitLoss.printReport}
          >
            <Printer className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />
            <span>{t.profitLoss.printReport}</span>
          </button>
          <button
            type="button"
            onClick={exportToCSV}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/80 rounded-xl transition-colors cursor-pointer border border-emerald-200 dark:border-emerald-800 shadow-2xs whitespace-nowrap"
            title={t.common.exportCsv}
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{t.common.exportCsv}</span>
          </button>
        </div>
      </div>

      {/* Date Range Selector & Presets */}
      <div className="bg-white dark:bg-[#0B132B] p-4 md:p-5 rounded-2xl border border-slate-200 dark:border-amber-500/20 shadow-xs print:hidden transition-colors">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Preset Buttons */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider me-1 flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-slate-400" /> {t.profitLoss.periodLabel}
            </span>
            {[
              { id: 'today', label: t.common.today },
              { id: 'yesterday', label: t.common.yesterday },
              { id: 'this_week', label: t.common.thisWeek },
              { id: 'this_month', label: t.common.thisMonth },
              { id: 'last_month', label: t.common.lastMonth },
              { id: 'this_year', label: t.common.thisYear },
              { id: 'last_year', label: t.common.lastYear },
              { id: 'all_time', label: t.common.allTime },
              { id: 'custom', label: t.common.customRange },
            ].map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setDatePreset(preset.id as DatePreset)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  datePreset === preset.id
                    ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-bold shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700/70 border border-slate-200/60 dark:border-slate-700'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          {/* Custom Date Pickers */}
          {datePreset === 'custom' && (
            <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-900/80 p-2 rounded-xl border border-slate-200 dark:border-slate-700">
              <div className="flex items-center gap-1.5">
                <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{t.common.from}:</label>
                <input
                  dir="ltr"
                  type="date"
                  value={customRange.startDate}
                  onChange={(e) =>
                    setCustomRange((prev) => ({ ...prev, startDate: e.target.value }))
                  }
                  className="bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg px-2 py-1 text-xs text-slate-800 dark:text-white font-mono focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{t.common.to}:</label>
                <input
                  dir="ltr"
                  type="date"
                  value={customRange.endDate}
                  onChange={(e) =>
                    setCustomRange((prev) => ({ ...prev, endDate: e.target.value }))
                  }
                  className="bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg px-2 py-1 text-xs text-slate-800 dark:text-white font-mono focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>
            </div>
          )}

          {/* Active Period Display */}
          <div className="text-xs text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1.5">
            <span className="inline-block w-2 h-2 rounded-full bg-emerald-500" />
            <span>{t.profitLoss.auditedRange}</span>
            <strong dir="ltr" className="text-slate-950 dark:text-slate-100 font-mono font-black">
              {activeRange.startDate}
            </strong>
            <span>—</span>
            <strong dir="ltr" className="text-slate-950 dark:text-slate-100 font-mono font-black">
              {activeRange.endDate}
            </strong>
          </div>
        </div>
      </div>

      {/* Accounting Safeguards Callout Banner */}
      <div className="bg-linear-to-r from-[#0B132B] to-[#070B14] text-white p-4 rounded-2xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs border border-amber-500/25">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <h4 className="font-bold text-white tracking-wide">
              {t.profitLoss.integrityTitle}
            </h4>
            <p className="text-slate-300 text-[11px] mt-0.5 leading-relaxed">
              {t.profitLoss.integrityDesc}
            </p>
          </div>
        </div>
        <div className="shrink-0 flex items-center gap-2">
          <span className="px-2.5 py-1 rounded-lg bg-[#070B14] border border-amber-500/30 font-mono text-[11px] text-amber-300 tabular-nums">
            {fmt(t.profitLoss.salesCountShort, { count: metrics.salesCount })} | {fmt(t.profitLoss.expensesCountShort, { count: metrics.expensesCount })} | {fmt(t.profitLoss.debtRecoveriesShort, { count: metrics.debtPaymentsCount })}
          </span>
        </div>
      </div>

      {/* Loading & Error States */}
      {loading && (
        <div className="p-12 text-center bg-white dark:bg-[#0F172A] rounded-2xl border border-slate-200 dark:border-slate-800">
          <div className="w-8 h-8 border-3 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">{t.profitLoss.auditingLedger}</p>
        </div>
      )}

      {error && (
        <div className="p-4 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-2xl text-red-700 dark:text-red-300 text-xs flex items-center gap-2">
          <Info className="w-4 h-4 shrink-0 text-red-500" />
          <span>{error}</span>
        </div>
      )}

      {!loading && (
        <>
          {/* Primary Financial Metric Cards (Accrual P&L Flow) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-6">
            {/* 1. Total Sales Revenue */}
            <div className="bg-white dark:bg-navy-900 p-5 sm:p-7 rounded-2xl sm:rounded-[2rem] border border-slate-200 dark:border-navy-800 shadow-sm flex flex-col justify-between relative overflow-hidden group min-w-0">
              <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4">
                <span className="text-[11px] font-black tracking-widest text-slate-500 dark:text-slate-400 uppercase truncate">
                  {t.profitLoss.salesCard}
                </span>
                <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-blue-500/10 border border-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <ShoppingBag className="w-5 h-5 sm:w-6 sm:h-6" />
                </div>
              </div>
              <div className="min-w-0">
                <div dir="ltr" className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white font-mono tabular-nums leading-none truncate">
                  ₦{metrics.netSalesRevenue.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                </div>
                <span className="text-[11px] text-blue-700 dark:text-blue-400 font-black mt-2.5 sm:mt-3 block uppercase tracking-widest">
                  {fmt(t.profitLoss.ordersLabel, { count: metrics.salesCount })}
                </span>
              </div>
            </div>

            {/* 2. Cost of Goods Sold (COGS) */}
            <div className="bg-white dark:bg-navy-900 p-5 sm:p-7 rounded-2xl sm:rounded-[2rem] border border-slate-200 dark:border-navy-800 shadow-sm flex flex-col justify-between relative overflow-hidden group min-w-0">
              <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4">
                <span className="text-[11px] font-black tracking-widest text-slate-500 dark:text-slate-400 uppercase truncate">
                  {t.profitLoss.cogsCard}
                </span>
                <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-gold-400 flex items-center justify-center shrink-0">
                  <Package className="w-5 h-5 sm:w-6 sm:h-6" />
                </div>
              </div>
              <div className="min-w-0">
                <div dir="ltr" className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white font-mono tabular-nums leading-none truncate">
                  ₦{metrics.costOfGoodsSold.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                </div>
                <span className="text-[11px] text-amber-700 dark:text-gold-400 font-black mt-2.5 sm:mt-3 block uppercase tracking-widest">
                  {fmt(t.profitLoss.ofRevenue, { pct: metrics.netSalesRevenue > 0 ? ((metrics.costOfGoodsSold / metrics.netSalesRevenue) * 100).toFixed(1) : 0 })}
                </span>
              </div>
            </div>

            {/* 3. Gross Profit */}
            <div className="bg-white dark:bg-navy-900 p-5 sm:p-7 rounded-2xl sm:rounded-[2rem] border border-slate-200 dark:border-navy-800 shadow-sm flex flex-col justify-between relative overflow-hidden group min-w-0">
              <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4">
                <span className="text-[11px] font-black tracking-widest text-slate-500 dark:text-slate-400 uppercase truncate">
                  {t.profitLoss.grossProfitCard}
                </span>
                <div className={`w-10 h-10 sm:w-12 sm:h-12 rounded-2xl flex items-center justify-center shrink-0 shadow-sm ${
                    metrics.grossProfit >= 0 ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400' : 'bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400'
                  }`}>
                  <TrendingUp className="w-5 h-5 sm:w-6 sm:h-6" />
                </div>
              </div>
              <div className="min-w-0">
                <div dir="ltr" className={`text-2xl sm:text-3xl font-black font-mono tabular-nums leading-none truncate ${
                    metrics.grossProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                  }`}>
                  ₦{metrics.grossProfit.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-black mt-2.5 sm:mt-3 block uppercase tracking-widest">
                  {fmt(t.profitLoss.marginLabel, { pct: metrics.grossProfitMargin.toFixed(1) })}
                </span>
              </div>
            </div>

            {/* 4. Operating Expenses */}
            <div className="bg-white dark:bg-navy-900 p-5 sm:p-7 rounded-2xl sm:rounded-[2rem] border border-slate-200 dark:border-navy-800 shadow-sm flex flex-col justify-between relative overflow-hidden group min-w-0">
              <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4">
                <span className="text-[11px] font-black tracking-widest text-slate-500 dark:text-slate-400 uppercase truncate">
                  {t.profitLoss.opExCard}
                </span>
                <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0 shadow-sm">
                  <TrendingDown className="w-5 h-5 sm:w-6 sm:h-6" />
                </div>
              </div>
              <div className="min-w-0">
                <div dir="ltr" className="text-2xl sm:text-3xl font-black text-rose-600 dark:text-rose-400 font-mono tabular-nums leading-none truncate">
                  ₦{metrics.totalOperatingExpenses.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                </div>
                <span className="text-[11px] text-rose-700 dark:text-rose-400 font-black mt-2.5 sm:mt-3 block uppercase tracking-widest">
                  {metrics.expensesCount} {t.common.recordsFound}
                </span>
              </div>
            </div>
          </div>

          {/* NET PROFIT / LOSS MASTER BANNER */}
          <div className={`p-5 sm:p-8 lg:p-14 rounded-2xl sm:rounded-[3rem] border-4 transition-all relative overflow-hidden ${
            metrics.isProfitable
              ? 'bg-[#0B132B] text-white border-gold-500/50 shadow-2xl'
              : 'bg-rose-950 text-white border-rose-600/50 shadow-2xl'
          }`}>
            <div className="absolute top-0 end-0 w-96 h-96 bg-gold-500/10 rounded-full blur-[100px] -me-32 -mt-32" />
            <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6 sm:gap-10">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-4 mb-4 sm:mb-8">
                  <span className={`px-4 sm:px-6 py-2 sm:py-2.5 rounded-xl sm:rounded-2xl text-xs lg:text-sm font-black uppercase tracking-[0.2em] sm:tracking-[0.3em] ${
                    metrics.isProfitable ? 'bg-gold-500 text-navy-900' : 'bg-rose-500 text-white'
                  }`}>
                    {metrics.isProfitable ? t.profitLoss.netProfitBanner : t.profitLoss.netLossBanner}
                  </span>
                </div>
                <div dir="ltr" className="text-4xl sm:text-6xl lg:text-7xl xl:text-8xl font-black font-mono tracking-tighter text-white tabular-nums leading-none truncate">
                  ₦{metrics.netProfit.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                </div>
                <p className="text-xs sm:text-base lg:text-xl text-white/70 mt-4 sm:mt-8 font-bold max-w-2xl leading-relaxed uppercase tracking-wider sm:tracking-widest">
                  {t.profitLoss.costOfGoodsSold}: <span dir="ltr">₦{metrics.costOfGoodsSold.toLocaleString()}</span> · {t.profitLoss.operatingExpenses}: <span dir="ltr">₦{metrics.totalOperatingExpenses.toLocaleString()}</span>
                </p>
              </div>

              <div className="bg-white/5 backdrop-blur-2xl p-5 sm:p-8 lg:p-12 rounded-2xl sm:rounded-[2.5rem] border border-white/10 shadow-2xl shrink-0 text-center lg:text-end">
                <div className="text-xs lg:text-sm text-white/50 font-black uppercase tracking-[0.2em] sm:tracking-[0.3em] mb-2 sm:mb-4">{t.profitLoss.netProfitBanner}</div>
                <div dir="ltr" className="text-4xl sm:text-5xl lg:text-7xl font-black font-mono text-gold-500 tabular-nums leading-none">
                  {metrics.netProfitMargin.toFixed(1)}%
                </div>
                <div className="text-[11px] lg:text-sm text-white/40 font-black uppercase tracking-widest mt-3 sm:mt-6">
                  {t.profitLoss.statementBadge}
                </div>
              </div>
            </div>
          </div>

          {/* NET PROFIT VS ACTUAL CASH REALIZED COMPARISON */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Left: Actual Cash Flow & Realization */}
            <div className="bg-white dark:bg-[#0F172A] rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-2xs space-y-4 transition-colors">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
                    <Banknote className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    {t.profitLoss.cashFlowTitle}
                  </h3>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-600 dark:text-slate-400">{t.profitLoss.directCashFromSales}:</span>
                  <span dir="ltr" className="font-mono font-bold text-slate-900 dark:text-white">
                    ₦{metrics.directCashReceivedFromSales.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-600 dark:text-slate-400">{t.profitLoss.debtCollected}:</span>
                  <span dir="ltr" className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                    +₦{metrics.debtCollectedInPeriod.toLocaleString()}
                  </span>
                </div>
                <div className="border-t border-slate-200 dark:border-slate-800 pt-2 flex justify-between items-center text-xs font-bold">
                  <span className="text-slate-900 dark:text-white">{t.profitLoss.totalCashInflow}:</span>
                  <span dir="ltr" className="font-mono text-emerald-700 dark:text-emerald-400 text-sm">
                    ₦{metrics.totalCashInflowCollected.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-600 dark:text-slate-400">{t.profitLoss.operatingExpenses}:</span>
                  <span dir="ltr" className="font-mono font-semibold text-rose-600 dark:text-rose-400">
                    -₦{metrics.totalOperatingExpensesPaid.toLocaleString()}
                  </span>
                </div>
                <div className="border-t border-slate-200 dark:border-slate-800 pt-2 flex justify-between items-center text-xs font-bold">
                  <span className="text-slate-900 dark:text-white">{t.profitLoss.restockCapitalSpent}:</span>
                  <span dir="ltr" className="font-mono text-sm text-amber-600 dark:text-amber-400">
                    ₦{metrics.totalStockPurchasesPaid.toLocaleString()}
                  </span>
                </div>
              </div>
            </div>

            {/* Right: Sales Payment Mix & Debt Analysis */}
            <div className="bg-white dark:bg-[#0F172A] rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-2xs space-y-4 transition-colors">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
                    <ArrowRightLeft className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    {t.profitLoss.paymentChannelBreakdown}
                  </h3>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {/* Cash Sales */}
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                      <Banknote className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> {translatePaymentMethod(t, 'Cash')}
                    </span>
                    <span dir="ltr" className="font-mono text-[11px]">{getPercent(metrics.cashSales, metrics.grossSalesRevenue)}%</span>
                  </div>
                  <div dir="ltr" className="text-base font-bold font-mono text-slate-900 dark:text-white">
                    ₦{metrics.cashSales.toLocaleString()}
                  </div>
                </div>

                {/* Bank Transfer */}
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                      <ArrowRightLeft className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" /> {translatePaymentMethod(t, 'Transfer')}
                    </span>
                    <span dir="ltr" className="font-mono text-[11px]">{getPercent(metrics.transferSales, metrics.grossSalesRevenue)}%</span>
                  </div>
                  <div dir="ltr" className="text-base font-bold font-mono text-slate-900 dark:text-white">
                    ₦{metrics.transferSales.toLocaleString()}
                  </div>
                </div>

                {/* POS Sales */}
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                      <CreditCard className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" /> {translatePaymentMethod(t, 'POS')}
                    </span>
                    <span dir="ltr" className="font-mono text-[11px]">{getPercent(metrics.posSales, metrics.grossSalesRevenue)}%</span>
                  </div>
                  <div dir="ltr" className="text-base font-bold font-mono text-slate-900 dark:text-white">
                    ₦{metrics.posSales.toLocaleString()}
                  </div>
                </div>

                {/* Credit Sales */}
                <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60">
                  <div className="flex items-center justify-between text-xs text-amber-800 dark:text-amber-300 mb-1">
                    <span className="font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-1">
                      <Layers className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" /> {translatePaymentMethod(t, 'Credit')}
                    </span>
                    <span dir="ltr" className="font-mono text-[11px]">{getPercent(metrics.creditSales, metrics.grossSalesRevenue)}%</span>
                  </div>
                  <div dir="ltr" className="text-base font-bold font-mono text-amber-900 dark:text-amber-300">
                    ₦{metrics.creditSales.toLocaleString()}
                  </div>
                </div>
              </div>

              {/* Customer Debt Summary */}
              <div className="p-3.5 rounded-xl bg-slate-900 text-white flex items-center justify-between text-xs">
                <div>
                  <div className="text-slate-400 text-[11px] font-semibold">{t.profitLoss.currentOutstandingDebt}</div>
                  <div dir="ltr" className="font-mono font-black text-lg text-amber-400 mt-0.5">
                    ₦{metrics.totalOutstandingDebtCurrent.toLocaleString()}
                  </div>
                </div>
                <div dir="ltr" className="text-end text-[11px]">
                  <div className="text-emerald-400 font-semibold">
                    +₦{metrics.debtCollectedInPeriod.toLocaleString()}
                  </div>
                  <div className="text-amber-300">
                    +₦{metrics.newDebtIncurredInPeriod.toLocaleString()}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* VISUAL SALES ANALYTICS CHART */}
          <SalesAnalyticsChart movements={movements} expenses={expenses} products={products} />

          {/* VISUAL WATERFALL & EXPENSE BREAKDOWN CHARTS */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Visual Waterfall Flow */}
            <div className="bg-white dark:bg-[#0F172A] rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-2xs space-y-4 transition-colors">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    {t.profitLoss.statementTitle}
                  </h3>
                </div>
              </div>

              <div className="space-y-3 pt-2">
                {/* 1. Net Sales */}
                <div>
                  <div className="flex justify-between text-xs font-semibold mb-1">
                    <span className="text-slate-700 dark:text-slate-300">1. {t.profitLoss.netSalesRevenue}</span>
                    <span dir="ltr" className="font-mono text-slate-900 dark:text-white">₦{metrics.netSalesRevenue.toLocaleString()} (100%)</span>
                  </div>
                  <div className="w-full h-3 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div className="h-full bg-blue-600 rounded-full" style={{ width: '100%' }} />
                  </div>
                </div>

                {/* 2. COGS */}
                <div>
                  <div className="flex justify-between text-xs font-semibold mb-1">
                    <span className="text-amber-700 dark:text-amber-400">2. {t.profitLoss.costOfGoodsSold}</span>
                    <span dir="ltr" className="font-mono text-amber-700 dark:text-amber-400">
                      -₦{metrics.costOfGoodsSold.toLocaleString()} ({getPercent(metrics.costOfGoodsSold, metrics.netSalesRevenue)}%)
                    </span>
                  </div>
                  <div className="w-full h-3 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-amber-500 rounded-full"
                      style={{ width: `${getPercent(metrics.costOfGoodsSold, metrics.netSalesRevenue)}%` }}
                    />
                  </div>
                </div>

                {/* 3. Gross Profit */}
                <div>
                  <div className="flex justify-between text-xs font-semibold mb-1">
                    <span className="text-emerald-700 dark:text-emerald-400">3. {t.profitLoss.grossProfitCard}</span>
                    <span dir="ltr" className="font-mono text-emerald-700 dark:text-emerald-400">
                      ₦{metrics.grossProfit.toLocaleString()} ({metrics.grossProfitMargin.toFixed(1)}%)
                    </span>
                  </div>
                  <div className="w-full h-3 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 rounded-full"
                      style={{ width: `${Math.max(0, Math.min(100, metrics.grossProfitMargin))}%` }}
                    />
                  </div>
                </div>

                {/* 4. Expenses */}
                <div>
                  <div className="flex justify-between text-xs font-semibold mb-1">
                    <span className="text-rose-700 dark:text-rose-400">4. {t.profitLoss.operatingExpenses}</span>
                    <span dir="ltr" className="font-mono text-rose-700 dark:text-rose-400">
                      -₦{metrics.totalOperatingExpenses.toLocaleString()} ({getPercent(metrics.totalOperatingExpenses, metrics.netSalesRevenue)}%)
                    </span>
                  </div>
                  <div className="w-full h-3 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-rose-500 rounded-full"
                      style={{ width: `${Math.min(100, getPercent(metrics.totalOperatingExpenses, metrics.netSalesRevenue))}%` }}
                    />
                  </div>
                </div>

                {/* 5. Net Profit */}
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex justify-between text-xs font-bold mb-1">
                    <span className={metrics.isProfitable ? 'text-emerald-800 dark:text-emerald-300' : 'text-red-700 dark:text-red-300'}>
                      5. {metrics.isProfitable ? t.profitLoss.netProfitBanner : t.profitLoss.netLossBanner}
                    </span>
                    <span dir="ltr" className={`font-mono text-sm ${metrics.isProfitable ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                      ₦{metrics.netProfit.toLocaleString()} ({metrics.netProfitMargin.toFixed(1)}%)
                    </span>
                  </div>
                  <div className="w-full h-4 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${metrics.isProfitable ? 'bg-emerald-600' : 'bg-red-600'}`}
                      style={{ width: `${Math.max(5, Math.min(100, Math.abs(metrics.netProfitMargin)))}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Operating Expenses Category Breakdown */}
            <div className="bg-white dark:bg-[#0F172A] rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-2xs space-y-4 transition-colors">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
                    <PieChart className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                    {t.expenses.title}
                  </h3>
                </div>
                <span dir="ltr" className="text-xs font-mono font-bold text-slate-800 dark:text-slate-200">
                  ₦{metrics.totalOperatingExpenses.toLocaleString()}
                </span>
              </div>

              {Object.keys(metrics.expensesByCategory).length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400 dark:text-slate-500 bg-slate-50 dark:bg-slate-900/60 rounded-xl">
                  {t.common.noRecords}
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[260px] overflow-y-auto pe-1">
                  {Object.entries(metrics.expensesByCategory)
                    .sort(([, a], [, b]) => b - a)
                    .map(([category, amt]) => {
                      const pct = getPercent(amt, metrics.totalOperatingExpenses);
                      return (
                        <div key={category} className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="font-semibold text-slate-700 dark:text-slate-300">{category}</span>
                            <span dir="ltr" className="font-mono text-slate-900 dark:text-white font-bold">
                              ₦{amt.toLocaleString()} <span className="text-slate-400 dark:text-slate-500 font-normal">({pct}%)</span>
                            </span>
                          </div>
                          <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-rose-500/80 rounded-full"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          </div>

          {/* DAILY & PERIOD ITEMIZED PERFORMANCE REPORT */}
          <div className="bg-white dark:bg-[#0F172A] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden transition-colors">
            <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white text-base flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  {t.profitLoss.dailyBreakdownTitle}
                </h3>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                <strong className="text-slate-800 dark:text-slate-200 font-semibold">{dailyRows.length}</strong> {t.common.recordsFound}
              </div>
            </div>

            {dailyRows.length === 0 ? (
              <div className="p-12 text-center text-xs text-slate-400 dark:text-slate-500">
                {t.common.noRecords}
              </div>
            ) : (
              <div className="overflow-x-auto min-h-[300px]">
                <table className="w-full text-start border-collapse min-w-[1000px]">
                  <thead>
                    <tr className="bg-slate-50/80 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800 text-slate-800 dark:text-amber-300 text-xs lg:text-sm font-black uppercase tracking-wider">
                      <th className="py-3 px-3 text-start">{t.common.date}</th>
                      <th className="py-3 px-3 text-end">{t.profitLoss.salesCard}</th>
                      <th className="py-3 px-3 text-end">{t.profitLoss.cogsCard}</th>
                      <th className="py-3 px-3 text-end">{t.profitLoss.grossProfitCard}</th>
                      <th className="py-3 px-3 text-end">{t.dashboard.expenses}</th>
                      <th className="py-3 px-3 text-end">{t.dashboard.netProfit}</th>
                      <th className="py-3 px-3 text-end">{t.profitLoss.directCashFromSales}</th>
                      <th className="py-3 px-3 text-end">{translatePaymentMethod(t, 'Credit')}</th>
                      <th className="py-3 px-3 text-end">{t.profitLoss.debtCollected}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {dailyRows.map((row) => (
                      <tr key={row.date} className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors">
                        <td dir="ltr" className="py-3 px-3 font-mono font-bold text-slate-900 dark:text-white text-xs lg:text-sm">
                          {row.date}
                        </td>
                        <td dir="ltr" className="py-3 px-3 text-end font-mono font-bold text-blue-700 dark:text-blue-400 text-xs lg:text-sm tabular-nums">
                          ₦{row.salesRevenue.toLocaleString()}
                        </td>
                        <td dir="ltr" className="py-3 px-3 text-end font-mono text-slate-700 dark:text-slate-200 font-semibold text-xs lg:text-sm tabular-nums">
                          ₦{row.cogs.toLocaleString()}
                        </td>
                        <td dir="ltr" className="py-3 px-3 text-end font-mono font-bold text-slate-900 dark:text-white text-xs lg:text-sm tabular-nums">
                          ₦{row.grossProfit.toLocaleString()}
                        </td>
                        <td dir="ltr" className="py-3 px-3 text-end font-mono font-bold text-rose-600 dark:text-rose-400 text-xs lg:text-sm tabular-nums">
                          ₦{row.expenses.toLocaleString()}
                        </td>
                        <td dir="ltr" className={`py-3 px-3 text-end font-mono font-black text-xs lg:text-sm tabular-nums ${
                          row.netProfit >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                        }`}>
                          ₦{row.netProfit.toLocaleString()}
                        </td>
                        <td dir="ltr" className="py-3 px-3 text-end font-mono font-bold text-emerald-700 dark:text-emerald-400 text-xs lg:text-sm tabular-nums">
                          ₦{row.cashReceived.toLocaleString()}
                        </td>
                        <td dir="ltr" className="py-3 px-3 text-end font-mono font-bold text-amber-700 dark:text-amber-400 text-xs lg:text-sm tabular-nums">
                          {row.creditSales > 0 ? `₦${row.creditSales.toLocaleString()}` : '—'}
                        </td>
                        <td dir="ltr" className="py-3 px-3 text-end font-mono font-bold text-indigo-700 dark:text-indigo-400 text-xs lg:text-sm tabular-nums">
                          {row.debtCollected > 0 ? `₦${row.debtCollected.toLocaleString()}` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-100/90 dark:bg-slate-900 border-t-2 border-slate-300 dark:border-slate-700 font-bold text-slate-900 dark:text-white text-xs lg:text-sm">
                      <td className="py-3 px-3 font-black">{t.common.total}</td>
                      <td dir="ltr" className="py-3 px-3 text-end font-mono font-black text-blue-800 dark:text-blue-300 tabular-nums">
                        ₦{metrics.netSalesRevenue.toLocaleString()}
                      </td>
                      <td dir="ltr" className="py-3 px-3 text-end font-mono text-slate-700 dark:text-slate-300">
                        ₦{metrics.costOfGoodsSold.toLocaleString()}
                      </td>
                      <td dir="ltr" className="py-3 px-3 text-end font-mono text-slate-900 dark:text-white">
                        ₦{metrics.grossProfit.toLocaleString()}
                      </td>
                      <td dir="ltr" className="py-3 px-3 text-end font-mono text-rose-700 dark:text-rose-300">
                        ₦{metrics.totalOperatingExpenses.toLocaleString()}
                      </td>
                      <td dir="ltr" className={`py-3 px-3 text-end font-mono text-sm ${
                        metrics.isProfitable ? 'text-emerald-800 dark:text-emerald-300' : 'text-red-700 dark:text-red-300'
                      }`}>
                        ₦{metrics.netProfit.toLocaleString()}
                      </td>
                      <td dir="ltr" className="py-3 px-3 text-end font-mono text-emerald-800 dark:text-emerald-300">
                        ₦{metrics.totalCashInflowCollected.toLocaleString()}
                      </td>
                      <td dir="ltr" className="py-3 px-3 text-end font-mono text-amber-800 dark:text-amber-300">
                        ₦{metrics.creditSales.toLocaleString()}
                      </td>
                      <td dir="ltr" className="py-3 px-3 text-end font-mono text-indigo-800 dark:text-indigo-300">
                        ₦{metrics.debtCollectedInPeriod.toLocaleString()}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
