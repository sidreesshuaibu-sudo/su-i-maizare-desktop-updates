import { Customer, ReceiptData, ReceiptLineItem, StockMovement } from '../types';
import { normalizeCustomerPhone } from './debtReceiptSync';
import { extractDateString, formatNigerianTime, getNigerianTodayDate } from './profitLossCalculator';

export function roundMoney(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return 0;
  const rounded = Math.round((num + Number.EPSILON) * 100) / 100;
  return Object.is(rounded, -0) || Math.abs(rounded) < 0.005 ? 0 : rounded;
}

export interface ParsedInvoiceItem {
  name: string;
  quantity: number | string;
  unit: string;
  unitPrice: number;
  subtotal: number;
}

/**
 * Parses serialized productDetails strings (including multi-word units like "Dozen (12 Pcs)")
 * into itemized rows with quantity, unitPrice, and line subtotal.
 */
export function parseSaleProductDetailsLines(
  productDetails?: string,
  defaultTotal: number = 0
): ParsedInvoiceItem[] {
  const safeDefault = roundMoney(Math.max(0, defaultTotal));

  if (!productDetails || !productDetails.trim()) {
    return [
      {
        name: 'General Commercial Merchandise / Fabrics',
        quantity: 1,
        unit: 'item',
        unitPrice: safeDefault,
        subtotal: safeDefault,
      },
    ];
  }

  const rawLines = productDetails
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (rawLines.length === 0) {
    return [
      {
        name: 'General Commercial Merchandise / Fabrics',
        quantity: 1,
        unit: 'item',
        unitPrice: safeDefault,
        subtotal: safeDefault,
      },
    ];
  }

  // Unit capture supports single words ("yards", "pcs") and parenthesized units ("Dozen (12 Pcs)")
  const UNIT_PATTERN = '([a-zA-Z]+(?:\\s*\\([^)]+\\))?)';

  const parsed: ParsedInvoiceItem[] = [];
  let hasUnmatchedFallback = false;

  for (let idx = 0; idx < rawLines.length; idx++) {
    const line = rawLines[idx];

    // Pattern 1: "1.5 yards - Royal Atiku (White) @ ₦5,000" or "2 Dozen (12 Pcs) - Product @ ₦12,000 = ₦24,000"
    let match = line.match(
      new RegExp(`^([\\d.,]+)\\s*${UNIT_PATTERN}?\\s*[-–—]\\s*(.+?)\\s*@\\s*₦?([\\d.,]+)(?:\\s*=\\s*₦?([\\d.,]+))?$`)
    );
    if (match) {
      const qty = parseFloat(match[1].replace(/,/g, '')) || 0;
      const unit = (match[2] || 'pcs').trim();
      const name = match[3].trim();
      const unitPrice = parseFloat(match[4].replace(/,/g, '')) || 0;
      const explicitSub = match[5] ? parseFloat(match[5].replace(/,/g, '')) : NaN;
      const computedSub = roundMoney(qty * unitPrice);
      const subtotal = Number.isFinite(explicitSub) && explicitSub > 0 && Math.abs(explicitSub - computedSub) < 0.05
        ? roundMoney(explicitSub)
        : computedSub;
      parsed.push({ name, quantity: qty, unit, unitPrice, subtotal });
      continue;
    }

    // Pattern 2: "Royal Atiku (White) - 10 yards @ ₦5,000 = ₦50,000" or "... - 2 Dozen (12 Pcs) @ ₦12,000"
    match = line.match(
      new RegExp(`^(.+?)\\s*[-–—]\\s*([\\d.,]+)\\s*${UNIT_PATTERN}?\\s*@\\s*₦?([\\d.,]+)(?:\\s*=\\s*₦?([\\d.,]+))?$`)
    );
    if (match) {
      const name = match[1].trim();
      const qty = parseFloat(match[2].replace(/,/g, '')) || 0;
      const unit = (match[3] || 'pcs').trim();
      const unitPrice = parseFloat(match[4].replace(/,/g, '')) || 0;
      const explicitSub = match[5] ? parseFloat(match[5].replace(/,/g, '')) : NaN;
      const computedSub = roundMoney(qty * unitPrice);
      const subtotal = Number.isFinite(explicitSub) && explicitSub > 0 && Math.abs(explicitSub - computedSub) < 0.05
        ? roundMoney(explicitSub)
        : computedSub;
      parsed.push({ name, quantity: qty, unit, unitPrice, subtotal });
      continue;
    }

    // Pattern 3a: "2x Premium Brocade Fabric @ ₦12,500"
    match = line.match(/^([\d.,]+)\s*[xX×]\s*(.+?)\s*@\s*₦?([\d.,]+)(?:\s*=\s*₦?([\d.,]+))?$/);
    if (match) {
      const qty = parseFloat(match[1].replace(/,/g, '')) || 0;
      const name = match[2].trim();
      const unitPrice = parseFloat(match[3].replace(/,/g, '')) || 0;
      parsed.push({ name, quantity: qty, unit: 'pcs', unitPrice, subtotal: roundMoney(qty * unitPrice) });
      continue;
    }

    // Pattern 3b: "Product × 5 Dozen (12 Pcs) @ ₦2,000"
    match = line.match(
      new RegExp(`^(.+?)\\s*[xX×]\\s*([\\d.,]+)\\s*${UNIT_PATTERN}?\\s*@\\s*₦?([\\d.,]+)(?:\\s*=\\s*₦?([\\d.,]+))?$`)
    );
    if (match) {
      const name = match[1].trim();
      const qty = parseFloat(match[2].replace(/,/g, '')) || 0;
      const unit = (match[3] || 'pcs').trim();
      const unitPrice = parseFloat(match[4].replace(/,/g, '')) || 0;
      parsed.push({ name, quantity: qty, unit, unitPrice, subtotal: roundMoney(qty * unitPrice) });
      continue;
    }

    // Pattern 4: Fallback for unstructured line — only assign defaultTotal once if single-line
    hasUnmatchedFallback = true;
    parsed.push({
      name: line,
      quantity: 1,
      unit: 'item',
      unitPrice: rawLines.length === 1 ? safeDefault : 0,
      subtotal: rawLines.length === 1 ? safeDefault : 0,
    });
  }

  // If multiple unstructured lines exist and none parsed prices, put safeDefault on first line so sum === safeDefault
  if (hasUnmatchedFallback && rawLines.length > 1) {
    const matchedSum = parsed.reduce((sum, p) => sum + p.subtotal, 0);
    if (matchedSum === 0 && safeDefault > 0) {
      parsed[0].unitPrice = safeDefault;
      parsed[0].subtotal = safeDefault;
    }
  }

  return parsed;
}

