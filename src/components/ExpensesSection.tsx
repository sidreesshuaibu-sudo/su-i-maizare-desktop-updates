import React, { useState, useEffect } from 'react';
import { Expense, ExpenseInput, EXPENSE_CATEGORIES, PaymentMethod } from '../types';
import {
  subscribeToUserExpenses,
  createExpense,
  updateExpenseRecord,
  deleteExpenseRecord,
} from '../services/expenseService';
import { ExpenseModal } from './ExpenseModal';
import { getHumanReadableErrorMessage } from '../firebaseErrors';
import {
  extractDateString,
  formatLocalDate,
  getDateRangeForPreset,
  isDateInRange,
} from '../utils/profitLossCalculator';
import {
  Receipt,
  PlusCircle,
  Search,
  Filter,
  Calendar,
  CreditCard,
  Edit2,
  Trash2,
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  RefreshCw,
  Wallet,
  TrendingDown,
  Building,
  Zap,
  Truck,
  DollarSign
} from 'lucide-react';

interface ExpensesSectionProps {
  userId: string;
}

export const ExpensesSection: React.FC<ExpensesSectionProps> = ({ userId }) => {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters & Search
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | 'yesterday' | 'week' | 'month' | 'year' | 'custom'>('all');
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');

  // Modals state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [modalLoading, setModalLoading] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Delete Confirmation state
  const [expenseToDelete, setExpenseToDelete] = useState<Expense | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // Toast
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  useEffect(() => {
    setLoading(true);
    setError(null);

    const unsubscribe = subscribeToUserExpenses(
      userId,
      (list) => {
        setExpenses(list);
        setLoading(false);
      },
      (err) => {
        setError(getHumanReadableErrorMessage(err));
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [userId]);

  // Calculations for Today, This Week, This Month using normalized local YYYY-MM-DD ranges
  const now = new Date();
  const todayStr = formatLocalDate(now);
  const weekRange = getDateRangeForPreset('this_week');
  const monthRange = getDateRangeForPreset('this_month');
  const yearRange = getDateRangeForPreset('this_year');
  const yesterdayRange = getDateRangeForPreset('yesterday');

  const totalToday = expenses
    .filter((e) => extractDateString(e.date || e.createdAt) === todayStr)
    .reduce((sum, e) => sum + (e.amount || 0), 0);

  const totalThisWeek = expenses
    .filter((e) => isDateInRange(e.date || e.createdAt, weekRange))
    .reduce((sum, e) => sum + (e.amount || 0), 0);

  const totalThisMonth = expenses
    .filter((e) => isDateInRange(e.date || e.createdAt, monthRange))
    .reduce((sum, e) => sum + (e.amount || 0), 0);

  const totalAllTime = expenses.reduce((sum, e) => sum + (e.amount || 0), 0);

  // Filtered Expenses
  const filteredExpenses = expenses.filter((e) => {
    // 1. Category Filter
    if (selectedCategory !== 'all' && e.category !== selectedCategory) {
      return false;
    }

    // 2. Payment Method Filter
    if (selectedPaymentMethod !== 'all' && e.paymentMethod !== selectedPaymentMethod) {
      return false;
    }

    // 3. Date Filter (safe local YYYY-MM-DD comparisons)
    if (dateFilter !== 'all') {
      const expDateStr = extractDateString(e.date || e.createdAt);

      if (dateFilter === 'today') {
        if (expDateStr !== todayStr) return false;
      } else if (dateFilter === 'yesterday') {
        if (expDateStr !== yesterdayRange.startDate) return false;
      } else if (dateFilter === 'week') {
        if (!isDateInRange(expDateStr, weekRange)) return false;
      } else if (dateFilter === 'month') {
        if (!isDateInRange(expDateStr, monthRange)) return false;
      } else if (dateFilter === 'year') {
        if (!isDateInRange(expDateStr, yearRange)) return false;
      } else if (dateFilter === 'custom') {
        if (customStartDate && expDateStr < customStartDate) return false;
        if (customEndDate && expDateStr > customEndDate) return false;
      }
    }

    // 4. Search Filter
    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      const matches =
        e.title.toLowerCase().includes(term) ||
        e.category.toLowerCase().includes(term) ||
        (e.description && e.description.toLowerCase().includes(term)) ||
        e.paymentMethod.toLowerCase().includes(term);
      if (!matches) return false;
    }

    return true;
  });

  const handleOpenAddModal = () => {
    setEditingExpense(null);
    setModalError(null);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (exp: Expense) => {
    setEditingExpense(exp);
    setModalError(null);
    setIsModalOpen(true);
  };

  const handleFormSubmit = async (data: ExpenseInput) => {
    setModalLoading(true);
    setModalError(null);
    try {
      if (editingExpense) {
        await updateExpenseRecord(userId, editingExpense.id, data);
        showToast(`Updated "${data.title}" successfully!`);
      } else {
        await createExpense(userId, data);
        showToast(`Recorded expense: "${data.title}" (₦${data.amount.toLocaleString()})`);
      }
      setIsModalOpen(false);
      setEditingExpense(null);
    } catch (err) {
      setModalError(getHumanReadableErrorMessage(err));
    } finally {
      setModalLoading(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!expenseToDelete) return;
    setDeleteLoading(true);
    try {
      await deleteExpenseRecord(userId, expenseToDelete.id);
      showToast(`Deleted expense: "${expenseToDelete.title}"`);
      setExpenseToDelete(null);
    } catch (err) {
      setError(getHumanReadableErrorMessage(err));
    } finally {
      setDeleteLoading(false);
    }
  };

  const exportExpensesCSV = () => {
    if (filteredExpenses.length === 0) return;
    const headers = ['Date', 'Expense Title', 'Category', 'Amount (₦)', 'Payment Method', 'Notes / Description'];
    const rows = filteredExpenses.map((e) => [
      `"${e.date}"`,
      `"${e.title.replace(/"/g, '""')}"`,
      `"${e.category.replace(/"/g, '""')}"`,
      e.amount,
      `"${e.paymentMethod}"`,
      `"${(e.description || '').replace(/"/g, '""')}"`,
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `SU_MAIZARE_Expenses_${formatLocalDate(new Date())}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Helper for Payment Method badges
  const getPaymentBadge = (method: PaymentMethod) => {
    switch (method) {
      case 'Cash':
        return (
          <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            Cash
          </span>
        );
      case 'Transfer':
        return (
          <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
            Bank Transfer
          </span>
        );
      case 'POS':
        return (
          <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-purple-50 text-purple-700 border border-purple-200">
            POS Terminal
          </span>
        );
      default:
        return <span>{method}</span>;
    }
  };

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-emerald-400 border border-emerald-500/40 px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2 text-xs font-semibold animate-in slide-in-from-bottom duration-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Financial Separation Notice */}
      <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#0B132B] text-slate-900 dark:text-white border border-slate-200 dark:border-amber-500/25 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-500 flex items-center justify-center shrink-0 mt-0.5">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-sm text-slate-900 dark:text-white">Operating Overheads &amp; Expenses Ledger</h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              Ordinary operating expenses (Rent, Electricity, Salary, Transport, Food, Loading, Packaging, Repairs) are recorded here and strictly kept separate from stock purchase costs to safeguard accurate gross vs net profit calculations.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleOpenAddModal}
          className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 rounded-xl shadow-md shadow-emerald-950/40 flex items-center gap-1.5 transition-all shrink-0 cursor-pointer whitespace-nowrap"
        >
          <PlusCircle className="w-4 h-4" />
          <span>Add Expense</span>
        </button>
      </div>

      {/* Summary KPI Cards: Today, This Week, This Month */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-6">
        {/* Today's Expenses */}
        <div className="bg-white dark:bg-[#0B132B] p-5 sm:p-7 rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-amber-500/20 shadow-sm flex flex-col justify-between group min-w-0">
          <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4">
            <span className="text-[11px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-300 truncate">Today</span>
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Calendar className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white font-mono tabular-nums leading-none truncate">
              ₦{totalToday.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-2.5 sm:mt-3 block font-bold uppercase tracking-widest">{todayStr}</span>
          </div>
        </div>

        {/* This Week's Expenses */}
        <div className="bg-white dark:bg-[#0B132B] p-5 sm:p-7 rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-amber-500/20 shadow-sm flex flex-col justify-between group min-w-0">
          <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4">
            <span className="text-[11px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-300 truncate">This Week</span>
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <TrendingDown className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white font-mono tabular-nums leading-none truncate">
              ₦{totalThisWeek.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-2.5 sm:mt-3 block font-bold uppercase tracking-widest">Mon — Sun</span>
          </div>
        </div>

        {/* This Month's Expenses */}
        <div className="bg-white dark:bg-[#0B132B] p-5 sm:p-7 rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-amber-500/20 shadow-sm flex flex-col justify-between group min-w-0">
          <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4">
            <span className="text-[11px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-300 truncate">This Month</span>
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <Receipt className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-2xl sm:text-3xl font-black text-rose-600 dark:text-rose-400 font-mono tabular-nums leading-none truncate">
              ₦{totalThisMonth.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-2.5 sm:mt-3 block font-bold uppercase tracking-widest">
              {now.toLocaleString('default', { month: 'long' })}
            </span>
          </div>
        </div>

        {/* All-time Expenses */}
        <div className="bg-white dark:bg-[#0B132B] p-5 sm:p-7 rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-amber-500/20 shadow-sm flex flex-col justify-between group min-w-0">
          <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4">
            <span className="text-[11px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-300 truncate">Total Outlay</span>
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-slate-500/10 border border-slate-500/20 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white font-mono tabular-nums leading-none truncate">
              ₦{totalAllTime.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-2.5 sm:mt-3 block font-bold uppercase tracking-widest">{expenses.length} Records</span>
          </div>
        </div>
      </div>

      {/* Main Expenses Table Card */}
      <div className="bg-white dark:bg-[#0B132B] rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-amber-500/20 shadow-sm overflow-hidden transition-colors">
        {/* Header Toolbar */}
        <div className="p-4 sm:p-6 lg:p-8 border-b border-slate-100 dark:border-navy-800 flex flex-col md:flex-row md:items-center justify-between gap-4 sm:gap-6 bg-slate-50 dark:bg-navy-950/40">
          <div>
            <div className="flex items-center gap-3">
              <h2 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-3">
                <span>Operating Expenses</span>
                <span className="px-4 py-1.5 rounded-full text-xs font-black bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 uppercase tracking-widest">
                  {filteredExpenses.length} Entries
                </span>
              </h2>
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 font-bold leading-relaxed max-w-2xl">
              All non-inventory costs including shop rent, logistics, utility bills, and merchant payroll.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={exportExpensesCSV}
              disabled={filteredExpenses.length === 0}
              className="px-5 py-3 text-xs font-black text-slate-700 dark:text-slate-200 bg-white dark:bg-navy-800 border border-slate-200 dark:border-navy-700 hover:bg-slate-50 dark:hover:bg-navy-700 disabled:opacity-50 rounded-2xl flex items-center gap-2 transition-all shadow-sm cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              <span>EXPORT CSV</span>
            </button>

            <button
              type="button"
              onClick={handleOpenAddModal}
              className="px-6 py-3 text-xs font-black text-white bg-emerald-600 hover:bg-emerald-700 rounded-2xl shadow-lg shadow-emerald-900/10 flex items-center gap-2 transition-all cursor-pointer"
            >
              <PlusCircle className="w-4 h-4" />
              <span>NEW EXPENSE</span>
            </button>
          </div>
        </div>

        {/* Filters Bar: Search, Category, Date, Payment Method (Requirement 8) */}
        <div className="p-6 border-b border-slate-100 dark:border-navy-800 bg-white dark:bg-navy-900 grid grid-cols-1 xl:grid-cols-4 gap-4">
            {/* Search */}
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-slate-400">
                <Search className="w-5 h-5" />
              </div>
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search description..."
                className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-2xl pl-12 pr-4 py-3 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 font-bold"
              />
            </div>

            {/* Category Filter */}
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-2xl px-4 py-3 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 font-black cursor-pointer"
            >
              <option value="all">All Categories</option>
              {EXPENSE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>

            {/* Payment Method Filter */}
            <select
              value={selectedPaymentMethod}
              onChange={(e) => setSelectedPaymentMethod(e.target.value)}
              className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-2xl px-4 py-3 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 font-black cursor-pointer"
            >
              <option value="all">All Channels</option>
              <option value="Cash">Cash</option>
              <option value="Transfer">Transfer</option>
              <option value="POS">POS</option>
            </select>

            {/* Date Preset Filter */}
            <select
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value as any)}
              className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-2xl px-4 py-3 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 font-black cursor-pointer"
            >
              <option value="all">All Time</option>
              <option value="today">Today</option>
              <option value="yesterday">Yesterday</option>
              <option value="week">This Week</option>
              <option value="month">This Month</option>
              <option value="year">This Year</option>
              <option value="custom">Custom Range...</option>
            </select>
        </div>

        {dateFilter === 'custom' && (
          <div className="px-6 py-3.5 border-b border-slate-100 dark:border-navy-800 bg-slate-50 dark:bg-navy-950/60 flex flex-wrap items-center gap-3">
            <span className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-emerald-500" />
              Custom Date Range:
            </span>
            <div className="flex items-center gap-2">
              <label className="text-xs font-bold text-slate-500 dark:text-slate-400">From:</label>
              <input
                type="date"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs font-bold text-slate-500 dark:text-slate-400">To:</label>
              <input
                type="date"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>
            {(customStartDate || customEndDate) && (
              <button
                type="button"
                onClick={() => {
                  setCustomStartDate('');
                  setCustomEndDate('');
                }}
                className="text-xs font-black text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
              >
                Reset dates
              </button>
            )}
          </div>
        )}

        {/* Expenses Table */}
        <div className="overflow-x-auto min-h-[400px] scrollbar-thin">
          {loading ? (
            <div className="py-32 flex flex-col items-center justify-center text-slate-400 gap-4">
              <RefreshCw className="w-10 h-10 animate-spin text-emerald-500" />
              <p className="text-sm font-black uppercase tracking-widest">Synchronizing Ledger...</p>
            </div>
          ) : filteredExpenses.length === 0 ? (
            <div className="py-32 text-center px-6">
              <div className="w-20 h-20 rounded-3xl bg-slate-50 dark:bg-navy-950 text-slate-400 flex items-center justify-center mx-auto mb-6 border border-slate-200 dark:border-navy-800">
                <Receipt className="w-10 h-10 text-slate-300 dark:text-navy-800" />
              </div>
              <h3 className="text-xl font-black text-slate-900 dark:text-white uppercase tracking-tight">No expenses found</h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-3 font-bold">
                {searchTerm || selectedCategory !== 'all' || dateFilter !== 'all' || selectedPaymentMethod !== 'all'
                  ? 'Try clearing your filters or changing date parameters.'
                  : 'Track shop overheads such as rent, electricity, transportation, staff salary, and repairs.'}
              </p>
            </div>
          ) : (
            <table className="w-full text-left border-separate border-spacing-0 min-w-[1000px]">
              <thead>
                <tr className="bg-[#0B132B] text-white">
                  <th className="py-5 px-8 font-black uppercase tracking-widest text-[11px] rounded-tl-2xl border-b border-navy-800">Date</th>
                  <th className="py-5 px-6 font-black uppercase tracking-widest text-[11px] border-b border-navy-800">Title</th>
                  <th className="py-5 px-6 font-black uppercase tracking-widest text-[11px] border-b border-navy-800">Category</th>
                  <th className="py-5 px-6 font-black uppercase tracking-widest text-[11px] text-center border-b border-navy-800">Method</th>
                  <th className="py-5 px-6 font-black uppercase tracking-widest text-[11px] text-right border-b border-navy-800">Amount</th>
                  <th className="py-5 px-8 font-black uppercase tracking-widest text-[11px] rounded-tr-2xl border-b border-navy-800 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="bg-white dark:bg-navy-900">
                {filteredExpenses.map((expense) => (
                  <tr key={expense.id} className="group hover:bg-slate-50 dark:hover:bg-navy-800/50 transition-colors">
                    <td className="py-5 px-8 border-b border-slate-100 dark:border-navy-800 font-mono font-black text-slate-900 dark:text-slate-100 text-sm tabular-nums whitespace-nowrap">
                      {expense.date}
                    </td>
                    <td className="py-5 px-6 border-b border-slate-100 dark:border-navy-800">
                      <div className="font-black text-slate-900 dark:text-white text-base leading-tight mb-1">{expense.title}</div>
                      {expense.description && (
                         <div className="text-[11px] text-slate-500 dark:text-slate-400 font-bold truncate max-w-[200px]" title={expense.description}>
                            {expense.description}
                         </div>
                      )}
                    </td>
                    <td className="py-5 px-6 border-b border-slate-100 dark:border-navy-800">
                      <span className="text-xs font-black text-slate-700 dark:text-slate-300 uppercase tracking-[0.1em]">
                        {expense.category}
                      </span>
                    </td>
                    <td className="py-5 px-6 border-b border-slate-100 dark:border-navy-800 text-center">
                      {getPaymentBadge(expense.paymentMethod)}
                    </td>
                    <td className="py-5 px-6 border-b border-slate-100 dark:border-navy-800 text-right">
                      <div className="font-mono font-black text-rose-600 dark:text-rose-400 text-lg tabular-nums">
                        ₦{Number(expense.amount).toLocaleString(undefined, { minimumFractionDigits: 0 })}
                      </div>
                    </td>
                    <td className="py-5 px-8 border-b border-slate-100 dark:border-navy-800">
                      <div className="flex items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(expense)}
                          className="p-3 text-slate-600 dark:text-slate-400 hover:text-navy-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-navy-800 rounded-xl transition-colors cursor-pointer border border-slate-200 dark:border-navy-700"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setExpenseToDelete(expense)}
                          className="p-3 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/20 rounded-xl transition-colors cursor-pointer border border-transparent"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Add / Edit Expense Modal */}
      <ExpenseModal
        isOpen={isModalOpen}
        initialExpense={editingExpense}
        onClose={() => {
          setIsModalOpen(false);
          setEditingExpense(null);
        }}
        onSubmit={handleFormSubmit}
        loading={modalLoading}
        error={modalError}
      />

      {/* Delete Confirmation Modal */}
      {expenseToDelete && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-sm w-full p-6 text-center animate-in fade-in zoom-in-95">
            <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto mb-3">
              <Trash2 className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-slate-900 text-base">Delete Expense?</h3>
            <p className="text-xs text-slate-500 mt-2 leading-relaxed">
              Are you sure you want to delete <span className="font-semibold text-slate-800">"{expenseToDelete.title}"</span> (₦{expenseToDelete.amount.toLocaleString()})?
            </p>
            <div className="flex items-center justify-center gap-3 mt-6">
              <button
                type="button"
                disabled={deleteLoading}
                onClick={() => setExpenseToDelete(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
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
                Delete Expense
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
