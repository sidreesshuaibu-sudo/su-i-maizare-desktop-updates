import React, { useState, useEffect, useRef, useMemo } from 'react';
import { PurchasePlanItem, Product, Supplier, DEFAULT_PRODUCT_CATEGORIES } from '../types';
import {
  findMatchingInventoryProduct,
  findMatchingSupplier,
  normalizeLookupName,
} from '../services/purchasePlannerService';
import { getNigerianTodayDate } from '../utils/profitLossCalculator';
import {
  X,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  Package,
  Building2,
  MapPin,
  Calendar,
  ShieldCheck,
  PlusCircle,
} from 'lucide-react';

export interface MarkPurchasedConfirmPayload {
  actualQuantity: number;
  actualBuyingPrice: number;
  productId: string;
  createNew: boolean;
  newCategory: string;
  newSellingPrice: number;
  newProductName: string;
  newProductColour: string;
  supplierName: string;
  supplierId?: string;
  marketLocation: string;
  purchaseDate: string;
}

interface MarkPurchasedModalProps {
  isOpen: boolean;
  item: PurchasePlanItem | null;
  onClose: () => void;
  onConfirm: (data: MarkPurchasedConfirmPayload) => Promise<void>;
  products: Product[];
  suppliers: Supplier[];
  marketLocation?: string;
  loading: boolean;
  error?: string | null;
}

