import React, { useState, useEffect } from 'react';
import { PurchasePlan, PurchasePlanInput, PurchasePlanStatus } from '../types';
import {
  X,
  ClipboardList,
  Calendar,
  MapPin,
  FileText,
  Save,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';

interface PurchasePlanModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: PurchasePlanInput) => Promise<void>;
  initialPlan?: PurchasePlan | null;
  loading: boolean;
  error?: string | null;
}

export const PurchasePlanModal: React.FC<PurchasePlanModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  initialPlan,
  loading,
  error,
}) => {
  const [title, setTitle] = useState('');
  const [tripDate, setTripDate] = useState('');
  const [marketLocation, setMarketLocation] = useState('');
  const [status, setStatus] = useState<PurchasePlanStatus>('draft');
  const [notes, setNotes] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (initialPlan) {
      setTitle(initialPlan.title || '');
      setTripDate(initialPlan.tripDate || new Date().toISOString().split('T')[0]);
      setMarketLocation(initialPlan.marketLocation || '');
      setStatus(initialPlan.status || 'draft');
      setNotes(initialPlan.notes || '');
    } else {
      setTitle('');
      setTripDate(new Date().toISOString().split('T')[0]);
      setMarketLocation('');
      setStatus('draft');
      setNotes('');
    }
    setLocalError(null);
  }, [initialPlan, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (!title.trim()) {
      setLocalError('Shopping list title is required (e.g., Kano Textile Trip).');
      return;
    }

    if (!tripDate.trim()) {
      setLocalError('Planned purchase date is required.');
      return;
    }

    await onSubmit({
      title: title.trim(),
      tripDate: tripDate.trim(),
      marketLocation: marketLocation.trim(),
      status,
      notes: notes.trim(),
    });
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-navy-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="relative bg-white dark:bg-[#0B132B] text-slate-900 dark:text-white rounded-2xl shadow-2xl border border-slate-200 dark:border-navy-800 max-w-lg w-full overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-navy-950 text-white border-b border-navy-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center border border-amber-500/30 shrink-0">
              <ClipboardList className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-black text-base leading-tight truncate">
                {initialPlan ? 'Edit Shopping List' : 'Create Stock Shopping List'}
              </h3>
              <p className="text-xs text-slate-400 truncate">
                Plan items and budget before travelling to buy stock
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-navy-900 transition-colors cursor-pointer shrink-0"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
          {(error || localError) && (
            <div className="p-3 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-xl text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-500 mt-0.5" />
              <span>{localError || error}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              Shopping List Title <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                <ClipboardList className="w-4 h-4" />
              </div>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Kano Fabrics Restock Trip"
                className="w-full bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-navy-700 rounded-xl pl-9 pr-3 py-2.5 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Travel / Purchase Date <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <Calendar className="w-4 h-4" />
                </div>
                <input
                  type="date"
                  required
                  value={tripDate}
                  onChange={(e) => setTripDate(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-navy-700 rounded-xl pl-9 pr-3 py-2.5 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                List Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as PurchasePlanStatus)}
                className="w-full bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-navy-700 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                <option value="draft">Planning (Pre-Trip)</option>
                <option value="shopping">Shopping (At Market)</option>
                <option value="completed">Completed</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              Market / Destination
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                <MapPin className="w-4 h-4" />
              </div>
              <input
                type="text"
                value={marketLocation}
                onChange={(e) => setMarketLocation(e.target.value)}
                placeholder="e.g. Kantin Kwari Market, Kano / Lagos Balogun"
                className="w-full bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-navy-700 rounded-xl pl-9 pr-3 py-2.5 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              Trip Notes / Transport Budget Notes
            </label>
            <div className="relative">
              <div className="absolute top-3 left-3 pointer-events-none text-slate-400">
                <FileText className="w-4 h-4" />
              </div>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional reminders, cash carrying limit, supplier instructions..."
                className="w-full bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-navy-700 rounded-xl pl-9 pr-3 py-2.5 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500 resize-none"
              />
            </div>
          </div>

          <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-200 dark:border-navy-800">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-navy-900 transition-colors cursor-pointer whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2.5 rounded-xl text-xs font-black bg-amber-500 hover:bg-amber-400 text-navy-950 shadow-lg shadow-amber-500/20 flex items-center gap-2 transition-all cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {loading ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>{initialPlan ? 'Save Changes' : 'Create List'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
