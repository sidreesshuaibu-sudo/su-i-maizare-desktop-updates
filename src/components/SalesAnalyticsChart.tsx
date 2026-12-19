import React, { useState, useMemo } from 'react';
import { StockMovement, Expense, Product } from '../types';
import { BarChart3 } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { translatePaymentMethod } from '../i18n';
import {
  extractDateString,
  formatNigerianDateLabel,
  getNigerianTodayDate,
  resolveMovementCOGS,
  shiftCalendarDays,
} from '../utils/profitLossCalculator';

interface SalesAnalyticsChartProps {
  movements: StockMovement[];
  expenses?: Expense[];
  products?: Product[];
}

export const SalesAnalyticsChart: React.FC<SalesAnalyticsChartProps> = ({
  movements,
  expenses = [],
  products = [],
}) => {
  const { t, config } = useLanguage();
  const [metricMode, setMetricMode] = useState<'revenue' | 'profit' | 'quantity'>('revenue');
  const [timeframe, setTimeframe] = useState<'7days' | '30days'>('7days');
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    products.forEach((p) => {
      if (p.id) map.set(p.id, p);
    });
    return map;
  }, [products]);

  // Filter sales & returns movements
  const salesMovements = useMemo(() => movements.filter((m) => m.type === 'sale'), [movements]);
  const returnMovements = useMemo(() => movements.filter((m) => m.type === 'return'), [movements]);

  // Aggregate daily data over 7 or 30 days using Nigerian local calendar dates (Africa/Lagos)
  const dailyData = useMemo(() => {
    const daysCount = timeframe === '7days' ? 7 : 30;
    const result: { dateStr: string; label: string; revenue: number; profit: number; quantity: number }[] = [];

    const todayStr = getNigerianTodayDate();
    for (let i = daysCount - 1; i >= 0; i--) {
      const dateStr = shiftCalendarDays(todayStr, -i);
      const label = formatNigerianDateLabel(dateStr, { month: 'short', day: 'numeric' });

      const daySales = salesMovements.filter((m) => extractDateString(m.createdAt) === dateStr);
      const dayReturns = returnMovements.filter((m) => extractDateString(m.createdAt) === dateStr);
      const dayExpenses = expenses.filter((e) => extractDateString(e.date || e.createdAt) === dateStr);

      let grossRevenue = 0;
      let salesCogs = 0;
      let quantity = 0;

      daySales.forEach((m) => {
        grossRevenue += m.totalAmount || 0;
        salesCogs += resolveMovementCOGS(m, productMap);
        quantity += m.quantityChanged || 0;
      });

      let returnsRevenue = 0;
      let returnsCogs = 0;
      dayReturns.forEach((r) => {
        returnsRevenue += r.totalAmount || 0;
        returnsCogs += resolveMovementCOGS(r, productMap);
      });

      const operatingExpenses = dayExpenses.reduce(
        (sum, e) => sum + (typeof e.amount === 'number' && e.amount > 0 ? e.amount : 0),
        0
      );

      const netRevenue = Math.max(0, Math.round((grossRevenue - returnsRevenue) * 100) / 100);
      const netCogs = Math.max(0, Math.round((salesCogs - returnsCogs) * 100) / 100);
      const netProfit = Math.round((netRevenue - netCogs - operatingExpenses) * 100) / 100;

      result.push({
        dateStr,
        label,
        revenue: netRevenue,
        profit: netProfit,
        quantity: Math.round(quantity * 100) / 100,
      });
    }

    return result;
  }, [salesMovements, returnMovements, expenses, productMap, timeframe]);

  // Payment method breakdown
  const paymentBreakdown = useMemo(() => {
    const breakdown: Record<string, number> = { Cash: 0, Transfer: 0, POS: 0, Credit: 0 };
    salesMovements.forEach((m) => {
      const total = m.totalAmount || 0;
      const isCredit = Boolean(m.isCreditSale);
      const creditAmt = isCredit && typeof m.creditDebtAmount === 'number' && m.creditDebtAmount > 0
        ? Math.min(total, m.creditDebtAmount)
        : (isCredit ? total : 0);
      const directPaid = Math.max(0, total - creditAmt);

      if (creditAmt > 0) {
        breakdown.Credit += creditAmt;
      }
      if (directPaid > 0) {
        const method = m.paymentMethod || 'Cash';
        const key = method.includes('Transfer') ? 'Transfer' : method.includes('POS') ? 'POS' : 'Cash';
        breakdown[key] += directPaid;
      }
    });
    const total = Object.values(breakdown).reduce((a, b) => a + b, 0) || 1;
    return Object.entries(breakdown).map(([name, amount]) => ({
      name,
      amount: Math.round(amount * 100) / 100,
      percentage: Math.round((amount / total) * 100),
    }));
  }, [salesMovements]);

  // Max value for scaling chart bars
  const maxValue = useMemo(() => {
    const vals = dailyData.map((d) => Math.abs(d[metricMode]));
    const max = Math.max(...vals, 1);
    return max;
  }, [dailyData, metricMode]);

  return (
    <div className="bg-white dark:bg-[#0B132B] rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-amber-500/20 p-4 sm:p-6 lg:p-8 shadow-sm transition-all min-w-0 overflow-hidden">
      {/* Header Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 sm:gap-6 pb-5 sm:pb-8 border-b border-slate-100 dark:border-navy-800/70">
        <div className="flex items-center gap-3 sm:gap-5 min-w-0">
          <div className="p-2.5 sm:p-3.5 bg-[#070B14] text-amber-400 rounded-xl shadow-inner border border-amber-500/30 shrink-0">
            <BarChart3 className="w-5 h-5 sm:w-7 sm:h-7" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base sm:text-xl font-bold text-slate-900 dark:text-white tracking-tight uppercase truncate">
              {t.dashboard.salesAnalytics}
            </h3>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-0.5 sm:mt-1 truncate">
              {t.dashboard.revenueTrend}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-4 max-w-full">
          {/* Metric Selector */}
          <div className="flex items-center gap-1 sm:gap-2 p-1 sm:p-1.5 bg-slate-50 dark:bg-navy-950 rounded-xl border border-slate-100 dark:border-navy-800/50 shadow-inner max-w-full overflow-x-auto no-scrollbar">
            {[
              { id: 'revenue', label: t.profitLoss.salesCard, active: metricMode === 'revenue' },
              { id: 'profit', label: t.dashboard.netProfit, active: metricMode === 'profit' },
              { id: 'quantity', label: t.common.quantity, active: metricMode === 'quantity' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMetricMode(m.id as 'revenue' | 'profit' | 'quantity')}
                className={`px-3 sm:px-5 py-1.5 sm:py-2 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all whitespace-nowrap cursor-pointer ${
                  m.active
                    ? 'bg-white dark:bg-navy-900 text-navy-950 dark:text-white shadow-sm border border-slate-200 dark:border-navy-800'
                    : 'text-slate-400 hover:text-slate-600 dark:hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Timeframe Selector */}
          <div className="flex items-center gap-1 sm:gap-2 p-1 sm:p-1.5 bg-slate-50 dark:bg-navy-950 rounded-xl border border-slate-100 dark:border-navy-800/50 shadow-inner">
            {[
              { id: '7days', label: '7D', active: timeframe === '7days' },
              { id: '30days', label: '30D', active: timeframe === '30days' },
            ].map((tf) => (
              <button
                key={tf.id}
                type="button"
                onClick={() => setTimeframe(tf.id as '7days' | '30days')}
                className={`px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all whitespace-nowrap cursor-pointer ${
                  tf.active
                    ? 'bg-navy-950 dark:bg-amber-500 text-white dark:text-navy-950 shadow-md'
                    : 'text-slate-400 hover:text-slate-600 dark:hover:text-white'
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Grid: Chart & Payment Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 lg:gap-10 pt-5 sm:pt-8 items-stretch">
        {/* Visual SVG Bar Chart (8 Columns) */}
        <div className="lg:col-span-8 flex flex-col justify-between min-h-[260px] sm:min-h-[340px] lg:min-h-[380px] min-w-0">
          <div
            className={`relative flex-1 w-full flex items-end justify-between pt-10 sm:pt-12 pb-4 sm:pb-6 px-1 sm:px-4 border-b border-slate-200 dark:border-navy-800 ${
              timeframe === '30days' ? 'gap-0.5 sm:gap-1.5' : 'gap-2 sm:gap-4'
            }`}
          >
            {/* Background Grid Lines */}
            <div className="absolute inset-0 flex flex-col justify-between pointer-events-none opacity-[0.03] dark:opacity-[0.07]">
              {[...Array(6)].map((_, i) => (
                <div key={i} className="border-b border-slate-900 dark:border-white w-full" />
              ))}
            </div>

            {dailyData.map((d, index) => {
              const val = d[metricMode];
              const absVal = Math.abs(val);
              const heightPercent = maxValue > 0 ? Math.max(8, Math.min(100, (absVal / maxValue) * 100)) : 8;
              const isHovered = hoveredIndex === index;
              const isNegative = metricMode === 'profit' && val < 0;

              return (
                <div
                  key={d.dateStr}
                  onMouseEnter={() => setHoveredIndex(index)}
                  onMouseLeave={() => setHoveredIndex(null)}
                  className="relative flex-1 h-full flex flex-col justify-end items-center group cursor-pointer min-w-0"
                >
                  {/* Tooltip on Hover */}
                  {isHovered && (
                    <div className="absolute -top-14 sm:-top-16 z-30 bg-navy-950 text-white text-[10px] font-bold p-2.5 sm:p-4 rounded-xl shadow-2xl border border-navy-800 pointer-events-none whitespace-nowrap animate-in fade-in zoom-in-95">
                      <div className="text-amber-500 uppercase tracking-[0.2em] mb-1">{d.label}</div>
                      <div dir="ltr" className={`text-xs sm:text-sm font-mono tracking-tight tabular-nums ${isNegative ? 'text-rose-400' : ''}`}>
                        {metricMode === 'quantity'
                          ? `${d.quantity} ${t.common.units}`
                          : `₦${val.toLocaleString(config.locale, { minimumFractionDigits: 2 })}`}
                      </div>
                    </div>
                  )}

                  {/* Visual Bar */}
                  <div
                    style={{ height: `${heightPercent}%` }}
                    className={`w-full max-w-[40px] rounded-t-md sm:rounded-lg transition-all duration-700 ease-out shadow-sm ${
                      isHovered ? 'opacity-100 scale-x-105' : 'opacity-80'
                    } ${
                      metricMode === 'revenue'
                        ? 'bg-navy-950 dark:bg-amber-500'
                        : metricMode === 'profit'
                        ? isNegative
                          ? 'bg-rose-600 dark:bg-rose-500'
                          : 'bg-emerald-600 dark:bg-emerald-500'
                        : 'bg-indigo-600 dark:bg-indigo-500'
                    }`}
                  />
                </div>
              );
            })}
          </div>

          {/* X-Axis Date Labels */}
          <div className="flex justify-between items-center gap-1 text-[9px] sm:text-[10px] font-bold text-slate-400 uppercase tracking-wider sm:tracking-widest pt-3 sm:pt-6 px-1 sm:px-4">
            {dailyData.map((d, i) => {
              if (timeframe === '30days' && i % 5 !== 0 && i !== dailyData.length - 1) {
                return null;
              }
              return <span key={d.dateStr} className="truncate">{d.label}</span>;
            })}
          </div>
        </div>

        {/* Payment Channels & Summary Side Panel (4 Columns) */}
        <div className="lg:col-span-4 space-y-6 sm:space-y-8 min-w-0">
          <div className="bg-slate-50 dark:bg-[#070B14] p-4 sm:p-6 lg:p-7 rounded-2xl border border-slate-100 dark:border-amber-500/20 shadow-inner space-y-6 sm:space-y-8">
            <div>
              <h4 className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-3 mb-5 sm:mb-7">
                <span className="w-6 h-px bg-amber-500/40 shrink-0" />
                <span>{t.profitLoss.paymentChannelBreakdown}</span>
              </h4>

              <div className="space-y-4 sm:space-y-5">
                {paymentBreakdown.map((item) => (
                  <div key={item.name} className="space-y-2">
                    <div className="flex justify-between items-end gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider truncate">
                          {translatePaymentMethod(t, item.name)}
                        </span>
                        <span dir="ltr" className="text-[10px] font-mono tabular-nums text-slate-400">({item.percentage}%)</span>
                      </div>
                      <span dir="ltr" className="text-xs font-bold text-navy-950 dark:text-white font-mono tabular-nums shrink-0">
                        ₦{item.amount.toLocaleString(undefined, { minimumFractionDigits: 0 })}
                      </span>
                    </div>
                    <div className="w-full h-1 bg-slate-200 dark:bg-navy-900 rounded-full overflow-hidden">
                      <div
                        style={{ width: `${item.percentage}%` }}
                        className={`h-full transition-all duration-1000 ${
                          item.name === 'Cash'
                            ? 'bg-emerald-500'
                            : item.name === 'Transfer'
                            ? 'bg-blue-500'
                            : item.name === 'POS'
                            ? 'bg-purple-500'
                            : 'bg-amber-500'
                        }`}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-5 sm:pt-8 border-t border-slate-200 dark:border-navy-800/50">
              <div className="text-[9px] font-bold text-slate-400 uppercase tracking-[0.2em] mb-1.5 sm:mb-2">
                {t.profitLoss.netSalesRevenue}
              </div>
              <div dir="ltr" className="text-2xl sm:text-3xl font-bold text-navy-950 dark:text-white font-mono tracking-tighter tabular-nums truncate">
                ₦{dailyData.reduce((sum, d) => sum + d.revenue, 0).toLocaleString(undefined, { minimumFractionDigits: 0 })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

  );
};
