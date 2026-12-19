import React, { useState, useEffect, useMemo } from 'react';
import { StockMovement, DebtPayment, DebtAdjustment, ReceiptData } from '../types';
import { subscribeToStockMovements } from '../services/inventoryService';
import { subscribeToUserDebtPayments, subscribeToUserDebtAdjustments } from '../services/debtPaymentService';
import { ReceiptModal } from './ReceiptModal';
import { buildSaleReceiptFromMovements } from '../utils/saleReceiptBuilder';
import {
  extractDateString,
  formatNigerianTime,
  getDateRangeForPreset,
  getNigerianTodayDate,
  isDateInRange,
} from '../utils/profitLossCalculator';
import {
  Search,
  Calendar,
  Filter,
  Receipt,
  ShoppingCart,
  PackagePlus,
  Banknote,
  RotateCcw,
  SlidersHorizontal,
  ArrowUpRight,
  ArrowDownRight,
  CheckCircle2,
  FileSpreadsheet,
  RefreshCw,
  Eye,
  User,
  Building2,
  Tag
} from 'lucide-react';

interface TransactionSearchSectionProps {
  userId: string;
}

export type UnifiedTransactionItem = {
  id: string;
  refNumber: string;
  date: string;
  time: string;
  type: 'sale' | 'restock' | 'debt_payment' | 'debt_adjustment' | 'return' | 'adjustment';
  typeLabel: string;
  partyName: string;
  productNames: string;
  amount: number;
  paidAmount?: number;
  paymentMethod: string;
  paymentStatus: string;
  note: string;
  rawRecord: any;
};

