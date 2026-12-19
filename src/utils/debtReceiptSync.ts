import { Customer, DebtAdjustment, DebtPayment, ReceiptData, StockMovement } from '../types';

export type DebtPaymentStatusLabel = 'SETTLED IN FULL' | 'PARTIALLY PAID' | 'UNPAID';

export interface SynchronizedDebtReceiptModel {
  kind: 'debt_statement' | 'debt_recovery';
  id: string;
  shortRef: string;
  date: string;
  time: string;
  customerId: string;
  shortCustomerId: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  paymentMethod: string;
  descriptionText: string;
  noteText: string;
  productDetails?: string;
  isWithoutItems: boolean;
  originalDebt: number;
  paymentsMade: number;
  outstandingBalance: number;
  debtBeforePayment: number;
  amountReceived: number;
  paymentStatus: DebtPaymentStatusLabel;
  isCleared: boolean;
}

export function roundCurrency(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return 0;
  const rounded = Math.round((num + Number.EPSILON) * 100) / 100;
  return Object.is(rounded, -0) || Math.abs(rounded) < 0.005 ? 0 : rounded;
}

export function formatNaira(value: number): string {
  return `₦${roundCurrency(value).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Replaces null, undefined, or blank phone values with "N/A".
 * Preserves intentionally stored non-empty strings (such as "NIL" or real numbers).
 */
export function normalizeCustomerPhone(phone?: string | null): string {
  if (phone === null || phone === undefined) return 'N/A';
  const trimmed = String(phone).trim();
  if (!trimmed || trimmed.toLowerCase() === 'null' || trimmed.toLowerCase() === 'undefined') {
    return 'N/A';
  }
  return trimmed;
}

export function computeDebtStatusLabel(
  outstandingBalance: number,
  paymentsMade: number
): DebtPaymentStatusLabel {
  const cleanBalance = roundCurrency(Math.max(0, outstandingBalance));
  const cleanPaid = roundCurrency(Math.max(0, paymentsMade));
  if (cleanBalance <= 0.009) return 'SETTLED IN FULL';
  if (cleanPaid > 0.009) return 'PARTIALLY PAID';
  return 'UNPAID';
}

export function isDebtReceiptData(receipt: ReceiptData): boolean {
  if (!receipt) return false;
  // Explicitly marked sale, purchase, or daily purchase report is NEVER a debt statement
  if (
    receipt.receiptType === 'sale' ||
    receipt.receiptType === 'purchase' ||
    receipt.receiptType === 'daily_purchase_report' ||
    (Array.isArray(receipt.purchaseInvoices) && receipt.purchaseInvoices.length > 0)
  ) {
    return false;
  }
  // Source from POS, Invoice, Sales Counter, or Procurement is NEVER a debt statement
  const src = (receipt.source || '').toLowerCase();
  if (
    src.includes('pos') ||
    src.includes('sales') ||
    src.includes('invoice') ||
    src.includes('procurement') ||
    src.includes('purchase') ||
    src.includes('counter')
  ) {
    return false;
  }
  // Explicit debt receipt types
  if (receipt.receiptType === 'debt_statement' || receipt.receiptType === 'debt_recovery') {
    return true;
  }
  // If explicitly debt source
  if (src.includes('debt')) {
    return true;
  }
  const desc = (receipt.description || '').toLowerCase();
  return (
    desc.includes('debt recovery') ||
    desc.includes('debt settlement') ||
    desc.includes('debt statement') ||
    desc.includes('debt added (without item')
  );
}

/**
 * Single shared calculation & normalization source for both A4 Professional and 58MM POS Thermal debt receipts.
 */
export function resolveSynchronizedDebtReceipt(receipt: ReceiptData): SynchronizedDebtReceiptModel {
  const isStatement = receipt.receiptType === 'debt_statement';
  const kind: 'debt_statement' | 'debt_recovery' = isStatement ? 'debt_statement' : 'debt_recovery';

  const cleanId = String(receipt.id || `DEBT-${Date.now()}`).trim();
  const shortRef = cleanId.slice(0, 14);
  const displayDate =
    typeof receipt.date === 'string' && receipt.date.trim()
      ? receipt.date.trim()
      : new Date().toISOString().slice(0, 10);
  const displayTime =
    typeof receipt.time === 'string' && receipt.time.trim()
      ? receipt.time.trim()
      : '10:00 AM';

  const customerId = String(receipt.customerId || '').trim() || 'LEDGER';
  const shortCustomerId = customerId.slice(0, 10);
  const customerName = String(receipt.customerName || '').trim() || 'Customer';
  const customerPhone = normalizeCustomerPhone(receipt.customerPhone);
  const customerAddress =
    typeof receipt.customerAddress === 'string' && receipt.customerAddress.trim()
      ? receipt.customerAddress.trim()
      : 'Hadejia, Jigawa State, Nigeria';
  const paymentMethod =
    typeof receipt.paymentMethod === 'string' && receipt.paymentMethod.trim()
      ? receipt.paymentMethod.trim()
      : isStatement
      ? 'Account Ledger'
      : 'Cash';

  let originalDebt = 0;
  let paymentsMade = 0;
  let outstandingBalance = 0;
  let debtBeforePayment = 0;
  let amountReceived = 0;

  if (isStatement) {
    const rawOriginal =
      receipt.originalDebtAmount !== undefined && receipt.originalDebtAmount !== null
        ? Number(receipt.originalDebtAmount)
        : Number(receipt.totalPurchaseAmount || receipt.previousBalance || 0);
    const hasExplicitRemaining =
      receipt.remainingBalance !== undefined &&
      receipt.remainingBalance !== null &&
      Number.isFinite(Number(receipt.remainingBalance));
    const hasExplicitPaid =
      receipt.totalPaymentsMade !== undefined &&
      receipt.totalPaymentsMade !== null &&
      Number.isFinite(Number(receipt.totalPaymentsMade));

    originalDebt = Math.max(0, roundCurrency(rawOriginal));

    if (hasExplicitRemaining && hasExplicitPaid) {
      outstandingBalance = Math.max(0, roundCurrency(receipt.remainingBalance));
      paymentsMade = Math.max(0, roundCurrency(receipt.totalPaymentsMade));
      originalDebt = Math.max(originalDebt, roundCurrency(outstandingBalance + paymentsMade));
    } else if (hasExplicitRemaining) {
      outstandingBalance = Math.max(0, roundCurrency(receipt.remainingBalance));
      originalDebt = Math.max(originalDebt, outstandingBalance);
      paymentsMade = Math.max(0, roundCurrency(originalDebt - outstandingBalance));
    } else if (hasExplicitPaid) {
      paymentsMade = Math.max(0, roundCurrency(receipt.totalPaymentsMade));
      originalDebt = Math.max(originalDebt, paymentsMade);
      outstandingBalance = Math.max(0, roundCurrency(originalDebt - paymentsMade));
    } else {
      paymentsMade = Math.max(0, roundCurrency(receipt.amount || 0));
      originalDebt = Math.max(originalDebt, paymentsMade);
      outstandingBalance = Math.max(0, roundCurrency(originalDebt - paymentsMade));
    }

    debtBeforePayment = originalDebt;
    amountReceived = paymentsMade;
  } else {
    // Debt Recovery / Settlement Payment Receipt
    const rawBefore =
      receipt.previousBalance > 0
        ? receipt.previousBalance
        : receipt.totalPurchaseAmount > 0
        ? receipt.totalPurchaseAmount
        : receipt.originalDebtAmount ?? receipt.amount ?? 0;

    debtBeforePayment = Math.max(0, roundCurrency(rawBefore));
    amountReceived = Math.max(0, roundCurrency(receipt.amount || 0));

    const hasExplicitRemaining =
      receipt.remainingBalance !== undefined &&
      receipt.remainingBalance !== null &&
      Number.isFinite(Number(receipt.remainingBalance));

    outstandingBalance = hasExplicitRemaining
      ? Math.max(0, roundCurrency(receipt.remainingBalance))
      : Math.max(0, roundCurrency(debtBeforePayment - amountReceived));

    const rawOriginal =
      receipt.originalDebtAmount !== undefined &&
      receipt.originalDebtAmount !== null &&
      Number.isFinite(Number(receipt.originalDebtAmount))
        ? Number(receipt.originalDebtAmount)
        : Math.max(debtBeforePayment, outstandingBalance + amountReceived);

    originalDebt = Math.max(debtBeforePayment, roundCurrency(rawOriginal));

    const hasExplicitTotalPaid =
      receipt.totalPaymentsMade !== undefined &&
      receipt.totalPaymentsMade !== null &&
      Number.isFinite(Number(receipt.totalPaymentsMade));

    paymentsMade = hasExplicitTotalPaid
      ? Math.max(amountReceived, roundCurrency(receipt.totalPaymentsMade))
      : Math.max(amountReceived, roundCurrency(originalDebt - outstandingBalance));

    if (originalDebt < roundCurrency(outstandingBalance + paymentsMade)) {
      originalDebt = roundCurrency(outstandingBalance + paymentsMade);
    }
  }

  const paymentStatus = computeDebtStatusLabel(outstandingBalance, paymentsMade);
  const isCleared = outstandingBalance <= 0.009;
  const isWithoutItems = Boolean(receipt.isWithoutItems);

  const rawDesc = isStatement
    ? receipt.debtTransactionDescription ||
      (isWithoutItems
        ? 'Debt Added (Without Item)'
        : receipt.description || 'Customer Debt Statement')
    : 'Debt repayment received.';

  const descriptionText = rawDesc.trim().slice(0, 140);

  const rawNote = typeof receipt.note === 'string' ? receipt.note.trim() : '';
  const isBoilerplateNote =
    !rawNote ||
    rawNote.toLowerCase() === descriptionText.toLowerCase() ||
    /^debt added\s*\(without items?\)$/i.test(rawNote) ||
    /^debt settlement payment received/i.test(rawNote) ||
    /^customer debt repayment received/i.test(rawNote) ||
    /^debt payment received via/i.test(rawNote);

  const noteText = isBoilerplateNote ? '' : rawNote.slice(0, 180);

  const productDetails =
    !isWithoutItems &&
    typeof receipt.productDetails === 'string' &&
    receipt.productDetails.trim() !== ''
      ? receipt.productDetails.trim()
      : undefined;

  return {
    kind,
    id: cleanId,
    shortRef,
    date: displayDate,
    time: displayTime,
    customerId,
    shortCustomerId,
    customerName,
    customerPhone,
    customerAddress,
    paymentMethod,
    descriptionText,
    noteText,
    productDetails,
    isWithoutItems,
    originalDebt,
    paymentsMade,
    outstandingBalance,
    debtBeforePayment,
    amountReceived,
    paymentStatus,
    isCleared,
  };
}

export function deduplicateRecordsById<T extends { id: string }>(records: T[]): T[] {
  const seen = new Map<string, T>();
  for (const rec of records) {
    if (rec && rec.id && !seen.has(rec.id)) {
      seen.set(rec.id, rec);
    }
  }
  return Array.from(seen.values());
}

/**
 * Computes consistent account-wide debt statement metrics for any customer from live ledger collections.
 */
export function computeCustomerDebtAccountMetrics(
  customer: Customer,
  payments: DebtPayment[],
  adjustments: DebtAdjustment[],
  stockMovements: StockMovement[]
): {
  originalDebt: number;
  paymentsMade: number;
  outstandingBalance: number;
  paymentStatus: DebtPaymentStatusLabel;
} {
  const norm = (str?: string) => (str || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const custNorm = norm(customer.customerName);
  const matchesIdOrName = (cId?: string, cName?: string) => {
    if (cId) return cId === customer.id;
    return Boolean(cName && custNorm && norm(cName) === custNorm);
  };

  const uniqueAdjustments = deduplicateRecordsById(
    adjustments.filter((a) => matchesIdOrName(a.customerId, a.customerName))
  );
  const uniqueCreditSales = deduplicateRecordsById(
    stockMovements.filter(
      (m) =>
        m.type === 'sale' &&
        matchesIdOrName(m.customerId, m.customerName) &&
        (m.isCreditSale || (m.creditDebtAmount ?? 0) > 0)
    )
  );
  const uniquePayments = deduplicateRecordsById(
    payments.filter((p) => matchesIdOrName(p.customerId, p.customerName))
  );

  const additionsTotal =
    uniqueAdjustments.reduce((sum, a) => sum + (a.amount || 0), 0) +
    uniqueCreditSales.reduce(
      (sum, m) => sum + (m.creditDebtAmount !== undefined ? m.creditDebtAmount : m.totalAmount || 0),
      0
    );

  const debtOnlyPaymentsTotal = uniquePayments
    .filter((p) => !p.isInitialSalePayment && !p.id.startsWith('init-pay-') && !(p.saleId && p.saleId !== 'historical'))
    .reduce((sum, p) => sum + (p.amount || 0), 0);

  const outstandingBalance = Math.max(0, roundCurrency(customer.outstandingDebt || 0));
  const originalDebt = roundCurrency(
    Math.max(additionsTotal, outstandingBalance + debtOnlyPaymentsTotal)
  );
  const paymentsMade = Math.max(0, roundCurrency(originalDebt - outstandingBalance));
  const paymentStatus = computeDebtStatusLabel(outstandingBalance, paymentsMade);

  return {
    originalDebt,
    paymentsMade,
    outstandingBalance,
    paymentStatus,
  };
}
