import React, { useState, useEffect } from 'react';
import { PurchasePlanItem, PurchasePlanItemInput, Product, Supplier } from '../types';
import {
  X,
  Package,
  Building2,
  FileText,
  Save,
  AlertCircle,
  RefreshCw,
  CheckCircle2,
  Calculator,
} from 'lucide-react';

interface PurchasePlanItemModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: PurchasePlanItemInput) => Promise<void>;
  initialItem?: PurchasePlanItem | null;
  products: Product[];
  suppliers: Supplier[];
  loading: boolean;
  error?: string | null;
}

const COMMON_UNITS = ['pcs', 'yards', 'bundles', 'rolls', 'cartons', 'dozens', 'packs', 'bags', 'kg'];

export const PurchasePlanItemModal: React.FC<PurchasePlanItemModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  initialItem,
  products,
  suppliers,
  loading,
  error,
}) => {
  const [productName, setProductName] = useState('');
  const [unit, setUnit] = useState('pcs');
  const [plannedQuantity, setPlannedQuantity] = useState('1');
  const [expectedBuyingPrice, setExpectedBuyingPrice] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [notes, setNotes] = useState('');
  const [isPurchased, setIsPurchased] = useState(false);
  const [actualQuantity, setActualQuantity] = useState('');
  const [actualBuyingPrice, setActualBuyingPrice] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (initialItem) {
      setProductName(initialItem.productName || '');
      setUnit(initialItem.unit || 'pcs');
      setPlannedQuantity(String(initialItem.plannedQuantity ?? 1));
      setExpectedBuyingPrice(String(initialItem.expectedBuyingPrice ?? 0));
      setSupplierName(initialItem.supplierName || '');
      setNotes(initialItem.notes || '');
      setIsPurchased(Boolean(initialItem.isPurchased));
      setActualQuantity(
        initialItem.actualQuantity !== undefined
          ? String(initialItem.actualQuantity)
          : String(initialItem.plannedQuantity ?? 1)
      );
      setActualBuyingPrice(
        initialItem.actualBuyingPrice !== undefined
          ? String(initialItem.actualBuyingPrice)
          : String(initialItem.expectedBuyingPrice ?? 0)
      );
    } else {
      setProductName('');
      setUnit('pcs');
      setPlannedQuantity('1');
      setExpectedBuyingPrice('');
      setSupplierName('');
      setNotes('');
      setIsPurchased(false);
      setActualQuantity('');
      setActualBuyingPrice('');
    }
    setLocalError(null);
  }, [initialItem, isOpen]);

  if (!isOpen) return null;

  const parsedQty = Math.max(0, Number(plannedQuantity) || 0);
  const parsedExpectedPrice = Math.max(0, Number(expectedBuyingPrice) || 0);
  const estimatedSubtotal = parsedQty * parsedExpectedPrice;

  const parsedActualQty = Math.max(0, Number(actualQuantity || plannedQuantity) || 0);
  const parsedActualPrice = Math.max(0, Number(actualBuyingPrice || expectedBuyingPrice) || 0);
  const actualSubtotal = parsedActualQty * parsedActualPrice;

  // Auto-fill unit and last cost price when matching existing product from catalog (read-only suggestion)
  const handleProductNameChange = (val: string) => {
    setProductName(val);
    if (!initialItem) {
      const matched = products.find((p) => p.name.toLowerCase() === val.trim().toLowerCase());
      if (matched) {
        if (matched.unit) setUnit(matched.unit);
        if (!expectedBuyingPrice && matched.costPrice > 0) {
          setExpectedBuyingPrice(String(matched.costPrice));
        }
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (!productName.trim()) {
      setLocalError('Product name is required.');
      return;
    }

    const qty = Number(plannedQuantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      setLocalError('Planned quantity must be greater than 0.');
      return;
    }

    const price = Number(expectedBuyingPrice === '' ? 0 : expectedBuyingPrice);
    if (!Number.isFinite(price) || price < 0) {
      setLocalError('Expected buying price cannot be negative.');
      return;
    }

    let finalActualQty: number | undefined = undefined;
    let finalActualPrice: number | undefined = undefined;

    if (isPurchased) {
      finalActualQty = actualQuantity === '' ? qty : Number(actualQuantity);
      finalActualPrice = actualBuyingPrice === '' ? price : Number(actualBuyingPrice);
      if (!Number.isFinite(finalActualQty) || finalActualQty < 0) {
        setLocalError('Actual quantity cannot be negative.');
        return;
      }
      if (!Number.isFinite(finalActualPrice) || finalActualPrice < 0) {
        setLocalError('Actual buying price cannot be negative.');
        return;
      }
    }

    await onSubmit({
      productName: productName.trim(),
      unit: unit.trim() || 'pcs',
      plannedQuantity: qty,
      expectedBuyingPrice: price,
      supplierName: supplierName.trim(),
      notes: notes.trim(),
      isPurchased,
      actualQuantity: finalActualQty,
      actualBuyingPrice: finalActualPrice,
    });
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-navy-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="relative bg-white dark:bg-[#0B132B] text-slate-900 dark:text-white rounded-2xl shadow-2xl border border-slate-200 dark:border-navy-800 max-w-xl w-full overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-navy-950 text-white border-b border-navy-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center border border-amber-500/30 shrink-0">
              <Package className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-black text-base leading-tight truncate">
                {initialItem ? 'Edit Shopping List Item' : 'Add Item to Shopping List'}
              </h3>
              <p className="text-xs text-slate-400 truncate">
                Specify product, planned quantity, expected price &amp; supplier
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

          {/* Product Name & Unit */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Product Name <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <Package className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  required
                  list="planner-product-suggestions"
                  value={productName}
                  onChange={(e) => handleProductNameChange(e.target.value)}
                  placeholder="Type product or select existing..."
                  className="w-full bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-navy-700 rounded-xl pl-9 pr-3 py-2.5 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
                <datalist id="planner-product-suggestions">
                  {products.map((p) => (
                    <option key={p.id} value={p.name} />
                  ))}
                </datalist>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Unit
              </label>
              <input
                type="text"
                list="planner-unit-suggestions"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="pcs"
                className="w-full bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-navy-700 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              <datalist id="planner-unit-suggestions">
                {COMMON_UNITS.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
            </div>
          </div>

          {/* Planned Quantity & Expected Buying Price */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Planned Quantity <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                min="0.01"
                step="any"
                required
                value={plannedQuantity}
                onChange={(e) => setPlannedQuantity(e.target.value)}
                placeholder="e.g. 20"
                className="w-full bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-navy-700 rounded-xl px-3 py-2.5 text-sm font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Expected Buying Price (₦ / unit) <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                min="0"
                step="any"
                required
                value={expectedBuyingPrice}
                onChange={(e) => setExpectedBuyingPrice(e.target.value)}
                placeholder="e.g. 4500"
                className="w-full bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-navy-700 rounded-xl px-3 py-2.5 text-sm font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
          </div>

          {/* Auto-calculated Estimated Total Cost Preview */}
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs font-bold text-amber-700 dark:text-amber-300">
              <Calculator className="w-4 h-4 text-amber-500 shrink-0" />
              <span>Estimated Line Total ({parsedQty} {unit || 'pcs'} × ₦{parsedExpectedPrice.toLocaleString()})</span>
            </div>
            <span className="text-base font-mono font-black tabular-nums text-amber-600 dark:text-amber-400">
              ₦{estimatedSubtotal.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
            </span>
          </div>

          {/* Supplier Name */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              Supplier Name
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                <Building2 className="w-4 h-4" />
              </div>
              <input
                type="text"
                list="planner-supplier-suggestions"
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                placeholder="Type supplier or select registered vendor..."
                className="w-full bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-navy-700 rounded-xl pl-9 pr-3 py-2.5 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              <datalist id="planner-supplier-suggestions">
                {suppliers.map((s) => (
                  <option key={s.id} value={s.supplierName} />
                ))}
              </datalist>
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              Item Notes (Color, Quality, Bargaining Target)
            </label>
            <div className="relative">
              <div className="absolute top-3 left-3 pointer-events-none text-slate-400">
                <FileText className="w-4 h-4" />
              </div>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Royal Blue & Wine colours only, Grade A quality"
                className="w-full bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-navy-700 rounded-xl pl-9 pr-3 py-2 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500 resize-none"
              />
            </div>
          </div>

          {/* Optional Purchased Actuals Toggle */}
          <div className="rounded-xl border border-slate-200 dark:border-navy-800 bg-slate-50/70 dark:bg-navy-950/60 p-3.5 space-y-3">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className={`w-4 h-4 ${isPurchased ? 'text-emerald-500' : 'text-slate-400'}`} />
                <div>
                  <span className="text-xs font-extrabold text-slate-900 dark:text-white block">
                    Mark as Already Purchased
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Record actual buying quantity and actual price paid
                  </span>
                </div>
              </div>
              <input
                type="checkbox"
                checked={isPurchased}
                onChange={(e) => {
                  const next = e.target.checked;
                  setIsPurchased(next);
                  if (next) {
                    if (!actualQuantity) setActualQuantity(plannedQuantity || '1');
                    if (!actualBuyingPrice) setActualBuyingPrice(expectedBuyingPrice || '0');
                  }
                }}
                className="w-4 h-4 accent-emerald-500 rounded cursor-pointer"
              />
            </label>

            {isPurchased && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-navy-800">
                <div>
                  <label className="block text-xs font-bold text-emerald-700 dark:text-emerald-400 mb-1">
                    Actual Quantity Bought
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={actualQuantity}
                    onChange={(e) => setActualQuantity(e.target.value)}
                    placeholder={plannedQuantity}
                    className="w-full bg-white dark:bg-[#070B14] border border-emerald-300 dark:border-emerald-700/60 rounded-xl px-3 py-2 text-sm font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-emerald-700 dark:text-emerald-400 mb-1">
                    Actual Buying Price (₦ / unit)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={actualBuyingPrice}
                    onChange={(e) => setActualBuyingPrice(e.target.value)}
                    placeholder={expectedBuyingPrice}
                    className="w-full bg-white dark:bg-[#070B14] border border-emerald-300 dark:border-emerald-700/60 rounded-xl px-3 py-2 text-sm font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div className="sm:col-span-2 flex items-center justify-between text-xs font-bold pt-1">
                  <span className="text-slate-600 dark:text-slate-400">Actual Spend Total:</span>
                  <span className="font-mono font-black text-emerald-600 dark:text-emerald-400">
                    ₦{actualSubtotal.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
                  </span>
                </div>
              </div>
            )}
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
              <span>{initialItem ? 'Update Item' : 'Add to List'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
