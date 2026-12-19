import React, { useState, useEffect, useRef } from 'react';
import { Customer, DebtPayment, DebtAdjustment, StockMovement, ReceiptData } from '../types';
import { ReceiptModal } from './ReceiptModal';
import { recordCustomerDebtPayment } from '../services/debtPaymentService';
import { auth } from '../firebase';
import {
  computeCustomerDebtAccountMetrics,
  computeDebtStatusLabel,
  deduplicateRecordsById,
  normalizeCustomerPhone,
  roundCurrency,
} from '../utils/debtReceiptSync';
import { buildSaleReceiptFromMovements } from '../utils/saleReceiptBuilder';
import { extractDateString, formatNigerianTime, getNigerianTodayDate } from '../utils/profitLossCalculator';
import {
  X,
  User,
  Phone,
  MapPin,
  AlertCircle,
  Calendar,
  Hash,
  ShieldCheck,
  CheckCircle2,
  Receipt,
  FileText,
  Clock,
  CreditCard,
  PlusCircle,
  Copy,
  Check,
  Printer,
  Eye,
  ShoppingBag,
  Banknote,
  Tag
} from 'lucide-react';

interface CustomerDetailModalProps {
  customer: Customer | null;
  onClose: () => void;
  onEdit: (customer: Customer) => void;
  payments?: DebtPayment[];
  adjustments?: DebtAdjustment[];
  stockMovements?: StockMovement[];
  userId?: string;
}

