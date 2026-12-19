import { StockMovement, Expense, DebtPayment, Customer, ProfitLossMetrics, Product } from '../types';
import { toBaseStockQuantity } from './unitConverter';

export type DatePreset =
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'last_year'
  | 'all_time'
  | 'custom';

export interface DateRange {
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
}

function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export const NIGERIA_TIME_ZONE = 'Africa/Lagos';

const nigeriaDatePartsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: NIGERIA_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const nigeriaTimeFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: NIGERIA_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});

function formatUtcCalendarDate(utcDate: Date): string {
  const year = utcDate.getUTCFullYear();
  const month = String(utcDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(utcDate.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Returns formatted local Nigerian calendar date string YYYY-MM-DD (Africa/Lagos, WAT / UTC+1)
 */
export function formatLocalDate(date: Date = new Date()): string {
  if (!(date instanceof Date) || isNaN(date.getTime())) return '';
  const parts = nigeriaDatePartsFormatter.formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  if (year && month && day) {
    return `${year}-${month}-${day}`;
  }
  // Safe fallback shifted to UTC+1 (WAT)
  const wat = new Date(date.getTime() + 60 * 60 * 1000);
  return formatUtcCalendarDate(wat);
}

/**
 * Returns today's calendar date YYYY-MM-DD in Nigeria (Africa/Lagos, WAT)
 */
export function getNigerianTodayDate(): string {
  return formatLocalDate(new Date());
}

/**
 * Formats a timestamp string or Date to local Nigerian time (e.g. "02:15 PM")
 */
export function formatNigerianTime(input?: string | Date, fallback: string = '10:00 AM'): string {
  if (!input) return nigeriaTimeFormatter.format(new Date());
  const d = input instanceof Date ? input : new Date(input);
  if (isNaN(d.getTime())) return fallback;
  return nigeriaTimeFormatter.format(d);
}

/**
 * Formats a YYYY-MM-DD calendar date (or timestamp) for human display in Africa/Lagos without day drift.
 */
export function formatNigerianDateLabel(
  input: string,
  options: Intl.DateTimeFormatOptions = {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }
): string {
  const dateStr = extractDateString(input);
  if (!dateStr) return '';
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
    ? new Date(`${dateStr}T12:00:00Z`)
    : new Date(input);
  if (isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-US', { ...options, timeZone: NIGERIA_TIME_ZONE });
}

/**
 * Shifts a YYYY-MM-DD calendar date string by `deltaDays` safely across month/year boundaries.
 */
export function shiftCalendarDays(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  return formatUtcCalendarDate(new Date(Date.UTC(y, m - 1, d + deltaDays)));
}

/**
 * Resolves the true unit purchase cost for calculating COGS on a sale or return.
 * Accounting rule: COGS = Quantity Sold × Unit Cost.
 * Stock purchases / restock entries are NEVER counted as immediate COGS!
 */
export function resolveUnitPurchaseCost(
  movement: StockMovement,
  productMap?: Map<string, Product>
): number {
  const prod = productMap?.get(movement.productId);
  const prodCostPrice = prod && typeof prod.costPrice === 'number' && prod.costPrice > 0 ? prod.costPrice : null;
  const prodSellingPrice = prod && typeof prod.sellingPrice === 'number' && prod.sellingPrice > 0 ? prod.sellingPrice : null;

  if (prodCostPrice !== null) {
    // If the movement has a purchaseCost that is a reasonable unit cost:
    // (guards against batch intake totals, e.g. ₦2,000 recorded for 20 units @ ₦100)
    if (
      typeof movement.purchaseCost === 'number' &&
      movement.purchaseCost > 0 &&
      movement.purchaseCost <= Math.max(prodCostPrice * 2.5, 500) &&
      (prodSellingPrice === null || movement.purchaseCost <= prodSellingPrice * 1.5)
    ) {
      return movement.purchaseCost;
    }
    // Fallback to the authentic product catalog unit purchase cost
    return prodCostPrice;
  }

  // If product not in catalog (e.g. legacy/deleted product)
  if (typeof movement.purchaseCost === 'number' && movement.purchaseCost > 0) {
    // If purchaseCost is disproportionately large compared to unit selling price, guard against batch total
    if (
      typeof movement.unitPrice === 'number' &&
      movement.unitPrice > 0 &&
      movement.purchaseCost > movement.unitPrice * 3
    ) {
      return typeof movement.quantityChanged === 'number' && movement.quantityChanged > 0
        ? movement.purchaseCost / movement.quantityChanged
        : movement.unitPrice;
    }
    return movement.purchaseCost;
  }

  return 0;
}

/**
 * Computes COGS for a single sale or return movement.
 * Because product.costPrice / movement.purchaseCost are tracked per catalog base unit
 * while movement.quantityChanged is stored in movement.unit, convert quantity to base stock unit
 * whenever the catalog product is available.
 */
export function resolveMovementCOGS(
  movement: StockMovement,
  productMap?: Map<string, Product>
): number {
  const qty = typeof movement.quantityChanged === 'number' && movement.quantityChanged > 0
    ? movement.quantityChanged
    : 0;
  if (qty <= 0) return 0;

  const unitCost = resolveUnitPurchaseCost(movement, productMap);
  if (unitCost <= 0) return 0;

  const prod = productMap?.get(movement.productId);
  const effectiveQty =
    prod && movement.unit && prod.unit
      ? toBaseStockQuantity(qty, movement.unit, prod.unit, prod.conversionSettings)
      : qty;

  return roundMoney(effectiveQty * unitCost);
}

/**
 * Calculates start and end dates based on preset in Nigerian local calendar time (Africa/Lagos, WAT)
 */
export function getDateRangeForPreset(preset: DatePreset, customRange?: DateRange): DateRange {
  const todayStr = getNigerianTodayDate();
  const [y, m, d] = todayStr.split('-').map(Number);

  switch (preset) {
    case 'today':
      return { startDate: todayStr, endDate: todayStr };

    case 'yesterday': {
      const yStr = shiftCalendarDays(todayStr, -1);
      return { startDate: yStr, endDate: yStr };
    }

    case 'this_week': {
      // Week starts on Monday in Nigerian calendar
      const utcToday = new Date(Date.UTC(y, m - 1, d));
      const dayOfWeek = (utcToday.getUTCDay() + 6) % 7; // Monday = 0, Sunday = 6
      const startDate = formatUtcCalendarDate(new Date(Date.UTC(y, m - 1, d - dayOfWeek)));
      const endDate = formatUtcCalendarDate(new Date(Date.UTC(y, m - 1, d - dayOfWeek + 6)));

      return {
        startDate,
        endDate,
      };
    }

    case 'this_month': {
      const startDate = formatUtcCalendarDate(new Date(Date.UTC(y, m - 1, 1)));
      const endDate = formatUtcCalendarDate(new Date(Date.UTC(y, m, 0)));
      return {
        startDate,
        endDate,
      };
    }

    case 'last_month': {
      const startDate = formatUtcCalendarDate(new Date(Date.UTC(y, m - 2, 1)));
      const endDate = formatUtcCalendarDate(new Date(Date.UTC(y, m - 1, 0)));
      return {
        startDate,
        endDate,
      };
    }

    case 'this_year': {
      return {
        startDate: `${y}-01-01`,
        endDate: `${y}-12-31`,
      };
    }

    case 'last_year': {
      const lastYear = y - 1;
      return {
        startDate: `${lastYear}-01-01`,
        endDate: `${lastYear}-12-31`,
      };
    }

    case 'custom':
      if (customRange?.startDate && customRange?.endDate) {
        return customRange;
      }
      return { startDate: todayStr, endDate: todayStr };

    case 'all_time':
    default:
      return {
        startDate: '2020-01-01',
        endDate: '2099-12-31',
      };
  }
}

/**
 * Normalizes any timestamp or date string to Nigerian calendar YYYY-MM-DD (Africa/Lagos).
 * Bare YYYY-MM-DD strings are returned verbatim to avoid UTC-midnight shift.
 */
export function extractDateString(input: string | undefined): string {
  if (!input) return '';
  const trimmed = input.trim();
  if (!trimmed) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  const parsed = new Date(trimmed);
  if (!isNaN(parsed.getTime())) {
    return formatLocalDate(parsed);
  }
  return trimmed.slice(0, 10);
}

/**
 * Checks if a date string falls inside the range [startDate, endDate] inclusive
 */
export function isDateInRange(dateStr: string, range: DateRange): boolean {
  if (!dateStr) return false;
  const d = extractDateString(dateStr);
  return d >= range.startDate && d <= range.endDate;
}

/**
 * Computes complete Profit & Loss metrics strictly following business accounting principles
 *
 * Core accounting rules enforced:
 * 1. COGS is calculated strictly as actual quantity sold × unit purchase cost.
 * 2. Restocks and stock purchases are inventory assets, NEVER counted as COGS immediately upon purchase.
 * 3. Only the cost of products actually sold is deducted from sales revenue.
 * 4. Operating expenses are kept distinct from inventory asset investments.
 */
export function calculateProfitLoss(
  movements: StockMovement[],
  expenses: Expense[],
  debtPayments: DebtPayment[],
  customers: Customer[],
  range: DateRange,
  products?: Product[]
): ProfitLossMetrics {
  // Build product lookup map
  const productMap = new Map<string, Product>();
  if (products && Array.isArray(products)) {
    products.forEach((p) => {
      if (p.id) productMap.set(p.id, p);
    });
  }

  // 1. Filter records by date range
  const rangeMovements = movements.filter((m) => isDateInRange(m.createdAt, range));
  const rangeExpenses = expenses.filter((e) => isDateInRange(e.date || e.createdAt, range));
  const rangeDebtPayments = debtPayments.filter((p) => isDateInRange(p.date || p.createdAt, range));

  // 2. Strictly separate sales, returns, and restocks
  const sales = rangeMovements.filter((m) => m.type === 'sale');
  const returns = rangeMovements.filter((m) => m.type === 'return');
  const restocks = rangeMovements.filter((m) => m.type === 'restock');

  // 3. Sales Revenue (Gross Sales - Sales Returns)
  // Note: Discounts were already deducted when recording each sale's net totalAmount
  const grossSalesRevenue = roundMoney(sales.reduce((sum, s) => sum + (s.totalAmount || 0), 0));
  const salesReturns = roundMoney(returns.reduce((sum, r) => sum + (r.totalAmount || 0), 0));
  const netSalesRevenue = roundMoney(Math.max(0, grossSalesRevenue - salesReturns));

  // 4. Cost of Goods Sold (COGS)
  // Strictly calculated using the catalog purchase cost multiplied by actual base quantity sold.
  // Stock purchases and restocking must NOT be counted as COGS immediately!
  const salesCOGS = roundMoney(
    sales.reduce((sum, s) => sum + resolveMovementCOGS(s, productMap), 0)
  );

  const returnsCOGS = roundMoney(
    returns.reduce((sum, r) => sum + resolveMovementCOGS(r, productMap), 0)
  );

  const costOfGoodsSold = roundMoney(Math.max(0, salesCOGS - returnsCOGS));

  // 5. Gross Profit (Sales Revenue − COGS)
  const grossProfit = roundMoney(netSalesRevenue - costOfGoodsSold);
  const grossProfitMargin = netSalesRevenue > 0 ? (grossProfit / netSalesRevenue) * 100 : 0;

  // 6. Operating Expenses
  let totalOperatingExpenses = 0;
  const expensesByCategory: Record<string, number> = {};

  rangeExpenses.forEach((exp) => {
    const amt = typeof exp.amount === 'number' && exp.amount > 0 ? exp.amount : 0;
    totalOperatingExpenses += amt;
    const cat = exp.category || 'Other Expenses';
    expensesByCategory[cat] = roundMoney((expensesByCategory[cat] || 0) + amt);
  });
  totalOperatingExpenses = roundMoney(totalOperatingExpenses);

  // 7. Net Profit
  const netProfit = roundMoney(grossProfit - totalOperatingExpenses);
  const netProfitMargin = netSalesRevenue > 0 ? (netProfit / netSalesRevenue) * 100 : 0;
  const isProfitable = netProfit >= 0;

  // 8. Payment Method & Credit Sales Breakdown
  let cashSales = 0;
  let transferSales = 0;
  let posSales = 0;
  let creditSales = 0;
  let newDebtIncurredInPeriod = 0;

  sales.forEach((s) => {
    const total = s.totalAmount || 0;
    const isCredit = Boolean(s.isCreditSale);
    const creditAmt = isCredit && typeof s.creditDebtAmount === 'number' && s.creditDebtAmount > 0
      ? Math.min(total, s.creditDebtAmount)
      : (isCredit ? total : 0);

    creditSales += creditAmt;
    newDebtIncurredInPeriod += creditAmt;

    const directPaid = Math.max(0, total - creditAmt);
    const method = s.paymentMethod || 'Cash';

    if (method === 'Transfer') {
      transferSales += directPaid;
    } else if (method === 'POS') {
      posSales += directPaid;
    } else {
      // Cash or default
      cashSales += directPaid;
    }
  });

  cashSales = roundMoney(cashSales);
  transferSales = roundMoney(transferSales);
  posSales = roundMoney(posSales);
  creditSales = roundMoney(creditSales);
  newDebtIncurredInPeriod = roundMoney(newDebtIncurredInPeriod);
  const directCashReceivedFromSales = roundMoney(cashSales + transferSales + posSales);

  // 9. Debt Collections in Period
  let debtCollectedInPeriod = 0;
  const debtCollectedByMethod = {
    cash: 0,
    transfer: 0,
    pos: 0,
  };

  rangeDebtPayments.forEach((p) => {
    const amt = typeof p.amount === 'number' && p.amount > 0 ? p.amount : 0;
    debtCollectedInPeriod += amt;
    if (p.paymentMethod === 'Transfer') {
      debtCollectedByMethod.transfer = roundMoney(debtCollectedByMethod.transfer + amt);
    } else if (p.paymentMethod === 'POS') {
      debtCollectedByMethod.pos = roundMoney(debtCollectedByMethod.pos + amt);
    } else {
      debtCollectedByMethod.cash = roundMoney(debtCollectedByMethod.cash + amt);
    }
  });
  debtCollectedInPeriod = roundMoney(debtCollectedInPeriod);

  // 10. Total Current Outstanding Debt across all customers in shop
  const totalOutstandingDebtCurrent = roundMoney(
    customers.reduce((sum, c) => sum + (c.outstandingDebt || 0), 0)
  );

  // 11. Actual Cash Realization & Liquidity
  // Total money collected physically / digitally in bank:
  const totalCashInflowCollected = roundMoney(directCashReceivedFromSales + debtCollectedInPeriod);
  const totalOperatingExpensesPaid = totalOperatingExpenses;
  const totalStockPurchasesPaid = roundMoney(
    restocks.reduce((sum, r) => sum + (r.totalAmount || 0), 0)
  );
  const netCashFlowPosition = roundMoney(totalCashInflowCollected - totalOperatingExpensesPaid);

  return {
    grossSalesRevenue,
    salesReturns,
    netSalesRevenue,
    costOfGoodsSold,
    grossProfit,
    grossProfitMargin,
    totalOperatingExpenses,
    expensesByCategory,
    netProfit,
    netProfitMargin,
    isProfitable,
    cashSales,
    transferSales,
    posSales,
    creditSales,
    directCashReceivedFromSales,
    newDebtIncurredInPeriod,
    debtCollectedInPeriod,
    debtCollectedByMethod,
    totalOutstandingDebtCurrent,
    totalCashInflowCollected,
    totalOperatingExpensesPaid,
    totalStockPurchasesPaid,
    netCashFlowPosition,
    salesCount: sales.length,
    returnsCount: returns.length,
    expensesCount: rangeExpenses.length,
    debtPaymentsCount: rangeDebtPayments.length,
  };
}

export interface DailyReportRow {
  date: string;
  salesRevenue: number;
  cogs: number;
  grossProfit: number;
  expenses: number;
  netProfit: number;
  cashReceived: number;
  creditSales: number;
  debtCollected: number;
}

/**
 * Generates day-by-day itemized rows for daily/weekly reports
 */
export function generateDailyReport(
  movements: StockMovement[],
  expenses: Expense[],
  debtPayments: DebtPayment[],
  range: DateRange,
  products?: Product[]
): DailyReportRow[] {
  const map: Record<string, DailyReportRow> = {};

  const productMap = new Map<string, Product>();
  if (products && Array.isArray(products)) {
    products.forEach((p) => {
      if (p.id) productMap.set(p.id, p);
    });
  }

  // Initialize or helper
  const getRow = (d: string): DailyReportRow => {
    if (!map[d]) {
      map[d] = {
        date: d,
        salesRevenue: 0,
        cogs: 0,
        grossProfit: 0,
        expenses: 0,
        netProfit: 0,
        cashReceived: 0,
        creditSales: 0,
        debtCollected: 0,
      };
    }
    return map[d];
  };

  // Group movements
  movements.forEach((m) => {
    const d = extractDateString(m.createdAt);
    if (!d || d < range.startDate || d > range.endDate) return;
    const row = getRow(d);

    if (m.type === 'sale') {
      const saleAmt = m.totalAmount || 0;
      const cogsAmt = resolveMovementCOGS(m, productMap);

      row.salesRevenue += saleAmt;
      row.cogs += cogsAmt;
      row.grossProfit += (saleAmt - cogsAmt);

      const isCredit = Boolean(m.isCreditSale);
      const creditAmt = isCredit && typeof m.creditDebtAmount === 'number' && m.creditDebtAmount > 0
        ? Math.min(saleAmt, m.creditDebtAmount)
        : (isCredit ? saleAmt : 0);
      row.creditSales += creditAmt;
      row.cashReceived += Math.max(0, saleAmt - creditAmt);
    } else if (m.type === 'return') {
      const returnAmt = m.totalAmount || 0;
      const returnCogs = resolveMovementCOGS(m, productMap);

      row.salesRevenue -= returnAmt;
      row.cogs -= returnCogs;
      row.grossProfit -= (returnAmt - returnCogs);
    }
  });

  // Group expenses
  expenses.forEach((e) => {
    const d = extractDateString(e.date || e.createdAt);
    if (!d || d < range.startDate || d > range.endDate) return;
    const amt = typeof e.amount === 'number' && e.amount > 0 ? e.amount : 0;
    const row = getRow(d);
    row.expenses += amt;
  });

  // Group debt payments
  debtPayments.forEach((p) => {
    const d = extractDateString(p.date || p.createdAt);
    if (!d || d < range.startDate || d > range.endDate) return;
    const amt = typeof p.amount === 'number' && p.amount > 0 ? p.amount : 0;
    const row = getRow(d);
    row.debtCollected += amt;
    row.cashReceived += amt;
  });

  // Compute final net profits and round all monetary totals cleanly
  const rows = Object.values(map);
  rows.forEach((r) => {
    r.salesRevenue = roundMoney(r.salesRevenue);
    r.cogs = roundMoney(r.cogs);
    r.grossProfit = roundMoney(r.salesRevenue - r.cogs);
    r.expenses = roundMoney(r.expenses);
    r.netProfit = roundMoney(r.grossProfit - r.expenses);
    r.cashReceived = roundMoney(r.cashReceived);
    r.creditSales = roundMoney(r.creditSales);
    r.debtCollected = roundMoney(r.debtCollected);
  });

  // Sort chronologically desc
  rows.sort((a, b) => b.date.localeCompare(a.date));
  return rows;
}
