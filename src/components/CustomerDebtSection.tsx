import React, { useState, useEffect, useRef } from 'react';
import { Customer, CustomerInput, DebtPayment, DebtAdjustment, StockMovement, ReceiptData } from '../types';
import { ReceiptModal } from './ReceiptModal';
import {
  subscribeToUserCustomers,
  createCustomer,
  updateCustomerRecord,
  deleteCustomerRecord,
} from '../services/customerService';
import {
  recordCustomerDebtPayment,
  recordCustomerDebtAddition,
  subscribeToUserDebtPayments,
  subscribeToUserDebtAdjustments,
  syncCustomerInitialSalePayments,
} from '../services/debtPaymentService';
import { subscribeToStockMovements } from '../services/inventoryService';
import { CustomerModal } from './CustomerModal';
import { CustomerDetailModal } from './CustomerDetailModal';
import { getHumanReadableErrorMessage } from '../firebaseErrors';
import {
  computeCustomerDebtAccountMetrics,
  computeDebtStatusLabel,
  normalizeCustomerPhone,
  roundCurrency,
} from '../utils/debtReceiptSync';
import { formatNigerianTime, getNigerianTodayDate } from '../utils/profitLossCalculator';
import {
  UserPlus,
  Users,
  Search,
  Filter,
  Eye,
  Edit2,
  Trash2,
  AlertCircle,
  Phone,
  MapPin,
  TrendingUp,
  AlertTriangle,
  CheckCircle,
  FileSpreadsheet,
  RefreshCw,
  MoreVertical,
  Banknote,
  DollarSign,
  ChevronDown,
  X,
  Smartphone,
  CreditCard,
  CheckCircle2,
} from 'lucide-react';
import { MoniepointPosModal } from './MoniepointPosModal';

interface CustomerDebtSectionProps {
  userId: string;
  initialDebtFilter?: 'all' | 'debt' | 'cleared';
  quickPaymentMode?: boolean;
}

