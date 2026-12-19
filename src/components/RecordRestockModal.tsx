import React, { useState, useEffect, useRef } from 'react';
import { Product, Supplier, SupplierInput, RecordRestockInput } from '../types';
import { SupplierModal } from './SupplierModal';
import {
  X,
  ArrowUpCircle,
  PlusCircle,
  Package,
  Check,
  AlertCircle,
  TrendingUp,
  Barcode,
  Building2,
  Plus
} from 'lucide-react';
import { QUANTITY_UNIT_OPTIONS, getUnitMultiplier, toBaseStockQuantity } from '../utils/unitConverter';
import { getNigerianTodayDate } from '../utils/profitLossCalculator';

interface RecordRestockModalProps {
  isOpen: boolean;
  onClose: () => void;
  product: Product | null;
  products: Product[];
  suppliers?: Supplier[];
  onRestockCompleted: (restockInput: RecordRestockInput) => Promise<void>;
  onQuickCreateSupplier?: (input: SupplierInput) => Promise<Supplier>;
  loading: boolean;
  error?: string | null;
}

export const RecordRestockModal: React.FC<RecordRestockModalProps> = ({
  isOpen,
  onClose,
  product: initialProduct,
  products,
  suppliers = [],
  onRestockCompleted,
  onQuickCreateSupplier,
  loading,
  error,
}) => {
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>('');
  const [quantityToAdd, setQuantityToAdd] = useState<string>('10');
  const [selectedUnit, setSelectedUnit] = useState<string>('Pcs');
  const [unitCostPrice, setUnitCostPrice] = useState<string>('0');
  const [supplierName, setSupplierName] = useState<string>('General Supplier');
  const [invoiceNumber, setInvoiceNumber] = useState<string>(() => `INV-${getNigerianTodayDate().replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`);
  const [supplierNote, setSupplierNote] = useState<string>('');
  const [localError, setLocalError] = useState<string | null>(null);

  // Modal for quick adding new supplier directly from restock form
  const [isQuickSupplierModalOpen, setIsQuickSupplierModalOpen] = useState(false);
  const [quickSupplierLoading, setQuickSupplierLoading] = useState(false);
  const [quickSupplierError, setQuickSupplierError] = useState<string | null>(null);
  const submitLockRef = useRef<boolean>(false);

  const activeProduct =
    products.find((p) => p.id === (selectedProductId || initialProduct?.id)) || initialProduct;

  useEffect(() => {
    if (!isOpen) return;
    if (initialProduct) {
      setSelectedProductId(initialProduct.id);
      setSelectedUnit(initialProduct.unit || 'Pcs');
      setUnitCostPrice(String(initialProduct.costPrice || 0));
    } else if (products.length > 0) {
      setSelectedProductId(products[0].id);
      setSelectedUnit(products[0].unit || 'Pcs');
      setUnitCostPrice(String(products[0].costPrice || 0));
    }
    setQuantityToAdd('10');
    
    if (suppliers.length > 0) {
      setSelectedSupplierId(suppliers[0].id);
      setSupplierName(suppliers[0].supplierName);
    } else {
      setSelectedSupplierId('');
      setSupplierName('General Supplier');
    }

    setInvoiceNumber(`INV-${getNigerianTodayDate().replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`);
    setSupplierNote('');
    setLocalError(null);
  }, [initialProduct, isOpen]);

  const handleProductChange = (prodId: string) => {
    setSelectedProductId(prodId);
    const prod = products.find((p) => p.id === prodId);
    if (prod) {
      setSelectedUnit(prod.unit || 'Pcs');
      setUnitCostPrice(String(prod.costPrice || 0));
    }
  };

  const handleUnitChange = (newUnit: string) => {
    const catalogUnit = activeProduct?.unit || 'Pcs';
    const oldMultiplier = getUnitMultiplier(selectedUnit, catalogUnit, activeProduct?.conversionSettings);
    const newMultiplier = getUnitMultiplier(newUnit, catalogUnit, activeProduct?.conversionSettings);
    const currentCostNum = parseFloat(unitCostPrice) || 0;
    
    if (oldMultiplier > 0 && newMultiplier > 0 && currentCostNum > 0) {
      const baseCost = currentCostNum / oldMultiplier;
      const scaledCost = Math.round(baseCost * newMultiplier * 100) / 100;
      setUnitCostPrice(String(scaledCost));
    } else if (activeProduct && activeProduct.costPrice > 0) {
      setUnitCostPrice(String(Math.round(activeProduct.costPrice * newMultiplier * 100) / 100));
    }
    setSelectedUnit(newUnit);
  };

  const handleSupplierSelectChange = (supId: string) => {
    setSelectedSupplierId(supId);
    if (supId === 'custom_general' || !supId) {
      setSupplierName('General Supplier');
      setSelectedSupplierId('');
    } else {
      const foundSup = suppliers.find((s) => s.id === supId);
      if (foundSup) {
        setSupplierName(foundSup.supplierName);
      }
    }
  };

  const handleQuickCreateSupplierSubmit = async (input: SupplierInput) => {
    if (!onQuickCreateSupplier) return;
    setQuickSupplierLoading(true);
    setQuickSupplierError(null);
    try {
      const created = await onQuickCreateSupplier(input);
      if (created) {
        setSelectedSupplierId(created.id);
        setSupplierName(created.supplierName);
      }
      setIsQuickSupplierModalOpen(false);
    } catch (err: any) {
      setQuickSupplierError(err?.message || 'Failed to register supplier.');
    } finally {
      setQuickSupplierLoading(false);
    }
  };

  if (!isOpen) return null;

  const catalogUnit = activeProduct?.unit || 'Pcs';
  const currentAvailable = activeProduct ? activeProduct.quantity : 0;
  const numQty = parseFloat(quantityToAdd) || 0;
  const numCost = parseFloat(unitCostPrice) || 0;
  const baseStockAddition = toBaseStockQuantity(numQty, selectedUnit, catalogUnit, activeProduct?.conversionSettings);
  const totalCost = numQty * numCost;
  const projectedStock = currentAvailable + baseStockAddition;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || submitLockRef.current) return;
    setLocalError(null);

    if (!activeProduct) {
      setLocalError('Please select an existing product from the list.');
      return;
    }

    if (numQty <= 0) {
      setLocalError('Additional stock quantity must be greater than zero.');
      return;
    }

    if (numCost < 0) {
      setLocalError('Unit purchase cost cannot be negative.');
      return;
    }

    const finalSupplier = supplierName.trim() || 'General Supplier';
    const finalInvoice = invoiceNumber.trim() || `INV-${getNigerianTodayDate().replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`;

    submitLockRef.current = true;
    try {
      await onRestockCompleted({
        productId: activeProduct.id,
        quantityToAdd: numQty,
        unit: selectedUnit,
        unitCostPrice: numCost,
        supplierId: selectedSupplierId || undefined,
        supplierName: finalSupplier,
        invoiceNumber: finalInvoice,
        note: supplierNote.trim() || undefined,
      });
    } finally {
      submitLockRef.current = false;
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
        <div className="relative bg-white dark:bg-[#0B132B] text-slate-900 dark:text-white rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 max-w-lg w-full overflow-hidden animate-in fade-in zoom-in-95 duration-200">
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 bg-slate-50 dark:bg-[#070B14] border-b border-slate-200 dark:border-amber-500/20 text-slate-900 dark:text-white">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold">
                <PlusCircle className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div>
                <h3 className="font-bold text-base leading-tight">Add More Stock</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Increase existing product inventory without creating duplicate items
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-slate-700 dark:hover:text-white p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            {(error || localError) && (
              <div className="p-3 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-500/40 rounded-xl text-red-700 dark:text-red-200 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-500 mt-0.5" />
                <span>{localError || error}</span>
              </div>
            )}

            {/* Product selector */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Select Existing Product to Restock <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <select
                  value={activeProduct?.id || ''}
                  onChange={(e) => handleProductChange(e.target.value)}
                  disabled={loading || products.length === 0}
                  className="w-full bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  {products.length === 0 ? (
                    <option value="">No products found in inventory</option>
                  ) : (
                    products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.sku ? `[${p.sku}] ` : ''}{p.name} {p.colour ? `— Colour: ${p.colour}` : ''} ({p.category}) — Current Stock: {p.quantity} {p.unit}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>

            {/* Supplier Selection with Inline Add Supplier */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-amber-500" />
                  <span>Select Supplier / Vendor</span>
                </label>
                {onQuickCreateSupplier && (
                  <button
                    type="button"
                    onClick={() => setIsQuickSupplierModalOpen(true)}
                    className="text-[11px] font-bold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Register New Supplier</span>
                  </button>
                )}
              </div>

              {suppliers.length > 0 ? (
                <div className="space-y-2">
                  <select
                    value={selectedSupplierId}
                    onChange={(e) => handleSupplierSelectChange(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="custom_general">General Supplier (Unregistered)</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        [{s.supplierCode}] {s.supplierName} ({s.phoneNumber || 'No Phone'})
                      </option>
                    ))}
                  </select>
                  {!selectedSupplierId && (
                    <input
                      type="text"
                      value={supplierName}
                      onChange={(e) => setSupplierName(e.target.value)}
                      placeholder="Enter custom supplier name..."
                      className="w-full bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-900 dark:text-white font-medium"
                    />
                  )}
                </div>
              ) : (
                <div className="space-y-1.5">
                  <input
                    type="text"
                    value={supplierName}
                    onChange={(e) => setSupplierName(e.target.value)}
                    placeholder="e.g. Aliko Trading Ltd"
                    maxLength={100}
                    className="w-full bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 font-bold"
                  />
                  <p className="text-[10px] text-slate-400">
                    Tip: Click "Register New Supplier" above to create a permanent vendor profile.
                  </p>
                </div>
              )}
            </div>

            {/* Invoice / Reference Number */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Invoice / Reference No.
              </label>
              <input
                type="text"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                placeholder="e.g. INV-2026-0042"
                maxLength={60}
                className="w-full bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono font-bold"
              />
            </div>

            {/* Mathematical Stock Calculation Card */}
            <div className="p-4 bg-emerald-50/70 dark:bg-emerald-950/30 rounded-xl border border-emerald-200 dark:border-emerald-500/30">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-900 dark:text-emerald-300 block">
                  Stock Quantity Calculation
                </span>
                {activeProduct?.sku && (
                  <span className="font-mono text-[10px] text-emerald-800 dark:text-emerald-300 bg-white dark:bg-slate-900 px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-500/30 flex items-center gap-1 font-bold">
                    <Barcode className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                    {activeProduct.sku}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="bg-white dark:bg-slate-900 p-2.5 rounded-lg border border-emerald-200 dark:border-emerald-800">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold uppercase block">Existing Stock</span>
                  <span className="text-sm font-bold font-mono text-slate-800 dark:text-slate-200">
                    {currentAvailable} {catalogUnit}
                  </span>
                </div>

                <div className="bg-white dark:bg-slate-900 p-2.5 rounded-lg border border-emerald-300 dark:border-emerald-700">
                  <span className="text-[10px] text-emerald-800 dark:text-emerald-300 font-semibold uppercase block">+ Additional Stock</span>
                  <span className="text-sm font-bold font-mono text-emerald-600 dark:text-emerald-400">
                    +{numQty} {selectedUnit}
                  </span>
                </div>

                <div className="bg-emerald-600 text-white p-2.5 rounded-lg shadow-xs">
                  <span className="text-[10px] text-emerald-100 font-semibold uppercase block">= New Total Stock</span>
                  <span className="text-sm font-bold font-mono text-white">
                    {projectedStock} {catalogUnit}
                  </span>
                </div>
              </div>
            </div>

            {/* Quantity to Add, Unit Measure & Unit Cost */}
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Quantity <span className="text-red-500">*</span>
                </label>
                <input
                  type="number"
                  min="0.1"
                  step="any"
                  required
                  value={quantityToAdd}
                  onChange={(e) => setQuantityToAdd(e.target.value)}
                  placeholder="10"
                  className="w-full bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Unit Measure
                </label>
                <select
                  value={selectedUnit}
                  onChange={(e) => handleUnitChange(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-slate-700 rounded-xl px-2 py-2 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 uppercase"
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
                  Purchase Cost (₦)
                </label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-slate-400 font-bold text-xs">
                    ₦
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={unitCostPrice}
                    onChange={(e) => setUnitCostPrice(e.target.value)}
                    placeholder="0.00"
                    className="w-full bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-slate-700 rounded-xl pl-7 pr-2 py-2 text-xs font-semibold font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>
            </div>

            {/* Supplier Note */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Supplier / Batch / Waybill Note (Optional)
              </label>
              <input
                type="text"
                value={supplierNote}
                onChange={(e) => setSupplierNote(e.target.value)}
                placeholder="e.g. Added 10 rolls from Kano Textiles Market"
                maxLength={500}
                className="w-full bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            {/* Expenditure Summary */}
            <div className="p-3.5 bg-slate-900 dark:bg-[#070B14] text-white rounded-xl flex items-center justify-between border border-slate-800">
              <div>
                <span className="text-[11px] text-slate-400 uppercase tracking-wider block">
                  Total Restock Outlay
                </span>
                <span className="text-xl font-bold font-mono text-emerald-400">
                  ₦{totalCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
              <div className="text-right text-xs text-slate-300">
                <span>Adding to existing stock: </span>
                <strong className="text-emerald-400 font-mono font-bold block text-sm">
                  +{numQty} {selectedUnit} {selectedUnit !== catalogUnit && `(+${baseStockAddition} ${catalogUnit})`}
                </strong>
              </div>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                disabled={loading}
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading || numQty <= 0 || !activeProduct}
                className="px-5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 dark:disabled:bg-slate-800 rounded-xl shadow-md flex items-center gap-1.5 cursor-pointer"
              >
                {loading ? (
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <ArrowUpCircle className="w-4 h-4" />
                )}
                Confirm &amp; Add Stock
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Quick Supplier Register Modal */}
      {isQuickSupplierModalOpen && (
        <SupplierModal
          isOpen={isQuickSupplierModalOpen}
          onClose={() => setIsQuickSupplierModalOpen(false)}
          onSubmit={handleQuickCreateSupplierSubmit}
          loading={quickSupplierLoading}
          error={quickSupplierError}
          isQuickAdd={true}
        />
      )}
    </>
  );
};
