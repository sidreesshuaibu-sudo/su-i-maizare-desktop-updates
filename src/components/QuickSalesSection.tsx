import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Product, Customer, ReceiptData, StockMovement } from '../types';
import {
  executeMultiItemSaleTransaction,
  subscribeToStockMovements,
} from '../services/inventoryService';
import { subscribeToUserCustomers } from '../services/customerService';
import { getHumanReadableErrorMessage } from '../firebaseErrors';
import { useLanguage } from '../context/LanguageContext';
import { translatePaymentMethod } from '../i18n';
import { ReceiptModal } from './ReceiptModal';
import { buildSaleReceiptFromMovements, roundMoney } from '../utils/saleReceiptBuilder';
import { toBaseStockQuantity } from '../utils/unitConverter';
import { formatNigerianDateLabel, formatNigerianTime } from '../utils/profitLossCalculator';
import {
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Search,
  Receipt,
  Package,
  RefreshCw,
  Zap,
  X,
  ArrowRight,
  History,
  LayoutDashboard,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Banknote,
  CreditCard,
  Smartphone,
  StickyNote,
} from 'lucide-react';

interface QuickSalesSectionProps {
  userId?: string;
  products: Product[];
  onSaleSuccess?: (receipt: ReceiptData) => void;
  onNavigateTab?: (tab: 'sales-history' | 'dashboard') => void;
}

interface QuickSaleItem {
  id: string;
  productId: string;
  rawName: string;
  displayName: string;
  quantity: number | string;
  unitPrice: number | string;
  defaultPrice: number;
  unit: string;
  colour?: string;
}

function roundQty(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.round((val + Number.EPSILON) * 10000) / 10000);
}

