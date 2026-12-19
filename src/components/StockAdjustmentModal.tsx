import React, { useState, useEffect, useRef } from 'react';
import { Product, RecordAdjustmentInput } from '../types';
import { X, SlidersHorizontal, AlertCircle, Check, RefreshCw } from 'lucide-react';

interface StockAdjustmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  onAdjustmentCompleted: (input: RecordAdjustmentInput) => Promise<void>;
  loading: boolean;
  error?: string | null;
}

export const StockAdjustmentModal: React.FC<StockAdjustmentModalProps> = ({
  isOpen,
  onClose,
  products,
  onAdjustmentCompleted,
  loading,
  error,
}) => {
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [newQuantity, setNewQuantity] = useState<string>('0');
  const [reason, setReason] = useState<string>('');
  const [localError, setLocalError] = useState<string | null>(null);
  const submitLockRef = useRef<boolean>(false);

  const activeProduct = products.find((p) => p.id === selectedProductId) || products[0];

  useEffect(() => {
    if (!isOpen) return;
    if (products.length > 0) {
      setSelectedProductId(products[0].id);
      setNewQuantity(String(products[0].quantity || 0));
    }
    setReason('');
    setLocalError(null);
  }, [isOpen]);

  const handleProductChange = (prodId: string) => {
    setSelectedProductId(prodId);
    const prod = products.find((p) => p.id === prodId);
    if (prod) {
      setNewQuantity(String(prod.quantity || 0));
    }
  };

  if (!isOpen) return null;

  const currentAvailable = activeProduct ? activeProduct.quantity : 0;
  const numNew = parseFloat(newQuantity) || 0;
  const diff = numNew - currentAvailable;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || submitLockRef.current) return;
    setLocalError(null);

    if (!activeProduct) {
      setLocalError('Please select a valid product.');
      return;
    }

    if (numNew < 0) {
      setLocalError('New stock quantity cannot be negative.');
      return;
    }

    if (diff === 0) {
      setLocalError('New quantity matches current stock. Please enter a different quantity to adjust.');
      return;
    }

    if (!reason.trim()) {
      setLocalError('Please provide a reason for this stock adjustment.');
      return;
    }

    submitLockRef.current = true;
    try {
      await onAdjustmentCompleted({
        productId: activeProduct.id,
        newQuantity: numNew,
        reason: reason.trim(),
      });
    } finally {
      submitLockRef.current = false;
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-navy-950/40 dark:bg-navy-950/80 backdrop-blur-md flex items-center justify-center p-4">
      <div className="relative bg-white dark:bg-navy-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-navy-800 max-w-lg w-full overflow-hidden animate-in fade-in zoom-in-95 duration-300">
        {/* Header */}
        <div className="flex items-center justify-between px-8 py-6 bg-navy-950 text-white border-b border-navy-800">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-navy-900 text-amber-500 rounded-xl shadow-inner border border-navy-800">
              <SlidersHorizontal className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold tracking-tight uppercase">Audit Adjustment</h3>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">Inventory Reconciliation</p>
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
          {(error || localError) && (
            <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-xl text-red-500 text-[10px] font-bold uppercase tracking-widest flex items-start gap-3">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{localError || error}</span>
            </div>
          )}

          {/* SECTION: ASSET SELECTION */}
          <div className="space-y-4">
            <h3 className="text-[10px] font-bold uppercase tracking-[0.3em] text-amber-600 dark:text-amber-500 flex items-center gap-3">
              <span className="w-6 h-px bg-amber-500/30" />
              Asset Selection
            </h3>

            <div className="space-y-2">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em]">Product Reference</label>
              <select
                value={activeProduct?.id || ''}
                onChange={(e) => handleProductChange(e.target.value)}
                disabled={loading || products.length === 0}
                className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-xl px-4 py-3 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 cursor-pointer uppercase tracking-widest"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.sku ? `[${p.sku}] ` : ''}{p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* SECTION: RECONCILIATION */}
          <div className="space-y-4">
            <h3 className="text-[10px] font-bold uppercase tracking-[0.3em] text-amber-600 dark:text-amber-500 flex items-center gap-3">
              <span className="w-6 h-px bg-amber-500/30" />
              Reconciliation
            </h3>

            <div className="grid grid-cols-3 gap-4">
              <div className="p-4 bg-navy-950 border border-navy-800 rounded-xl space-y-1">
                <div className="text-[8px] font-bold text-slate-500 uppercase tracking-widest leading-none">CURRENT</div>
                <div className="text-xs font-bold text-white font-mono tabular-nums leading-none">{currentAvailable} {activeProduct?.unit}</div>
              </div>
              <div className="p-4 bg-navy-950 border border-navy-800 rounded-xl space-y-1">
                <div className="text-[8px] font-bold text-slate-500 uppercase tracking-widest leading-none">DELTA</div>
                <div className={`text-xs font-bold font-mono tabular-nums leading-none ${diff < 0 ? 'text-red-500' : 'text-emerald-500'}`}>
                  {diff > 0 ? `+${diff}` : diff}
                </div>
              </div>
              <div className="p-4 bg-amber-500 border border-amber-500 rounded-xl space-y-1 shadow-lg">
                <div className="text-[8px] font-bold text-navy-950 uppercase tracking-widest leading-none">VERIFIED</div>
                <div className="text-xs font-bold text-navy-950 font-mono tabular-nums leading-none">{numNew}</div>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em]">Verified Physical Count</label>
              <input
                type="number"
                step="any"
                required
                value={newQuantity}
                onChange={(e) => setNewQuantity(e.target.value)}
                className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-xl px-4 py-3 text-xs font-bold font-mono text-slate-900 dark:text-white tabular-nums focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          {/* SECTION: JUSTIFICATION */}
          <div className="space-y-4">
            <h3 className="text-[10px] font-bold uppercase tracking-[0.3em] text-amber-600 dark:text-amber-500 flex items-center gap-3">
              <span className="w-6 h-px bg-amber-500/30" />
              Justification
            </h3>

            <div className="space-y-4">
              <textarea
                rows={3}
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="PROVIDE DETAILED REASON FOR DISCREPANCY..."
                className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-xl p-4 text-xs font-bold text-slate-900 dark:text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 resize-none uppercase"
              />
              
              <div className="flex flex-wrap gap-2">
                {['Physical Audit', 'Damaged Goods', 'Stock Loss', 'Returns'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setReason(preset.toUpperCase())}
                    className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 text-[9px] font-bold text-slate-400 uppercase tracking-widest hover:border-amber-500 hover:text-amber-500 transition-all"
                  >
                    {preset}
                  </button>
                ))}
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
              Abort
            </button>
            <button
              type="submit"
              disabled={loading || diff === 0 || numNew < 0}
              className="px-8 py-3 bg-navy-950 dark:bg-amber-500 text-white dark:text-navy-950 text-[10px] font-bold uppercase tracking-[0.2em] rounded-lg shadow-xl hover:bg-navy-900 dark:hover:bg-amber-400 transition-all flex items-center gap-3 disabled:opacity-50"
            >
              {loading ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              <span>Commit Adjustment</span>
            </button>
          </div>
        </form>
      </div>
    </div>

  );
};
