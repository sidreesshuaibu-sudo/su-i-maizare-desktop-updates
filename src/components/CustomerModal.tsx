import React, { useState, useEffect } from 'react';
import { Customer, CustomerInput } from '../types';
import { X, Save, User, Phone, MapPin, AlertCircle, DollarSign, FileText, Lock } from 'lucide-react';

interface CustomerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: CustomerInput) => Promise<void>;
  initialCustomer?: Customer | null;
  loading: boolean;
  error?: string | null;
}

export const CustomerModal: React.FC<CustomerModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  initialCustomer,
  loading,
  error,
}) => {
  const [customerName, setCustomerName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [address, setAddress] = useState('');
  const [notice, setNotice] = useState('');
  const [totalPurchase, setTotalPurchase] = useState<string>('0');
  const [outstandingDebt, setOutstandingDebt] = useState<string>('0');
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (initialCustomer) {
      setCustomerName(initialCustomer.customerName || '');
      setPhoneNumber(initialCustomer.phoneNumber || '');
      setAddress(initialCustomer.address || '');
      setNotice(initialCustomer.notice || '');
      setTotalPurchase(String(initialCustomer.totalPurchase ?? 0));
      setOutstandingDebt(String(initialCustomer.outstandingDebt ?? 0));
    } else {
      setCustomerName('');
      setPhoneNumber('');
      setAddress('');
      setNotice('');
      setTotalPurchase('0');
      setOutstandingDebt('0');
    }
    setValidationErrors({});
  }, [initialCustomer, isOpen]);

  if (!isOpen) return null;

  const validate = () => {
    const errs: Record<string, string> = {};
    if (!customerName.trim()) {
      errs.customerName = 'Customer Name is required.';
    } else if (customerName.trim().length > 120) {
      errs.customerName = 'Customer Name must not exceed 120 characters.';
    }

    if (!phoneNumber.trim()) {
      errs.phoneNumber = 'Phone Number is required.';
    } else if (phoneNumber.trim().length > 30) {
      errs.phoneNumber = 'Phone Number must not exceed 30 characters.';
    }

    if (address.length > 250) {
      errs.address = 'Address must not exceed 250 characters.';
    }

    if (notice.length > 500) {
      errs.notice = 'Notice must not exceed 500 characters.';
    }

    // Only validate manual inputs when creating a brand new customer
    if (!initialCustomer) {
      const tp = parseFloat(totalPurchase);
      if (isNaN(tp) || tp < 0) {
        errs.totalPurchase = 'Total Purchase must be a non-negative number.';
      }

      const od = parseFloat(outstandingDebt);
      if (isNaN(od) || od < 0) {
        errs.outstandingDebt = 'Outstanding Debt must be a non-negative number.';
      }
    }

    setValidationErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    // Safety: In edit mode, strictly preserve current financial balances so profile edits never overwrite them
    const preservedTotalPurchase = initialCustomer
      ? (typeof initialCustomer.totalPurchase === 'number' ? initialCustomer.totalPurchase : 0)
      : (parseFloat(totalPurchase) || 0);

    const preservedOutstandingDebt = initialCustomer
      ? (typeof initialCustomer.outstandingDebt === 'number' ? initialCustomer.outstandingDebt : 0)
      : (parseFloat(outstandingDebt) || 0);

    await onSubmit({
      customerName: customerName.trim(),
      phoneNumber: phoneNumber.trim(),
      address: address.trim(),
      notice: notice.trim(),
      totalPurchase: preservedTotalPurchase,
      outstandingDebt: preservedOutstandingDebt,
    });
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/70 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="relative bg-white dark:bg-[#0F172A] rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 max-w-xl w-full overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-900 dark:bg-slate-950 text-white">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold">
              {initialCustomer ? '✏️' : '👤'}
            </div>
            <div>
              <h3 className="font-bold text-base leading-tight">
                {initialCustomer ? 'Edit Customer Profile' : 'Add New Customer & Debt'}
              </h3>
              <p className="text-xs text-slate-400">SU & I MAIZARE Shop Ledger</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-xl text-red-700 dark:text-red-300 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-500 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Customer Name */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Customer Name <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <User className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="e.g. Ibrahim Abubakar"
                  maxLength={120}
                  className={`w-full bg-slate-50 dark:bg-slate-900 border ${
                    validationErrors.customerName
                      ? 'border-red-400 focus:ring-red-400'
                      : 'border-slate-300 dark:border-slate-700 focus:ring-emerald-500'
                  } rounded-xl pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2`}
                />
              </div>
              {validationErrors.customerName && (
                <p className="text-red-500 text-xs mt-1">{validationErrors.customerName}</p>
              )}
            </div>

            {/* Phone Number */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Phone Number <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <Phone className="w-4 h-4" />
                </div>
                <input
                  type="tel"
                  required
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="e.g. +234 803 123 4567"
                  maxLength={30}
                  className={`w-full bg-slate-50 dark:bg-slate-900 border ${
                    validationErrors.phoneNumber
                      ? 'border-red-400 focus:ring-red-400'
                      : 'border-slate-300 dark:border-slate-700 focus:ring-emerald-500'
                  } rounded-xl pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2`}
                />
              </div>
              {validationErrors.phoneNumber && (
                <p className="text-red-500 text-xs mt-1">{validationErrors.phoneNumber}</p>
              )}
            </div>
          </div>

          {/* Address */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Address
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                <MapPin className="w-4 h-4" />
              </div>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="e.g. Shop #42, Central Market, Kano"
                maxLength={250}
                className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            {validationErrors.address && (
              <p className="text-red-500 text-xs mt-1">{validationErrors.address}</p>
            )}
          </div>

          {/* Financials: Read-only in Edit Mode to protect balances, editable on new customer creation */}
          {initialCustomer ? (
            <div className="p-4 rounded-xl bg-slate-900 dark:bg-slate-950 text-white border border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Lock className="w-4 h-4 text-amber-400" />
                  <span className="text-xs font-bold text-amber-400 uppercase tracking-wider">
                    Financial Balances (Protected Ledger)
                  </span>
                </div>
                <span className="text-[10px] text-slate-400 bg-slate-800 px-2 py-0.5 rounded-md font-mono border border-slate-700">
                  Read-Only
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="bg-slate-800/80 p-3 rounded-xl border border-slate-700">
                  <span className="text-[10px] text-slate-400 block font-semibold uppercase tracking-wider">Total Purchase</span>
                  <span className="text-sm font-bold text-white font-mono mt-0.5 block">
                    ₦{Number(initialCustomer.totalPurchase || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="bg-slate-800/80 p-3 rounded-xl border border-amber-900/40">
                  <span className="text-[10px] text-amber-400 block font-semibold uppercase tracking-wider">Outstanding Debt</span>
                  <span className="text-sm font-bold text-amber-400 font-mono mt-0.5 block">
                    ₦{Number(initialCustomer.outstandingDebt || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </span>
                </div>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Financial balances cannot be edited manually. They are automatically tracked through Sales, Stock Returns, and Debt Repayments to ensure accurate accounting.
              </p>
            </div>
          ) : (
            <div className="space-y-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                    Historical Total Purchases (₦)
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                      <DollarSign className="w-4 h-4" />
                    </div>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={totalPurchase}
                      onChange={(e) => setTotalPurchase(e.target.value)}
                      placeholder="0.00"
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl pl-9 pr-3 py-2 text-sm font-bold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <p className="text-[10px] text-slate-600 dark:text-slate-400 font-medium mt-1">
                    Total goods bought historically to date (e.g., ₦5,000)
                  </p>
                  {validationErrors.totalPurchase && (
                    <p className="text-red-600 dark:text-red-400 text-xs font-semibold mt-1">{validationErrors.totalPurchase}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                    Opening Unpaid Debt (₦)
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-amber-600 dark:text-amber-400">
                      <DollarSign className="w-4 h-4" />
                    </div>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={outstandingDebt}
                      onChange={(e) => setOutstandingDebt(e.target.value)}
                      placeholder="0.00"
                      className="w-full bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700/70 rounded-xl pl-9 pr-3 py-2 text-sm font-extrabold text-amber-800 dark:text-amber-300 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                  <p className="text-[10px] text-amber-800 dark:text-amber-400 font-semibold mt-1">
                    Unpaid balance owed at account creation (e.g., ₦2,000)
                  </p>
                  {validationErrors.outstandingDebt && (
                    <p className="text-red-600 dark:text-red-400 text-xs font-semibold mt-1">{validationErrors.outstandingDebt}</p>
                  )}
                </div>
              </div>

              <p className="text-[11px] text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 leading-normal">
                💡 <strong>Note on Debt Receipts:</strong> Opening debt sets the initial balance owed. Subsequent repayments collected via the app will automatically generate verified receipts in <em>Payment History</em> and update the outstanding balance.
              </p>
            </div>
          )}

          {/* Notice / Terms */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Notice / Terms
              </label>
              <span className="text-[11px] text-slate-400 font-medium">
                {notice.length}/500
              </span>
            </div>

            {/* Quick Credit Terms Presets */}
            <div className="mb-2">
              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium mb-1">
                Preset credit terms (click to apply or customize below):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  'Pay within 7 days',
                  'Pay next week',
                  'One-time credit',
                  'Full payment required',
                ].map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => setNotice(term)}
                    className={`text-[11px] font-medium px-2.5 py-1 rounded-lg border transition-all cursor-pointer ${
                      notice.trim() === term
                        ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border-amber-300 dark:border-amber-700 font-bold shadow-xs'
                        : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                    title={`Set terms to: "${term}"`}
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative">
              <div className="absolute top-2.5 left-3 pointer-events-none text-slate-400">
                <FileText className="w-4 h-4" />
              </div>
              <textarea
                rows={2}
                value={notice}
                onChange={(e) => setNotice(e.target.value)}
                placeholder="Enter custom credit terms (e.g. Pay within 7 days, Pay next week, or custom notes)"
                maxLength={500}
                className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none"
              />
            </div>
            {validationErrors.notice && (
              <p className="text-red-500 text-xs mt-1">{validationErrors.notice}</p>
            )}
          </div>

          {/* Modal Actions */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              disabled={loading}
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 rounded-xl shadow-md shadow-emerald-900/20 flex items-center gap-2 transition-all cursor-pointer"
            >
              {loading ? (
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              {initialCustomer ? 'Update Record' : 'Save Customer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