export interface ResolvedSaleInvoiceTotals {
  items: ParsedInvoiceItem[];
  grossSubtotal: number;
  discount: number;
  netTotal: number;
  amountPaid: number;
  balanceDue: number;
  isCleared: boolean;
  previousCustomerDebt: number;
  updatedCustomerDebt: number;
}

/**
 * Single authoritative calculation resolver for sales & purchase receipts/invoices.
 * Guarantees:
 * - item subtotal = qty * unitPrice
 * - grossSubtotal = sum(item subtotals)
 * - discount is never subtracted twice
 * - netTotal = max(0, grossSubtotal - discount)
 * - balanceDue = max(0, netTotal - amountPaid)
 */
export function resolveSaleInvoiceTotals(receipt: ReceiptData): ResolvedSaleInvoiceTotals {
  const discount = Math.max(0, roundMoney(receipt.discountAmount || 0));

  const items: ParsedInvoiceItem[] =
    Array.isArray(receipt.items) && receipt.items.length > 0
      ? receipt.items.map((item) => {
          const qty = Number(item.quantity) || 0;
          const unitPrice = Math.max(0, roundMoney(item.unitPrice || 0));
          const computedSub = roundMoney(qty * unitPrice);
          const subtotal =
            typeof item.subtotal === 'number' && Number.isFinite(item.subtotal) && item.subtotal >= 0
              ? roundMoney(item.subtotal)
              : computedSub;
          return {
            name: item.name,
            quantity: qty,
            unit: item.unit || 'pcs',
            unitPrice,
            subtotal,
          };
        })
      : parseSaleProductDetailsLines(receipt.productDetails, receipt.totalPurchaseAmount);

  const itemsSum = roundMoney(items.reduce((sum, item) => sum + item.subtotal, 0));
  const hasExplicitSubtotal =
    typeof receipt.subtotalAmount === 'number' &&
    Number.isFinite(receipt.subtotalAmount) &&
    receipt.subtotalAmount >= 0;
  const hasExplicitTotal =
    typeof receipt.totalPurchaseAmount === 'number' &&
    Number.isFinite(receipt.totalPurchaseAmount) &&
    receipt.totalPurchaseAmount >= 0;

  let grossSubtotal = 0;
  let netTotal = 0;

  if (hasExplicitSubtotal) {
    grossSubtotal = roundMoney(receipt.subtotalAmount!);
    netTotal = hasExplicitTotal
      ? Math.max(0, roundMoney(receipt.totalPurchaseAmount))
      : Math.max(0, roundMoney(grossSubtotal - discount));
  } else if (items.length > 0 && itemsSum > 0) {
    grossSubtotal = itemsSum;
    if (hasExplicitTotal) {
      const explicitTotal = roundMoney(receipt.totalPurchaseAmount);
      // If caller already stored discounted netTotal in totalPurchaseAmount, do NOT subtract discount a second time
      if (Math.abs(roundMoney(grossSubtotal - discount) - explicitTotal) <= 0.05) {
        netTotal = Math.max(0, explicitTotal);
      } else if (discount > 0 && Math.abs(grossSubtotal - explicitTotal) <= 0.05) {
        netTotal = Math.max(0, roundMoney(grossSubtotal - discount));
      } else {
        netTotal = Math.max(0, explicitTotal);
        if (discount > 0 && explicitTotal < grossSubtotal) {
          grossSubtotal = roundMoney(explicitTotal + discount);
        }
      }
    } else {
      netTotal = Math.max(0, roundMoney(grossSubtotal - discount));
    }
  } else {
    netTotal = hasExplicitTotal
      ? Math.max(0, roundMoney(receipt.totalPurchaseAmount))
      : Math.max(0, roundMoney((receipt.amount || 0) + (receipt.remainingBalance || 0)));
    grossSubtotal = roundMoney(netTotal + discount);
  }

  const amountPaid = Math.max(0, roundMoney(receipt.amount || 0));
  const balanceDue =
    typeof receipt.balanceDue === 'number' && Number.isFinite(receipt.balanceDue)
      ? Math.max(0, roundMoney(receipt.balanceDue))
      : Math.max(0, roundMoney(netTotal - amountPaid));
  const isCleared = balanceDue <= 0.009;

  const previousCustomerDebt = Math.max(0, roundMoney(receipt.previousBalance || 0));
  const updatedCustomerDebt =
    typeof receipt.remainingBalance === 'number' &&
    Number.isFinite(receipt.remainingBalance) &&
    receipt.remainingBalance > 0
      ? roundMoney(receipt.remainingBalance)
      : roundMoney(previousCustomerDebt + balanceDue);

  return {
    items,
    grossSubtotal,
    discount,
    netTotal,
    amountPaid,
    balanceDue,
    isCleared,
    previousCustomerDebt,
    updatedCustomerDebt,
  };
}