export const TransactionSearchSection: React.FC<TransactionSearchSectionProps> = ({ userId }) => {
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [debtPayments, setDebtPayments] = useState<DebtPayment[]>([]);
  const [debtAdjustments, setDebtAdjustments] = useState<DebtAdjustment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Search & Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | 'yesterday' | 'week' | 'month' | 'custom'>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Receipt Modal State
  const [selectedReceipt, setSelectedReceipt] = useState<ReceiptData | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);

    const unsubMovements = subscribeToStockMovements(
      userId,
      (list) => {
        setMovements(list);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      },
      1000
    );

    const unsubPayments = subscribeToUserDebtPayments(
      userId,
      (list) => {
        setDebtPayments(list);
      },
      (err) => console.error('Error loading debt payments:', err),
      1000
    );

    const unsubAdjustments = subscribeToUserDebtAdjustments(
      userId,
      (list) => {
        setDebtAdjustments(list);
      },
      (err) => console.error('Error loading debt adjustments:', err),
      1000
    );

    return () => {
      unsubMovements();
      unsubPayments();
      unsubAdjustments();
    };
  }, [userId]);

  // Date calculations anchored to Nigerian local calendar (Africa/Lagos, WAT)
  const todayStr = getNigerianTodayDate();
  const yesterdayRange = getDateRangeForPreset('yesterday');
  const yesterdayStr = yesterdayRange.startDate;
  const weekRange = getDateRangeForPreset('this_week');
  const monthRange = getDateRangeForPreset('this_month');

  // Consolidate all transactions into a unified list
  const unifiedTransactions = useMemo(() => {
    const list: UnifiedTransactionItem[] = [];

    // 1. Stock Movements (Sales, Restocks, Returns, Adjustments)
    movements.forEach((m) => {
      const isSale = m.type === 'sale';
      const isRestock = m.type === 'restock';
      const isReturn = m.type === 'return';
      const isAdjustment = m.type === 'adjustment';

      let typeLabel = 'Stock Movement';
      if (isSale) typeLabel = 'Sale Transaction';
      else if (isRestock) typeLabel = 'Restock / Purchase';
      else if (isReturn) typeLabel = 'Customer Return';
      else if (isAdjustment) typeLabel = 'Inventory Adjustment';

      list.push({
        id: m.id,
        refNumber: m.invoiceNumber || `MOV-${m.id.slice(0, 8).toUpperCase()}`,
        date: m.createdAt ? extractDateString(m.createdAt) : todayStr,
        time: m.createdAt ? formatNigerianTime(m.createdAt, '10:00 AM') : '10:00 AM',
        type: m.type,
        typeLabel,
        partyName: m.customerName || m.supplierName || (isSale ? 'Walk-in Customer' : isRestock ? 'General Supplier' : 'Internal Audit'),
        productNames: m.productName || 'General Goods',
        amount: m.totalAmount || (m.quantityChanged * (m.unitPrice || m.purchaseCost || 0)),
        paidAmount: m.paidAmount !== undefined ? m.paidAmount : (m.isCreditSale ? 0 : m.totalAmount),
        paymentMethod: m.paymentMethod || (isRestock ? 'Bank / Cash' : 'Cash'),
        paymentStatus: m.paymentStatus || (m.isCreditSale ? 'Credit' : 'Paid'),
        note: m.note || '',
        rawRecord: m,
      });
    });

    // 2. Debt Payments (Debt Recovery)
    debtPayments.forEach((p) => {
      list.push({
        id: p.id,
        refNumber: `DEBT-PAY-${p.id.slice(0, 8).toUpperCase()}`,
        date: p.date || (p.createdAt ? extractDateString(p.createdAt) : todayStr),
        time: p.createdAt ? formatNigerianTime(p.createdAt, '10:00 AM') : '10:00 AM',
        type: 'debt_payment',
        typeLabel: 'Debt Payment / Recovery',
        partyName: p.customerName || 'Customer',
        productNames: 'Debt Settlement / Account Recovery',
        amount: p.amount || 0,
        paidAmount: p.amount || 0,
        paymentMethod: p.paymentMethod || 'Cash',
        paymentStatus: 'Settled',
        note: p.note || 'Debt recovery payment received',
        rawRecord: p,
      });
    });

    // 3. Debt Adjustments (Added Debt)
    debtAdjustments.forEach((a) => {
      list.push({
        id: a.id,
        refNumber: `DEBT-ADD-${a.id.slice(0, 8).toUpperCase()}`,
        date: a.date || (a.createdAt ? extractDateString(a.createdAt) : todayStr),
        time: a.createdAt ? formatNigerianTime(a.createdAt, '10:00 AM') : '10:00 AM',
        type: 'debt_adjustment',
        typeLabel: 'Debt Addition (Bashi)',
        partyName: a.customerName || 'Customer',
        productNames: 'Customer Debt Ledger Addition',
        amount: a.amount || 0,
        paidAmount: 0,
        paymentMethod: 'Account Ledger',
        paymentStatus: 'Credit',
        note: a.reason || 'Debt added to customer account',
        rawRecord: a,
      });
    });

    // Sort by timestamp descending
    return list.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [movements, debtPayments, debtAdjustments, todayStr]);

  // Filtered transactions based on search criteria
  const filteredTransactions = useMemo(() => {
    return unifiedTransactions.filter((tx) => {
      // 1. Type Filter
      if (typeFilter !== 'all' && tx.type !== typeFilter) {
        return false;
      }

      // 2. Date Filter
      if (dateFilter !== 'all') {
        if (dateFilter === 'today') {
          if (tx.date !== todayStr) return false;
        } else if (dateFilter === 'yesterday') {
          if (tx.date !== yesterdayStr) return false;
        } else if (dateFilter === 'week') {
          if (!isDateInRange(tx.date, weekRange)) return false;
        } else if (dateFilter === 'month') {
          if (!isDateInRange(tx.date, monthRange)) return false;
        } else if (dateFilter === 'custom') {
          if (startDate && tx.date < startDate) return false;
          if (endDate && tx.date > endDate) return false;
        }
      }

      // 3. Search Query (Transaction/receipt number, customer name, date, product name)
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        const matchesRef = tx.refNumber.toLowerCase().includes(query) || tx.id.toLowerCase().includes(query);
        const matchesParty = tx.partyName.toLowerCase().includes(query);
        const matchesDate = tx.date.toLowerCase().includes(query);
        const matchesProduct = tx.productNames.toLowerCase().includes(query);
        const matchesNote = tx.note.toLowerCase().includes(query);
        const matchesMethod = tx.paymentMethod.toLowerCase().includes(query);

        if (!matchesRef && !matchesParty && !matchesDate && !matchesProduct && !matchesNote && !matchesMethod) {
          return false;
        }
      }

      return true;
    });
  }, [unifiedTransactions, typeFilter, dateFilter, todayStr, yesterdayStr, weekRange, monthRange, startDate, endDate, searchQuery]);

  // Handle viewing receipt for a transaction
  const handleViewReceipt = (tx: UnifiedTransactionItem) => {
    if (tx.type === 'debt_payment') {
      const receipt: ReceiptData = {
        id: tx.refNumber,
        date: tx.date,
        time: tx.time,
        amount: tx.amount,
        paymentMethod: tx.paymentMethod,
        description: tx.note || 'Debt Recovery Settlement',
        source: 'Debt Recovery Ledger',
        customerName: tx.partyName,
        customerId: tx.rawRecord.customerId || '',
        totalPurchaseAmount: tx.amount,
        previousBalance: 0,
        remainingBalance: 0,
        receiptType: 'debt_recovery',
      };
      setSelectedReceipt(receipt);
      return;
    }

    if (tx.type === 'debt_adjustment') {
      const receipt: ReceiptData = {
        id: tx.refNumber,
        date: tx.date,
        time: tx.time,
        amount: 0,
        paymentMethod: 'Account Ledger',
        description: tx.note || 'Customer Debt Ledger Addition',
        source: 'Customer Debt Ledger',
        customerName: tx.partyName,
        customerId: tx.rawRecord.customerId || '',
        totalPurchaseAmount: tx.amount,
        previousBalance: 0,
        remainingBalance: tx.amount,
        receiptType: 'debt_statement',
      };
      setSelectedReceipt(receipt);
      return;
    }

    if (tx.type === 'sale') {
      const m = tx.rawRecord as StockMovement;
      const related = m.invoiceNumber
        ? movements.filter((other) => other.type === 'sale' && other.invoiceNumber === m.invoiceNumber)
        : [m];
      const targetMovements = related.length > 0 ? related : [m];
      setSelectedReceipt(buildSaleReceiptFromMovements(targetMovements, null, m.invoiceNumber || tx.refNumber));
      return;
    }

    if (tx.type === 'restock') {
      const m = tx.rawRecord as StockMovement;
      const receipt: ReceiptData = {
        id: m.invoiceNumber || tx.refNumber,
        date: tx.date,
        time: tx.time,
        amount: m.paidAmount !== undefined ? m.paidAmount : m.totalAmount,
        paymentMethod: m.paymentMethod || 'Bank Transfer',
        description: m.note || `Restock: ${m.productName}`,
        customerName: m.supplierName || 'General Supplier',
        customerId: m.supplierId || '',
        totalPurchaseAmount: m.totalAmount || 0,
        previousBalance: 0,
        remainingBalance: m.creditDebtAmount || 0,
        productDetails: `${m.productName}${m.colour ? ` (${m.colour})` : ''} - ${m.quantityChanged} ${m.unit || 'pcs'} @ ₦${(m.unitPrice || m.purchaseCost || 0).toLocaleString()} = ₦${(m.totalAmount || 0).toLocaleString()}`,
        receiptType: 'purchase',
      };
      setSelectedReceipt(receipt);
    }
  };

  const exportCSV = () => {
    if (filteredTransactions.length === 0) return;
    const headers = ['Transaction ID / Ref', 'Date & Time', 'Transaction Type', 'Party / Customer Name', 'Product / Description', 'Amount (₦)', 'Payment Method', 'Payment Status', 'Note'];
    const rows = filteredTransactions.map((tx) => [
      `"${tx.refNumber}"`,
      `"${tx.date} ${tx.time}"`,
      `"${tx.typeLabel}"`,
      `"${tx.partyName.replace(/"/g, '""')}"`,
      `"${tx.productNames.replace(/"/g, '""')}"`,
      tx.amount,
      `"${tx.paymentMethod}"`,
      `"${tx.paymentStatus}"`,
      `"${tx.note.replace(/"/g, '""')}"`,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `SU_MAIZARE_Transaction_Search_${getNigerianTodayDate()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-200">
      {/* Header Banner */}
      <div className="bg-white dark:bg-[#0B132B] rounded-3xl p-5 sm:p-7 md:p-8 border border-slate-200 dark:border-navy-800 shadow-sm relative overflow-hidden flex flex-col xl:flex-row xl:items-center justify-between gap-5 transition-all">
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-amber-500 via-amber-400 to-amber-600" />

        <div className="space-y-1.5 min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span className="text-[10px] sm:text-xs font-black tracking-[0.2em] text-amber-600 dark:text-amber-400 uppercase">
              SU &amp; I MAIZARE
            </span>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
            <span className="text-[10px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Central Transaction Search
            </span>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 flex-wrap">
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight uppercase">
              Transaction Search Engine
            </h1>
            <span className="px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 shrink-0">
              {filteredTransactions.length} Results
            </span>
          </div>

          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-medium leading-relaxed max-w-3xl mt-1">
            Search sales, invoices, restocking orders, and debt recovery payments by receipt number, customer name, date, or product name.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={exportCSV}
            disabled={filteredTransactions.length === 0}
            className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-navy-800 dark:hover:bg-navy-700 text-slate-900 dark:text-slate-100 font-bold rounded-xl text-xs sm:text-sm border border-slate-200 dark:border-navy-700 flex items-center gap-2 transition-all disabled:opacity-50 cursor-pointer shadow-sm"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-500" />
            <span>Export CSV Report</span>
          </button>
        </div>
      </div>

      {/* Search & Filter Bar Card */}
      <div className="bg-white dark:bg-navy-900 rounded-3xl p-5 sm:p-6 border border-slate-200 dark:border-navy-800 shadow-sm space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Main Search Input */}
          <div className="lg:col-span-6 relative">
            <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-slate-400">
              <Search className="w-5 h-5 text-amber-500" />
            </div>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by receipt number, customer name, date, or product..."
              className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-2xl pl-12 pr-4 py-3.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/20 font-bold"
            />
          </div>

          {/* Type Filter */}
          <div className="lg:col-span-3">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-2xl px-4 py-3.5 text-sm text-slate-900 dark:text-white font-bold focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            >
              <option value="all">All Transaction Types</option>
              <option value="sale">Sales Invoices</option>
              <option value="restock">Restock / Purchases</option>
              <option value="debt_payment">Debt Payments / Recovery</option>
              <option value="debt_adjustment">Debt Additions (Bashi)</option>
              <option value="return">Customer Returns</option>
            </select>
          </div>

          {/* Date Filter */}
          <div className="lg:col-span-3">
            <select
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value as any)}
              className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-2xl px-4 py-3.5 text-sm text-slate-900 dark:text-white font-bold focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            >
              <option value="all">All Dates</option>
              <option value="today">Today</option>
              <option value="yesterday">Yesterday</option>
              <option value="week">This Week</option>
              <option value="month">This Month</option>
              <option value="custom">Custom Date Range</option>
            </select>
          </div>
        </div>

        {/* Custom Date Range Pickers */}
        {dateFilter === 'custom' && (
          <div className="flex flex-wrap items-center gap-4 pt-3 border-t border-slate-100 dark:border-navy-800 animate-in fade-in duration-200">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-500">From:</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-bold"
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-500">To:</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-bold"
              />
            </div>
          </div>
        )}
      </div>

      {/* Results Table Card */}
      <div className="bg-white dark:bg-navy-900 rounded-3xl border border-slate-200 dark:border-navy-800 shadow-sm overflow-hidden">
        <div className="p-4 sm:p-6 border-b border-slate-100 dark:border-navy-800 bg-slate-50/70 dark:bg-navy-950/60 flex items-center justify-between">
          <h3 className="font-black text-slate-900 dark:text-white text-sm sm:text-base uppercase tracking-wider">
            Matching Transactions ({filteredTransactions.length})
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400 font-bold">
            Real-time searchable ledger
          </span>
        </div>

        <div className="overflow-x-auto min-h-[350px]">
          {loading ? (
            <div className="py-32 flex flex-col items-center justify-center text-slate-400 gap-4">
              <RefreshCw className="w-10 h-10 animate-spin text-amber-500" />
              <p className="text-sm font-black uppercase tracking-widest">Searching Transactions...</p>
            </div>
          ) : filteredTransactions.length === 0 ? (
            <div className="py-32 text-center px-6">
              <div className="w-20 h-20 rounded-3xl bg-slate-50 dark:bg-navy-950 text-slate-400 flex items-center justify-center mx-auto mb-6 border border-slate-200 dark:border-navy-800">
                <Search className="w-10 h-10 text-slate-300 dark:text-navy-800" />
              </div>
              <h3 className="text-xl font-black text-slate-900 dark:text-white uppercase tracking-tight">No transactions found</h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-3 font-bold">
                No records match your search query or filters. Try searching by receipt number, customer name, date, or product.
              </p>
            </div>
          ) : (
            <table className="w-full text-left border-separate border-spacing-0 min-w-[1000px]">
              <thead>
                <tr className="bg-[#0B132B] text-white">
                  <th className="py-4 px-6 font-black uppercase tracking-widest text-[11px] rounded-tl-2xl border-b border-navy-800">Ref / Number</th>
                  <th className="py-4 px-6 font-black uppercase tracking-widest text-[11px] border-b border-navy-800">Date &amp; Time</th>
                  <th className="py-4 px-6 font-black uppercase tracking-widest text-[11px] border-b border-navy-800">Type</th>
                  <th className="py-4 px-6 font-black uppercase tracking-widest text-[11px] border-b border-navy-800">Party / Customer</th>
                  <th className="py-4 px-6 font-black uppercase tracking-widest text-[11px] border-b border-navy-800">Product / Particulars</th>
                  <th className="py-4 px-6 font-black uppercase tracking-widest text-[11px] border-b border-navy-800 text-right">Amount (₦)</th>
                  <th className="py-4 px-6 font-black uppercase tracking-widest text-[11px] border-b border-navy-800 text-center">Status</th>
                  <th className="py-4 px-6 font-black uppercase tracking-widest text-[11px] rounded-tr-2xl border-b border-navy-800 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="bg-white dark:bg-navy-900 divide-y divide-slate-100 dark:divide-navy-800">
                {filteredTransactions.map((tx) => {
                  const isSale = tx.type === 'sale';
                  const isRestock = tx.type === 'restock';
                  const isDebtPay = tx.type === 'debt_payment';

                  return (
                    <tr key={`${tx.type}-${tx.id}`} className="hover:bg-slate-50 dark:hover:bg-navy-800/50 transition-colors">
                      <td className="py-4 px-6 font-mono font-black text-xs text-amber-600 dark:text-amber-400">
                        #{tx.refNumber}
                      </td>
                      <td className="py-4 px-6 text-xs font-bold text-slate-700 dark:text-slate-300">
                        <div>{tx.date}</div>
                        <div className="text-[10px] text-slate-400 font-mono">{tx.time}</div>
                      </td>
                      <td className="py-4 px-6">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-wider ${
                          isSale
                            ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20'
                            : isRestock
                            ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                            : isDebtPay
                            ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20'
                            : 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20'
                        }`}>
                          {isSale ? <ShoppingCart className="w-3 h-3" /> : isRestock ? <PackagePlus className="w-3 h-3" /> : isDebtPay ? <Banknote className="w-3 h-3" /> : <Tag className="w-3 h-3" />}
                          <span>{tx.typeLabel}</span>
                        </span>
                      </td>
                      <td className="py-4 px-6 text-xs font-bold text-slate-900 dark:text-white">
                        {tx.partyName}
                      </td>
                      <td className="py-4 px-6 text-xs font-medium text-slate-600 dark:text-slate-300 max-w-[220px] truncate" title={tx.productNames}>
                        {tx.productNames}
                        {tx.note && <span className="block text-[10px] text-slate-400 truncate">{tx.note}</span>}
                      </td>
                      <td className="py-4 px-6 font-mono font-black text-slate-900 dark:text-white text-right">
                        ₦{Number(tx.amount).toLocaleString(undefined, { minimumFractionDigits: 0 })}
                      </td>
                      <td className="py-4 px-6 text-center">
                        <span className={`inline-block px-2.5 py-0.5 rounded text-[10px] font-black uppercase ${
                          tx.paymentStatus === 'Paid' || tx.paymentStatus === 'Settled'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-400'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-400'
                        }`}>
                          {tx.paymentStatus}
                        </span>
                      </td>
                      <td className="py-4 px-6 text-center">
                        <button
                          type="button"
                          onClick={() => handleViewReceipt(tx)}
                          className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-navy-800 dark:hover:bg-navy-700 text-slate-900 dark:text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors mx-auto cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 text-amber-500" />
                          <span>View Receipt</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Receipt Modal */}
      {selectedReceipt && (
        <ReceiptModal
          receipt={selectedReceipt}
          onClose={() => setSelectedReceipt(null)}
        />
      )}
    </div>
  );
};
