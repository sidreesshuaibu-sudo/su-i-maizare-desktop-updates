import React, { useState, useEffect } from 'react';
import { Expense, ExpenseInput, EXPENSE_CATEGORIES, PaymentMethod } from '../types';
import { X, Save, Receipt, Tag, DollarSign, Calendar, CreditCard, FileText, AlertCircle, RefreshCw } from 'lucide-react';
import { getNigerianTodayDate } from '../utils/profitLossCalculator';

interface ExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: ExpenseInput) => Promise<void>;
  initialExpense?: Expense | null;
  loading: boolean;
  error?: string | null;
}

export const ExpenseModal: React.FC<ExpenseModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  initialExpense,
  loading,
  error,
}) => {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [customCategory, setCustomCategory] = useState('');
  const [amount, setAmount] = useState<string>('');
  const [date, setDate] = useState<string>(() => getNigerianTodayDate());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [description, setDescription] = useState('');
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (initialExpense) {
      setTitle(initialExpense.title || '');
      if (EXPENSE_CATEGORIES.includes(initialExpense.category as any)) {
        setCategory(initialExpense.category);
        setCustomCategory('');
      } else {
        setCategory('Other Expenses');
        setCustomCategory(initialExpense.category || '');
      }
      setAmount(String(initialExpense.amount ?? ''));
      setDate(initialExpense.date || getNigerianTodayDate());
      setPaymentMethod(initialExpense.paymentMethod || 'Cash');
      setDescription(initialExpense.description || '');
    } else {
      setTitle('');
      setCategory(EXPENSE_CATEGORIES[0]);
      setCustomCategory('');
      setAmount('');
      setDate(getNigerianTodayDate());
      setPaymentMethod('Cash');
      setDescription('');
    }
    setValidationErrors({});
  }, [initialExpense, isOpen]);

  if (!isOpen) return null;

  const validate = () => {
    const errs: Record<string, string> = {};
    if (!title.trim()) {
      errs.title = 'Expense Title is required.';
    } else if (title.trim().length > 120) {
      errs.title = 'Expense Title must not exceed 120 characters.';
    }

    const finalCat = category === 'Other Expenses' && customCategory.trim() ? customCategory.trim() : category;
    if (!finalCat) {
      errs.category = 'Expense Category is required.';
    }

    const numAmount = parseFloat(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      errs.amount = 'Amount must be greater than zero.';
    }

    if (!date) {
      errs.date = 'Date is required.';
    }

    setValidationErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    const finalCat = category === 'Other Expenses' && customCategory.trim() ? customCategory.trim() : category;

    await onSubmit({
      title: title.trim(),
      category: finalCat,
      amount: parseFloat(amount) || 0,
      date: date.trim(),
      paymentMethod,
      description: description.trim() || undefined,
    });
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-navy-950/40 dark:bg-navy-950/80 backdrop-blur-md flex items-center justify-center p-4">
      <div className="relative bg-white dark:bg-navy-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-navy-800 max-w-lg w-full overflow-hidden animate-in fade-in zoom-in-95 duration-300">
        {/* Header */}
        <div className="flex items-center justify-between px-8 py-6 bg-navy-950 text-white border-b border-navy-800">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-navy-900 text-amber-500 rounded-xl shadow-inner border border-navy-800">
              <Receipt className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold tracking-tight uppercase">Record Expenditure</h3>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">Operational Overheads</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-2 rounded-xl hover:bg-navy-900 transition-all cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-8 space-y-8">
          {error && (
            <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-xl text-red-500 text-[10px] font-bold uppercase tracking-widest flex items-start gap-3">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* SECTION: EXPENSE DETAIL */}
          <div className="space-y-4">
            <h3 className="text-[10px] font-bold uppercase tracking-[0.3em] text-amber-600 dark:text-amber-500 flex items-center gap-3">
              <span className="w-6 h-px bg-amber-500/30" />
              Expense Detail
            </h3>

            <div className="space-y-2">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em]">Transaction Subject</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-slate-400">
                  <Receipt className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="E.G. UTILITY TOKEN, FUEL, RENT..."
                  className={`w-full bg-slate-50 dark:bg-navy-950 border ${
                    validationErrors.title ? 'border-red-500' : 'border-slate-200 dark:border-navy-800'
                  } rounded-xl pl-12 pr-4 py-3 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 transition-all uppercase`}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-6">
              <div className="space-y-2">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em]">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-xl px-4 py-3 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 cursor-pointer uppercase"
                >
                  {EXPENSE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
                {category === 'Other Expenses' && (
                  <input
                    type="text"
                    placeholder="SPECIFY..."
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value)}
                    className="mt-3 w-full bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-xl px-4 py-3 text-xs font-bold text-slate-900 dark:text-white uppercase"
                  />
                )}
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em]">Aggregate Amount</label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-slate-400 font-bold text-xs">₦</span>
                  <input
                    type="number"
                    step="any"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className={`w-full bg-slate-50 dark:bg-navy-950 border ${
                      validationErrors.amount ? 'border-red-500' : 'border-slate-200 dark:border-navy-800'
                    } rounded-xl pl-10 pr-4 py-3 text-xs font-bold font-mono text-slate-900 dark:text-white tabular-nums focus:outline-none focus:border-amber-500`}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* SECTION: TEMPORAL & SETTLEMENT */}
          <div className="space-y-4">
            <h3 className="text-[10px] font-bold uppercase tracking-[0.3em] text-amber-600 dark:text-amber-500 flex items-center gap-3">
              <span className="w-6 h-px bg-amber-500/30" />
              Temporal & Settlement
            </h3>

            <div className="grid grid-cols-2 gap-6">
              <div className="space-y-2">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em]">Transaction Date</label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-xl px-4 py-3 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em]">Settlement Path</label>
                <div className="grid grid-cols-3 gap-2 bg-slate-50 dark:bg-navy-950 p-1 rounded-xl border border-slate-200 dark:border-navy-800">
                  {(['Cash', 'Transfer', 'POS'] as PaymentMethod[]).map((method) => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => setPaymentMethod(method)}
                      className={`py-2 text-[10px] font-bold rounded-lg transition-all uppercase tracking-widest ${
                        paymentMethod === method
                          ? 'bg-navy-950 dark:bg-amber-500 text-white dark:text-navy-950 shadow-sm'
                          : 'text-slate-400 hover:text-navy-950 dark:hover:text-white'
                      }`}
                    >
                      {method}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* ACTIONS */}
          <div className="flex items-center justify-end gap-6 pt-6 border-t border-slate-100 dark:border-navy-800/50">
            <button
              type="button"
              disabled={loading}
              onClick={onClose}
              className="text-[10px] font-bold text-slate-400 uppercase tracking-widest hover:text-navy-950 dark:hover:text-white transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-8 py-3 bg-navy-950 dark:bg-amber-500 text-white dark:text-navy-950 text-[10px] font-bold uppercase tracking-[0.2em] rounded-lg shadow-xl hover:bg-navy-900 dark:hover:bg-amber-400 transition-all flex items-center gap-3 disabled:opacity-50"
            >
              {loading ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{initialExpense ? 'Update Archive' : 'Commit Record'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>

  );
};