export const CustomerDetailModal: React.FC<CustomerDetailModalProps> = ({
  customer,
  onClose,
  onEdit,
  payments = [],
  adjustments = [],
  stockMovements = [],
  userId,
}) => {
  const [activeTab, setActiveTab] = useState<'purchases' | 'transactions' | 'profile'>('purchases');
  const [transactionSubTab, setTransactionSubTab] = useState<'payments' | 'adjustments'>('payments');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [selectedReceipt, setSelectedReceipt] = useState<ReceiptData | null>(null);
  const [receiptDefaultFormat, setReceiptDefaultFormat] = useState<'58mm' | 'a4'>('58mm');
  const userSelectedTabRef = useRef(false);
  const lastCustomerIdRef = useRef<string | null>(null);

  // Quick Pay Debt Modal State
  const [isPayModalOpen, setIsPayModalOpen] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'Cash' | 'Transfer' | 'POS'>('Cash');
  const [payNote, setPayNote] = useState('');
  const [payLoading, setPayLoading] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const payLockRef = useRef<boolean>(false);

  useEffect(() => {
    if (!customer) {
      lastCustomerIdRef.current = null;
      userSelectedTabRef.current = false;
      return;
    }

    if (lastCustomerIdRef.current !== customer.id) {
      lastCustomerIdRef.current = customer.id;
      userSelectedTabRef.current = false;
    }

    if (userSelectedTabRef.current) return;

    const cId = customer.id;
    const norm = (s?: string) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const cNorm = norm(customer.customerName);

    const hasSales = stockMovements.some(
      (m) =>
        m.type === 'sale' &&
        (m.customerId ? m.customerId === cId : Boolean(m.customerName && cNorm && norm(m.customerName) === cNorm))
    );
    const hasAdj = adjustments.some(
      (a) =>
        a.customerId ? a.customerId === cId : Boolean(a.customerName && cNorm && norm(a.customerName) === cNorm)
    );
    const hasPay = payments.some(
      (p) =>
        p.customerId ? p.customerId === cId : Boolean(p.customerName && cNorm && norm(p.customerName) === cNorm)
    );

    if (!hasSales && (hasAdj || (customer.outstandingDebt || 0) > 0)) {
      setActiveTab('transactions');
      setTransactionSubTab('adjustments');
    } else if (!hasSales && hasPay) {
      setActiveTab('transactions');
      setTransactionSubTab('payments');
    } else {
      setActiveTab('purchases');
      setTransactionSubTab('payments');
    }
  }, [customer?.id, customer?.outstandingDebt, adjustments.length, payments.length, stockMovements.length]);

  if (!customer) return null;

  const custId = customer.id;
  const normalize = (str?: string) => (str || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const custNormalized = normalize(customer.customerName);

  // Match stock movements strictly by ID when present, with normalized name fallback for legacy rows
  const matchesCustomer = (m: StockMovement) => {
    if (m.customerId) return m.customerId === custId;
    if (m.customerName && custNormalized && normalize(m.customerName) === custNormalized) return true;
    return false;
  };

  const matchesAdjustment = (a: DebtAdjustment) => {
    if (a.customerId) return a.customerId === custId;
    if (a.customerName && custNormalized && normalize(a.customerName) === custNormalized) return true;
    return false;
  };

  // 1. Actual Itemized Purchases (Real stock movements of type 'sale' matching this customer)
  const customerPurchases = stockMovements
    .filter((m) => m.type === 'sale' && matchesCustomer(m))
    .map((m) => ({
      id: m.id,
      createdAt: m.createdAt || new Date().toISOString(),
      productName: m.productName || 'General Merchandise',
      sku: m.sku,
      quantityChanged: m.quantityChanged || 1,
      unit: m.unit || 'pcs',
      unitPrice: m.unitPrice || m.totalAmount || 0,
      totalAmount: m.totalAmount || ((m.quantityChanged || 1) * (m.unitPrice || 0)),
      paymentMethod: m.paymentMethod || 'Cash',
      isCreditSale: m.isCreditSale,
      creditDebtAmount: m.creditDebtAmount,
      paidAmount: m.paidAmount,
      note: m.note,
      sourceMovement: m,
    }))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  // Historical / Opening Summary (kept separate from real itemized purchases and itemless debt additions)
  const historicalTotal = customer.totalPurchase || 0;
  const manualAdjustmentsSum = adjustments
    .filter(matchesAdjustment)
    .reduce((sum, a) => sum + (a.amount || 0), 0);
  const hasHistoricalOpening = historicalTotal > manualAdjustmentsSum && customerPurchases.length === 0;

  const getPaymentStatus = (p: { totalAmount: number; isCreditSale?: boolean; creditDebtAmount?: number; paidAmount?: number; paymentMethod?: string }) => {
    const total = p.totalAmount;
    const creditDebt = p.creditDebtAmount ?? (p.isCreditSale ? total : 0);
    const paid = p.paidAmount !== undefined ? p.paidAmount : Math.max(0, total - creditDebt);

    if (!p.isCreditSale || creditDebt <= 0 || (p.paymentMethod !== 'Credit' && paid >= total)) {
      return { label: 'Paid', badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' };
    } else if (paid > 0 && paid < total) {
      return { label: 'Partially Paid', badgeClass: 'bg-blue-500/15 text-blue-300 border-blue-500/30' };
    } else {
      return { label: 'Credit', badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30' };
    }
  };

  // 2. Build deduplicated audit items for Debt Additions (chronological oldest-first for FIFO status calculation)
  const creditSalesAsAdditions = deduplicateRecordsById(
    stockMovements
      .filter((m) => m.type === 'sale' && matchesCustomer(m) && (m.isCreditSale || (m.creditDebtAmount ?? 0) > 0))
      .map((m) => ({
        id: `sale-add-${m.id}`,
        createdAt: m.createdAt || new Date().toISOString(),
        date: m.createdAt ? extractDateString(m.createdAt) : getNigerianTodayDate(),
        time: m.createdAt ? formatNigerianTime(m.createdAt, '00:00') : '00:00',
        productName: m.productName,
        quantity: m.quantityChanged,
        unit: m.unit,
        unitPrice: m.unitPrice || 0,
        amount: m.creditDebtAmount !== undefined ? m.creditDebtAmount : m.totalAmount,
        reason: m.note || `Credit sale for ${m.productName} (${m.quantityChanged} ${m.unit})`,
        type: 'credit_sale' as const,
      }))
  );

  const manualAdjustments = deduplicateRecordsById(
    adjustments
      .filter(matchesAdjustment)
      .map((a) => ({
        id: a.id,
        createdAt: a.createdAt || (a.date ? `${a.date}T00:00:00.000Z` : new Date().toISOString()),
        date: a.date || (a.createdAt ? extractDateString(a.createdAt) : getNigerianTodayDate()),
        time: a.createdAt ? formatNigerianTime(a.createdAt, '00:00') : '00:00',
        productName: 'Debt Added (Without Items)',
        quantity: 1,
        unit: 'entry',
        unitPrice: a.amount,
        amount: a.amount,
        reason: a.reason || 'Debt added without items',
        type: 'manual_adjustment' as const,
      }))
  );

  const allAdditionsChronological = deduplicateRecordsById([
    ...creditSalesAsAdditions,
    ...manualAdjustments,
  ]).sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  // 3. Single Source of Truth for Payments (debt_payments collection)
  const rawPayments = payments
    .filter((p) => {
      if (p.customerId) return p.customerId === custId;
      if (p.customerName && custNormalized && normalize(p.customerName) === custNormalized) return true;
      return false;
    })
    .map((p) => {
      const paymentSaleId = p.saleId || (p as any).sale_id || (p as any).saleID;

      // 1. Explicit check: Is this payment marked as historical customer opening payment?
      // Matches the customer's standalone opening payment (dated Nov 1, 2026, marked historical, or opening note)
      const isExplicitHistorical = Boolean(
        paymentSaleId === 'historical' ||
        p.id.includes('historical') ||
        p.id === `init-pay-${custId}` ||
        (p.date && p.date.startsWith('2026-11-01')) ||
        (p.createdAt && p.createdAt.startsWith('2026-11-01')) ||
        (p.note && /historical|opening balance|customer opening/i.test(p.note))
      );

      // 2. Explicit transaction relationship to an actual itemized customer sale
      const matchedSale = !isExplicitHistorical
        ? customerPurchases.find((s) => {
            // Direct saleId match with sale ID or source movement ID
            if (paymentSaleId && paymentSaleId !== 'historical' && (s.id === paymentSaleId || s.sourceMovement?.id === paymentSaleId)) {
              return true;
            }
            // Generated initial sale payment ID (e.g. init-pay-${saleId})
            if (p.id === `init-pay-${s.id}` || p.id === s.id || (s.id && p.id.includes(s.id))) {
              return true;
            }
            // Match payment note explicitly citing the sale ID or specific product name
            if (p.note && (p.note.includes(s.id) || (s.productName && p.note.toLowerCase().includes(s.productName.toLowerCase())))) {
              return true;
            }
            // Match payment dated on the same day as the sale with initial sale payment flag
            if (p.date && s.createdAt && p.date === s.createdAt.slice(0, 10) && Boolean(p.isInitialSalePayment)) {
              return true;
            }
            return false;
          }) ||
          stockMovements.find((m) => {
            if (m.type !== 'sale') return false;
            if (paymentSaleId && paymentSaleId !== 'historical' && m.id === paymentSaleId) return true;
            if (p.id === `init-pay-${m.id}` || p.id === m.id || (m.id && p.id.includes(m.id))) return true;
            if (p.note && (p.note.includes(m.id) || (m.productName && p.note.toLowerCase().includes(m.productName.toLowerCase())))) return true;
            return false;
          })
        : undefined;

      // Explicit Sale Payment classification
      // MUST have an explicit relationship to an actual itemized sale, AND must not be the historical opening payment
      const isSalePayment = !isExplicitHistorical && Boolean(
        matchedSale ||
        (paymentSaleId && paymentSaleId !== 'historical' && (customerPurchases.some(s => s.id === paymentSaleId) || stockMovements.some(m => m.type === 'sale' && m.id === paymentSaleId))) ||
        (p.note && /for sale of|bakinless/i.test(p.note)) ||
        (p.id.startsWith('init-pay-') && !p.id.includes('historical') && p.id !== `init-pay-${custId}`)
      );

      // Explicit Historical Opening Payment classification
      const isHistorical = isExplicitHistorical || (!isSalePayment && Boolean(
        paymentSaleId === 'historical' ||
        p.id.includes('historical') ||
        p.id === `init-pay-${custId}` ||
        Boolean(p.isInitialSalePayment)
      ));

      // SALE PAYMENT is evaluated first to ensure verified sale relationships are never misclassified
      const description = isSalePayment
        ? 'SALE PAYMENT'
        : isHistorical
        ? 'HISTORICAL OPENING PAYMENT'
        : 'DEBT RECOVERY SETTLEMENT';

      const source = isSalePayment
        ? (matchedSale ? `Sale: ${matchedSale.productName}` : 'Original Sale Payment')
        : isHistorical
        ? 'Historical Opening Balance'
        : 'Debt Recovery Settlement';

      const productDetails = isSalePayment && matchedSale
        ? `${matchedSale.productName} - ${matchedSale.quantityChanged} ${matchedSale.unit} @ ₦${Number(matchedSale.unitPrice).toLocaleString()}`
        : isSalePayment
        ? p.note || 'Itemized sale payment'
        : isHistorical
        ? 'Initial upfront payment recorded for historical opening balance'
        : p.note || 'Debt settlement payment';

      return {
        id: p.id,
        createdAt: p.createdAt || new Date().toISOString(),
        date: p.date || (p.createdAt ? extractDateString(p.createdAt) : getNigerianTodayDate()),
        time: p.createdAt ? formatNigerianTime(p.createdAt, '00:00') : '00:00',
        amount: p.amount,
        paymentMethod: p.paymentMethod || 'Cash',
        description,
        source,
        productDetails,
        note: p.note || (isHistorical ? 'Initial upfront payment recorded for historical opening balance' : isSalePayment ? 'Initial payment for itemized sale' : 'Payment received'),
        type: isHistorical || isSalePayment ? ('initial_sale' as const) : ('debt_payment' as const),
        saleId: paymentSaleId || (matchedSale ? matchedSale.id : undefined),
        isHistorical,
        isSalePayment,
      };
    });

  // Strict deduplication by payment ID
  const uniquePayMap = new Map();
  for (const item of rawPayments) {
    if (!uniquePayMap.has(item.id)) {
      uniquePayMap.set(item.id, item);
    }
  }
  const allCustomerPaymentsUnsorted = Array.from(uniquePayMap.values());

  const chronologicalPayments = [...allCustomerPaymentsUnsorted].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );

  let cumulativePaid = 0;
  const itemizedPurchasesTotal = customerPurchases.reduce((sum, m) => sum + m.totalAmount, 0);
  const storedDebt = Math.max(0, Number(customer.outstandingDebt || 0));
  const totalRawPaymentsSum = allCustomerPaymentsUnsorted.reduce((s, p) => s + (p.amount || 0), 0);

  const totalPurchases = Math.max(
    historicalTotal,
    itemizedPurchasesTotal,
    storedDebt + totalRawPaymentsSum
  );
  const paymentReceiptMap = new Map();

  for (const p of chronologicalPayments) {
    const prevCumulative = cumulativePaid;
    cumulativePaid += p.amount;

    if (p.isHistorical || p.isSalePayment) {
      paymentReceiptMap.set(p.id, {
        previousBalance: totalPurchases,
        remainingBalance: Math.max(0, totalPurchases - p.amount),
      });
    } else {
      const prevBal = Math.max(0, totalPurchases - prevCumulative);
      const remBal = Math.max(0, totalPurchases - cumulativePaid);
      paymentReceiptMap.set(p.id, {
        previousBalance: prevBal,
        remainingBalance: remBal,
      });
    }
  }

  const allCustomerPayments = allCustomerPaymentsUnsorted.map((p) => {
    const balances = paymentReceiptMap.get(p.id) || { previousBalance: totalPurchases, remainingBalance: storedDebt };
    return {
      ...p,
      ...balances,
    };
  }).sort((a, b) => new Date(b.createdAt || b.date).getTime() - new Date(a.createdAt || a.date).getTime());

  const totalPaymentsAmount = allCustomerPayments.reduce((sum, p) => sum + (p.amount || 0), 0);
  const calculatedOutstandingDebt = storedDebt;

  const hasDebt = calculatedOutstandingDebt > 0;
  const upfrontDirectPaid = allCustomerPayments.filter(p => p.isHistorical || p.isSalePayment).reduce((sum, p) => sum + p.amount, 0);

  const handleCopy = (id: string) => {
    navigator.clipboard?.writeText(id);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleQuickPaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customer || payLoading || payLockRef.current) return;
    setPayError(null);

    const amount = roundCurrency(parseFloat(payAmount));
    if (!Number.isFinite(amount) || amount <= 0) {
      setPayError('Please enter a valid payment amount greater than zero.');
      return;
    }

    const cleanOutstandingDebt = roundCurrency(calculatedOutstandingDebt);
    if (amount > cleanOutstandingDebt) {
      setPayError(`Payment amount (₦${amount.toLocaleString()}) cannot exceed outstanding debt of ₦${cleanOutstandingDebt.toLocaleString()}.`);
      return;
    }

    const currentUserId = userId || auth.currentUser?.uid;
    if (!currentUserId) {
      setPayError('User session not found. Please log in again.');
      return;
    }

    payLockRef.current = true;
    setPayLoading(true);
    try {
      const recordedPayment = await recordCustomerDebtPayment(currentUserId, {
        customerId: customer.id,
        customerName: customer.customerName,
        amount,
        paymentMethod: payMethod,
        date: getNigerianTodayDate(),
        note: payNote.trim() || `Debt payment received via ${payMethod}`,
      });

      const accountMetrics = computeCustomerDebtAccountMetrics(
        customer,
        payments,
        adjustments,
        stockMovements
      );
      const prevBal = roundCurrency(calculatedOutstandingDebt);
      const remBal = Math.max(0, roundCurrency(prevBal - amount));
      const origDebt = Math.max(
        accountMetrics.originalDebt,
        roundCurrency(remBal + accountMetrics.paymentsMade + amount)
      );
      const totalPaidAfter = Math.max(0, roundCurrency(origDebt - remBal));
      const isItemlessAccount =
        creditSalesAsAdditions.length === 0 &&
        (manualAdjustments.length > 0 || customerPurchases.length === 0);

      const receiptData: ReceiptData = {
        id: recordedPayment.id,
        date: recordedPayment.date,
        time: formatNigerianTime(),
        amount: roundCurrency(recordedPayment.amount),
        paymentMethod: recordedPayment.paymentMethod,
        description: 'DEBT RECOVERY SETTLEMENT',
        source: 'Debt Recovery Settlement',
        customerName: customer.customerName,
        customerId: customer.id,
        customerPhone: normalizeCustomerPhone(customer.phoneNumber),
        customerAddress: customer.address,
        productDetails: isItemlessAccount
          ? undefined
          : payNote.trim() || 'Debt settlement payment received',
        totalPurchaseAmount: origDebt,
        previousBalance: prevBal,
        remainingBalance: remBal,
        note: payNote.trim(),
        receiptType: 'debt_recovery',
        originalDebtAmount: origDebt,
        totalPaymentsMade: totalPaidAfter,
        paymentStatusLabel: computeDebtStatusLabel(remBal, totalPaidAfter),
        isWithoutItems: isItemlessAccount,
      };

      setReceiptDefaultFormat('58mm');
      setSelectedReceipt(receiptData);
      setIsPayModalOpen(false);
      setPayAmount('');
      setPayNote('');
    } catch (err: any) {
      setPayError(err?.message || 'Failed to record debt payment.');
    } finally {
      payLockRef.current = false;
      setPayLoading(false);
    }
  };

  const totalAdditionsAmount = allAdditionsChronological.reduce((sum, a) => sum + (a.amount || 0), 0);
  const debtOnlyPaymentsAmount = allCustomerPayments
    .filter((p) => !p.isSalePayment && !p.isHistorical)
    .reduce((sum, p) => sum + (p.amount || 0), 0);

  // FIFO allocation of payments across opening debt and each debt addition (chronological oldest-first)
  const openingDebtPortion = Math.max(0, (calculatedOutstandingDebt + debtOnlyPaymentsAmount) - totalAdditionsAmount);
  const grossDebtPool = openingDebtPortion + totalAdditionsAmount;
  let remainingSettledPool = Math.max(0, grossDebtPool - calculatedOutstandingDebt);

  // Settle any pre-existing opening balance first
  if (openingDebtPortion > 0) {
    const settledOpening = Math.min(openingDebtPortion, remainingSettledPool);
    remainingSettledPool = Math.max(0, remainingSettledPool - settledOpening);
  }

  const allAdditionsWithStatusChronological = allAdditionsChronological.map((entry) => {
    const paidTowardsEntry = Math.min(entry.amount, remainingSettledPool);
    remainingSettledPool = Math.max(0, remainingSettledPool - paidTowardsEntry);
    const remainingOnEntry = Math.max(0, entry.amount - paidTowardsEntry);

    let paymentStatus: 'Unpaid' | 'Partially Paid' | 'Settled in Full';
    if (remainingOnEntry <= 0.009 || calculatedOutstandingDebt <= 0.009) {
      paymentStatus = 'Settled in Full';
    } else if (paidTowardsEntry > 0.009) {
      paymentStatus = 'Partially Paid';
    } else {
      paymentStatus = 'Unpaid';
    }

    return {
      ...entry,
      paidTowardsEntry,
      remainingOnEntry: calculatedOutstandingDebt <= 0.009 ? 0 : remainingOnEntry,
      paymentStatus,
    };
  });

  // Sort newest first so recently added debts appear at the top immediately
  const allAdditions = [...allAdditionsWithStatusChronological].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  const outstandingAdditions = allAdditions.filter((a) => a.remainingOnEntry > 0.009);

  const openDebtReceiptForCustomer = (entry?: (typeof allAdditions)[number]) => {
    const accountMetrics = computeCustomerDebtAccountMetrics(
      customer,
      payments,
      adjustments,
      stockMovements
    );

    const originalDebtValue = entry
      ? roundCurrency(entry.amount)
      : accountMetrics.originalDebt;
    const totalPaidValue = entry
      ? roundCurrency(entry.paidTowardsEntry)
      : accountMetrics.paymentsMade;
    const remainingValue = entry
      ? roundCurrency(entry.remainingOnEntry)
      : accountMetrics.outstandingBalance;
    const statusLabel = computeDebtStatusLabel(remainingValue, totalPaidValue);

    const latestAddition = allAdditions[0];
    const targetEntry = entry || (allAdditions.length === 1 ? latestAddition : undefined);
    const isWithoutItems = entry
      ? entry.type === 'manual_adjustment'
      : creditSalesAsAdditions.length === 0 && (manualAdjustments.length > 0 || customerPurchases.length === 0);

    const debtDescription = isWithoutItems
      ? 'Debt Added (Without Item)'
      : targetEntry
      ? `Credit Sale: ${targetEntry.productName}`
      : 'Customer Debt Statement';

    const rawNote = targetEntry?.reason?.trim() || '';
    const cleanedNote =
      !rawNote || /^debt added\s*\(without items?\)$/i.test(rawNote)
        ? ''
        : rawNote;

    const itemizedProducts =
      !isWithoutItems && targetEntry && targetEntry.type === 'credit_sale'
        ? `${targetEntry.productName} - ${targetEntry.quantity} ${targetEntry.unit} @ ₦${targetEntry.unitPrice.toLocaleString()}`
        : undefined;

    setReceiptDefaultFormat('a4');
    setSelectedReceipt({
      id: targetEntry?.id || `DEBT-${customer.id.slice(0, 10).toUpperCase()}`,
      date: targetEntry?.date || getNigerianTodayDate(),
      time: targetEntry?.time || formatNigerianTime(),
      amount: totalPaidValue,
      paymentMethod: 'Account Ledger',
      description: debtDescription,
      source: 'Customer Debt History',
      customerName: customer.customerName,
      customerId: customer.id,
      customerPhone: normalizeCustomerPhone(customer.phoneNumber),
      customerAddress: customer.address,
      productDetails: itemizedProducts,
      totalPurchaseAmount: originalDebtValue,
      previousBalance: originalDebtValue,
      remainingBalance: remainingValue,
      note: cleanedNote,
      receiptType: 'debt_statement',
      originalDebtAmount: originalDebtValue,
      totalPaymentsMade: totalPaidValue,
      paymentStatusLabel: statusLabel,
      isWithoutItems,
      debtTransactionDescription: debtDescription,
    });
  };

  const getMethodBadge = (method: string) => {
    switch (method.toLowerCase()) {
      case 'transfer':
        return 'bg-blue-500/15 text-blue-300 border-blue-500/30';
      case 'pos':
        return 'bg-purple-500/15 text-purple-300 border-purple-500/30';
      default:
        return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4">
      <div className="relative bg-[#0F172A] rounded-2xl shadow-2xl border border-amber-500/30 max-w-3xl w-full max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200 text-slate-100">
        {/* Header - Premium Navy & Gold */}
        <div className="flex items-center justify-between px-6 py-4 bg-[#070B14] border-b border-amber-500/20 text-white shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 flex items-center justify-center font-black text-lg shadow-lg shadow-amber-500/20">
              {customer.customerName.charAt(0).toUpperCase()}
            </div>
            <div>
              <h3 className="font-black text-lg leading-tight text-white tracking-tight">{customer.customerName}</h3>
              <p className="text-xs text-amber-300/80 font-medium flex items-center gap-2">
                <span>Phone: <strong className="font-mono text-white">{normalizeCustomerPhone(customer.phoneNumber)}</strong></span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-xl hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Unified Scrollable Body (keeps Snapshot, Breakdown, Tabs, and Content usable on mobile & desktop) */}
        <div className="flex-1 min-h-0 overflow-y-auto bg-[#0F172A]">
          {/* Balance Status & Snapshot Bar */}
          <div className="p-4 sm:p-5 bg-black/60 border-b border-amber-500/20">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-3 flex-wrap">
              <div
                className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                  hasDebt
                    ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                    : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                }`}
              >
                {hasDebt ? (
                  <>
                    <AlertCircle className="w-4 h-4 text-amber-400" />
                    <span>Outstanding Balance Active</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>Debt Account Fully Cleared (₦0.00)</span>
                  </>
                )}
              </div>

              {hasDebt && (
                <button
                  type="button"
                  onClick={() => {
                    setPayAmount(String(calculatedOutstandingDebt));
                    setIsPayModalOpen(true);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-black text-xs shadow-md shadow-amber-500/20 flex items-center gap-1.5 cursor-pointer transition-all"
                >
                  <Banknote className="w-4 h-4" />
                  <span>PAY DEBT</span>
                </button>
              )}

              {(allAdditions.length > 0 || hasDebt || totalPaymentsAmount > 0) && (
                <button
                  type="button"
                  onClick={() => openDebtReceiptForCustomer()}
                  className="px-3 py-1.5 rounded-xl bg-[#0B192C] hover:bg-[#13294B] text-amber-300 border border-amber-500/40 font-black text-xs shadow-md flex items-center gap-1.5 cursor-pointer transition-all"
                >
                  <FileText className="w-4 h-4 text-amber-400" />
                  <span>GENERATE DEBT RECEIPT</span>
                </button>
              )}
            </div>

            <div className="text-right">
              <span className="text-[10px] text-amber-300/70 block uppercase tracking-wider font-bold">
                Outstanding Balance
              </span>
              <span className="text-xl font-black font-mono text-amber-400">
                ₦{Number(calculatedOutstandingDebt).toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="bg-[#0B132B] p-3 rounded-xl border border-slate-800">
              <span className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                Total Purchases
              </span>
              <span className="text-xs sm:text-sm font-black text-white font-mono mt-0.5 block">
                ₦{Number(totalPurchases).toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </span>
            </div>

            <div className="bg-[#0B132B] p-3 rounded-xl border border-slate-800">
              <span className="block text-[10px] font-bold text-emerald-400 uppercase tracking-wider">
                Total Payments
              </span>
              <span className="text-xs sm:text-sm font-black text-emerald-400 font-mono mt-0.5 block">
                ₦{Number(totalPaymentsAmount).toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </span>
            </div>

            <div className="bg-[#0B132B] p-3 rounded-xl border border-slate-800">
              <span className="block text-[10px] font-bold text-blue-400 uppercase tracking-wider">
                Purchases Count
              </span>
              <span className="text-xs sm:text-sm font-black text-blue-300 font-mono mt-0.5 block">
                {customerPurchases.length} {customerPurchases.length === 1 ? 'Purchase' : 'Purchases'}
              </span>
            </div>

            <div className="bg-[#0B132B] p-3 rounded-xl border border-amber-500/30">
              <span className="block text-[10px] font-bold text-amber-300 uppercase tracking-wider">
                Receipts Count
              </span>
              <span className="text-xs sm:text-sm font-black text-amber-300 font-mono mt-0.5 block">
                {allCustomerPayments.length} {allCustomerPayments.length === 1 ? 'Receipt' : 'Receipts'}
              </span>
            </div>
          </div>

          {/* Outstanding Debt Breakdown (Shows Itemless & Credit Sale Debts immediately in Customer Details) */}
          {(hasDebt || outstandingAdditions.length > 0) && (
            <div className="mt-3 p-3.5 rounded-xl bg-[#0B132B] border border-amber-500/30 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Banknote className="w-4 h-4 text-amber-400 shrink-0" />
                  <h4 className="text-[11px] font-black uppercase tracking-wider text-amber-300">
                    Outstanding Debt Breakdown ({outstandingAdditions.length > 0 ? outstandingAdditions.length : 1})
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    userSelectedTabRef.current = true;
                    setActiveTab('transactions');
                    setTransactionSubTab('adjustments');
                  }}
                  className="text-[11px] font-bold text-amber-400 hover:text-amber-300 hover:underline cursor-pointer"
                >
                  View Full Debt History →
                </button>
              </div>

              {outstandingAdditions.length > 0 ? (
                <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                  {outstandingAdditions.map((item) => (
                    <div
                      key={`outstanding-${item.id}`}
                      className="p-2.5 rounded-lg bg-slate-900/90 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-white truncate">
                            {item.type === 'manual_adjustment' ? 'Debt Added (Without Items)' : item.productName}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase border ${
                              item.paymentStatus === 'Partially Paid'
                                ? 'bg-blue-500/15 text-blue-300 border-blue-500/30'
                                : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                            }`}
                          >
                            {item.paymentStatus}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-amber-300/90">{item.date}</span>
                          {item.reason && (
                            <span className="truncate max-w-[260px] sm:max-w-[340px]">• {item.reason}</span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
                        <div className="text-right">
                          <div className="font-mono font-black text-amber-400 text-xs">
                            Bal: ₦{item.remainingOnEntry.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                          </div>
                          {item.paidTowardsEntry > 0 && (
                            <div className="text-[10px] font-mono text-slate-400">
                              of ₦{item.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => openDebtReceiptForCustomer(item)}
                          className="p-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-300 cursor-pointer"
                          title="Generate Debt Receipt"
                        >
                          <FileText className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-2.5 rounded-lg bg-slate-900/90 border border-slate-800 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-bold text-white">Opening / Account Outstanding Balance</span>
                    <span className="ml-2 px-1.5 py-0.5 rounded text-[9px] font-black uppercase border bg-rose-500/15 text-rose-300 border-rose-500/30">
                      {debtOnlyPaymentsAmount > 0 ? 'Partially Paid' : 'Unpaid'}
                    </span>
                  </div>
                  <span className="font-mono font-black text-amber-400">
                    ₦{calculatedOutstandingDebt.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </span>
                </div>
              )}
            </div>
          )}
          </div>

          {/* Navigation Tabs */}
          <div className="sticky top-0 z-10 flex border-b border-amber-500/20 bg-[#070B14] px-4 sm:px-6 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => {
              userSelectedTabRef.current = true;
              setActiveTab('purchases');
            }}
            className={`py-3 px-3.5 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'purchases'
                ? 'border-amber-400 text-amber-300 bg-[#0F172A]'
                : 'border-transparent text-slate-400 hover:text-white'
            }`}
          >
            <ShoppingBag className="w-4 h-4 text-amber-400" />
            <span>Purchase History</span>
            <span className="ml-1.5 px-2 py-0.5 rounded-full text-[10px] bg-amber-500/20 text-amber-300 font-mono">
              {customerPurchases.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              userSelectedTabRef.current = true;
              setActiveTab('transactions');
            }}
            className={`py-3 px-3.5 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'transactions'
                ? 'border-amber-400 text-amber-300 bg-[#0F172A]'
                : 'border-transparent text-slate-400 hover:text-white'
            }`}
          >
            <Receipt className="w-4 h-4 text-amber-400" />
            <span>Customer Transactions</span>
            <span className="ml-1.5 px-2 py-0.5 rounded-full text-[10px] bg-amber-500/20 text-amber-300 font-mono">
              {allCustomerPayments.length + allAdditions.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              userSelectedTabRef.current = true;
              setActiveTab('profile');
            }}
            className={`py-3 px-3.5 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'profile'
                ? 'border-amber-400 text-amber-300 bg-[#0F172A]'
                : 'border-transparent text-slate-400 hover:text-white'
            }`}
          >
            <User className="w-4 h-4 text-amber-400" />
            <span>Profile &amp; Terms</span>
          </button>
          </div>

          {/* Tab Content Area */}
          <div className="p-4 sm:p-6 space-y-4 bg-[#0F172A]">
          {/* TAB 1: Purchase History */}
          {activeTab === 'purchases' && (
            <div className="space-y-4">
              {/* Historical / Opening Balance Summary Notice */}
              {hasHistoricalOpening && (
                <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs space-y-1.5">
                  <div className="flex items-center justify-between font-bold text-amber-300">
                    <span>Historical / Opening Account Summary</span>
                    <span className="font-mono text-sm">₦{historicalTotal.toLocaleString()}</span>
                  </div>
                  <p className="text-slate-300 text-[11px] leading-relaxed">
                    This customer profile includes a historical opening total purchase of ₦{historicalTotal.toLocaleString()} and outstanding debt of ₦{(customer.outstandingDebt || 0).toLocaleString()}. Historical opening totals are kept separate from real itemized product purchases. Future itemized sales recorded below will automatically display actual product names, SKUs, quantities, unit prices, and payment statuses.
                  </p>
                </div>
              )}

              <div className="flex items-center justify-between pb-1">
                <div>
                  <h4 className="text-xs font-black uppercase tracking-wider text-amber-300">
                    Actual Itemized Purchases ({customerPurchases.length})
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    Itemized product purchases, quantities, unit prices, and payment statuses
                  </p>
                </div>
                {customerPurchases.length > 0 && (
                  <span className="text-xs font-mono font-black text-amber-300 bg-amber-500/20 border border-amber-500/40 px-2.5 py-1 rounded-xl">
                    Total: ₦{customerPurchases.reduce((s, m) => s + m.totalAmount, 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </span>
                )}
              </div>

              {customerPurchases.length === 0 ? (
                <div className="p-8 text-center bg-[#0B132B] border border-dashed border-slate-800 rounded-2xl">
                  <ShoppingBag className="w-10 h-10 text-amber-500/40 mx-auto mb-2" />
                  <p className="text-sm font-bold text-white">No itemized product purchases recorded yet</p>
                  <p className="text-xs text-slate-400 mt-1 max-w-xs mx-auto">
                    When you record a sale for this customer, the actual purchased product name, SKU, quantity, unit price, and payment status will appear here automatically.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {customerPurchases.map((m) => {
                    const statusInfo = getPaymentStatus(m);
                    const purchaseDate = m.createdAt ? extractDateString(m.createdAt) : getNigerianTodayDate();
                    const purchaseTime = m.createdAt ? formatNigerianTime(m.createdAt, '00:00') : '00:00';

                    return (
                      <div
                        key={m.id}
                        className="p-4 bg-[#0B132B] hover:bg-[#121E3B] border border-amber-500/20 rounded-xl transition-all space-y-3 shadow-sm"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2.5">
                            <span className={`px-2.5 py-0.5 rounded-lg border text-[11px] font-bold ${statusInfo.badgeClass}`}>
                              {statusInfo.label}
                            </span>
                            <span className={`px-2.5 py-0.5 rounded-lg border text-[11px] font-bold ${getMethodBadge(m.paymentMethod || 'Cash')}`}>
                              {m.paymentMethod || 'Cash'}
                            </span>
                          </div>
                          <span className="text-xs text-slate-300 flex items-center gap-1 font-mono">
                            <Calendar className="w-3.5 h-3.5 text-amber-400" />
                            {purchaseDate} at {purchaseTime}
                          </span>
                        </div>

                        <div className="bg-slate-900/80 p-3 rounded-lg border border-slate-800 space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-xs sm:text-sm font-black text-white flex items-center gap-2">
                              <ShoppingBag className="w-4 h-4 text-amber-400" />
                              {m.productName}
                              {m.sku && <span className="font-mono text-[10px] bg-slate-800 text-slate-300 px-1 py-0.5 rounded border border-slate-700">SKU: {m.sku}</span>}
                            </span>
                            <span className="font-mono font-black text-base text-emerald-400">
                              ₦{Number(m.totalAmount).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center justify-between text-xs text-slate-300 pt-1 border-t border-slate-800">
                            <div>
                              <span>Quantity: </span>
                              <strong className="text-white font-mono">{m.quantityChanged} {m.unit}</strong>
                              <span className="mx-2 text-slate-600">·</span>
                              <span>Unit Price: </span>
                              <strong className="text-emerald-400 font-mono">₦{Number(m.unitPrice).toLocaleString()}</strong>
                            </div>
                            {m.note && (
                              <div className="text-slate-400 text-[11px] italic">
                                Note: {m.note}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-between text-[11px] text-slate-400 pt-2 border-t border-slate-800 font-mono">
                          <span className="flex items-center gap-1 text-slate-400">
                            <Hash className="w-3 h-3 text-amber-400" />
                            Sale ID: <span className="text-slate-200 select-all font-bold">{m.id}</span>
                          </span>
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => {
                                setReceiptDefaultFormat('58mm');
                                const src = m.sourceMovement;
                                const related = src.invoiceNumber
                                  ? stockMovements.filter(
                                      (other) => other.type === 'sale' && other.invoiceNumber === src.invoiceNumber
                                    )
                                  : [src];
                                const targetMovements = related.length > 0 ? related : [src];
                                setSelectedReceipt(
                                  buildSaleReceiptFromMovements(
                                    targetMovements,
                                    customer,
                                    src.invoiceNumber || src.id
                                  )
                                );
                              }}
                              className="text-amber-300 hover:text-amber-200 cursor-pointer flex items-center gap-1 text-xs font-bold bg-amber-500/10 border border-amber-500/30 px-2.5 py-1 rounded-lg transition-colors"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>View / Print Receipt</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopy(m.id)}
                              className="hover:text-white p-1 text-slate-400 cursor-pointer flex items-center gap-1 text-xs"
                              title="Copy Sale ID"
                            >
                              {copiedId === m.id ? (
                                <span className="text-emerald-400 flex items-center gap-1 font-bold">
                                  <Check className="w-3 h-3" /> Copied
                                </span>
                              ) : (
                                <span className="flex items-center gap-1">
                                  <Copy className="w-3 h-3" /> Copy ID
                                </span>
                              )}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: Customer Transactions (Combining Payment History & Debt Additions Audit) */}
          {activeTab === 'transactions' && (
            <div className="space-y-4">
              {/* Sub-tabs Selector */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 bg-[#070B14] p-1.5 rounded-xl border border-amber-500/20">
                <button
                  type="button"
                  onClick={() => {
                    userSelectedTabRef.current = true;
                    setTransactionSubTab('payments');
                  }}
                  className={`flex-1 py-2 px-3 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-2 cursor-pointer ${
                    transactionSubTab === 'payments'
                      ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20 font-black'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                  }`}
                >
                  <Receipt className="w-3.5 h-3.5" />
                  <span>Payment History ({allCustomerPayments.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    userSelectedTabRef.current = true;
                    setTransactionSubTab('adjustments');
                  }}
                  className={`flex-1 py-2 px-3 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-2 cursor-pointer ${
                    transactionSubTab === 'adjustments'
                      ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20 font-black'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                  }`}
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  <span>Debt History ({allAdditions.length})</span>
                </button>
              </div>

              {/* Sub-tab 1: Payment History */}
              {transactionSubTab === 'payments' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
                    <div>
                      <h4 className="text-xs font-black uppercase tracking-wider text-amber-300">
                        Verified Customer Payments ({allCustomerPayments.length})
                      </h4>
                      <p className="text-[11px] text-slate-400">
                        Initial upfront payments vs. debt recovery settlements
                      </p>
                    </div>
                    {allCustomerPayments.length > 0 && (
                      <span className="text-xs font-mono font-black text-amber-300 bg-amber-500/20 border border-amber-500/40 px-2.5 py-1 rounded-xl">
                        Total Paid: ₦{totalPaymentsAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </span>
                    )}
                  </div>

                  {allCustomerPayments.length === 0 ? (
                    <div className="p-8 text-center bg-[#0B132B] border border-dashed border-slate-800 rounded-2xl">
                      <Receipt className="w-10 h-10 text-amber-500/40 mx-auto mb-2" />
                      <p className="text-sm font-bold text-white">No payment records found</p>
                      <p className="text-xs text-slate-400 mt-1 max-w-xs mx-auto">
                        Initial payments and debt recoveries will appear here automatically with full transaction history.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {allCustomerPayments.map((p) => (
                        <div
                          key={p.id}
                          className="p-4 bg-[#0B132B] hover:bg-[#121E3B] border border-amber-500/20 rounded-xl transition-all space-y-3 shadow-sm"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className={`px-2.5 py-0.5 rounded-lg border text-[11px] font-bold ${getMethodBadge(p.paymentMethod)}`}>
                                {p.paymentMethod}
                              </span>
                              <span className="text-xs text-slate-300 flex items-center gap-1 font-mono">
                                <Calendar className="w-3.5 h-3.5 text-amber-400" />
                                {p.date} at {p.time}
                              </span>
                            </div>
                            <span className="font-mono font-black text-base text-emerald-400">
                              ₦{Number(p.amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                            </span>
                          </div>

                          <div className="bg-slate-900/80 p-2.5 rounded-lg border border-slate-800 flex flex-col gap-1">
                            <div className="flex flex-wrap items-center justify-between gap-1">
                              <span className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded border ${
                                p.isSalePayment
                                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                  : p.isHistorical
                                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                  : 'bg-blue-500/15 text-blue-300 border-blue-500/30'
                              }`}>
                                {p.description}
                              </span>
                              <span className="text-[10px] font-mono text-slate-400">
                                Prev: ₦{p.previousBalance.toLocaleString()} → Rem: ₦{p.remainingBalance.toLocaleString()}
                              </span>
                            </div>
                            <p className="text-xs text-slate-200 break-all">{p.note}</p>
                          </div>

                          <div className="flex flex-wrap items-center justify-between text-[11px] text-slate-400 pt-2 border-t border-slate-800 font-mono gap-2">
                            <span className="flex items-center gap-1 text-slate-400 truncate max-w-[200px] sm:max-w-none">
                              <Hash className="w-3 h-3 text-amber-400 shrink-0" />
                              Receipt ID: <span className="text-slate-200 select-all font-bold truncate">{p.id}</span>
                            </span>
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => {
                                  setReceiptDefaultFormat('58mm');
                                  const isSalePay = Boolean(p.isSalePayment);
                                  if (isSalePay) {
                                    let matched = p.saleId
                                      ? stockMovements.filter(
                                          (m) =>
                                            m.type === 'sale' &&
                                            (m.id === p.saleId || (m.invoiceNumber && m.invoiceNumber === p.saleId))
                                        )
                                      : [];
                                    if (matched.length === 1 && matched[0].invoiceNumber) {
                                      const invGroup = stockMovements.filter(
                                        (m) => m.type === 'sale' && m.invoiceNumber === matched[0].invoiceNumber
                                      );
                                      if (invGroup.length > 0) matched = invGroup;
                                    }
                                    if (matched.length > 0) {
                                      setSelectedReceipt(buildSaleReceiptFromMovements(matched, customer, p.id));
                                      return;
                                    }
                                    const paidAmt = roundCurrency(p.amount);
                                    const remBal = roundCurrency(p.remainingBalance);
                                    const saleTotal = roundCurrency(paidAmt + remBal);
                                    setSelectedReceipt({
                                      id: p.id,
                                      date: p.date,
                                      time: p.time,
                                      amount: paidAmt,
                                      paymentMethod: p.paymentMethod,
                                      description: p.description,
                                      source: p.source,
                                      customerName: customer.customerName,
                                      customerId: customer.id,
                                      customerPhone: normalizeCustomerPhone(customer.phoneNumber),
                                      customerAddress: customer.address,
                                      productDetails: p.productDetails || p.note,
                                      totalPurchaseAmount: saleTotal,
                                      balanceDue: remBal,
                                      previousBalance: 0,
                                      remainingBalance: remBal,
                                      note: p.note,
                                      receiptType: 'sale',
                                    });
                                    return;
                                  }

                                  const metrics = computeCustomerDebtAccountMetrics(
                                    customer,
                                    payments,
                                    adjustments,
                                    stockMovements
                                  );
                                  const isItemless =
                                    creditSalesAsAdditions.length === 0 &&
                                    (manualAdjustments.length > 0 || customerPurchases.length === 0);
                                  const remBal = roundCurrency(p.remainingBalance);
                                  const origDebt = Math.max(metrics.originalDebt, roundCurrency(p.previousBalance));
                                  const paidToDate = Math.max(
                                    roundCurrency(p.amount),
                                    roundCurrency(origDebt - remBal)
                                  );

                                  setSelectedReceipt({
                                    id: p.id,
                                    date: p.date,
                                    time: p.time,
                                    amount: roundCurrency(p.amount),
                                    paymentMethod: p.paymentMethod,
                                    description: p.description,
                                    source: p.source,
                                    customerName: customer.customerName,
                                    customerId: customer.id,
                                    customerPhone: normalizeCustomerPhone(customer.phoneNumber),
                                    customerAddress: customer.address,
                                    productDetails: isItemless ? undefined : p.productDetails || p.note,
                                    totalPurchaseAmount: origDebt,
                                    previousBalance: roundCurrency(p.previousBalance),
                                    remainingBalance: remBal,
                                    note: p.note,
                                    receiptType: 'debt_recovery',
                                    originalDebtAmount: origDebt,
                                    totalPaymentsMade: paidToDate,
                                    paymentStatusLabel: computeDebtStatusLabel(remBal, paidToDate),
                                    isWithoutItems: isItemless,
                                  });
                                }}
                                className="text-amber-300 hover:text-amber-200 cursor-pointer flex items-center gap-1 text-xs font-bold bg-amber-500/10 border border-amber-500/30 px-2.5 py-1 rounded-lg transition-colors"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span>View / Print Receipt</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCopy(p.id)}
                                className="hover:text-white p-1 text-slate-400 cursor-pointer flex items-center gap-1 text-xs"
                                title="Copy Receipt ID"
                              >
                                {copiedId === p.id ? (
                                  <span className="text-emerald-400 flex items-center gap-1 font-bold">
                                    <Check className="w-3 h-3" /> Copied
                                  </span>
                                ) : (
                                  <span className="flex items-center gap-1">
                                    <Copy className="w-3 h-3" /> Copy ID
                                  </span>
                                )}
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Sub-tab 2: Debt History / Debt Additions Audit */}
              {transactionSubTab === 'adjustments' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
                    <div>
                      <h4 className="text-xs font-black uppercase tracking-wider text-amber-300">
                        Debt History &amp; Additions Audit ({allAdditions.length})
                      </h4>
                      <p className="text-[11px] text-slate-400">
                        Every product and credit advance added to customer debt
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {(allAdditions.length > 0 || hasDebt) && (
                        <button
                          type="button"
                          onClick={() => openDebtReceiptForCustomer()}
                          className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-black text-xs shadow-md shadow-amber-500/20 flex items-center gap-1.5 cursor-pointer transition-all"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>GENERATE DEBT RECEIPT</span>
                        </button>
                      )}
                      {allAdditions.length > 0 && (
                        <span className="text-xs font-mono font-black text-amber-300 bg-amber-500/20 border border-amber-500/40 px-2.5 py-1 rounded-xl">
                          Total Added: +₦{allAdditions.reduce((s, a) => s + a.amount, 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </span>
                      )}
                    </div>
                  </div>

                  {allAdditions.length === 0 ? (
                    <div className="p-8 text-center bg-[#0B132B] border border-dashed border-slate-800 rounded-2xl">
                      <ShoppingBag className="w-10 h-10 text-amber-500/40 mx-auto mb-2" />
                      <p className="text-sm font-bold text-white">No debt additions logged</p>
                      <p className="text-xs text-slate-400 mt-1 max-w-xs mx-auto">
                        Credit sales and manual debt advances will appear here with product details, date, and time.
                      </p>
                      {hasDebt && (
                        <button
                          type="button"
                          onClick={() => openDebtReceiptForCustomer()}
                          className="mt-4 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-black text-xs shadow-md inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>GENERATE DEBT RECEIPT</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {allAdditions.map((item) => {
                        const statusBadgeClass =
                          item.paymentStatus === 'Settled in Full'
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : item.paymentStatus === 'Partially Paid'
                            ? 'bg-blue-500/15 text-blue-300 border-blue-500/30'
                            : 'bg-rose-500/15 text-rose-300 border-rose-500/30';

                        return (
                        <div
                          key={item.id}
                          className="p-4 bg-[#0B132B] hover:bg-[#121E3B] border border-amber-500/20 rounded-xl transition-all space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs text-slate-300 flex items-center gap-1 font-mono">
                                <Calendar className="w-3.5 h-3.5 text-amber-400" />
                                {item.date} at {item.time}
                              </span>
                              <span className={`px-2 py-0.5 rounded-md border text-[10px] font-black uppercase ${statusBadgeClass}`}>
                                {item.paymentStatus}
                              </span>
                            </div>
                            <span className="font-mono font-black text-sm text-amber-400">
                              +₦{Number(item.amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                            </span>
                          </div>

                          <div className="text-xs text-slate-200 bg-slate-900/80 p-3 rounded-lg border border-slate-800 space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between font-bold gap-1">
                              <span className="text-amber-300 flex items-center gap-1.5">
                                {item.type === 'manual_adjustment' ? (
                                  <Banknote className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                ) : (
                                  <ShoppingBag className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                )}
                                <span className="break-all">{item.productName}</span>
                              </span>
                              {item.type === 'manual_adjustment' ? (
                                <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 font-bold text-[10px] uppercase shrink-0">
                                  No Product Items
                                </span>
                              ) : (
                                <span className="font-mono text-slate-300 shrink-0">
                                  {item.quantity} {item.unit} @ ₦{item.unitPrice.toLocaleString()}
                                </span>
                              )}
                            </div>
                            {item.reason && (
                              <p className="text-slate-300 text-[11px] pt-1 border-t border-slate-800 break-all">
                                <span className="text-slate-400 font-semibold">Description: </span>
                                {item.reason}
                              </p>
                            )}
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-800/80 text-[11px] font-mono">
                              <span className="text-emerald-400">
                                Paid: ₦{item.paidTowardsEntry.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                              </span>
                              <span className={item.remainingOnEntry > 0 ? 'text-amber-300 font-bold' : 'text-emerald-400 font-bold'}>
                                Balance: ₦{item.remainingOnEntry.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between text-[11px] text-slate-400 pt-1 border-t border-slate-800 font-mono gap-2">
                            <span className="flex items-center gap-1 text-slate-400 truncate max-w-[200px] sm:max-w-none">
                              <Hash className="w-3 h-3 text-amber-400 shrink-0" />
                              Addition ID: <span className="text-slate-200 select-all font-bold truncate">{item.id}</span>
                            </span>
                            <div className="flex items-center gap-2 flex-wrap">
                              <button
                                type="button"
                                onClick={() => openDebtReceiptForCustomer(item)}
                                className="text-amber-300 hover:text-amber-200 cursor-pointer flex items-center gap-1 text-xs font-sans font-bold bg-amber-500/10 border border-amber-500/30 px-2.5 py-1 rounded-lg transition-colors"
                              >
                                <FileText className="w-3.5 h-3.5" />
                                <span>GENERATE DEBT RECEIPT</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCopy(item.id)}
                                className="hover:text-white p-0.5 text-slate-400 cursor-pointer flex items-center gap-1 text-[10px]"
                              >
                                {copiedId === item.id ? (
                                  <span className="text-emerald-400">Copied</span>
                                ) : (
                                  <span className="flex items-center gap-1"><Copy className="w-3 h-3" /> Copy ID</span>
                                )}
                              </button>
                            </div>
                          </div>
                        </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: Profile & Terms */}
          {activeTab === 'profile' && (
            <div className="space-y-4">
              <div className="space-y-3 bg-[#0B132B] p-4 rounded-xl border border-amber-500/20 text-xs">
                <div className="flex items-start gap-3">
                  <Phone className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-slate-400 block">Phone Number</span>
                    <a
                      href={`tel:${customer.phoneNumber}`}
                      className="font-bold text-emerald-400 hover:underline text-sm font-mono"
                    >
                      {customer.phoneNumber}
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-3 border-t border-slate-800 pt-2.5">
                  <MapPin className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-slate-400 block">Address</span>
                    <span className="text-slate-200 font-medium">
                      {customer.address || <em className="text-slate-500">No address recorded</em>}
                    </span>
                  </div>
                </div>

                <div className="flex items-start gap-3 border-t border-slate-800 pt-2.5">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-slate-400 block">Notice / Terms</span>
                    {customer.notice && customer.notice.trim() ? (
                      <span className="inline-block mt-1 px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/30 text-xs font-bold">
                        {customer.notice}
                      </span>
                    ) : (
                      <span className="text-slate-500 italic text-xs mt-0.5 block">
                        No terms specified
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="p-3 bg-[#070B14] rounded-xl text-[11px] text-slate-400 space-y-1 font-mono border border-slate-800">
                <div className="flex items-center gap-1.5 text-slate-300">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="truncate">
                    Firestore Path: users/{customer.userId}/customers/{customer.id}
                  </span>
                </div>
                <div className="flex justify-between text-slate-500 pt-1">
                  <span>Created: {new Date(customer.createdAt).toLocaleDateString()}</span>
                  <span>Updated: {new Date(customer.updatedAt).toLocaleDateString()}</span>
                </div>
              </div>
            </div>
          )}
          </div>
        </div>

        {/* Modal Footer Actions */}
        <div className="flex items-center justify-between px-6 py-3.5 bg-[#070B14] border-t border-amber-500/20 shrink-0">
          <div className="text-xs text-slate-400 font-mono">
            Customer ID: #{customer.id.slice(0, 8)}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-slate-300 hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onEdit(customer);
              }}
              className="px-4 py-2 text-xs font-bold text-slate-950 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 rounded-xl shadow-lg shadow-amber-500/20 transition-all cursor-pointer"
            >
              Edit Profile
            </button>
          </div>
        </div>
      </div>

      {/* Upgraded Dual-Format Receipt Printing Modal */}
      {selectedReceipt && (
        <ReceiptModal
          receipt={selectedReceipt}
          defaultFormat={receiptDefaultFormat}
          onClose={() => setSelectedReceipt(null)}
        />
      )}

      {/* Quick Pay Debt Modal */}
      {isPayModalOpen && (
        <div className="fixed inset-0 z-60 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-[#0F172A] border border-amber-500/30 rounded-2xl shadow-2xl max-w-md w-full p-6 text-slate-100 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-4 border-b border-amber-500/20 mb-4">
              <h3 className="text-base font-black text-amber-300 flex items-center gap-2">
                <Banknote className="w-5 h-5 text-amber-400" />
                Record Debt Payment: {customer.customerName}
              </h3>
              <button
                type="button"
                onClick={() => setIsPayModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleQuickPaySubmit} className="space-y-4">
              {payError && (
                <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-xs text-red-300 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
                  <span>{payError}</span>
                </div>
              )}

              <div className="bg-[#0B132B] p-3 rounded-xl border border-slate-800 text-xs flex justify-between items-center">
                <span className="text-slate-400">Current Outstanding:</span>
                <span className="font-mono font-black text-amber-400 text-sm">₦{calculatedOutstandingDebt.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
              </div>

              <div>
                <label className="block text-xs font-bold text-amber-300 mb-1.5">Payment Amount (₦)</label>
                <input
                  type="number"
                  step="0.01"
                  max={roundCurrency(calculatedOutstandingDebt)}
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  placeholder="Enter amount"
                  className="w-full bg-[#0B132B] border border-slate-800 rounded-xl px-3.5 py-2.5 text-white font-mono text-sm focus:border-amber-500 outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-amber-300 mb-1.5">Payment Method</label>
                <div className="grid grid-cols-3 gap-2">
                  {(['Cash', 'Transfer', 'POS'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPayMethod(m)}
                      className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                        payMethod === m
                          ? 'bg-amber-500 text-slate-950 border-amber-400 font-black shadow-md'
                          : 'bg-[#0B132B] text-slate-300 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-amber-300 mb-1.5">Note / Reference (Optional)</label>
                <input
                  type="text"
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  placeholder="e.g. Bank transfer ref #12345"
                  className="w-full bg-[#0B132B] border border-slate-800 rounded-xl px-3.5 py-2.5 text-white text-xs focus:border-amber-500 outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsPayModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-300 hover:bg-slate-800 rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={payLoading}
                  className="px-5 py-2 text-xs font-black text-slate-950 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 rounded-xl shadow-lg shadow-amber-500/25 cursor-pointer disabled:opacity-50 flex items-center gap-2"
                >
                  {payLoading ? 'Processing...' : 'Confirm & Generate Receipt'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