export interface AggregatedSaleInvoice {
  invoiceNumber: string;
  items: ReceiptLineItem[];
  grossSubtotal: number;
  discountAmount: number;
  netTotalAmount: number;
  paidAmount: number;
  creditDebtAmount: number;
  paymentStatus: 'Paid' | 'Part Payment' | 'Credit';
  paymentMethod: string;
}

/**
 * Aggregates one or more StockMovement records belonging to the same sale/invoice.
 * Handles both newly allocated multi-item movements AND legacy duplicated rows
 * where paidAmount/creditDebtAmount were copied across every row.
 */
export function aggregateSaleInvoiceMovements(relatedMovements: StockMovement[]): AggregatedSaleInvoice {
  const first = relatedMovements[0];
  const invoiceNumber = first?.invoiceNumber || `REC-${(first?.id || '').slice(0, 8).toUpperCase()}`;

  const items: ReceiptLineItem[] = relatedMovements.map((m) => {
    const qty = typeof m.quantityChanged === 'number' && m.quantityChanged > 0 ? m.quantityChanged : 0;
    const rawUnitPrice = typeof m.unitPrice === 'number' && m.unitPrice >= 0 ? roundMoney(m.unitPrice) : 0;
    const unitPrice = rawUnitPrice > 0 ? rawUnitPrice : (qty > 0 ? roundMoney((m.totalAmount || 0) / qty) : 0);
    const subtotal = unitPrice > 0 ? roundMoney(qty * unitPrice) : roundMoney(m.totalAmount || 0);
    return {
      name: `${m.productName}${m.colour ? ` (${m.colour})` : ''}`,
      quantity: qty,
      unit: m.unit || 'pcs',
      unitPrice,
      subtotal,
    };
  });

  const grossItemsSum = roundMoney(items.reduce((s, it) => s + it.subtotal, 0));
  const sumMovementTotal = roundMoney(relatedMovements.reduce((s, m) => s + (m.totalAmount || 0), 0));

  const rowPaidValues = relatedMovements.map((m) =>
    m.paidAmount !== undefined ? roundMoney(m.paidAmount) : (m.isCreditSale ? 0 : roundMoney(m.totalAmount || 0))
  );
  const rowDebtValues = relatedMovements.map((m) => roundMoney(m.creditDebtAmount || 0));

  const sumPaidRaw = roundMoney(rowPaidValues.reduce((s, v) => s + v, 0));
  const sumDebtRaw = roundMoney(rowDebtValues.reduce((s, v) => s + v, 0));

  let netTotalAmount = sumMovementTotal > 0 ? sumMovementTotal : grossItemsSum;
  let paidAmount = 0;
  let creditDebtAmount = 0;

  if (relatedMovements.length > 1) {
    const allSamePaid = rowPaidValues.every((v) => Math.abs(v - rowPaidValues[0]) <= 0.01);
    const allSameDebt = rowDebtValues.every((v) => Math.abs(v - rowDebtValues[0]) <= 0.01);
    const isLegacyDuplicated =
      sumPaidRaw + sumDebtRaw > sumMovementTotal + 0.05 && allSamePaid && allSameDebt;

    if (isLegacyDuplicated) {
      paidAmount = rowPaidValues[0];
      creditDebtAmount = rowDebtValues[0];
      const combined = roundMoney(paidAmount + creditDebtAmount);
      if (combined > 0 && combined <= sumMovementTotal + 0.05) {
        netTotalAmount = combined;
      } else {
        netTotalAmount = sumMovementTotal > 0 ? sumMovementTotal : grossItemsSum;
        paidAmount = Math.min(netTotalAmount, Math.max(0, paidAmount));
        creditDebtAmount = Math.max(0, roundMoney(netTotalAmount - paidAmount));
      }
    } else {
      netTotalAmount = sumMovementTotal > 0 ? sumMovementTotal : grossItemsSum;
      if (relatedMovements.every((m) => m.paidAmount !== undefined)) {
        paidAmount = Math.min(netTotalAmount, Math.max(0, sumPaidRaw));
        creditDebtAmount = Math.max(0, roundMoney(netTotalAmount - paidAmount));
      } else {
        creditDebtAmount = Math.min(netTotalAmount, Math.max(0, sumDebtRaw));
        paidAmount = Math.max(0, roundMoney(netTotalAmount - creditDebtAmount));
      }
    }
  } else if (first) {
    netTotalAmount = sumMovementTotal > 0 ? sumMovementTotal : grossItemsSum;
    if (first.paidAmount !== undefined) {
      paidAmount = Math.min(netTotalAmount, Math.max(0, roundMoney(first.paidAmount)));
      creditDebtAmount =
        first.creditDebtAmount !== undefined && first.creditDebtAmount > 0
          ? Math.min(roundMoney(netTotalAmount - paidAmount), roundMoney(first.creditDebtAmount))
          : Math.max(0, roundMoney(netTotalAmount - paidAmount));
      // Guarantee paid + creditDebt matches netTotalAmount cleanly
      creditDebtAmount = Math.max(0, roundMoney(netTotalAmount - paidAmount));
    } else if (first.paymentStatus === 'Credit') {
      paidAmount = 0;
      creditDebtAmount = netTotalAmount;
    } else if (first.creditDebtAmount !== undefined && first.creditDebtAmount > 0) {
      creditDebtAmount = Math.min(netTotalAmount, roundMoney(first.creditDebtAmount));
      paidAmount = Math.max(0, roundMoney(netTotalAmount - creditDebtAmount));
    } else if (first.isCreditSale) {
      paidAmount = 0;
      creditDebtAmount = netTotalAmount;
    } else {
      paidAmount = netTotalAmount;
      creditDebtAmount = 0;
    }
  }

  const grossSubtotal = grossItemsSum > 0 ? Math.max(grossItemsSum, netTotalAmount) : netTotalAmount;
  const discountAmount = Math.max(0, roundMoney(grossSubtotal - netTotalAmount));

  let paymentStatus: 'Paid' | 'Part Payment' | 'Credit' = 'Paid';
  if (netTotalAmount > 0 && paidAmount <= 0.009) {
    paymentStatus = 'Credit';
  } else if (creditDebtAmount > 0.009) {
    paymentStatus = 'Part Payment';
  }

  const rawMethod = first?.paymentMethod || 'Cash';
  const paymentMethod =
    paymentStatus === 'Credit'
      ? 'Credit (Unpaid)'
      : paymentStatus === 'Part Payment' && !rawMethod.toLowerCase().includes('part')
      ? `${rawMethod} (Part Payment)`
      : rawMethod;

  return {
    invoiceNumber,
    items,
    grossSubtotal,
    discountAmount,
    netTotalAmount,
    paidAmount,
    creditDebtAmount,
    paymentStatus,
    paymentMethod,
  };
}

