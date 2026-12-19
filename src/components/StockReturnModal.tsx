import React, { useState, useEffect, useRef } from 'react';
import { Product, Customer, RecordReturnInput } from '../types';
import { X, RotateCcw, AlertCircle, Check } from 'lucide-react';
import { QUANTITY_UNIT_OPTIONS, getUnitMultiplier, toBaseStockQuantity } from '../utils/unitConverter';
import { roundCurrency } from '../utils/debtReceiptSync';

interface StockReturnModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  customers: Customer[];
  onReturnCompleted: (input: RecordReturnInput) => Promise<void>;
  loading: boolean;
  error?: string | null;
}

export const StockReturnModal: React.FC<StockReturnModalProps> = ({
  isOpen,
  onClose,
  products,
  customers,
  onReturnCompleted,
  loading,
  error,
}) => {
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [quantityReturned, setQuantityReturned] = useState<string>('1');
  const [selectedUnit, setSelectedUnit] = useState<string>('Pcs');
  const [unitPrice, setUnitPrice] = useState<string>('0');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [reduceDebt, setReduceDebt] = useState<boolean>(false);
  const [debtRefundAmount, setDebtRefundAmount] = useState<string>('0');
  const [note, setNote] = useState<string>('');
  const [localError, setLocalError] = useState<string | null>(null);
  const submitLockRef = useRef<boolean>(false);

  const activeProduct = products.find((p) => p.id === selectedProductId) || products[0];

  useEffect(() => {
    if (!isOpen) return;
    if (products.length > 0) {
      setSelectedProductId(products[0].id);
      setSelectedUnit(products[0].unit || 'Pcs');
      setUnitPrice(String(products[0].sellingPrice || 0));
    }
    setQuantityReturned('1');
    setSelectedCustomerId('');
    setReduceDebt(false);
    setDebtRefundAmount('0');
    setNote('');
    setLocalError(null);
  }, [isOpen]);

  const handleProductChange = (prodId: string) => {
    setSelectedProductId(prodId);
    const prod = products.find((p) => p.id === prodId);
    if (prod) {
      setSelectedUnit(prod.unit || 'Pcs');
      setUnitPrice(String(prod.sellingPrice || 0));
    }
  };

  const handleUnitChange = (newUnit: string) => {
    const catalogUnit = activeProduct?.unit || 'Pcs';
    const oldMultiplier = getUnitMultiplier(selectedUnit, catalogUnit, activeProduct?.conversionSettings);
    const newMultiplier = getUnitMultiplier(newUnit, catalogUnit, activeProduct?.conversionSettings);
    const currentPriceNum = parseFloat(unitPrice) || 0;
    
    if (oldMultiplier > 0 && newMultiplier > 0 && currentPriceNum > 0) {
      const basePrice = currentPriceNum / oldMultiplier;
      const scaledPrice = Math.round(basePrice * newMultiplier * 100) / 100;
      setUnitPrice(String(scaledPrice));
    } else if (activeProduct && activeProduct.sellingPrice > 0) {
      setUnitPrice(String(Math.round(activeProduct.sellingPrice * newMultiplier * 100) / 100));
    }
    setSelectedUnit(newUnit);
  };

  if (!isOpen) return null;

  const catalogUnit = activeProduct?.unit || 'Pcs';
  const currentAvailable = activeProduct ? activeProduct.quantity : 0;
  const numQty = parseFloat(quantityReturned) || 0;
  const numPrice = parseFloat(unitPrice) || 0;
  const baseStockAddition = toBaseStockQuantity(numQty, selectedUnit, catalogUnit, activeProduct?.conversionSettings);
  const totalReturnVal = numQty * numPrice;
  const newStock = currentAvailable + baseStockAddition;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || submitLockRef.current) return;
    setLocalError(null);

    if (!activeProduct) {
      setLocalError('Please select a valid product.');
      return;
    }

    if (numQty <= 0) {
      setLocalError('Returned quantity must be greater than zero.');
      return;
    }

    if (numPrice < 0) {
      setLocalError('Unit price cannot be negative.');
      return;
    }

    const selectedCust = selectedCustomerId
      ? customers.find((c) => c.id === selectedCustomerId)
      : undefined;
    const customerName = selectedCust ? selectedCust.customerName : undefined;

    let cleanDebtRefund = 0;
    if (reduceDebt) {
      if (!selectedCust) {
        setLocalError('Please select a customer before crediting return value toward debt.');
        return;
      }
      const parsedRefund = parseFloat(debtRefundAmount);
      cleanDebtRefund = roundCurrency(
        Number.isFinite(parsedRefund) ? parsedRefund : totalReturnVal
      );
      if (cleanDebtRefund <= 0) {
        setLocalError('Debt reduction amount must be greater than zero.');
        return;
      }
      const maxDebt = roundCurrency(selectedCust.outstandingDebt || 0);
      if (cleanDebtRefund > maxDebt) {
        setLocalError(
          `Debt reduction (₦${cleanDebtRefund.toLocaleString()}) cannot exceed customer's current debt of ₦${maxDebt.toLocaleString()}.`
        );
        return;
      }
    }

    submitLockRef.current = true;
    try {
      await onReturnCompleted({
        productId: activeProduct.id,
        quantityReturned: numQty,
        unit: selectedUnit,
        unitPrice: numPrice,
        customerId: selectedCustomerId || undefined,
        customerName,
        reduceDebt,
        debtRefundAmount: cleanDebtRefund,
        note: note.trim() || undefined,
      });
    } finally {
      submitLockRef.current = false;
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="relative bg-white dark:bg-[#0F172A] rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 max-w-lg w-full overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-900 text-white">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-500/20 text-blue-400 flex items-center justify-center font-bold">
              <RotateCcw className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-base leading-tight">Stock Returned</h3>
              <p className="text-xs text-slate-400">Restock returned merchandise and update customer account</p>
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

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {(error || localError) && (
            <div className="p-3 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-xl text-red-700 dark:text-red-300 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-500 mt-0.5" />
              <span>{localError || error}</span>
            </div>
          )}

          {/* Product selector */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Returned Product <span className="text-red-500">*</span>
            </label>
            <select
              value={activeProduct?.id || ''}
              onChange={(e) => handleProductChange(e.target.value)}
              disabled={loading || products.length === 0}
              className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-medium text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} {p.colour ? `(${p.colour})` : ''} — Current Stock: {p.quantity} {p.unit}
                </option>
              ))}
            </select>
          </div>

          {/* Quantity, Unit & Unit Value */}
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Returned Qty <span className="text-red-500">*</span>
              </label>
              <input
                type="number"
                min="0.1"
                step="any"
                required
                value={quantityReturned}
                onChange={(e) => {
                  setQuantityReturned(e.target.value);
                  const qty = parseFloat(e.target.value) || 0;
                  setDebtRefundAmount(String(qty * numPrice));
                }}
                className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold font-mono text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Unit Measure
              </label>
              <select
                value={selectedUnit}
                onChange={(e) => handleUnitChange(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-2 py-2 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 uppercase"
              >
                {QUANTITY_UNIT_OPTIONS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Unit Value (₦)
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={unitPrice}
                onChange={(e) => {
                  setUnitPrice(e.target.value);
                  const pr = parseFloat(e.target.value) || 0;
                  setDebtRefundAmount(String(numQty * pr));
                }}
                className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-semibold font-mono text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Customer Selection */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Customer Returning (Optional)
            </label>
            <select
              value={selectedCustomerId}
              onChange={(e) => {
                setSelectedCustomerId(e.target.value);
                if (!e.target.value) setReduceDebt(false);
              }}
              className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">Walk-in / Anonymous Customer</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.customerName} ({c.phoneNumber}) — Debt: ₦{c.outstandingDebt.toLocaleString()}
                </option>
              ))}
            </select>
          </div>

          {/* Reduce Customer Debt */}
          {selectedCustomerId && (
            <div className="p-3 bg-blue-50/70 dark:bg-blue-950/40 rounded-xl border border-blue-200 dark:border-blue-800 space-y-2">
              <label className="flex items-center gap-2 text-xs font-semibold text-blue-900 dark:text-blue-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={reduceDebt}
                  onChange={(e) => setReduceDebt(e.target.checked)}
                  className="rounded text-blue-600 focus:ring-blue-500 h-4 w-4"
                />
                <span>Credit return value toward customer's outstanding debt</span>
              </label>

              {reduceDebt && (
                <div>
                  <label className="block text-[11px] font-semibold text-blue-800 dark:text-blue-300 mb-1">
                    Debt Reduction Amount (₦)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={debtRefundAmount}
                    onChange={(e) => setDebtRefundAmount(e.target.value)}
                    className="w-full bg-white dark:bg-slate-900 border border-blue-300 dark:border-blue-700 rounded-lg px-3 py-1.5 text-xs font-bold font-mono text-blue-900 dark:text-blue-200"
                  />
                </div>
              )}
            </div>
          )}

          {/* Return Note */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Return Reason / Notes
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Size exchange or customer return for refund"
              maxLength={500}
              className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* Stock Balance Impact */}
          <div className="p-3.5 bg-slate-900 text-white rounded-xl flex items-center justify-between text-xs">
            <div>
              <span className="text-[11px] text-slate-400 block uppercase">Stock Restocked</span>
              <strong className="text-blue-400 font-mono text-sm">
                +{numQty} {selectedUnit} {selectedUnit !== catalogUnit && `(+${baseStockAddition} ${catalogUnit})`}
              </strong>
            </div>
            <div className="text-right">
              <span className="text-[11px] text-slate-400 block uppercase">New Stock Balance</span>
              <strong className="text-white font-mono text-sm">
                {newStock} {catalogUnit}
              </strong>
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              disabled={loading}
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || numQty <= 0}
              className="px-5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 rounded-xl shadow-md shadow-blue-900/20 flex items-center gap-1.5 cursor-pointer"
            >
              {loading ? (
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <Check className="w-4 h-4" />
              )}
              Confirm Return & Restock
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