export const CustomerDebtSection: React.FC<CustomerDebtSectionProps> = ({
  userId,
  initialDebtFilter = 'all',
  quickPaymentMode = false,
}) => {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Search & Filter
  const [searchTerm, setSearchTerm] = useState('');
  const [debtFilter, setDebtFilter] = useState<'all' | 'debt' | 'cleared'>(initialDebtFilter);

  useEffect(() => {
    if (initialDebtFilter) {
      setDebtFilter(initialDebtFilter);
    }
  }, [initialDebtFilter]);

  // Modals state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [viewingCustomer, setViewingCustomer] = useState<Customer | null>(null);
  const [modalLoading, setModalLoading] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Payments, Debt Adjustments & Stock Movements state
  const [debtPayments, setDebtPayments] = useState<DebtPayment[]>([]);
  const [debtAdjustments, setDebtAdjustments] = useState<DebtAdjustment[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [paymentsLoaded, setPaymentsLoaded] = useState<boolean>(false);

  // Delete Confirmation state
  const [customerToDelete, setCustomerToDelete] = useState<Customer | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // Quick Debt adjustment modal state
  const [adjustingCustomer, setAdjustingCustomer] = useState<Customer | null>(null);
  const [adjustAmount, setAdjustAmount] = useState<string>('');
  const [adjustType, setAdjustType] = useState<'pay' | 'add'>('pay');
  const [adjustPaymentMethod, setAdjustPaymentMethod] = useState<'Cash' | 'Transfer' | 'POS'>('Cash');
  const [adjustReason, setAdjustReason] = useState<string>('');
  const [adjustError, setAdjustError] = useState<string | null>(null);
  const [adjustLoading, setAdjustLoading] = useState(false);
  const [completedPaymentReceipt, setCompletedPaymentReceipt] = useState<ReceiptData | null>(null);
  const [isDebtPosModalOpen, setIsDebtPosModalOpen] = useState(false);
  const [verifiedDebtPosRef, setVerifiedDebtPosRef] = useState<string | null>(null);

  // Quick Debt Payment Launcher state (when quickPaymentMode === true)
  const [quickCustId, setQuickCustId] = useState<string>('');
  const [quickAmount, setQuickAmount] = useState<string>('');
  const [quickMethod, setQuickMethod] = useState<'Cash' | 'Transfer' | 'POS'>('Cash');
  const [quickNote, setQuickNote] = useState<string>('');
  const [quickError, setQuickError] = useState<string | null>(null);
  const [quickLoading, setQuickLoading] = useState<boolean>(false);
  const adjustLockRef = useRef<boolean>(false);
  const quickPayLockRef = useRef<boolean>(false);

  useEffect(() => {
    setLoading(true);
    setError(null);
    setPaymentsLoaded(false);

    const unsubCustomers = subscribeToUserCustomers(
      userId,
      (updatedList) => {
        setCustomers(updatedList);
        setLoading(false);
      },
      (err) => {
        const msg = getHumanReadableErrorMessage(err);
        setError(msg);
        setLoading(false);
      }
    );

    const unsubPayments = subscribeToUserDebtPayments(
      userId,
      (updatedList) => {
        setDebtPayments(updatedList);
        setPaymentsLoaded(true);
      },
      (err) => {
        console.error('Error loading debt payments:', err);
      }
    );

    const unsubAdjustments = subscribeToUserDebtAdjustments(
      userId,
      (updatedList) => {
        setDebtAdjustments(updatedList);
      },
      (err) => {
        console.error('Error loading debt adjustments:', err);
      }
    );

    const unsubMovements = subscribeToStockMovements(
      userId,
      (updatedList) => {
        setStockMovements(updatedList);
      },
      (err) => {
        console.error('Error loading stock movements:', err);
      }
    );

    return () => {
      unsubCustomers();
      unsubPayments();
      unsubAdjustments();
      unsubMovements();
    };
  }, [userId]);

  const debtPaymentsRef = React.useRef(debtPayments);
  useEffect(() => {
    debtPaymentsRef.current = debtPayments;
  }, [debtPayments]);

  useEffect(() => {
    if (customers.length > 0 && !loading && paymentsLoaded) {
      syncCustomerInitialSalePayments(userId, customers, stockMovements, debtPaymentsRef.current);
    }
  }, [userId, customers, stockMovements, loading, paymentsLoaded]);

  // Calculations
  const totalCustomers = customers.length;
  const totalPurchases = customers.reduce((sum, c) => sum + (c.totalPurchase || 0), 0);
  const totalOutstandingDebt = customers.reduce((sum, c) => sum + (c.outstandingDebt || 0), 0);
  const debtorsCount = customers.filter((c) => (c.outstandingDebt || 0) > 0).length;

  // Filtered customers
  const filteredCustomers = customers.filter((c) => {
    const term = searchTerm.toLowerCase();
    const matchesSearch =
      c.customerName.toLowerCase().includes(term) ||
      c.phoneNumber.toLowerCase().includes(term) ||
      (c.address && c.address.toLowerCase().includes(term)) ||
      (c.notice && c.notice.toLowerCase().includes(term));

    if (!matchesSearch) return false;

    if (debtFilter === 'debt') {
      return (c.outstandingDebt || 0) > 0;
    }
    if (debtFilter === 'cleared') {
      return (c.outstandingDebt || 0) === 0;
    }
    return true;
  });

  const handleOpenAddModal = () => {
    setEditingCustomer(null);
    setModalError(null);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (c: Customer) => {
    setEditingCustomer(c);
    setModalError(null);
    setIsModalOpen(true);
  };

  const handleFormSubmit = async (data: CustomerInput) => {
    setModalLoading(true);
    setModalError(null);
    try {
      if (editingCustomer) {
        await updateCustomerRecord(userId, editingCustomer.id, data);
      } else {
        await createCustomer(userId, data);
      }
      setIsModalOpen(false);
      setEditingCustomer(null);
    } catch (err) {
      setModalError(getHumanReadableErrorMessage(err));
    } finally {
      setModalLoading(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!customerToDelete) return;
    setDeleteLoading(true);
    try {
      await deleteCustomerRecord(userId, customerToDelete.id);
      setCustomerToDelete(null);
    } catch (err) {
      setError(getHumanReadableErrorMessage(err));
    } finally {
      setDeleteLoading(false);
    }
  };

  const handleQuickAdjustDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustingCustomer || adjustLoading || adjustLockRef.current) return;
    setAdjustError(null);

    const amount = roundCurrency(parseFloat(adjustAmount));
    if (!Number.isFinite(amount) || amount <= 0) {
      setAdjustError('Please enter a valid amount greater than zero.');
      return;
    }

    adjustLockRef.current = true;
    setAdjustLoading(true);
    try {
      if (adjustType === 'pay') {
        const currentDebt = roundCurrency(adjustingCustomer.outstandingDebt || 0);
        // Overpayment Protection: Rejection and clear warning
        if (amount > currentDebt) {
          setAdjustError(
            `Payment amount (₦${amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}) cannot exceed current outstanding debt of ₦${currentDebt.toLocaleString(undefined, { minimumFractionDigits: 2 })}. Overpayments are not permitted.`
          );
          return;
        }

        const recordedPayment = await recordCustomerDebtPayment(userId, {
          customerId: adjustingCustomer.id,
          customerName: adjustingCustomer.customerName,
          amount,
          paymentMethod: adjustPaymentMethod,
          date: getNigerianTodayDate(),
          note: adjustReason.trim() || `Customer debt repayment received via ${adjustPaymentMethod}`,
        });

        const accountMetrics = computeCustomerDebtAccountMetrics(
          adjustingCustomer,
          debtPayments,
          debtAdjustments,
          stockMovements
        );
        const prevBal = roundCurrency(adjustingCustomer.outstandingDebt || 0);
        const remBal = Math.max(0, roundCurrency(prevBal - amount));
        const origDebt = Math.max(
          accountMetrics.originalDebt,
          roundCurrency(remBal + accountMetrics.paymentsMade + amount)
        );
        const totalPaidAfter = Math.max(0, roundCurrency(origDebt - remBal));
        const hasItemizedCreditSales = stockMovements.some(
          (m) =>
            m.type === 'sale' &&
            m.customerId === adjustingCustomer.id &&
            (m.isCreditSale || (m.creditDebtAmount ?? 0) > 0)
        );

        setCompletedPaymentReceipt({
          id: recordedPayment.id,
          date: recordedPayment.date,
          time: formatNigerianTime(),
          amount: roundCurrency(recordedPayment.amount),
          paymentMethod: recordedPayment.paymentMethod,
          description: 'DEBT RECOVERY SETTLEMENT',
          source: 'Debt Recovery Settlement',
          customerName: adjustingCustomer.customerName,
          customerId: adjustingCustomer.id,
          customerPhone: normalizeCustomerPhone(adjustingCustomer.phoneNumber),
          customerAddress: adjustingCustomer.address,
          productDetails: hasItemizedCreditSales
            ? adjustReason.trim() || 'Debt settlement payment received'
            : undefined,
          totalPurchaseAmount: origDebt,
          previousBalance: prevBal,
          remainingBalance: remBal,
          note: adjustReason.trim(),
          receiptType: 'debt_recovery',
          originalDebtAmount: origDebt,
          totalPaymentsMade: totalPaidAfter,
          paymentStatusLabel: computeDebtStatusLabel(remBal, totalPaidAfter),
          isWithoutItems: !hasItemizedCreditSales,
        });
      } else {
        // Add More Debt Audit: Required reason and atomic transaction
        if (!adjustReason.trim()) {
          setAdjustError('A reason or justification is required for adding customer debt (e.g. invoice reference or goods description).');
          setAdjustLoading(false);
          return;
        }

        await recordCustomerDebtAddition(userId, {
          customerId: adjustingCustomer.id,
          customerName: adjustingCustomer.customerName,
          amount,
          reason: adjustReason.trim(),
          date: getNigerianTodayDate(),
        });
      }

      setAdjustingCustomer(null);
      setAdjustAmount('');
      setAdjustReason('');
      setAdjustError(null);
      setVerifiedDebtPosRef(null);
      setIsDebtPosModalOpen(false);
    } catch (err) {
      setAdjustError(getHumanReadableErrorMessage(err));
    } finally {
      adjustLockRef.current = false;
      setAdjustLoading(false);
    }
  };

  const debtorsList = customers.filter((c) => (c.outstandingDebt || 0) > 0);
  const selectedQuickDebtor = customers.find((c) => c.id === quickCustId) || null;

  const handleQuickLauncherSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (quickLoading || quickPayLockRef.current) return;
    setQuickError(null);
    if (!selectedQuickDebtor) {
      setQuickError('Please select a customer with an outstanding balance.');
      return;
    }
    const amt = roundCurrency(parseFloat(quickAmount));
    if (!Number.isFinite(amt) || amt <= 0) {
      setQuickError('Please enter a valid payment amount greater than zero.');
      return;
    }
    const currentDebt = roundCurrency(selectedQuickDebtor.outstandingDebt || 0);
    if (amt > currentDebt) {
      setQuickError(
        `Payment amount (₦${amt.toLocaleString(undefined, { minimumFractionDigits: 2 })}) cannot exceed current debt of ₦${currentDebt.toLocaleString(undefined, { minimumFractionDigits: 2 })}.`
      );
      return;
    }

    quickPayLockRef.current = true;
    setQuickLoading(true);
    try {
      const recordedPayment = await recordCustomerDebtPayment(userId, {
        customerId: selectedQuickDebtor.id,
        customerName: selectedQuickDebtor.customerName,
        amount: amt,
        paymentMethod: quickMethod,
        date: getNigerianTodayDate(),
        note: quickNote.trim() || `Quick debt repayment received via ${quickMethod}`,
      });

      const accountMetrics = computeCustomerDebtAccountMetrics(
        selectedQuickDebtor,
        debtPayments,
        debtAdjustments,
        stockMovements
      );
      const prevBal = roundCurrency(selectedQuickDebtor.outstandingDebt || 0);
      const remBal = Math.max(0, roundCurrency(prevBal - amt));
      const origDebt = Math.max(
        accountMetrics.originalDebt,
        roundCurrency(remBal + accountMetrics.paymentsMade + amt)
      );
      const totalPaidAfter = Math.max(0, roundCurrency(origDebt - remBal));
      const hasItemizedCreditSales = stockMovements.some(
        (m) =>
          m.type === 'sale' &&
          m.customerId === selectedQuickDebtor.id &&
          (m.isCreditSale || (m.creditDebtAmount ?? 0) > 0)
      );

      setCompletedPaymentReceipt({
        id: recordedPayment.id,
        date: recordedPayment.date,
        time: formatNigerianTime(),
        amount: roundCurrency(recordedPayment.amount),
        paymentMethod: recordedPayment.paymentMethod,
        description: 'DEBT RECOVERY SETTLEMENT',
        source: 'Quick Debt Payment Counter',
        customerName: selectedQuickDebtor.customerName,
        customerId: selectedQuickDebtor.id,
        customerPhone: normalizeCustomerPhone(selectedQuickDebtor.phoneNumber),
        customerAddress: selectedQuickDebtor.address,
        productDetails: hasItemizedCreditSales
          ? quickNote.trim() || 'Debt settlement payment received'
          : undefined,
        totalPurchaseAmount: origDebt,
        previousBalance: prevBal,
        remainingBalance: remBal,
        note: quickNote.trim(),
        receiptType: 'debt_recovery',
        originalDebtAmount: origDebt,
        totalPaymentsMade: totalPaidAfter,
        paymentStatusLabel: computeDebtStatusLabel(remBal, totalPaidAfter),
        isWithoutItems: !hasItemizedCreditSales,
      });

      setQuickCustId('');
      setQuickAmount('');
      setQuickNote('');
      setQuickError(null);
    } catch (err) {
      setQuickError(getHumanReadableErrorMessage(err));
    } finally {
      quickPayLockRef.current = false;
      setQuickLoading(false);
    }
  };

  const exportToCSV = () => {
    if (customers.length === 0) return;
    const headers = ['Customer Name', 'Phone Number', 'Address', 'Notice / Terms', 'Total Purchase', 'Outstanding Debt', 'Updated At'];
    const rows = customers.map((c) => [
      `"${c.customerName.replace(/"/g, '""')}"`,
      `"${c.phoneNumber}"`,
      `"${(c.address || '').replace(/"/g, '""')}"`,
      `"${(c.notice && c.notice.trim() ? c.notice : 'No terms specified').replace(/"/g, '""')}"`,
      c.totalPurchase,
      c.outstandingDebt,
      `"${new Date(c.updatedAt).toLocaleString()}"`,
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `SU_MAIZARE_Customers_${getNigerianTodayDate()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      {/* Quick Debt Payment Launcher (shown on Quick Debt Payment tab) */}
      {quickPaymentMode && (
        <div className="bg-navy-950 text-white rounded-3xl p-5 sm:p-7 border border-amber-500/30 shadow-xl space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-amber-500/20 pb-4">
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-2xl bg-amber-500 text-navy-950 shrink-0 shadow-lg shadow-amber-500/20">
                <Banknote className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-black uppercase tracking-tight text-white">
                  Quick Debt Payment Terminal
                </h2>
                <p className="text-xs font-semibold text-amber-400">
                  Select a debtor, enter amount paid, and generate an instant debt settlement receipt.
                </p>
              </div>
            </div>
            <span className="px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider bg-amber-500/15 text-amber-400 border border-amber-500/30 self-start sm:self-auto">
              {debtorsList.length} Unpaid Account{debtorsList.length === 1 ? '' : 's'}
            </span>
          </div>

          {quickError && (
            <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-bold flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{quickError}</span>
            </div>
          )}

          <form onSubmit={handleQuickLauncherSubmit} className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-4 space-y-1.5">
              <label className="text-[11px] font-black uppercase tracking-wider text-slate-300 block">
                Select Debtor Account
              </label>
              <select
                value={quickCustId}
                onChange={(e) => {
                  const id = e.target.value;
                  setQuickCustId(id);
                  setQuickError(null);
                  const found = debtorsList.find((c) => c.id === id);
                  setQuickAmount(found ? String(found.outstandingDebt || 0) : '');
                }}
                className="w-full bg-navy-900 border border-navy-700 rounded-xl px-3.5 py-3 text-xs sm:text-sm font-bold text-white focus:outline-none focus:border-amber-500 cursor-pointer"
              >
                <option value="">-- Choose Customer with Bashi --</option>
                {debtorsList.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.customerName} — Bal: ₦{(c.outstandingDebt || 0).toLocaleString()}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3 space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-300">
                  Amount Paid (₦)
                </label>
                {selectedQuickDebtor && (
                  <button
                    type="button"
                    onClick={() => setQuickAmount(String(selectedQuickDebtor.outstandingDebt || 0))}
                    className="text-[10px] font-black text-amber-400 hover:underline cursor-pointer"
                  >
                    Settle Full
                  </button>
                )}
              </div>
              <input
                type="number"
                step="any"
                min="0.01"
                value={quickAmount}
                onChange={(e) => {
                  setQuickAmount(e.target.value);
                  if (quickError) setQuickError(null);
                }}
                placeholder="0.00"
                className="w-full bg-navy-900 border border-navy-700 rounded-xl px-3.5 py-3 text-sm font-mono font-black text-amber-400 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="md:col-span-2 space-y-1.5">
              <label className="text-[11px] font-black uppercase tracking-wider text-slate-300 block">
                Method
              </label>
              <select
                value={quickMethod}
                onChange={(e) => setQuickMethod(e.target.value as 'Cash' | 'Transfer' | 'POS')}
                className="w-full bg-navy-900 border border-navy-700 rounded-xl px-3 py-3 text-xs sm:text-sm font-bold text-white focus:outline-none focus:border-amber-500 cursor-pointer"
              >
                <option value="Cash">Cash</option>
                <option value="Transfer">Transfer</option>
                <option value="POS">POS</option>
              </select>
            </div>

            <div className="md:col-span-3 flex items-center gap-2">
              <button
                type="submit"
                disabled={quickLoading || !quickCustId || !quickAmount}
                className="w-full py-3 px-4 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-navy-950 font-black text-xs uppercase tracking-wider rounded-xl shadow-lg shadow-amber-500/20 flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-95"
              >
                {quickLoading ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                <span>Record &amp; Print</span>
              </button>
            </div>

            {selectedQuickDebtor && (
              <div className="md:col-span-12">
                <input
                  type="text"
                  maxLength={300}
                  value={quickNote}
                  onChange={(e) => setQuickNote(e.target.value)}
                  placeholder="Optional payment note or transfer reference..."
                  className="w-full bg-navy-900/70 border border-navy-800 rounded-xl px-4 py-2.5 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                />
              </div>
            )}
          </form>
        </div>
      )}

      {/* Top Ledger Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-6">
        {/* Total Customers */}
        <div className="bg-white dark:bg-[#0B132B] p-5 sm:p-7 rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-amber-500/20 shadow-sm flex flex-col justify-between group min-w-0">
          <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4">
            <span className="text-[11px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-300 truncate">Directory</span>
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-blue-500/10 border border-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <UserPlus className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white font-mono tabular-nums leading-none truncate">
              {totalCustomers}
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-2.5 sm:mt-3 block font-bold uppercase tracking-widest">Active Accounts</span>
          </div>
        </div>

        {/* Total Purchases */}
        <div className="bg-white dark:bg-[#0B132B] p-5 sm:p-7 rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-amber-500/20 shadow-sm flex flex-col justify-between group min-w-0">
          <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4">
            <span className="text-[11px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-300 truncate">Turnover</span>
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <TrendingUp className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white font-mono tabular-nums leading-none truncate">
              ₦{totalPurchases.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-2.5 sm:mt-3 block font-bold uppercase tracking-widest">Total Sales</span>
          </div>
        </div>

        {/* Total Outstanding Debt */}
        <div className="bg-white dark:bg-[#0B132B] p-5 sm:p-7 rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-amber-500/25 shadow-sm flex flex-col justify-between group min-w-0">
          <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4">
            <span className="text-[11px] font-black uppercase tracking-widest text-amber-600 dark:text-amber-400 truncate">Bashi (Debt)</span>
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-2xl sm:text-3xl font-black text-amber-600 dark:text-amber-400 font-mono tabular-nums leading-none truncate">
              ₦{totalOutstandingDebt.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
            </div>
            <span className="text-[11px] text-amber-700 dark:text-amber-300 font-black mt-2.5 sm:mt-3 block uppercase tracking-widest">
              {debtorsCount} Unpaid Accounts
            </span>
          </div>
        </div>

        {/* Verified Debt Recovered */}
        <div className="bg-white dark:bg-[#0B132B] p-5 sm:p-7 rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-amber-500/20 shadow-sm flex flex-col justify-between group min-w-0">
          <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4">
            <span className="text-[11px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-300 truncate">Recovered</span>
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white font-mono tabular-nums leading-none truncate">
              ₦{debtPayments.reduce((sum, p) => sum + (p.amount || 0), 0).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-2.5 sm:mt-3 block font-bold uppercase tracking-widest">Cash Collected</span>
          </div>
        </div>
      </div>

      {/* Main Section Card */}
      <div className="bg-white dark:bg-navy-900 rounded-2xl sm:rounded-[2.5rem] border border-slate-200 dark:border-navy-800 shadow-sm overflow-hidden transition-colors">
        {/* Section Header & Toolbars */}
        <div className="p-4 sm:p-6 lg:p-8 border-b border-slate-100 dark:border-navy-800 flex flex-col md:flex-row md:items-center justify-between gap-4 sm:gap-6 bg-slate-50 dark:bg-navy-950/40">
          <div className="min-w-0">
            <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight flex flex-wrap items-center gap-2 sm:gap-3">
              <span>Customer Ledger</span>
              <span className="px-3 sm:px-4 py-1 sm:py-1.5 rounded-full text-xs font-black bg-blue-500/10 text-blue-700 dark:text-blue-400 border border-blue-500/20 uppercase tracking-widest whitespace-nowrap">
                {filteredCustomers.length} Records
              </span>
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1.5 sm:mt-2 font-bold leading-relaxed max-w-2xl">
              Directory of merchant accounts, outstanding debts (Bashi), and cumulative transaction history.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={exportToCSV}
              disabled={customers.length === 0}
              className="px-4 sm:px-5 py-2.5 sm:py-3 text-xs font-black text-slate-700 dark:text-slate-200 bg-white dark:bg-navy-800 border border-slate-200 dark:border-navy-700 hover:bg-slate-50 dark:hover:bg-navy-700 disabled:opacity-50 rounded-2xl flex items-center gap-2 transition-all shadow-sm cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>EXPORT CSV</span>
            </button>

            <button
              type="button"
              onClick={handleOpenAddModal}
              className="px-5 sm:px-6 py-2.5 sm:py-3 text-xs font-black text-white bg-emerald-600 hover:bg-emerald-700 rounded-2xl shadow-lg shadow-emerald-900/10 flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap"
            >
              <UserPlus className="w-4 h-4 shrink-0" />
              <span>ADD CUSTOMER</span>
            </button>
          </div>
        </div>

        {/* Search & Filter Bar */}
        <div className="p-4 sm:p-6 border-b border-slate-100 dark:border-navy-800 bg-white dark:bg-navy-900 flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-4 sm:gap-6">
          <div className="relative w-full xl:w-[450px]">
            <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-slate-400">
              <Search className="w-5 h-5" />
            </div>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by name, phone, or address..."
              className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-2xl pl-12 pr-4 py-3 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-bold"
            />
          </div>

          <div className="flex items-center gap-3 w-full xl:w-auto overflow-x-auto pb-2 xl:pb-0">
            <Filter className="w-5 h-5 text-slate-400 shrink-0" />
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-navy-800 p-1 bg-slate-100 dark:bg-navy-950 text-xs font-black shrink-0">
              <button
                type="button"
                onClick={() => setDebtFilter('all')}
                className={`px-4 py-2 rounded-lg transition-all ${
                  debtFilter === 'all'
                    ? 'bg-white dark:bg-navy-800 shadow-sm text-navy-900 dark:text-white'
                    : 'text-slate-500 dark:text-slate-400 hover:text-navy-900'
                }`}
              >
                ALL ({customers.length})
              </button>
              <button
                type="button"
                onClick={() => setDebtFilter('debt')}
                className={`px-4 py-2 rounded-lg transition-all ${
                  debtFilter === 'debt'
                    ? 'bg-gold-500 text-navy-950 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-navy-900'
                }`}
              >
                HAS DEBT ({debtorsCount})
              </button>
              <button
                type="button"
                onClick={() => setDebtFilter('cleared')}
                className={`px-4 py-2 rounded-lg transition-all ${
                  debtFilter === 'cleared'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-navy-900'
                }`}
              >
                CLEARED ({customers.length - debtorsCount})
              </button>
            </div>
          </div>
        </div>

        {/* Table Container */}
        <div className="overflow-x-auto min-h-[400px] scrollbar-thin">
          {loading ? (
            <div className="py-32 flex flex-col items-center justify-center text-slate-400 gap-4">
              <RefreshCw className="w-10 h-10 animate-spin text-blue-500" />
              <p className="text-sm font-black uppercase tracking-widest">Loading Accounts...</p>
            </div>
          ) : filteredCustomers.length === 0 ? (
            <div className="py-32 text-center px-6">
              <div className="w-20 h-20 rounded-3xl bg-slate-50 dark:bg-navy-950 text-slate-400 flex items-center justify-center mx-auto mb-6 border border-slate-200 dark:border-navy-800">
                <Users className="w-10 h-10 text-slate-300 dark:text-navy-800" />
              </div>
              <h3 className="text-xl font-black text-slate-900 dark:text-white uppercase tracking-tight">No customers found</h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-3 font-bold">
                {searchTerm || debtFilter !== 'all' ? 'Try clearing your search query or changing the status filter.' : 'Start recording customer debts, transactions, notices, and contact information.'}
              </p>
            </div>
          ) : (
            <>
              {/* Mobile-Optimized Card View (Visible on mobile screens < 768px, no horizontal scrolling) */}
              <div className="block md:hidden divide-y divide-slate-100 dark:divide-navy-800 bg-white dark:bg-navy-900">
                {filteredCustomers.map((customer) => {
                  const hasDebt = (customer.outstandingDebt || 0) > 0;
                  return (
                    <div key={customer.id} className="p-4 space-y-3 transition-colors">
                      {/* Top Row: Avatar, Name & Outstanding Debt */}
                      <div className="flex items-start justify-between gap-3 min-w-0">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-700 dark:text-blue-400 font-black flex items-center justify-center text-sm border border-blue-500/25 shrink-0">
                            {customer.customerName.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0 flex-1">
                            <h3 className="font-black text-slate-900 dark:text-white text-sm leading-snug break-words">
                              {customer.customerName}
                            </h3>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-0.5">
                              {customer.phoneNumber && (
                                <a href={`tel:${customer.phoneNumber}`} className="hover:text-amber-500 flex items-center gap-1">
                                  <Phone className="w-3 h-3 shrink-0" />
                                  <span>{customer.phoneNumber}</span>
                                </a>
                              )}
                              {customer.address && (
                                <span className="flex items-center gap-1 truncate max-w-[160px]">
                                  <MapPin className="w-3 h-3 shrink-0" />
                                  <span className="truncate">{customer.address}</span>
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Outstanding Debt Amount on Right */}
                        <div className="text-right shrink-0">
                          <span className="text-[10px] font-bold text-slate-400 block uppercase tracking-wider">Bashi</span>
                          <span
                            className={`inline-block font-mono font-black text-xs sm:text-sm px-2.5 py-1 rounded-lg border tabular-nums ${
                              hasDebt
                                ? 'bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-gold-500 border-amber-200 dark:border-amber-500/30'
                                : 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30'
                            }`}
                          >
                            ₦{Number(customer.outstandingDebt).toLocaleString(undefined, { minimumFractionDigits: 0 })}
                          </span>
                        </div>
                      </div>

                      {/* Middle Row: Turnover & Terms */}
                      <div className="flex items-center justify-between text-xs pt-1 px-1 border-t border-slate-100 dark:border-navy-800/60">
                        <div className="text-slate-500 dark:text-slate-400 text-[11px]">
                          Sales:{' '}
                          <strong className="font-mono font-bold text-slate-800 dark:text-slate-200">
                            ₦{Number(customer.totalPurchase).toLocaleString(undefined, { minimumFractionDigits: 0 })}
                          </strong>
                        </div>
                        {customer.notice && customer.notice.trim() ? (
                          <div className="text-[10px] font-black text-amber-600 dark:text-amber-400 uppercase tracking-tight truncate max-w-[150px]">
                            {customer.notice}
                          </div>
                        ) : (
                          <span className="text-[10px] text-slate-400 uppercase">Standard Terms</span>
                        )}
                      </div>

                      {/* Bottom Row: Actions */}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {hasDebt ? (
                          <button
                            type="button"
                            onClick={() => {
                              setAdjustingCustomer(customer);
                              setAdjustType('pay');
                              setAdjustAmount(String(customer.outstandingDebt));
                              setAdjustReason('');
                              setAdjustError(null);
                            }}
                            className="flex-1 py-2 px-3 text-xs font-black text-navy-950 bg-amber-500 hover:bg-amber-400 rounded-xl shadow-sm flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
                          >
                            <Banknote className="w-4 h-4 shrink-0" />
                            <span>RECORD PAYMENT</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setAdjustingCustomer(customer);
                              setAdjustType('add');
                              setAdjustAmount('');
                              setAdjustReason('');
                              setAdjustError(null);
                            }}
                            className="flex-1 py-2 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 rounded-xl flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
                          >
                            <DollarSign className="w-4 h-4 text-amber-500 shrink-0" />
                            <span>Add Debt</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => setViewingCustomer(customer)}
                          className="py-2 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 rounded-xl flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
                        >
                          <Eye className="w-4 h-4 text-blue-500 shrink-0" />
                          <span>HISTORY</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(customer)}
                          className="p-2 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-navy-800 rounded-xl border border-slate-200 dark:border-navy-700 transition-colors cursor-pointer"
                          title="Edit Customer"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => setCustomerToDelete(customer)}
                          className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/20 rounded-xl transition-colors cursor-pointer"
                          title="Delete Customer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table View (Visible on tablets & desktop >= 768px) */}
              <div className="hidden md:block overflow-x-auto w-full">
                <table className="w-full text-left border-separate border-spacing-0 min-w-[1000px]">
              <thead>
                <tr className="bg-[#0B132B] text-white">
                  <th className="py-5 px-8 font-black uppercase tracking-widest text-[11px] rounded-tl-2xl border-b border-navy-800">Customer Details</th>
                  <th className="py-5 px-6 font-black uppercase tracking-widest text-[11px] border-b border-navy-800 text-right">Total Purchases</th>
                  <th className="py-5 px-6 font-black uppercase tracking-widest text-[11px] border-b border-navy-800 text-right text-gold-400">Outstanding Bashi</th>
                  <th className="py-5 px-6 font-black uppercase tracking-widest text-[11px] border-b border-navy-800">Notice / Terms</th>
                  <th className="py-5 px-8 font-black uppercase tracking-widest text-[11px] rounded-tr-2xl border-b border-navy-800 text-center">Operations</th>
                </tr>
              </thead>
              <tbody className="bg-white dark:bg-navy-900">
                {filteredCustomers.map((customer) => {
                  const hasDebt = (customer.outstandingDebt || 0) > 0;
                  return (
                    <tr
                      key={customer.id}
                      className="group hover:bg-slate-50 dark:hover:bg-navy-800/50 transition-colors"
                    >
                      {/* 1. Customer Name */}
                      <td className="py-5 px-8 border-b border-slate-100 dark:border-navy-800">
                        <div className="flex items-center gap-4">
                          <div className="w-12 h-12 rounded-xl bg-blue-500/10 text-blue-700 dark:text-blue-400 font-black flex items-center justify-center text-base border border-blue-500/20 shrink-0">
                            {customer.customerName.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="font-black text-slate-900 dark:text-white text-base leading-tight mb-1">{customer.customerName}</div>
                            <div className="flex items-center gap-3 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                               <a href={`tel:${customer.phoneNumber}`} className="hover:text-blue-600 flex items-center gap-1.5">
                                  <Phone className="w-3 h-3" />
                                  <span>{customer.phoneNumber}</span>
                               </a>
                               {customer.address && (
                                  <span className="flex items-center gap-1.5 truncate max-w-[150px]">
                                     <MapPin className="w-3 h-3" />
                                     <span className="truncate">{customer.address}</span>
                                  </span>
                               )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* 5. Total Purchase */}
                      <td className="py-5 px-6 border-b border-slate-100 dark:border-navy-800 font-mono font-black text-slate-700 dark:text-slate-300 text-base tabular-nums text-right">
                        ₦{Number(customer.totalPurchase).toLocaleString(undefined, { minimumFractionDigits: 0 })}
                      </td>

                      {/* 6. Outstanding Debt */}
                      <td className="py-5 px-6 border-b border-slate-100 dark:border-navy-800 text-right">
                        <span
                          className={`inline-block font-mono font-black text-lg px-4 py-1.5 rounded-xl border-2 tabular-nums ${
                            hasDebt
                              ? 'bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-gold-500 border-amber-200 dark:border-amber-500/30'
                              : 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30'
                          }`}
                        >
                          ₦{Number(customer.outstandingDebt).toLocaleString(undefined, { minimumFractionDigits: 0 })}
                        </span>
                      </td>

                      {/* 4. Notice / Terms */}
                      <td className="py-5 px-6 border-b border-slate-100 dark:border-navy-800">
                        {customer.notice && customer.notice.trim() ? (
                          <div className="text-[11px] font-black text-amber-700 dark:text-gold-500 uppercase tracking-tighter line-clamp-2 max-w-[200px]" title={customer.notice}>
                            {customer.notice}
                          </div>
                        ) : (
                          <span className="text-[10px] text-slate-300 dark:text-navy-800 font-black uppercase tracking-widest">Standard Terms</span>
                        )}
                      </td>

                      {/* 7. Action */}
                      <td className="py-5 px-8 border-b border-slate-100 dark:border-navy-800">
                        <div className="flex flex-wrap items-center justify-center gap-2">
                          {hasDebt ? (
                            <button
                              type="button"
                              onClick={() => {
                                setAdjustingCustomer(customer);
                                setAdjustType('pay');
                                setAdjustAmount(String(customer.outstandingDebt));
                                setAdjustReason('');
                                setAdjustError(null);
                              }}
                              className="px-3.5 py-2 text-xs font-black text-navy-950 bg-amber-500 hover:bg-amber-400 rounded-xl shadow-sm flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
                              title="Record payment to settle outstanding debt"
                            >
                              <Banknote className="w-4 h-4 shrink-0" />
                              <span>RECORD PAYMENT</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setAdjustingCustomer(customer);
                                setAdjustType('add');
                                setAdjustAmount('');
                                setAdjustReason('');
                                setAdjustError(null);
                              }}
                              className="px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 rounded-xl flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
                              title="Add debt to customer account"
                            >
                              <DollarSign className="w-4 h-4 text-amber-500 shrink-0" />
                              <span>Add Debt</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setViewingCustomer(customer)}
                            className="px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 rounded-xl flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
                            title="View full debt history and transaction audit"
                          >
                            <Eye className="w-4 h-4 text-blue-500 shrink-0" />
                            <span>DEBT HISTORY</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleOpenEditModal(customer)}
                            className="p-2.5 text-slate-600 dark:text-slate-400 hover:text-navy-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-navy-800 rounded-xl border border-slate-200 dark:border-navy-700 transition-colors cursor-pointer"
                            title="Edit Customer"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setCustomerToDelete(customer)}
                            className="p-2.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/20 rounded-xl border border-transparent transition-colors cursor-pointer"
                            title="Delete Customer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Add / Edit Customer Modal */}
      <CustomerModal
        isOpen={isModalOpen}
        initialCustomer={editingCustomer}
        onClose={() => {
          setIsModalOpen(false);
          setEditingCustomer(null);
        }}
        onSubmit={handleFormSubmit}
        loading={modalLoading}
        error={modalError}
      />

      {/* View Detail Modal with Payment History & Audit */}
      <CustomerDetailModal
        customer={
          viewingCustomer
            ? customers.find((c) => c.id === viewingCustomer.id) || viewingCustomer
            : null
        }
        onClose={() => setViewingCustomer(null)}
        onEdit={(cust) => {
          setViewingCustomer(null);
          handleOpenEditModal(cust);
        }}
        payments={debtPayments}
        adjustments={debtAdjustments}
        stockMovements={stockMovements}
        userId={userId}
      />

      {/* Instant Print / View Receipt Modal for newly recorded payment */}
      {completedPaymentReceipt && (
        <ReceiptModal
          receipt={completedPaymentReceipt}
          onClose={() => setCompletedPaymentReceipt(null)}
        />
      )}

      {/* Delete Confirmation Modal */}
      {customerToDelete && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0F172A] rounded-2xl shadow-xl max-w-sm w-full p-6 text-center animate-in fade-in zoom-in-95 border border-slate-200 dark:border-slate-800">
            <div className="w-12 h-12 rounded-full bg-red-100 dark:bg-red-950/60 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto mb-3">
              <Trash2 className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-slate-900 dark:text-white text-base">Delete Customer Record?</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 leading-relaxed">
              Are you sure you want to delete <span className="font-semibold text-slate-800 dark:text-slate-200">{customerToDelete.customerName}</span>?
              {(customerToDelete.outstandingDebt || 0) > 0 && (
                <span className="block text-amber-700 dark:text-amber-400 font-bold mt-1">
                  Warning: Customer still has an outstanding debt of ₦{Number(customerToDelete.outstandingDebt).toLocaleString()}!
                </span>
              )}
            </p>
            <div className="flex items-center justify-center gap-3 mt-6">
              <button
                type="button"
                disabled={deleteLoading}
                onClick={() => setCustomerToDelete(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteLoading}
                onClick={handleDeleteConfirm}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-xl shadow-xs transition-colors cursor-pointer flex items-center gap-1.5"
              >
                {deleteLoading ? (
                  <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                Delete Record
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Debt Settle / Add Modal */}
      {adjustingCustomer && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0F172A] rounded-2xl shadow-2xl max-w-md w-full p-6 animate-in fade-in zoom-in-95 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <h3 className="font-bold text-slate-900 dark:text-white text-base">
                Quick Debt Adjustment
              </h3>
              <button
                type="button"
                onClick={() => setAdjustingCustomer(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
              Customer: <span className="font-bold text-slate-800 dark:text-slate-200">{adjustingCustomer.customerName}</span>
            </p>

            <div className="mt-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex justify-between items-center text-xs">
              <span className="text-slate-600 dark:text-slate-400">Current Outstanding Debt:</span>
              <span className="font-mono font-bold text-amber-700 dark:text-amber-400 text-sm">
                ₦{Number(adjustingCustomer.outstandingDebt).toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </span>
            </div>

            {adjustError && (
              <div className="mt-3 p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-xl text-red-700 dark:text-red-300 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-500 mt-0.5" />
                <span className="leading-snug">{adjustError}</span>
              </div>
            )}

            <form onSubmit={handleQuickAdjustDebt} className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAdjustType('pay');
                    setAdjustError(null);
                  }}
                  className={`py-2 text-xs font-semibold rounded-lg border transition-all cursor-pointer ${
                    adjustType === 'pay'
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                      : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  Record Payment (Settle)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAdjustType('add');
                    setAdjustError(null);
                  }}
                  className={`py-2 text-xs font-semibold rounded-lg border transition-all cursor-pointer ${
                    adjustType === 'add'
                      ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
                      : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  Add More Debt
                </button>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {adjustType === 'pay' ? 'Payment Amount (₦)' : 'New Debt Amount to Add (₦)'}
                  </label>
                  {adjustType === 'pay' && (adjustingCustomer.outstandingDebt || 0) > 0 && (
                    <button
                      type="button"
                      onClick={() => setAdjustAmount(String(adjustingCustomer.outstandingDebt))}
                      className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      Settle Full Debt (₦{Number(adjustingCustomer.outstandingDebt).toLocaleString()})
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  min="0.01"
                  step="any"
                  required
                  value={adjustAmount}
                  onChange={(e) => {
                    setAdjustAmount(e.target.value);
                    if (adjustError) setAdjustError(null);
                  }}
                  placeholder="0.00"
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-sm font-bold font-mono text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />

                {/* Overpayment Warning */}
                {adjustType === 'pay' &&
                  roundCurrency(parseFloat(adjustAmount)) > roundCurrency(adjustingCustomer.outstandingDebt || 0) && (
                    <p className="text-red-500 text-[11px] font-semibold mt-1 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 text-red-500 shrink-0" />
                      Amount exceeds current debt (₦{Number(adjustingCustomer.outstandingDebt).toLocaleString()}). Overpayments are rejected.
                    </p>
                  )}
              </div>

              {adjustType === 'pay' ? (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Payment Channel
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {(['Cash', 'Transfer', 'POS'] as const).map((method) => (
                        <button
                          key={method}
                          type="button"
                          onClick={() => setAdjustPaymentMethod(method)}
                          className={`py-1.5 px-2 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                            adjustPaymentMethod === method
                              ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 text-emerald-800 dark:text-emerald-300 ring-2 ring-emerald-500/20'
                              : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {method}
                        </button>
                      ))}
                    </div>

                    {/* Moniepoint POS Terminal Integration */}
                    {adjustPaymentMethod === 'POS' && (
                      <div className="mt-2.5 p-3 bg-blue-50/80 dark:bg-blue-950/30 rounded-xl border border-blue-200 dark:border-blue-500/30 space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                            <Smartphone className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                            Moniepoint POS Terminal
                          </span>
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-500/30">
                            Push-to-Pay
                          </span>
                        </div>

                        {verifiedDebtPosRef ? (
                          <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                              <div>
                                <div className="text-[10px] font-black text-emerald-700 dark:text-emerald-400">
                                  POS Payment Confirmed
                                </div>
                                <div className="text-[9px] font-mono text-slate-500">Ref: {verifiedDebtPosRef}</div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setVerifiedDebtPosRef(null);
                                setAdjustReason('');
                              }}
                              className="text-[10px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 underline cursor-pointer"
                            >
                              Reset
                            </button>
                          </div>
                        ) : (
                          <>
                            <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-tight">
                              Push ₦{Number(adjustAmount || 0).toLocaleString()} to the POS terminal for card payment.
                            </p>
                            <button
                              type="button"
                              onClick={() => setIsDebtPosModalOpen(true)}
                              disabled={!adjustAmount || parseFloat(adjustAmount) <= 0}
                              className="w-full py-1.5 px-3 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-xs transition-colors disabled:opacity-50"
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                              <span>Push ₦{Number(adjustAmount || 0).toLocaleString()} to Moniepoint Terminal</span>
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Payment Note / Receipt Reference (Optional)
                    </label>
                    <input
                      type="text"
                      maxLength={500}
                      value={adjustReason}
                      onChange={(e) => setAdjustReason(e.target.value)}
                      placeholder="e.g. Settle balance for Kano fabrics batch"
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                      Recorded as Debt Recovery (Cash Inflow, not counted as new sales revenue).
                    </p>
                  </div>
                </>
              ) : (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Reason / Justification for Added Debt <span className="text-red-500">*</span>
                    </label>
                    <span className="text-[10px] text-slate-400 font-mono">
                      {adjustReason.length}/500
                    </span>
                  </div>
                  <textarea
                    rows={2}
                    required
                    maxLength={500}
                    value={adjustReason}
                    onChange={(e) => {
                      setAdjustReason(e.target.value);
                      if (adjustError) setAdjustError(null);
                    }}
                    placeholder="Enter reason or invoice note (e.g. 5 rolls of material on credit, Invoice #884)"
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 resize-none"
                  />
                  <div className="p-2.5 bg-amber-50 dark:bg-amber-950/40 rounded-xl border border-amber-200 dark:border-amber-800/80 text-[10px] text-amber-900 dark:text-amber-300 leading-relaxed mt-1">
                    <strong>Permanent Audit Log:</strong> This debt addition is saved with customer details, timestamp, and a unique Transaction ID using an atomic transaction.
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setAdjustingCustomer(null)}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    adjustLoading ||
                    (adjustType === 'pay' && roundCurrency(parseFloat(adjustAmount)) > roundCurrency(adjustingCustomer.outstandingDebt || 0))
                  }
                  className={`px-4 py-2 text-xs font-semibold text-white rounded-lg shadow-xs cursor-pointer flex items-center gap-1.5 transition-all ${
                    adjustType === 'pay'
                      ? 'bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:cursor-not-allowed'
                      : 'bg-amber-600 hover:bg-amber-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:cursor-not-allowed'
                  }`}
                >
                  {adjustLoading && (
                    <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  )}
                  {adjustType === 'pay' ? 'Confirm Payment' : 'Save Debt Addition'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Moniepoint POS Terminal Push Modal for Debt Recovery */}
      {adjustingCustomer && (
        <MoniepointPosModal
          isOpen={isDebtPosModalOpen}
          onClose={() => setIsDebtPosModalOpen(false)}
          amount={parseFloat(adjustAmount) || 0}
          customerName={adjustingCustomer.customerName}
          customerId={adjustingCustomer.id}
          defaultNarration={`SU & I MAIZARE Debt Recovery: ${adjustingCustomer.customerName} (₦${Number(adjustAmount || 0).toLocaleString()})`}
          onPaymentSuccess={(paymentInfo) => {
            setVerifiedDebtPosRef(paymentInfo.merchantReference);
            setAdjustReason(`Moniepoint POS: ${paymentInfo.merchantReference}`);
          }}
        />
      )}
    </div>
  );
};