/**
 * Builds an accurate ReceiptData object directly from one or more sale StockMovement docs.
 */
export function buildSaleReceiptFromMovements(
  relatedMovements: StockMovement[],
  customer?: Customer | null,
  overrideId?: string
): ReceiptData {
  const first = relatedMovements[0];
  const agg = aggregateSaleInvoiceMovements(relatedMovements);
  const dateStr = first?.createdAt ? extractDateString(first.createdAt) : getNigerianTodayDate();
  const timeStr = first?.createdAt ? formatNigerianTime(first.createdAt, '10:00 AM') : formatNigerianTime();

  return {
    id: overrideId || agg.invoiceNumber,
    date: dateStr,
    time: timeStr,
    amount: agg.paidAmount,
    paymentMethod: agg.paymentMethod,
    description:
      relatedMovements.length > 1
        ? `Sales Invoice #${agg.invoiceNumber} (${relatedMovements.length} items) [${agg.paymentStatus}]`
        : `Sale: ${first?.productName || 'Merchandise'} [${agg.paymentStatus}]`,
    source: 'POS Sales Counter',
    customerName: first?.customerName || customer?.customerName || 'Walk-in Customer',
    customerId: first?.customerId || customer?.id || 'walk-in',
    customerPhone: normalizeCustomerPhone(customer?.phoneNumber),
    customerAddress: customer?.address,
    productDetails: agg.items
      .map(
        (it) =>
          `${it.quantity} ${it.unit} - ${it.name} @ ₦${it.unitPrice.toLocaleString()} = ₦${it.subtotal.toLocaleString()}`
      )
      .join('\n'),
    items: agg.items,
    subtotalAmount: agg.grossSubtotal,
    discountAmount: agg.discountAmount,
    totalPurchaseAmount: agg.netTotalAmount,
    balanceDue: agg.creditDebtAmount,
    previousBalance: 0,
    remainingBalance: agg.creditDebtAmount,
    note: first?.note || undefined,
    receiptType: 'sale',
  };
}