export const QuickSalesSection: React.FC<QuickSalesSectionProps> = ({
  userId,
  products,
  onSaleSuccess,
  onNavigateTab,
}) => {
  const { t, fmt, language, dir } = useLanguage();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [recentSales, setRecentSales] = useState<StockMovement[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [customerNameInput, setCustomerNameInput] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'Transfer' | 'POS'>('Cash');
  const [saleNote, setSaleNote] = useState<string>('');
  const [showOptionalDetails, setShowOptionalDetails] = useState<boolean>(false);
  const [isCatalogExpandedMobile, setIsCatalogExpandedMobile] = useState<boolean>(true);

  const [items, setItems] = useState<QuickSaleItem[]>([]);
  const [productSearch, setProductSearch] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [addedBannerMsg, setAddedBannerMsg] = useState<string | null>(null);
  const [highlightedItemId, setHighlightedItemId] = useState<string | null>(null);
  const [successReceipt, setSuccessReceipt] = useState<ReceiptData | null>(null);
  const [receiptToPreview, setReceiptToPreview] = useState<ReceiptData | null>(null);

  // Synchronous submission lock to strictly prevent duplicate sales on rapid multi-taps
  const submitLockRef = useRef<boolean>(false);
  const checkoutSectionRef = useRef<HTMLDivElement | null>(null);
  const feedbackRef = useRef<HTMLDivElement | null>(null);
  const addedTimerRef = useRef<number | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!userId) {
      setCustomers([]);
      setRecentSales([]);
      return;
    }
    const unsubCustomers = subscribeToUserCustomers(
      userId,
      (fetched) => setCustomers(fetched),
      (err) => console.warn('Failed to load customers for quick sales:', err)
    );
    const unsubMovements = subscribeToStockMovements(
      userId,
      (fetched) => {
        setRecentSales(fetched.filter((m) => m.type === 'sale').slice(0, 10));
      },
      (err) => console.warn('Failed to load recent quick sales:', err),
      25
    );
    return () => {
      unsubCustomers();
      unsubMovements();
    };
  }, [userId]);

  useEffect(() => {
    return () => {
      if (addedTimerRef.current) window.clearTimeout(addedTimerRef.current);
      if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
    };
  }, []);

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return products.slice(0, 40);
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.sku && p.sku.toLowerCase().includes(q)) ||
        (p.colour && p.colour.toLowerCase().includes(q)) ||
        (p.category && p.category.toLowerCase().includes(q))
    );
  }, [products, productSearch]);

  const showAddedFeedback = (msg: string, itemId?: string) => {
    setAddedBannerMsg(msg);
    if (addedTimerRef.current) window.clearTimeout(addedTimerRef.current);
    addedTimerRef.current = window.setTimeout(() => {
      setAddedBannerMsg(null);
    }, 2500);

    if (itemId) {
      setHighlightedItemId(itemId);
      if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = window.setTimeout(() => {
        setHighlightedItemId(null);
      }, 1200);
    }
  };

  const getItemQty = (item: QuickSaleItem): number => {
    if (typeof item.quantity === 'number') return Number.isFinite(item.quantity) ? item.quantity : 0;
    const trimmed = String(item.quantity).trim();
    if (!trimmed) return 0;
    const p = parseFloat(trimmed);
    return Number.isFinite(p) ? p : 0;
  };

  const getItemPrice = (item: QuickSaleItem): number => {
    if (typeof item.unitPrice === 'number') return Number.isFinite(item.unitPrice) ? item.unitPrice : 0;
    const trimmed = String(item.unitPrice).trim();
    if (!trimmed) return 0;
    const p = parseFloat(trimmed);
    return Number.isFinite(p) ? p : 0;
  };

  const getItemSubtotal = (item: QuickSaleItem): number => {
    const q = Math.max(0, getItemQty(item));
    const p = Math.max(0, getItemPrice(item));
    return roundMoney(q * p);
  };

  const handleSelectProduct = (prod: Product) => {
    const availableStock = Math.max(0, prod.quantity || 0);
    if (availableStock <= 0) {
      setErrorMsg(fmt(t.quickSales.errOutOfStock, { name: prod.name, unit: prod.unit || 'Pcs' }));
      return;
    }

    const existingItem = items.find((i) => i.productId === prod.id);
    if (existingItem) {
      const currQty = getItemQty(existingItem);
      if (currQty >= availableStock - 1e-6) {
        setErrorMsg(
          fmt(t.quickSales.errMaxStock, {
            name: prod.name,
            qty: availableStock,
            unit: prod.unit || 'Pcs',
          })
        );
        return;
      }
      const nextQty = Math.min(availableStock, roundQty(currQty + 1));
      setItems((prev) =>
        prev.map((i) =>
          i.productId === prod.id ? { ...i, quantity: nextQty } : i
        )
      );
      setErrorMsg(null);
      setSuccessReceipt(null);
      showAddedFeedback(
        fmt(t.quickSales.updatedCartQty, {
          name: prod.name,
          qty: nextQty,
          unit: prod.unit || 'Pcs',
        }),
        existingItem.id
      );
      return;
    }

    const initialQty = availableStock < 1 ? availableStock : 1;
    const displayName = prod.colour ? `${prod.name} (${prod.colour})` : prod.name;
    const sellingPrice = prod.sellingPrice > 0 ? prod.sellingPrice : 0;
    const newItemId = `qs-${prod.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    setItems((prev) => [
      ...prev,
      {
        id: newItemId,
        productId: prod.id,
        rawName: prod.name,
        displayName,
        quantity: initialQty,
        unitPrice: sellingPrice,
        defaultPrice: sellingPrice,
        unit: prod.unit || 'Pcs',
        colour: prod.colour || '',
      },
    ]);

    setErrorMsg(null);
    setSuccessReceipt(null);
    showAddedFeedback(fmt(t.quickSales.addedToCart, { name: displayName }), newItemId);

    // Ensure cart & quantity input are immediately in view on narrow mobile screens
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      window.setTimeout(() => {
        checkoutSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 60);
    }
  };

  const handleRemoveItem = (id: string) => {
    setItems((prev) => prev.filter((i) => i.id !== id));
    setErrorMsg(null);
  };

  const handleItemQtyChange = (item: QuickSaleItem, rawVal: string) => {
    // Allow clearing field to retype smoothly
    if (rawVal === '') {
      setItems((prev) =>
        prev.map((i) => (i.id === item.id ? { ...i, quantity: '' } : i))
      );
      setErrorMsg(null);
      return;
    }

    // Reject negative signs or invalid non-decimal characters
    if (rawVal.startsWith('-') || !/^\d*\.?\d*$/.test(rawVal)) {
      return;
    }

    const parsed = parseFloat(rawVal);
    const liveProd = productMap.get(item.productId);
    const available = liveProd ? Math.max(0, liveProd.quantity) : Infinity;

    if (Number.isFinite(parsed) && liveProd) {
      const baseReq = toBaseStockQuantity(parsed, item.unit, liveProd.unit, liveProd.conversionSettings);
      if (baseReq > available + 1e-6) {
        // Strictly prevent selling quantities greater than available stock
        const clampedQty = available;
        setItems((prev) =>
          prev.map((i) => (i.id === item.id ? { ...i, quantity: clampedQty } : i))
        );
        setErrorMsg(
          fmt(t.quickSales.errInsufficientStock, {
            name: item.displayName,
            available,
            unit: liveProd.unit || 'Pcs',
            entered: parsed,
            saleUnit: item.unit,
          })
        );
        return;
      }
    }

    setItems((prev) =>
      prev.map((i) => (i.id === item.id ? { ...i, quantity: rawVal } : i))
    );
    setErrorMsg(null);
  };

  const handleStepItemQty = (item: QuickSaleItem, delta: number) => {
    const liveProd = productMap.get(item.productId);
    const available = liveProd ? Math.max(0, liveProd.quantity) : Infinity;
    const curr = getItemQty(item);

    let next: number;
    if (delta > 0) {
      next = curr <= 0 ? Math.min(available, 1) : roundQty(curr + delta);
      if (next > available) {
        next = available;
        setErrorMsg(
          fmt(t.quickSales.errMaxStock, {
            name: item.displayName,
            qty: available,
            unit: item.unit,
          })
        );
      } else {
        setErrorMsg(null);
      }
    } else {
      if (curr <= 1 && available >= 1) {
        next = 1;
      } else {
        next = roundQty(curr + delta);
        if (next <= 0) {
          next = available < 1 ? available : 1;
        }
      }
      setErrorMsg(null);
    }

    setItems((prev) =>
      prev.map((i) => (i.id === item.id ? { ...i, quantity: next } : i))
    );
  };

  const handleItemPriceChange = (id: string, val: string) => {
    if (val !== '' && (val.startsWith('-') || !/^\d*\.?\d*$/.test(val))) {
      return;
    }
    setItems((prev) =>
      prev.map((i) => (i.id === id ? { ...i, unitPrice: val } : i))
    );
    setErrorMsg(null);
  };

  const totalUnitsInCart = useMemo(() => {
    return roundQty(items.reduce((sum, item) => sum + Math.max(0, getItemQty(item)), 0));
  }, [items]);

  const grandTotal = useMemo(() => {
    return roundMoney(items.reduce((sum, item) => sum + getItemSubtotal(item), 0));
  }, [items]);

  const itemValidationMap = useMemo(() => {
    const map = new Map<string, { available: number; remaining: number; error: string | null }>();
    for (const item of items) {
      const liveProd = productMap.get(item.productId);
      const available = liveProd ? Math.max(0, liveProd.quantity) : 0;
      const qty = getItemQty(item);
      const baseReq = liveProd
        ? toBaseStockQuantity(qty, item.unit, liveProd.unit, liveProd.conversionSettings)
        : qty;
      const remaining = roundQty(available - baseReq);

      let err: string | null = null;
      if (!liveProd) {
        err = fmt(t.quickSales.errMissingProduct, { name: item.displayName });
      } else if (available <= 0) {
        err = t.common.outOfStock;
      } else if (qty <= 0) {
        err = fmt(t.quickSales.errInvalidQty, { name: item.displayName });
      } else if (baseReq > available + 1e-6) {
        err = fmt(t.quickSales.errInsufficientStock, {
          name: item.displayName,
          available,
          unit: liveProd.unit,
          entered: qty,
          saleUnit: item.unit,
        });
      } else if (getItemPrice(item) < 0) {
        err = fmt(t.quickSales.errNegativePrice, { name: item.displayName });
      }

      map.set(item.id, {
        available,
        remaining: Math.max(0, remaining),
        error: err,
      });
    }
    return map;
  }, [items, productMap, fmt, t]);

  const scrollToFeedback = () => {
    if (feedbackRef.current) {
      feedbackRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  const handleSaveSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || submitLockRef.current) return;

    if (!userId) {
      setErrorMsg(t.quickSales.errNoUser);
      scrollToFeedback();
      return;
    }

    if (items.length === 0) {
      setErrorMsg(t.quickSales.errEmptyCart);
      scrollToFeedback();
      return;
    }

    setErrorMsg(null);

    // Validate every item strictly against live inventory before submitting
    for (const itm of items) {
      const q = getItemQty(itm);
      if (!Number.isFinite(q) || q <= 0) {
        setErrorMsg(fmt(t.quickSales.errInvalidQty, { name: itm.displayName }));
        scrollToFeedback();
        return;
      }
      const p = getItemPrice(itm);
      if (!Number.isFinite(p) || p < 0) {
        setErrorMsg(fmt(t.quickSales.errNegativePrice, { name: itm.displayName }));
        scrollToFeedback();
        return;
      }

      const prodRef = productMap.get(itm.productId);
      if (!prodRef) {
        setErrorMsg(fmt(t.quickSales.errMissingProduct, { name: itm.displayName }));
        scrollToFeedback();
        return;
      }

      if (prodRef.quantity <= 0) {
        setErrorMsg(fmt(t.quickSales.errOutOfStock, { name: prodRef.name, unit: prodRef.unit }));
        scrollToFeedback();
        return;
      }

      const baseReq = toBaseStockQuantity(q, itm.unit, prodRef.unit, prodRef.conversionSettings);
      if (baseReq > prodRef.quantity + 1e-6) {
        setErrorMsg(
          fmt(t.quickSales.errInsufficientStock, {
            name: prodRef.name,
            available: prodRef.quantity,
            unit: prodRef.unit,
            entered: q,
            saleUnit: itm.unit,
          })
        );
        scrollToFeedback();
        return;
      }
    }

    const selectedCust = customers.find((c) => c.id === selectedCustomerId);
    const effectiveCustName = (selectedCust?.customerName || customerNameInput.trim() || 'Walk-in Customer').slice(0, 120);

    // Acquire synchronous lock immediately to block duplicate taps/clicks
    submitLockRef.current = true;
    setSubmitting(true);

    try {
      const salePayloadItems = items.map((itm) => ({
        productId: itm.productId,
        productName: itm.rawName,
        unit: itm.unit,
        colour: itm.colour,
        quantityToSell: getItemQty(itm),
        unitPrice: getItemPrice(itm),
      }));

      const receipt = await executeMultiItemSaleTransaction(userId, {
        items: salePayloadItems,
        customerId: selectedCustomerId || undefined,
        customerName: effectiveCustName,
        customerPhone: selectedCust?.phoneNumber,
        customerAddress: selectedCust?.address,
        paymentMethod,
        paymentStatus: 'Paid',
        paidAmount: grandTotal,
        isCreditSale: false,
        creditDebtAmount: 0,
        discountAmount: 0,
        note: (saleNote.trim() || 'Quick Sale transaction').slice(0, 500),
      });

      setSuccessReceipt(receipt);
      setItems([]);
      setSelectedCustomerId('');
      setCustomerNameInput('');
      setSaleNote('');
      setShowOptionalDetails(false);
      setAddedBannerMsg(null);
      if (onSaleSuccess) {
        onSaleSuccess(receipt);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: any) {
      setErrorMsg(getHumanReadableErrorMessage(err, language) || err?.message || t.quickSales.errSaveFailed);
      scrollToFeedback();
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const handleOpenRecentReceipt = (movement: StockMovement) => {
    const cust = movement.customerId ? customers.find((c) => c.id === movement.customerId) || null : null;
    const related = movement.invoiceNumber
      ? recentSales.filter((other) => other.invoiceNumber === movement.invoiceNumber)
      : [movement];
    const targetMovements = related.length > 0 ? related : [movement];
    setReceiptToPreview(
      buildSaleReceiptFromMovements(targetMovements, cust, movement.invoiceNumber || movement.id)
    );
  };

  return (
    <div dir={dir} className="space-y-3.5 sm:space-y-4 max-w-7xl mx-auto pb-8 animate-in fade-in duration-200 min-w-0">
      {/* Compact Navy & Royal Gold Terminal Bar */}
      <div className="px-4 py-3 sm:px-5 sm:py-3.5 bg-navy-950 text-white rounded-2xl border border-amber-500/35 shadow-lg relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-amber-500/30 via-amber-400 to-amber-500/30" />
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 bg-amber-500 text-navy-950 rounded-xl shadow shrink-0">
              <Zap className="w-5 h-5 fill-current" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-lg font-black tracking-tight uppercase text-white">
                  {t.quickSales.terminalTitle}
                </h2>
                <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-500/40 text-[10px] text-amber-300 font-mono font-bold uppercase">
                  {t.quickSales.expressBadge}
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-slate-300 truncate">
                {t.quickSales.terminalSubtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-1.5 text-[11px] font-mono font-bold text-amber-300 bg-navy-900/90 px-3 py-1.5 rounded-xl border border-amber-500/30">
              <Package className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>{fmt(t.quickSales.productsCount, { count: products.length })}</span>
            </div>
            {items.length > 0 && (
              <div dir="ltr" className="flex items-center gap-1.5 text-[11px] font-mono font-black bg-amber-500 text-navy-950 px-3 py-1.5 rounded-xl">
                <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {items.length} · ₦{grandTotal.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Feedback Region */}
      <div ref={feedbackRef} className="space-y-2.5">
        {errorMsg && (
          <div
            role="alert"
            className="p-3.5 bg-rose-500/10 border border-rose-500/40 rounded-2xl text-rose-600 dark:text-rose-300 text-xs sm:text-sm font-bold flex items-start justify-between gap-3 animate-in fade-in duration-150"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 sm:w-5 sm:h-5 shrink-0 mt-0.5 text-rose-500" />
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="p-1 rounded-lg hover:bg-rose-500/15 text-rose-400 shrink-0 cursor-pointer"
              aria-label={t.common.dismiss}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {addedBannerMsg && !errorMsg && (
          <div className="px-3.5 py-2 bg-amber-500/15 border border-amber-500/40 rounded-xl text-amber-700 dark:text-amber-300 text-xs font-bold flex items-center justify-between gap-2 animate-in fade-in duration-150">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-amber-500 shrink-0" />
              <span className="truncate">{addedBannerMsg}</span>
            </div>
          </div>
        )}

        {successReceipt && (
          <div
            role="status"
            className="p-4 bg-emerald-500/10 border border-emerald-500/35 rounded-2xl text-emerald-800 dark:text-emerald-200 space-y-2.5 animate-in fade-in duration-200"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="font-black text-sm uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                    {t.quickSales.saleSuccessTitle}
                  </div>
                  <p className="text-xs mt-0.5 text-emerald-700/90 dark:text-emerald-200/90">
                    <span dir="ltr" className="font-mono font-bold">#{successReceipt.id}</span> ·{' '}
                    <span dir="ltr" className="font-mono font-black">
                      ₦{successReceipt.totalPurchaseAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>{' '}
                    ({translatePaymentMethod(t, successReceipt.paymentMethod)}) — <strong>{successReceipt.customerName}</strong>. {t.quickSales.saleSuccessDesc}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSuccessReceipt(null)}
                className="p-1 rounded-lg hover:bg-emerald-500/15 text-emerald-500 shrink-0 cursor-pointer"
                aria-label={t.common.dismiss}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setReceiptToPreview(successReceipt)}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm cursor-pointer transition-colors"
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>{t.quickSales.printViewReceipt}</span>
              </button>

              {onNavigateTab && (
                <>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('sales-history')}
                    className="px-3 py-1.5 rounded-xl bg-white dark:bg-navy-900 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300 hover:border-emerald-400 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <History className="w-3.5 h-3.5" />
                    <span>{t.quickSales.viewSalesHistory}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('dashboard')}
                    className="px-3 py-1.5 rounded-xl bg-white dark:bg-navy-900 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300 hover:border-emerald-400 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <LayoutDashboard className="w-3.5 h-3.5" />
                    <span>{t.quickSales.backToDashboard}</span>
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Main Responsive POS Split Grid: Side-by-side on Desktop, Compact Stack on Mobile */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Column: Product Search & Select */}
        <div className="lg:col-span-5 min-w-0">
          <div className="p-3.5 sm:p-4 bg-white dark:bg-navy-900 rounded-2xl border border-slate-200 dark:border-amber-500/25 shadow-sm space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-2">
                <Search className="w-4 h-4 shrink-0" />
                <span>1. {t.quickSales.productCatalog}</span>
              </h3>
              <div className="flex items-center gap-2">
                <span dir="ltr" className="text-[11px] font-mono font-bold text-slate-500 dark:text-slate-400">
                  {filteredProducts.length} / {products.length}
                </span>
                <button
                  type="button"
                  onClick={() => setIsCatalogExpandedMobile((prev) => !prev)}
                  className="lg:hidden px-2 py-1 rounded-lg bg-slate-100 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer"
                  aria-label={isCatalogExpandedMobile ? t.common.showLess : t.common.viewMore}
                >
                  <span>{isCatalogExpandedMobile ? t.common.showLess : t.common.viewMore}</span>
                  {isCatalogExpandedMobile ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <div className="relative">
              <span className="absolute start-3.5 top-1/2 -translate-y-1/2 text-amber-500 pointer-events-none">
                <Search className="w-4 h-4" />
              </span>
              <input
                type="text"
                value={productSearch}
                onChange={(e) => {
                  setProductSearch(e.target.value);
                  if (!isCatalogExpandedMobile) setIsCatalogExpandedMobile(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && filteredProducts.length === 1 && filteredProducts[0].quantity > 0) {
                    e.preventDefault();
                    handleSelectProduct(filteredProducts[0]);
                  }
                }}
                placeholder={t.quickSales.searchProductsPlaceholder}
                aria-label={t.quickSales.searchProductsPlaceholder}
                className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-300 dark:border-navy-700 rounded-xl ps-10 pe-9 py-2.5 text-xs sm:text-sm font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-500 transition-all"
              />
              {productSearch && (
                <button
                  type="button"
                  onClick={() => setProductSearch('')}
                  className="absolute end-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-slate-400 hover:text-amber-500 cursor-pointer"
                  aria-label={t.common.clear}
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div
              className={`${
                isCatalogExpandedMobile ? 'block' : 'hidden lg:block'
              } space-y-2 max-h-[195px] sm:max-h-[240px] lg:max-h-[430px] overflow-y-auto custom-scrollbar pe-1`}
            >
              {products.length === 0 ? (
                <div className="p-5 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-navy-800 rounded-xl">
                  {t.common.noRecords}
                </div>
              ) : filteredProducts.length === 0 ? (
                <div className="p-5 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-navy-800 rounded-xl">
                  {t.common.noRecords} (&ldquo;{productSearch}&rdquo;)
                </div>
              ) : (
                filteredProducts.map((p) => {
                  const available = Math.max(0, p.quantity || 0);
                  const isOut = available <= 0;
                  const threshold = typeof p.lowStockThreshold === 'number' && p.lowStockThreshold > 0 ? p.lowStockThreshold : 5;
                  const isLow = !isOut && available <= threshold;
                  const inCartItem = items.find((i) => i.productId === p.id);
                  const inCartQty = inCartItem ? getItemQty(inCartItem) : 0;
                  const isMaxedInCart = inCartQty >= available - 1e-6 && available > 0;

                  return (
                    <div
                      key={p.id}
                      onClick={() => {
                        if (!isOut && !submitting) handleSelectProduct(p);
                      }}
                      className={`p-2.5 sm:p-3 rounded-xl border flex items-center justify-between gap-2.5 transition-all ${
                        isOut
                          ? 'opacity-55 bg-slate-100 dark:bg-navy-950/40 border-slate-200 dark:border-navy-800 cursor-not-allowed'
                          : inCartItem
                          ? 'bg-amber-500/10 border-amber-500/60 shadow-sm cursor-pointer'
                          : 'bg-slate-50/70 dark:bg-navy-950/70 border-slate-200 dark:border-navy-800 hover:border-amber-500 cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        {p.imageUrl ? (
                          <img
                            src={p.imageUrl}
                            alt={p.name}
                            className="w-9 h-9 rounded-lg object-cover border border-amber-500/20 shrink-0 bg-navy-900"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-lg bg-navy-950/10 dark:bg-navy-900 border border-amber-500/20 flex items-center justify-center text-amber-500 shrink-0">
                            <Package className="w-4 h-4" />
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                            {p.name} {p.colour ? `(${p.colour})` : ''}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono flex flex-wrap items-center gap-x-2">
                            <span
                              className={`font-bold ${
                                isOut
                                  ? 'text-rose-500'
                                  : isLow
                                  ? 'text-amber-500'
                                  : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              {isOut ? t.common.outOfStock : `${t.quickSales.availableLabel}: ${available} ${p.unit || 'Pcs'}`}
                            </span>
                            <span dir="ltr" className="font-black text-amber-600 dark:text-amber-400 tabular-nums">
                              · ₦{p.sellingPrice.toLocaleString()}
                            </span>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isOut || submitting || isMaxedInCart}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSelectProduct(p);
                        }}
                        aria-label={`${t.quickSales.selectBtn} ${p.name}`}
                        className={`px-3 py-2 rounded-xl text-[11px] font-black uppercase tracking-wide shrink-0 transition-all flex items-center gap-1 ${
                          isOut
                            ? 'bg-slate-200 dark:bg-navy-800 text-slate-400 cursor-not-allowed'
                            : isMaxedInCart
                            ? 'bg-amber-500/30 text-amber-700 dark:text-amber-300 border border-amber-500/40 cursor-not-allowed'
                            : inCartItem
                            ? 'bg-amber-500 hover:bg-amber-400 text-navy-950 shadow-sm cursor-pointer active:scale-95'
                            : 'bg-amber-500 hover:bg-amber-400 text-navy-950 shadow-sm cursor-pointer active:scale-95'
                        }`}
                      >
                        {isOut ? (
                          <span>{t.common.outOfStock}</span>
                        ) : isMaxedInCart ? (
                          <span>{t.quickSales.inCartBadge} ({inCartQty})</span>
                        ) : inCartItem ? (
                          <>
                            <Plus className="w-3 h-3" />
                            <span>{t.quickSales.selectBtn} ({inCartQty})</span>
                          </>
                        ) : (
                          <>
                            <Plus className="w-3 h-3" />
                            <span>{t.quickSales.selectBtn}</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Quick Sale Cart — Compact & Fully Visible */}
        <div ref={checkoutSectionRef} className="lg:col-span-7 min-w-0 scroll-mt-24">
          <form
            noValidate
            onSubmit={handleSaveSale}
            className="p-3.5 sm:p-5 bg-white dark:bg-navy-900 rounded-2xl border border-slate-200 dark:border-amber-500/25 shadow-sm space-y-3.5"
          >
            {/* Cart Header */}
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-navy-800 pb-2.5 gap-2">
              <h3 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-2">
                <ShoppingCart className="w-4 h-4 shrink-0" />
                <span>2. {t.quickSales.quickSaleCart} ({items.length})</span>
              </h3>
              {items.length > 0 && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setItems([]);
                    setErrorMsg(null);
                  }}
                  className="text-xs font-bold text-rose-500 hover:underline cursor-pointer disabled:opacity-50"
                >
                  {t.quickSales.clearCart}
                </button>
              )}
            </div>

            {/* Selected Cart Items (Compact, immediately visible Quantity Input + Steppers) */}
            <div className="space-y-2.5 max-h-[320px] lg:max-h-[340px] overflow-y-auto custom-scrollbar pe-0.5">
              {items.length === 0 ? (
                <div className="py-7 px-4 text-center text-xs sm:text-sm text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-navy-800 rounded-xl space-y-1.5">
                  <ShoppingCart className="w-7 h-7 mx-auto text-amber-500/50" />
                  <p className="font-bold text-slate-700 dark:text-slate-200">{t.quickSales.cartEmptyTitle}</p>
                  <p className="text-xs opacity-85">
                    {t.quickSales.cartEmptyDesc}
                  </p>
                </div>
              ) : (
                items.map((item) => {
                  const subtotal = getItemSubtotal(item);
                  const qtyNum = getItemQty(item);
                  const priceNum = getItemPrice(item);
                  const valState = itemValidationMap.get(item.id) || {
                    available: 0,
                    remaining: 0,
                    error: null,
                  };
                  const hasItemError = Boolean(valState.error);
                  const isPriceModified = Math.abs(priceNum - item.defaultPrice) > 0.01;
                  const isHighlighted = highlightedItemId === item.id;
                  const canDecrease = qtyNum > 1 || (valState.available < 1 && qtyNum > 0.25);

                  return (
                    <div
                      key={item.id}
                      className={`p-3 rounded-xl border space-y-2.5 transition-all ${
                        hasItemError
                          ? 'bg-rose-500/5 border-rose-500/60'
                          : isHighlighted
                          ? 'bg-amber-500/10 border-amber-500 shadow-sm'
                          : 'bg-slate-50 dark:bg-navy-950/75 border-slate-200 dark:border-navy-800'
                      }`}
                    >
                      {/* Row 1: Item Title, Stock Available/Remaining, Remove */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white truncate">
                            {item.displayName}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-0.5 text-[11px] font-mono">
                            <span className="font-bold text-emerald-600 dark:text-emerald-400">
                              {t.quickSales.availableLabel}: {valState.available} {item.unit}
                            </span>
                            {!hasItemError && qtyNum > 0 && (
                              <span className="text-slate-500 dark:text-slate-400">
                                · {fmt(t.quickSales.remainingAfterSale, { qty: valState.remaining, unit: item.unit })}
                              </span>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleRemoveItem(item.id)}
                          className="text-slate-400 hover:text-rose-500 p-1 rounded-lg hover:bg-rose-500/10 cursor-pointer shrink-0 disabled:opacity-50"
                          aria-label={`${t.common.delete} ${item.displayName}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      {hasItemError && (
                        <div className="text-[11px] font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{valState.error}</span>
                        </div>
                      )}

                      {/* Row 2: Clearly Visible Quantity Input + Steppers, Unit Price, Subtotal */}
                      <div className="grid grid-cols-12 gap-2.5 items-end">
                        {/* Quantity Control */}
                        <div className="col-span-7 sm:col-span-5 space-y-1">
                          <label
                            htmlFor={`qty-${item.id}`}
                            className="text-[10px] font-extrabold uppercase tracking-wide text-amber-700 dark:text-amber-300 block"
                          >
                            {t.quickSales.quantityLabel} ({item.unit})
                          </label>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={submitting || !canDecrease}
                              onClick={() => handleStepItemQty(item, -1)}
                              className="h-10 w-9 sm:w-10 rounded-xl bg-white dark:bg-navy-900 border-2 border-slate-300 dark:border-navy-700 hover:border-amber-500 flex items-center justify-center text-slate-800 dark:text-white disabled:opacity-40 cursor-pointer shrink-0 active:scale-95"
                              aria-label={`- ${item.displayName}`}
                            >
                              <Minus className="w-4 h-4" />
                            </button>
                            <input
                              id={`qty-${item.id}`}
                              dir="ltr"
                              type="number"
                              inputMode="decimal"
                              step="any"
                              min="0"
                              max={valState.available}
                              disabled={submitting}
                              value={item.quantity}
                              onChange={(e) => handleItemQtyChange(item, e.target.value)}
                              aria-label={`${t.quickSales.quantityLabel} ${item.displayName}`}
                              className={`w-full min-w-[54px] h-10 bg-white dark:bg-navy-900 border-2 rounded-xl px-2 text-center text-sm font-mono font-black text-slate-900 dark:text-white tabular-nums focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${
                                hasItemError
                                  ? 'border-rose-500 focus:border-rose-500'
                                  : 'border-amber-500/60 focus:border-amber-500'
                              }`}
                            />
                            <button
                              type="button"
                              disabled={submitting || qtyNum >= valState.available - 1e-6}
                              onClick={() => handleStepItemQty(item, 1)}
                              className="h-10 w-9 sm:w-10 rounded-xl bg-white dark:bg-navy-900 border-2 border-slate-300 dark:border-navy-700 hover:border-amber-500 flex items-center justify-center text-slate-800 dark:text-white disabled:opacity-40 cursor-pointer shrink-0 active:scale-95"
                              aria-label={`+ ${item.displayName}`}
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {/* Unit Selling Price */}
                        <div className="col-span-5 sm:col-span-4 space-y-1">
                          <div className="flex items-center justify-between gap-1">
                            <label
                              htmlFor={`price-${item.id}`}
                              className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block truncate"
                            >
                              {t.quickSales.unitPriceLabel}
                            </label>
                            {isPriceModified && item.defaultPrice > 0 && (
                              <button
                                type="button"
                                onClick={() => handleItemPriceChange(item.id, String(item.defaultPrice))}
                                className="text-[10px] font-bold text-amber-500 hover:underline flex items-center gap-0.5 cursor-pointer shrink-0"
                                title={t.common.reset}
                              >
                                <RotateCcw className="w-2.5 h-2.5" />
                                <span>{t.common.reset}</span>
                              </button>
                            )}
                          </div>
                          <input
                            id={`price-${item.id}`}
                            dir="ltr"
                            type="number"
                            inputMode="decimal"
                            step="any"
                            min="0"
                            disabled={submitting}
                            value={item.unitPrice}
                            onChange={(e) => handleItemPriceChange(item.id, e.target.value)}
                            aria-label={`${t.quickSales.unitPriceLabel} ${item.displayName}`}
                            className="w-full h-10 bg-white dark:bg-navy-900 border border-slate-300 dark:border-navy-700 rounded-xl px-2.5 text-xs sm:text-sm font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums focus:outline-none focus:border-amber-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                        </div>

                        {/* Item Subtotal */}
                        <div className="col-span-12 sm:col-span-3 flex sm:block items-center justify-between sm:text-end pt-1 sm:pt-0 border-t sm:border-t-0 border-slate-200/70 dark:border-navy-800/70">
                          <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
                            {t.quickSales.lineSubtotal}
                          </span>
                          <div dir="ltr" className="text-sm sm:text-base font-mono font-black text-emerald-600 dark:text-emerald-400 sm:h-10 sm:flex sm:items-center sm:justify-end tabular-nums">
                            ₦{subtotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Compact Checkout Row: Payment Method + Customer + Optional Note */}
            <div className="pt-2.5 border-t border-slate-200 dark:border-navy-800 space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                {/* Payment Method */}
                <div className="sm:col-span-7 space-y-1">
                  <label className="text-[10px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wide block">
                    {t.quickSales.paymentMethodLabel}
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {([
                      { id: 'Cash', icon: Banknote },
                      { id: 'Transfer', icon: Smartphone },
                      { id: 'POS', icon: CreditCard },
                    ] as const).map(({ id, icon: Icon }) => {
                      const isSelected = paymentMethod === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          disabled={submitting}
                          onClick={() => setPaymentMethod(id)}
                          className={`h-10 px-2 rounded-xl text-xs font-black uppercase border transition-all cursor-pointer flex items-center justify-center gap-1 ${
                            isSelected
                              ? 'bg-amber-500 text-navy-950 border-amber-500 shadow-sm'
                              : 'bg-slate-50 dark:bg-navy-950 border-slate-300 dark:border-navy-700 text-slate-600 dark:text-slate-300 hover:border-amber-500'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5 shrink-0" />
                          <span>{translatePaymentMethod(t, id)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Customer Dropdown */}
                <div className="sm:col-span-5 space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <label className="text-[10px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wide block">
                      {t.quickSales.customerOptional}
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowOptionalDetails((prev) => !prev)}
                      className="text-[10px] font-bold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <StickyNote className="w-3 h-3" />
                      <span>{showOptionalDetails ? t.quickSales.hideOptionalDetails : t.quickSales.optionalDetails}</span>
                    </button>
                  </div>
                  <select
                    value={selectedCustomerId}
                    disabled={submitting}
                    onChange={(e) => {
                      setSelectedCustomerId(e.target.value);
                      if (e.target.value) {
                        const found = customers.find((c) => c.id === e.target.value);
                        if (found) setCustomerNameInput(found.customerName);
                      } else {
                        setCustomerNameInput('');
                      }
                    }}
                    aria-label={t.quickSales.customerOptional}
                    className="w-full h-10 bg-slate-50 dark:bg-navy-950 border border-slate-300 dark:border-navy-700 rounded-xl px-2.5 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 cursor-pointer"
                  >
                    <option value="">{t.quickSales.walkInOrSelect}</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.customerName} {c.phoneNumber ? `(${c.phoneNumber})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {showOptionalDetails && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 animate-in fade-in duration-150">
                  <input
                    type="text"
                    maxLength={120}
                    disabled={submitting}
                    value={customerNameInput}
                    onChange={(e) => setCustomerNameInput(e.target.value)}
                    placeholder={t.quickSales.customerNamePlaceholder}
                    aria-label={t.quickSales.customerNamePlaceholder}
                    className="w-full h-10 bg-slate-50 dark:bg-navy-950 border border-slate-300 dark:border-navy-700 rounded-xl px-3 text-xs font-bold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
                  />
                  <input
                    type="text"
                    maxLength={500}
                    disabled={submitting}
                    value={saleNote}
                    onChange={(e) => setSaleNote(e.target.value)}
                    placeholder={t.quickSales.saleNotePlaceholder}
                    aria-label={t.quickSales.saleNotePlaceholder}
                    className="w-full h-10 bg-slate-50 dark:bg-navy-950 border border-slate-300 dark:border-navy-700 rounded-xl px-3 text-xs font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
                  />
                </div>
              )}
            </div>

            {/* Always-Visible Total & Confirm & Save Sale Bar */}
            <div className="p-3.5 sm:p-4 bg-navy-950 rounded-2xl border border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-white">
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-slate-300 uppercase tracking-wider flex items-center gap-2">
                  <span>{t.quickSales.grandTotal}</span>
                  {items.length > 0 && (
                    <span dir="ltr" className="text-amber-300 font-mono">
                      ({totalUnitsInCart} {totalUnitsInCart === 1 ? t.common.unit : t.common.units})
                    </span>
                  )}
                </div>
                <div dir="ltr" className="text-2xl sm:text-3xl font-black text-amber-400 font-mono tracking-tight tabular-nums truncate">
                  ₦{grandTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || items.length === 0}
                className="w-full sm:w-auto min-h-[46px] px-6 py-3 bg-amber-500 hover:bg-amber-400 text-navy-950 text-xs sm:text-sm font-black uppercase tracking-wider rounded-xl shadow-xl transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer active:scale-95 shrink-0"
              >
                {submitting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>{t.quickSales.processingSale}</span>
                  </>
                ) : (
                  <>
                    <Zap className="w-4 h-4 fill-current" />
                    <span>{t.quickSales.confirmAndSaveSale}</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Recent Quick Sales Live Feed */}
      <div className="p-4 sm:p-5 bg-white dark:bg-navy-900 rounded-2xl border border-slate-200 dark:border-amber-500/20 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-navy-800 pb-2.5">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-amber-500 shrink-0" />
            <h3 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-slate-900 dark:text-white">
              {t.quickSales.recentQuickSales}
            </h3>
          </div>
          {onNavigateTab && (
            <button
              type="button"
              onClick={() => onNavigateTab('sales-history')}
              className="text-xs font-extrabold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>{t.quickSales.viewSalesHistory}</span>
              <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
            </button>
          )}
        </div>

        {recentSales.length === 0 ? (
          <div className="py-5 text-center text-xs text-slate-500 dark:text-slate-400">
            {t.quickSales.noRecentSales}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-navy-800">
            {recentSales.slice(0, 5).map((sale) => (
              <div
                key={sale.id}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-900 dark:text-white truncate">
                      {sale.productName} {sale.colour ? `(${sale.colour})` : ''}
                    </span>
                    <span dir="ltr" className="px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/25 text-[10px] font-mono font-bold text-amber-600 dark:text-amber-300">
                      {sale.quantityChanged} {sale.unit}
                    </span>
                    {sale.invoiceNumber && (
                      <span dir="ltr" className="text-[10px] font-mono text-slate-400">
                        #{sale.invoiceNumber}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2">
                    <span>{sale.customerName || t.common.walkInCustomer}</span>
                    <span>·</span>
                    <span>{translatePaymentMethod(t, sale.paymentMethod)}</span>
                    <span>·</span>
                    <span dir="ltr">
                      {sale.quantityBefore} → {sale.quantityAfter} {sale.unit}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <div className="text-end">
                    <div dir="ltr" className="text-sm font-mono font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                      ₦{(sale.totalAmount || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </div>
                    <div dir="ltr" className="text-[10px] text-slate-400 font-mono">
                      {formatNigerianDateLabel(sale.createdAt, { month: 'short', day: 'numeric' })},{' '}
                      {formatNigerianTime(sale.createdAt)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleOpenRecentReceipt(sale)}
                    className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-navy-700 hover:border-amber-500 text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Receipt className="w-3.5 h-3.5 text-amber-500" />
                    <span>{t.dashboard.viewReceipt}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Receipt Preview & Print Modal */}
      <ReceiptModal
        receipt={receiptToPreview}
        onClose={() => setReceiptToPreview(null)}
      />
    </div>
  );
};