export const MarkPurchasedModal: React.FC<MarkPurchasedModalProps> = ({
  isOpen,
  item,
  onClose,
  onConfirm,
  products,
  suppliers,
  marketLocation,
  loading,
  error,
}) => {
  const [actualQuantity, setActualQuantity] = useState('');
  const [actualBuyingPrice, setActualBuyingPrice] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [resolvedMarketLocation, setResolvedMarketLocation] = useState('');
  const [purchaseDate, setPurchaseDate] = useState('');

  const [selectedProductId, setSelectedProductId] = useState('');
  const [createNewProduct, setCreateNewProduct] = useState(false);
  const [newProductName, setNewProductName] = useState('');
  const [newCategory, setNewCategory] = useState<string>(DEFAULT_PRODUCT_CATEGORIES[0]);
  const [newProductColour, setNewProductColour] = useState('');
  const [newSellingPrice, setNewSellingPrice] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Synchronous ref guard prevents double-submission if user double-clicks faster than React re-renders
  const isSubmittingRef = useRef(false);
  const initializedForKeyRef = useRef<string>('');

  useEffect(() => {
    if (!isOpen || !item) {
      initializedForKeyRef.current = '';
      isSubmittingRef.current = false;
      setSubmitting(false);
      return;
    }

    const initKey = `${item.id}_${item.isPurchased ? 'purchased' : 'pending'}`;
    if (initializedForKeyRef.current === initKey) {
      return;
    }
    initializedForKeyRef.current = initKey;

    setActualQuantity(
      String(item.actualQuantity !== undefined ? item.actualQuantity : item.plannedQuantity)
    );
    setActualBuyingPrice(
      String(item.actualBuyingPrice !== undefined ? item.actualBuyingPrice : item.expectedBuyingPrice)
    );
    setSupplierName(item.supplierName || '');
    setResolvedMarketLocation(marketLocation || '');
    setPurchaseDate(
      item.purchasedAt && /^\d{4}-\d{2}-\d{2}/.test(item.purchasedAt)
        ? item.purchasedAt.slice(0, 10)
        : getNigerianTodayDate()
    );

    const matched = findMatchingInventoryProduct(item.productName, products);
    if (matched) {
      setSelectedProductId(matched.id);
      setCreateNewProduct(false);
    } else {
      setSelectedProductId(products.length > 0 ? products[0].id : '');
      setCreateNewProduct(true);
    }

    const defaultPrice = Number(item.actualBuyingPrice ?? item.expectedBuyingPrice ?? 0);
    setNewProductName(item.productName || '');
    setNewProductColour('');
    setNewSellingPrice(String(Math.round(defaultPrice * 1.3)));
    setNewCategory(DEFAULT_PRODUCT_CATEGORIES[0]);
    setLocalError(null);
    isSubmittingRef.current = false;
    setSubmitting(false);
  }, [item, isOpen, products, marketLocation]);

  const exactDuplicateIfCreatingNew = useMemo(() => {
    if (!createNewProduct) return undefined;
    return findMatchingInventoryProduct(newProductName || item?.productName || '', products);
  }, [createNewProduct, newProductName, item?.productName, products]);

  const matchedExistingProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId),
    [products, selectedProductId]
  );

  if (!isOpen || !item) return null;

  const isAlreadyPurchased = Boolean(item.isPurchased);
  const qty = Math.max(0, Number(actualQuantity) || 0);
  const price = Math.max(0, Number(actualBuyingPrice) || 0);
  const actualLineTotal = qty * price;
  const estimatedLineTotal = item.plannedQuantity * item.expectedBuyingPrice;
  const diff = actualLineTotal - estimatedLineTotal;
  const isBusy = loading || submitting;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current || isBusy) {
      return;
    }

    setLocalError(null);

    const parsedQty = Number(actualQuantity);
    const parsedPrice = Number(actualBuyingPrice);

    if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
      setLocalError('Please enter the actual quantity bought (greater than 0).');
      return;
    }

    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setLocalError('Actual buying price cannot be negative.');
      return;
    }

    if (!isAlreadyPurchased) {
      if (createNewProduct) {
        if (!(newProductName || item.productName).trim()) {
          setLocalError('Product name is required.');
          return;
        }
        if (exactDuplicateIfCreatingNew) {
          setLocalError(
            `"${exactDuplicateIfCreatingNew.name}" already exists in Inventory (${exactDuplicateIfCreatingNew.quantity} ${exactDuplicateIfCreatingNew.unit}). Uncheck "Create as new product" to add stock to it without creating a duplicate.`
          );
          return;
        }
        if (!newCategory.trim()) {
          setLocalError('Category is required for creating a new product in inventory.');
          return;
        }
        const sPrice = Number(newSellingPrice);
        if (!Number.isFinite(sPrice) || sPrice < 0) {
          setLocalError('Please enter a valid selling price for the new inventory product.');
          return;
        }
      } else if (!selectedProductId) {
        setLocalError('Please select an existing inventory product or check "Create as new product".');
        return;
      }
    }

    const matchedSupplier = findMatchingSupplier(supplierName, suppliers);
    const resolvedNewSellingPrice =
      newSellingPrice.trim() !== '' && Number.isFinite(Number(newSellingPrice))
        ? Math.max(0, Number(newSellingPrice))
        : Math.round(parsedPrice * 1.3);

    isSubmittingRef.current = true;
    setSubmitting(true);
    try {
      await onConfirm({
        actualQuantity: parsedQty,
        actualBuyingPrice: parsedPrice,
        productId: selectedProductId,
        createNew: createNewProduct,
        newCategory: newCategory.trim() || DEFAULT_PRODUCT_CATEGORIES[0],
        newSellingPrice: resolvedNewSellingPrice,
        newProductName: (newProductName || item.productName).trim(),
        newProductColour: newProductColour.trim(),
        supplierName: supplierName.trim(),
        supplierId: matchedSupplier?.id,
        marketLocation: resolvedMarketLocation.trim(),
        purchaseDate: purchaseDate || getNigerianTodayDate(),
      });
    } finally {
      isSubmittingRef.current = false;
      setSubmitting(false);
    }
  };

  const displayError = localError || error;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-navy-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="relative bg-white dark:bg-[#0B132B] text-slate-900 dark:text-white rounded-2xl shadow-2xl border border-slate-200 dark:border-amber-500/30 max-w-lg w-full overflow-hidden animate-in fade-in zoom-in-95 duration-200 my-4">
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 bg-navy-950 text-white border-b border-amber-500/25">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center border border-amber-500/30 shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-black text-base leading-tight truncate">
                {isAlreadyPurchased
                  ? 'Update Purchased Item Details'
                  : 'Confirm Purchase & Sync Inventory'}
              </h3>
              <p className="text-xs text-slate-300 truncate">{item.productName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            className="text-slate-300 hover:text-white p-1.5 rounded-lg hover:bg-navy-900 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          {displayError && (
            <div className="p-3 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-xl text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-500 mt-0.5" />
              <span className="font-semibold">{displayError}</span>
            </div>
          )}

          {isAlreadyPurchased && (
            <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div className="text-slate-700 dark:text-slate-200">
                <strong className="block text-emerald-700 dark:text-emerald-300">
                  Already Synced to Inventory
                </strong>
                <span>
                  Stock for this item was already added to Inventory. Updating values here updates your Shopping List budget only and will not add duplicate stock.
                </span>
              </div>
            </div>
          )}

          {/* Planned Reference Banner */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 flex items-center justify-between text-xs">
            <div>
              <span className="text-slate-500 dark:text-slate-400 block font-semibold">Planned Estimate</span>
              <span className="font-bold text-slate-900 dark:text-white">
                {item.plannedQuantity} {item.unit} × ₦{item.expectedBuyingPrice.toLocaleString()}
              </span>
            </div>
            <div className="text-right">
              <span className="text-slate-500 dark:text-slate-400 block font-semibold">Est. Budget</span>
              <span className="font-mono font-black text-amber-600 dark:text-amber-400">
                ₦{estimatedLineTotal.toLocaleString()}
              </span>
            </div>
          </div>

          {/* Actual Quantity & Actual Price */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Actual Qty Bought ({item.unit}) <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                min="0.01"
                step="any"
                required
                autoFocus
                disabled={isBusy}
                value={actualQuantity}
                onChange={(e) => setActualQuantity(e.target.value)}
                className="w-full bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-navy-700 rounded-xl px-3 py-2.5 text-sm font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Actual Price / {item.unit} (₦) <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                min="0"
                step="any"
                required
                disabled={isBusy}
                value={actualBuyingPrice}
                onChange={(e) => setActualBuyingPrice(e.target.value)}
                className="w-full bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-navy-700 rounded-xl px-3 py-2.5 text-sm font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
          </div>

          {/* Supplier, Market Location & Purchase Date */}
          {!isAlreadyPurchased && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Supplier Name
                </label>
                <div className="relative">
                  <Building2 className="w-3.5 h-3.5 text-amber-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    list="mark-purchased-suppliers"
                    disabled={isBusy}
                    value={supplierName}
                    onChange={(e) => setSupplierName(e.target.value)}
                    placeholder="Supplier..."
                    className="w-full bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-navy-700 rounded-xl pl-8 pr-2.5 py-2 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                  <datalist id="mark-purchased-suppliers">
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.supplierName} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Market / Location
                </label>
                <div className="relative">
                  <MapPin className="w-3.5 h-3.5 text-amber-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    disabled={isBusy}
                    value={resolvedMarketLocation}
                    onChange={(e) => setResolvedMarketLocation(e.target.value)}
                    placeholder="Market location..."
                    className="w-full bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-navy-700 rounded-xl pl-8 pr-2.5 py-2 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Purchase Date
                </label>
                <div className="relative">
                  <Calendar className="w-3.5 h-3.5 text-amber-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="date"
                    disabled={isBusy}
                    value={purchaseDate}
                    onChange={(e) => setPurchaseDate(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-navy-700 rounded-xl pl-8 pr-2 py-2 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Inventory Linking & Restock Configuration */}
          {!isAlreadyPurchased && (
            <div className="rounded-xl border border-slate-200 dark:border-amber-500/25 bg-slate-50/70 dark:bg-navy-950/60 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  <Package className="w-4 h-4 text-amber-500" />
                  <span>Inventory Stock Integration</span>
                </span>
                <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-amber-600 dark:text-amber-400">
                  <input
                    type="checkbox"
                    disabled={isBusy}
                    checked={createNewProduct}
                    onChange={(e) => {
                      setCreateNewProduct(e.target.checked);
                      setLocalError(null);
                    }}
                    className="w-4 h-4 accent-amber-500 rounded cursor-pointer"
                  />
                  <span>Create as new product</span>
                </label>
              </div>

              {createNewProduct ? (
                <div className="space-y-3 pt-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-600 dark:text-amber-400">
                    <PlusCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>No duplicate will be created—this registers a new Inventory product with initial stock.</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Inventory Product Name <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        disabled={isBusy}
                        value={newProductName}
                        onChange={(e) => setNewProductName(e.target.value)}
                        className="w-full bg-white dark:bg-[#070B14] border border-slate-300 dark:border-navy-700 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Product Category <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        list="mark-purchased-categories"
                        disabled={isBusy}
                        value={newCategory}
                        onChange={(e) => setNewCategory(e.target.value)}
                        placeholder="e.g. Fabrics & Textiles"
                        className="w-full bg-white dark:bg-[#070B14] border border-slate-300 dark:border-navy-700 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                      <datalist id="mark-purchased-categories">
                        {DEFAULT_PRODUCT_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat} />
                        ))}
                      </datalist>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Selling Price / {item.unit} (₦) <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        required
                        disabled={isBusy}
                        value={newSellingPrice}
                        onChange={(e) => setNewSellingPrice(e.target.value)}
                        placeholder="e.g. 6000"
                        className="w-full bg-white dark:bg-[#070B14] border border-slate-300 dark:border-navy-700 rounded-xl px-3 py-2 text-xs font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Colour / Variant (Optional)
                      </label>
                      <input
                        type="text"
                        disabled={isBusy}
                        value={newProductColour}
                        onChange={(e) => setNewProductColour(e.target.value)}
                        placeholder="e.g. Royal Gold / White"
                        className="w-full bg-white dark:bg-[#070B14] border border-slate-300 dark:border-navy-700 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                  </div>
                  {exactDuplicateIfCreatingNew && (
                    <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2">
                      <span>
                        Existing match found: <strong>{exactDuplicateIfCreatingNew.name}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedProductId(exactDuplicateIfCreatingNew.id);
                          setCreateNewProduct(false);
                          setLocalError(null);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-amber-500 text-navy-950 font-black text-[11px] cursor-pointer shrink-0"
                      >
                        Link Existing
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Match Existing Inventory Product <span className="text-rose-500">*</span>
                  </label>
                  <select
                    disabled={isBusy}
                    value={selectedProductId}
                    onChange={(e) => setSelectedProductId(e.target.value)}
                    className="w-full bg-white dark:bg-[#070B14] border border-slate-300 dark:border-navy-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer"
                  >
                    {products.length === 0 ? (
                      <option value="">No products in inventory (Check &quot;Create as new product&quot;)</option>
                    ) : (
                      products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.quantity} {p.unit} in stock){p.category ? ` — ${p.category}` : ''}
                        </option>
                      ))
                    )}
                  </select>
                  {matchedExistingProduct && (
                    <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                      {normalizeLookupName(matchedExistingProduct.name) === normalizeLookupName(item.productName)
                        ? 'Exact product match found — '
                        : 'Stock will be added to: '}
                      <strong>{matchedExistingProduct.name}</strong> (Current: {matchedExistingProduct.quantity}{' '}
                      {matchedExistingProduct.unit})
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Live Comparison Card */}
          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-slate-700 dark:text-slate-300">
                {isAlreadyPurchased ? 'Updated Actual Amount Spent' : 'Actual Total Cost & Stock Sync'}
              </span>
              <span className="text-base font-mono font-black text-emerald-600 dark:text-emerald-400">
                ₦{actualLineTotal.toLocaleString()}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="text-slate-500 dark:text-slate-400">Variance vs Estimate</span>
              {diff === 0 ? (
                <span className="text-slate-600 dark:text-slate-300 font-bold">Exact Match (₦0)</span>
              ) : diff < 0 ? (
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold">
                  <TrendingDown className="w-3.5 h-3.5" />
                  Saved ₦{Math.abs(diff).toLocaleString()}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-bold">
                  <TrendingUp className="w-3.5 h-3.5" />
                  +₦{diff.toLocaleString()} Over
                </span>
              )}
            </div>
          </div>

          <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-200 dark:border-navy-800">
            <button
              type="button"
              onClick={onClose}
              disabled={isBusy}
              className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-navy-900 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isBusy}
              className="px-5 py-2.5 rounded-xl text-xs font-black bg-amber-500 hover:bg-amber-400 text-navy-950 shadow-lg shadow-amber-500/20 flex items-center gap-2 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
            >
              {isBusy ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              <span>
                {isBusy
                  ? 'Syncing...'
                  : isAlreadyPurchased
                  ? 'Update Record Only'
                  : 'Confirm & Sync Stock'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
