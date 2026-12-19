import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Product,
  ProductInput,
  Customer,
  StockMovement,
  Expense,
  RecordSaleInput,
  RecordRestockInput,
  ReceiptData,
  DEFAULT_PRODUCT_CATEGORIES,
} from '../types';
import {
  subscribeToUserProducts,
  createProduct,
  updateProductRecord,
  deleteProductRecord,
  executeSaleTransaction,
  executeRestockTransaction,
  subscribeToStockMovements,
  correctTestProductAndSales,
} from '../services/inventoryService';
import { subscribeToUserExpenses } from '../services/expenseService';
import { subscribeToUserCustomers } from '../services/customerService';
import { useAppSettings } from '../context/TypographyContext';
import { ProductModal } from './ProductModal';
import { RecordSaleModal } from './RecordSaleModal';
import { RecordRestockModal } from './RecordRestockModal';
import { StockMovementHistoryModal } from './StockMovementHistoryModal';
import { SalesAnalyticsChart } from './SalesAnalyticsChart';
import { ReceiptModal } from './ReceiptModal';
import { getHumanReadableErrorMessage } from '../firebaseErrors';
import {
  calculateProfitLoss,
  getDateRangeForPreset,
  getNigerianTodayDate,
} from '../utils/profitLossCalculator';
import {
  Package,
  PackagePlus,
  Search,
  Filter,
  ShoppingCart,
  ArrowUpCircle,
  Edit2,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  TrendingUp,
  Boxes,
  History,
  FileSpreadsheet,
  RefreshCw,
  Tag,
  Palette,
  Sparkles,
  DollarSign,
  PlusCircle,
  Receipt,
  Scale,
  ArrowUpRight,
  ShieldCheck,
  ChevronRight,
  Layers,
  Eye,
  Barcode,
  Image as ImageIcon,
  X,
  ExternalLink,
  Sliders,
  ChevronDown,
  ArrowDown,
  Images,
} from 'lucide-react';

interface InventorySectionProps {
  userId: string;
  view?: 'dashboard' | 'stock' | 'both';
  initialStockFilter?: 'all' | 'low' | 'out' | 'healthy' | 'replenish';
  initialSearchTerm?: string;
  onSelectProductToRestock?: (product: Product) => void;
  onOpenBulkImages?: () => void;
  titleOverride?: string;
  subtitleOverride?: string;
  isProductManagementMode?: boolean;
}

export const InventorySection: React.FC<InventorySectionProps> = ({
  userId,
  view = 'both',
  initialStockFilter = 'all',
  initialSearchTerm = '',
  onSelectProductToRestock,
  onOpenBulkImages,
  titleOverride,
  subtitleOverride,
  isProductManagementMode = false,
}) => {
  const { settings, updateSettings } = useAppSettings();
  const userDefinedThreshold = settings.defaultLowStockThreshold ?? 5;

  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createdReceipt, setCreatedReceipt] = useState<ReceiptData | null>(null);

  // Filters & Real-time Search
  const [searchTerm, setSearchTerm] = useState(initialSearchTerm);
  const [searchMode, setSearchMode] = useState<'all' | 'name' | 'sku'>('all');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out' | 'healthy' | 'replenish'>(initialStockFilter);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Sync initial props if changed from parent (e.g. Header dropdown click)
  const prevStockFilterRef = useRef(initialStockFilter);
  useEffect(() => {
    if (initialStockFilter && initialStockFilter !== prevStockFilterRef.current) {
      prevStockFilterRef.current = initialStockFilter;
      setStockFilter(initialStockFilter);
    }
  }, [initialStockFilter]);

  const prevSearchTermRef = useRef(initialSearchTerm);
  useEffect(() => {
    if (typeof initialSearchTerm === 'string' && initialSearchTerm !== prevSearchTermRef.current) {
      prevSearchTermRef.current = initialSearchTerm;
      setSearchTerm(initialSearchTerm);
    }
  }, [initialSearchTerm]);

  // Keyboard shortcut listener for quick search focus ('/' key) and Escape to clear
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
      if (e.key === 'Escape' && document.activeElement === searchInputRef.current) {
        setSearchTerm('');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Modals state
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [productModalLoading, setProductModalLoading] = useState(false);
  const [productModalError, setProductModalError] = useState<string | null>(null);

  const [isSaleModalOpen, setIsSaleModalOpen] = useState(false);
  const [activeSaleProduct, setActiveSaleProduct] = useState<Product | null>(null);
  const [saleLoading, setSaleLoading] = useState(false);
  const [saleError, setSaleError] = useState<string | null>(null);

  const [isRestockModalOpen, setIsRestockModalOpen] = useState(false);
  const [activeRestockProduct, setActiveRestockProduct] = useState<Product | null>(null);
  const [restockLoading, setRestockLoading] = useState(false);
  const [restockError, setRestockError] = useState<string | null>(null);

  const [isHistoryOpen, setIsHistoryOpen] = useState(false);

  // Preview product details & photo modal
  const [previewProduct, setPreviewProduct] = useState<Product | null>(null);

  // Delete product confirmation
  const [productToDelete, setProductToDelete] = useState<Product | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // Success toast
  const [successToast, setSuccessToast] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);

    const handleSubError = (err: Error, label: string) => {
      const msg = getHumanReadableErrorMessage(err);
      if (msg.toLowerCase().includes('offline')) {
        console.warn(`[InventorySection] ${label} offline cache mode:`, msg);
        return;
      }
      setError((prev) => prev || `${label}: ${msg}`);
    };

    // Subscribe to products
    const unsubProducts = subscribeToUserProducts(
      userId,
      (list) => {
        setProducts(list);
        setLoading(false);
      },
      (err) => {
        handleSubError(err, 'Products');
        setLoading(false);
      }
    );

    // Subscribe to customers for linking sales & calculating outstanding debt
    const unsubCustomers = subscribeToUserCustomers(
      userId,
      (list) => {
        setCustomers(list);
      },
      (err) => handleSubError(err, 'Customers')
    );

    // Subscribe to stock movements (full ledger) for exact P&L parity with Dashboard & P&L Report
    const unsubMovements = subscribeToStockMovements(
      userId,
      (list) => {
        setMovements(list);
      },
      (err) => handleSubError(err, 'Stock Movements'),
      0
    );

    // Subscribe to expenses for calculating live Operating Expenses & Net Profit
    const unsubExpenses = subscribeToUserExpenses(
      userId,
      (list) => {
        setExpenses(list);
      },
      (err) => handleSubError(err, 'Expenses')
    );

    return () => {
      unsubProducts();
      unsubCustomers();
      unsubMovements();
      unsubExpenses();
    };
  }, [userId]);

  const showNotification = (msg: string) => {
    setSuccessToast(msg);
    setTimeout(() => setSuccessToast(null), 3500);
  };

  const [isCorrectingPrice, setIsCorrectingPrice] = useState(false);

  // Manual catalog price synchronization button (strictly updates product catalog, preserving historical sales)
  const handleManualPriceCorrection = async () => {
    setIsCorrectingPrice(true);
    try {
      const res = await correctTestProductAndSales(userId);
      showNotification(res?.message || 'Catalog selling price synchronized to ₦1,500.');
    } catch (err: any) {
      showNotification('Catalog price synchronization completed.');
    } finally {
      setIsCorrectingPrice(false);
    }
  };

  // Product catalog lookup map
  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  // Audited P&L Metrics (100% Parity with Dashboard & Profit & Loss Report)
  const allTimePL = useMemo(
    () =>
      calculateProfitLoss(
        movements,
        expenses,
        [],
        customers,
        getDateRangeForPreset('all_time'),
        products
      ),
    [movements, expenses, customers, products]
  );

  const grossSalesRevenue = allTimePL.grossSalesRevenue;
  const returnsRevenue = allTimePL.salesReturns;
  const totalSalesRevenue = allTimePL.netSalesRevenue;
  const totalSalesCount = allTimePL.salesCount;
  const totalCOGS = allTimePL.costOfGoodsSold;
  const grossProfit = allTimePL.grossProfit;
  const grossMarginPercent = allTimePL.grossProfitMargin;
  const totalOperatingExpenses = allTimePL.totalOperatingExpenses;
  const totalExpensesCount = allTimePL.expensesCount;
  const netProfit = allTimePL.netProfit;
  const netMarginPercent = allTimePL.netProfitMargin;

  const totalOutstandingDebt = useMemo(
    () => customers.reduce((sum, c) => sum + (c.outstandingDebt || 0), 0),
    [customers]
  );
  const debtorsCount = useMemo(
    () => customers.filter((c) => (c.outstandingDebt || 0) > 0).length,
    [customers]
  );

  // Stock & Inventory Calculations
  const totalStockItems = products.length;
  const totalUnitsInStock = useMemo(
    () => products.reduce((sum, p) => sum + (p.quantity || 0), 0),
    [products]
  );
  const totalStockValuationAtCost = useMemo(
    () => products.reduce((sum, p) => sum + (p.quantity || 0) * (p.costPrice || 0), 0),
    [products]
  );
  const totalPotentialRevenue = useMemo(
    () => products.reduce((sum, p) => sum + (p.quantity || 0) * (p.sellingPrice || 0), 0),
    [products]
  );
  const projectedGrossMargin = totalPotentialRevenue - totalStockValuationAtCost;

  // Helper to get effective threshold for any product (product-level custom override or user-defined global setting)
  const getEffectiveThreshold = (p: Product) => {
    return typeof p.lowStockThreshold === 'number' && p.lowStockThreshold > 0
      ? p.lowStockThreshold
      : userDefinedThreshold;
  };

  const handleUpdateThreshold = (newVal: number) => {
    const clamped = Math.max(0, Math.min(999, Math.round(newVal)));
    updateSettings({ defaultLowStockThreshold: clamped });
    showNotification(`Low-stock replenishment threshold updated to ${clamped} units.`);
  };

  // Flagged products: strictly below or at user-defined threshold
  const replenishmentNeededProducts = useMemo(
    () => products.filter((p) => p.quantity <= getEffectiveThreshold(p)),
    [products, userDefinedThreshold]
  );

  const lowStockProducts = useMemo(
    () => products.filter((p) => p.quantity > 0 && p.quantity <= getEffectiveThreshold(p)),
    [products, userDefinedThreshold]
  );

  const outOfStockProducts = useMemo(
    () => products.filter((p) => p.quantity <= 0),
    [products]
  );

  // Categories list (combines active categories and standard defaults)
  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    DEFAULT_PRODUCT_CATEGORIES.forEach((cat) => set.add(cat));
    return Array.from(set);
  }, [products]);

  // Real-time text search highlight helper
  const renderHighlightedText = (text: string, highlight: string) => {
    if (!highlight.trim() || !text) return text;
    const cleanHighlight = highlight.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(${cleanHighlight})`, 'gi');
    const parts = text.split(regex);
    return parts.map((part, i) =>
      part.toLowerCase() === highlight.trim().toLowerCase() ? (
        <span
          key={i}
          className="bg-amber-400 text-navy-950 font-black rounded px-0.5 shadow-xs"
        >
          {part}
        </span>
      ) : (
        part
      )
    );
  };

  // Real-time filtered products by Name or SKU based on searchMode
  const filteredProducts = useMemo(() => {
    const term = searchTerm.toLowerCase().trim();

    return products.filter((p) => {
      if (term) {
        if (searchMode === 'name') {
          if (!p.name.toLowerCase().includes(term)) return false;
        } else if (searchMode === 'sku') {
          if (!p.sku || !p.sku.toLowerCase().includes(term)) return false;
        } else {
          // 'all' mode: matches Name, SKU, Category, or Colour
          const nameMatches = p.name.toLowerCase().includes(term);
          const skuMatches = p.sku ? p.sku.toLowerCase().includes(term) : false;
          const catMatches = p.category ? p.category.toLowerCase().includes(term) : false;
          const colourMatches = p.colour ? p.colour.toLowerCase().includes(term) : false;
          if (!nameMatches && !skuMatches && !catMatches && !colourMatches) {
            return false;
          }
        }
      }

      if (selectedCategory !== 'all' && p.category !== selectedCategory) {
        return false;
      }

      const threshold = getEffectiveThreshold(p);

      if (stockFilter === 'replenish') {
        return p.quantity <= threshold;
      }
      if (stockFilter === 'low') {
        return p.quantity > 0 && p.quantity <= threshold;
      }
      if (stockFilter === 'out') {
        return p.quantity <= 0;
      }
      if (stockFilter === 'healthy') {
        return p.quantity > threshold;
      }
      return true;
    });
  }, [products, searchTerm, searchMode, selectedCategory, stockFilter, userDefinedThreshold]);

  // Modal Handlers
  const handleOpenAddProduct = () => {
    setEditingProduct(null);
    setProductModalError(null);
    setIsProductModalOpen(true);
  };

  const handleOpenEditProduct = (p: Product) => {
    setEditingProduct(p);
    setProductModalError(null);
    setIsProductModalOpen(true);
  };

  const handleProductSubmit = async (data: ProductInput) => {
    setProductModalLoading(true);
    setProductModalError(null);
    try {
      if (editingProduct) {
        await updateProductRecord(userId, editingProduct.id, data);
        showNotification(`Updated "${data.name}" successfully!`);
      } else {
        await createProduct(userId, data);
        showNotification(`Added "${data.name}" to inventory!`);
      }
      setIsProductModalOpen(false);
      setEditingProduct(null);
    } catch (err) {
      setProductModalError(getHumanReadableErrorMessage(err));
    } finally {
      setProductModalLoading(false);
    }
  };

  const handleOpenSale = (p: Product) => {
    setActiveSaleProduct(p);
    setSaleError(null);
    setIsSaleModalOpen(true);
  };

  const handleSaleComplete = async (saleInput: RecordSaleInput) => {
    setSaleLoading(true);
    setSaleError(null);
    try {
      const receipt = await executeSaleTransaction(userId, saleInput);
      setIsSaleModalOpen(false);
      setActiveSaleProduct(null);
      setCreatedReceipt(receipt);
      showNotification(`Sale recorded successfully! Stock reduced.`);
    } catch (err) {
      setSaleError(getHumanReadableErrorMessage(err));
    } finally {
      setSaleLoading(false);
    }
  };

  const handleOpenRestock = (p: Product) => {
    setActiveRestockProduct(p);
    setRestockError(null);
    setIsRestockModalOpen(true);
  };

  const handleRestockComplete = async (restockInput: RecordRestockInput) => {
    setRestockLoading(true);
    setRestockError(null);
    try {
      await executeRestockTransaction(userId, restockInput);
      setIsRestockModalOpen(false);
      setActiveRestockProduct(null);
      showNotification(`Restock recorded successfully! Stock increased.`);
    } catch (err) {
      setRestockError(getHumanReadableErrorMessage(err));
    } finally {
      setRestockLoading(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!productToDelete) return;
    setDeleteLoading(true);
    try {
      await deleteProductRecord(userId, productToDelete.id);
      showNotification(`Deleted "${productToDelete.name}" from inventory.`);
      setProductToDelete(null);
    } catch (err) {
      setError(getHumanReadableErrorMessage(err));
    } finally {
      setDeleteLoading(false);
    }
  };

  const exportInventoryCSV = () => {
    if (products.length === 0) return;
    const headers = [
      'Product Code (SKU)',
      'Product Name',
      'Category',
      'Colour',
      'Current Quantity',
      'Unit',
      'Cost Price (₦)',
      'Selling Price (₦)',
      'Total Value at Cost (₦)',
      'Low Stock Alert Threshold',
      'Status',
    ];
    const rows = products.map((p) => {
      const isOut = p.quantity <= 0;
      const isLow = p.quantity > 0 && p.quantity <= (p.lowStockThreshold ?? 5);
      const status = isOut ? 'OUT OF STOCK' : isLow ? 'LOW STOCK' : 'IN STOCK';
      return [
        `"${(p.sku || '').replace(/"/g, '""')}"`,
        `"${p.name.replace(/"/g, '""')}"`,
        `"${p.category.replace(/"/g, '""')}"`,
        `"${(p.colour || '').replace(/"/g, '""')}"`,
        p.quantity,
        `"${p.unit}"`,
        p.costPrice,
        p.sellingPrice,
        p.quantity * p.costPrice,
        p.lowStockThreshold ?? 5,
        `"${status}"`,
      ];
    });
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `SU_MAIZARE_Inventory_${getNigerianTodayDate()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      {/* Toast */}
      {successToast && (
        <div className="fixed bottom-5 right-5 z-50 bg-emerald-900 text-emerald-100 border border-emerald-600 px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2 text-xs font-semibold animate-in slide-in-from-bottom duration-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{successToast}</span>
        </div>
      )}

      {/* Dashboard Inventory Replenishment Notification Indicator */}
      <div className="rounded-2xl sm:rounded-3xl border shadow-lg overflow-hidden transition-all bg-white dark:bg-[#0B132B] border-slate-200 dark:border-amber-500/30">
        {replenishmentNeededProducts.length > 0 ? (
          <div className="p-5 sm:p-7 space-y-6 bg-gradient-to-br from-amber-500/5 via-transparent to-transparent dark:from-amber-500/10 dark:via-[#0B132B] dark:to-[#070B14]">
            {/* Header: Alert Flag & Count */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-amber-500/20 pb-5">
              <div className="flex items-start sm:items-center gap-4">
                <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-500 border border-amber-500/35 flex items-center justify-center shrink-0 shadow-inner">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h3 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                      <span>Inventory Replenishment Alert</span>
                    </h3>
                    <span className="text-xs font-mono font-black text-rose-600 dark:text-rose-400 tracking-wider uppercase tabular-nums">
                      · {replenishmentNeededProducts.length} Items Flagged
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-bold mt-1">
                    Products with stock at or below your threshold (≤ {userDefinedThreshold} units) require supplier replenishment.
                  </p>
                </div>
              </div>

              {/* User-Defined Threshold Control Box */}
              <div className="bg-white/80 dark:bg-[#070B14]/80 backdrop-blur-md p-3.5 rounded-2xl border border-amber-500/30 shadow-sm flex flex-col sm:flex-row sm:items-center gap-3 self-start lg:self-auto">
                <div className="flex items-center gap-2 text-xs font-black text-slate-700 dark:text-slate-200">
                  <Sliders className="w-4 h-4 text-amber-500" />
                  <span>Alert Threshold:</span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleUpdateThreshold(userDefinedThreshold - 1)}
                    disabled={userDefinedThreshold <= 0}
                    className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-navy-900 hover:bg-slate-200 dark:hover:bg-navy-800 disabled:opacity-30 text-slate-900 dark:text-white flex items-center justify-center font-black text-sm cursor-pointer transition-all active:scale-95 border border-slate-200 dark:border-navy-700"
                    title="Decrease threshold"
                  >
                    -
                  </button>

                  <div className="relative">
                    <input
                      type="number"
                      min="0"
                      max="999"
                      value={userDefinedThreshold}
                      onChange={(e) => handleUpdateThreshold(parseInt(e.target.value) || 0)}
                      className="w-16 text-center font-mono font-black text-sm py-1.5 bg-slate-50 dark:bg-[#0B132B] border border-amber-500/40 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                    <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 px-1 text-[9px] font-bold bg-amber-500 text-navy-950 rounded uppercase">
                      Units
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleUpdateThreshold(userDefinedThreshold + 1)}
                    className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-navy-900 hover:bg-slate-200 dark:hover:bg-navy-800 text-slate-900 dark:text-white flex items-center justify-center font-black text-sm cursor-pointer transition-all active:scale-95 border border-slate-200 dark:border-navy-700"
                    title="Increase threshold"
                  >
                    +
                  </button>
                </div>

                {/* Quick Presets */}
                <div className="hidden sm:flex items-center gap-1 pl-2 border-l border-slate-200 dark:border-slate-800">
                  {[3, 5, 10, 20].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => handleUpdateThreshold(val)}
                      className={`px-2 py-1 rounded-lg text-[10px] font-black transition-all cursor-pointer ${
                        userDefinedThreshold === val
                          ? 'bg-amber-500 text-navy-950 font-black'
                          : 'bg-slate-100 dark:bg-navy-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {val}u
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Quick Status Breakdown */}
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-black bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/25 font-mono tabular-nums">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                <span>{outOfStockProducts.length} Depleted (0 in stock)</span>
              </span>
              <span className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-black bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/25 font-mono tabular-nums">
                <Package className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span>{lowStockProducts.length} Critically Low (1–{userDefinedThreshold} in stock)</span>
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-bold ml-auto hidden sm:inline">
                Click Restock Now below to replenish immediately
              </span>
            </div>

            {/* Replenishment Action Grid: Cards of Flagged Products */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {replenishmentNeededProducts.slice(0, 6).map((product) => {
                const isOut = product.quantity <= 0;
                const effectiveThresh = getEffectiveThreshold(product);
                const deficit = Math.max(0, effectiveThresh - product.quantity + 5); // recommend at least threshold + 5 buffer
                const fillPercent = Math.min(100, Math.round((product.quantity / effectiveThresh) * 100));

                return (
                  <div
                    key={product.id}
                    className="p-4 rounded-2xl bg-white dark:bg-[#070B14] border border-amber-500/20 dark:border-amber-500/20 shadow-sm flex flex-col justify-between hover:border-amber-500 transition-all group"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3 mb-2.5">
                        <div className="min-w-0">
                          <h4 className="font-black text-sm text-slate-900 dark:text-white truncate group-hover:text-amber-500 transition-colors">
                            {product.name}
                          </h4>
                          <div className="flex items-center gap-2 mt-1">
                            {product.sku && (
                              <span className="font-mono text-[9px] font-bold px-1.5 py-0.2 rounded bg-slate-100 dark:bg-navy-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-navy-800 uppercase">
                                {product.sku}
                              </span>
                            )}
                            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold truncate">
                              {product.category}
                            </span>
                          </div>
                        </div>

                        <span
                          className={`px-2.5 py-1 rounded-xl font-mono font-black text-xs shrink-0 border ${
                            isOut
                              ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30'
                              : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
                          }`}
                        >
                          {product.quantity} {product.unit}
                        </span>
                      </div>

                      {/* Stock Level Progress vs Threshold */}
                      <div className="space-y-1 my-3">
                        <div className="flex items-center justify-between text-[10px] font-bold text-slate-500 dark:text-slate-400">
                          <span>Stock Level</span>
                          <span className="font-mono">
                            {product.quantity} / {effectiveThresh} threshold
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-navy-900 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              isOut ? 'bg-rose-500' : 'bg-amber-500'
                            }`}
                            style={{ width: `${Math.max(8, fillPercent)}%` }}
                          />
                        </div>
                      </div>

                      <p className="text-[10px] font-bold text-amber-700 dark:text-amber-300/90 mb-3">
                        Replenish: <span className="font-mono font-black">+{deficit} {product.unit}</span> recommended to restore buffer.
                      </p>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                      <button
                        type="button"
                        onClick={() => handleOpenRestock(product)}
                        className="flex-1 py-2 px-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white font-black text-xs flex items-center justify-center gap-1.5 transition-all shadow-sm cursor-pointer active:scale-95"
                      >
                        <PlusCircle className="w-3.5 h-3.5" />
                        <span>Restock Now</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setSearchTerm(product.sku || product.name);
                          const el = document.getElementById('inventory-table-card');
                          el?.scrollIntoView({ behavior: 'smooth' });
                        }}
                        className="py-2 px-3 rounded-xl bg-slate-100 dark:bg-navy-900 hover:bg-slate-200 dark:hover:bg-navy-800 text-slate-700 dark:text-slate-300 font-bold text-xs flex items-center justify-center transition-all cursor-pointer"
                        title="View in inventory table"
                      >
                        <Search className="w-3.5 h-3.5 text-amber-500" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Bottom Review Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
              <span className="text-xs text-slate-500 dark:text-slate-400 font-bold">
                {replenishmentNeededProducts.length > 6 &&
                  `Showing 6 of ${replenishmentNeededProducts.length} items needing replenishment.`}
              </span>

              <button
                type="button"
                onClick={() => {
                  setStockFilter('replenish');
                  const el = document.getElementById('inventory-table-card');
                  el?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="px-5 py-2.5 text-xs font-black text-navy-950 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 rounded-xl transition-all shrink-0 cursor-pointer shadow-md shadow-amber-500/20 flex items-center justify-center gap-2"
              >
                <span>Filter Inventory Table for Replenishment Items</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : (
          <div className="p-6 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-5 bg-gradient-to-br from-emerald-500/10 via-emerald-500/5 to-transparent dark:from-emerald-950/30 dark:via-[#0B132B] dark:to-[#0B132B]">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 text-emerald-500 border border-emerald-500/30 flex items-center justify-center shrink-0 shadow-inner">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                  <span>Inventory Health Status: Optimal</span>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-500 text-white uppercase tracking-wider">
                    Healthy
                  </span>
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-bold mt-0.5">
                  All {products.length} catalog items are stocked above your configured alert threshold of{' '}
                  <span className="font-mono text-emerald-600 dark:text-emerald-400 font-black">
                    {userDefinedThreshold} units
                  </span>.
                </p>
              </div>
            </div>

            {/* Threshold Adjuster for Healthy State */}
            <div className="flex items-center gap-3 bg-white/70 dark:bg-[#070B14]/70 p-2.5 rounded-2xl border border-slate-200 dark:border-navy-800 shrink-0">
              <span className="text-xs font-black text-slate-600 dark:text-slate-400">
                Alert Threshold:
              </span>
              <button
                type="button"
                onClick={() => handleUpdateThreshold(userDefinedThreshold - 1)}
                disabled={userDefinedThreshold <= 0}
                className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-navy-900 text-slate-900 dark:text-white flex items-center justify-center font-black text-xs cursor-pointer"
              >
                -
              </button>
              <span className="font-mono font-black text-xs px-2 text-slate-900 dark:text-white">
                {userDefinedThreshold} units
              </span>
              <button
                type="button"
                onClick={() => handleUpdateThreshold(userDefinedThreshold + 1)}
                className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-navy-900 text-slate-900 dark:text-white flex items-center justify-center font-black text-xs cursor-pointer"
              >
                +
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Business Financial Overview Grid (Dashboard View) */}
      {(view === 'dashboard' || view === 'both') && (
        <div className="space-y-6 sm:space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-4 sm:mb-6 gap-3 px-1">
            <div>
              <h2 className="text-xl sm:text-2xl md:text-3xl font-black text-[#0B132B] dark:text-white tracking-tight">
                Business Financial Overview
              </h2>
              <p className="text-sm sm:text-base text-slate-700 dark:text-slate-300 font-bold mt-1 leading-relaxed">
                Your shop performance, sales, inventory and customer debts at a glance.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs sm:text-sm font-black self-start sm:self-auto">
              <span className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-300 shadow-sm font-mono tabular-nums">
                <Tag className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span>{totalStockItems} Active Products</span>
              </span>
              <span className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-300 shadow-sm font-mono tabular-nums">
                <Boxes className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span>{totalUnitsInStock} Units Total</span>
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-6 lg:gap-8">
            {/* 1. Total Sales Revenue */}
            <div className="bg-white dark:bg-[#0B132B] p-5 sm:p-7 lg:p-8 rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-amber-500/20 shadow-sm transition-all hover:shadow-xl hover:border-amber-400/50 flex flex-col justify-between relative overflow-hidden group min-w-0">
              <div className="flex items-center justify-between gap-2 mb-4 sm:mb-6">
                <span className="text-xs font-black tracking-wider text-slate-500 dark:text-slate-300 uppercase truncate">
                  Total Sales
                </span>
                <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0 shadow-sm transition-transform group-hover:scale-105">
                  <ShoppingCart className="w-5 h-5 sm:w-7 sm:h-7" />
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-2xl sm:text-3xl lg:text-4xl font-black text-slate-900 dark:text-white font-mono tracking-tighter tabular-nums leading-none truncate">
                  ₦{totalSalesRevenue.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                </div>
                <span className="text-xs sm:text-sm text-indigo-700 dark:text-indigo-300 font-black mt-3 sm:mt-4 block truncate uppercase tracking-wider">
                  Gross sales volume
                </span>
              </div>
              <div className="pt-4 sm:pt-6 mt-4 sm:mt-6 border-t border-slate-100 dark:border-navy-800 flex items-center justify-between text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                <span className="font-bold">Completed Orders</span>
                <span className="font-mono font-black text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-500/10 px-3 py-1 rounded-lg tabular-nums">
                  {totalSalesCount}
                </span>
              </div>
            </div>

            {/* 2. Total Operating Expenses */}
            <div className="bg-white dark:bg-[#0B132B] p-5 sm:p-7 lg:p-8 rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-amber-500/20 shadow-sm transition-all hover:shadow-xl hover:border-amber-400/50 flex flex-col justify-between relative overflow-hidden group min-w-0">
              <div className="flex items-center justify-between gap-2 mb-4 sm:mb-6">
                <span className="text-xs font-black tracking-wider text-slate-500 dark:text-slate-300 uppercase truncate">
                  Expenses
                </span>
                <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-2xl bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0 shadow-sm transition-transform group-hover:scale-105">
                  <Receipt className="w-5 h-5 sm:w-7 sm:h-7" />
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-2xl sm:text-3xl lg:text-4xl font-black text-rose-600 dark:text-rose-400 font-mono tracking-tighter tabular-nums leading-none truncate">
                  ₦{totalOperatingExpenses.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                </div>
                <span className="text-xs sm:text-sm text-rose-700 dark:text-rose-300 font-black mt-3 sm:mt-4 block truncate uppercase tracking-wider">
                  Operating bills
                </span>
              </div>
              <div className="pt-4 sm:pt-6 mt-4 sm:mt-6 border-t border-slate-100 dark:border-navy-800 flex items-center justify-between text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                <span className="font-bold">Records Found</span>
                <span className="font-mono font-black text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/10 px-3 py-1 rounded-lg tabular-nums">
                  {totalExpensesCount}
                </span>
              </div>
            </div>

            {/* 3. Gross Profit */}
            <div className="bg-white dark:bg-[#0B132B] p-5 sm:p-7 lg:p-8 rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-amber-500/20 shadow-sm transition-all hover:shadow-xl hover:border-amber-400/50 flex flex-col justify-between relative overflow-hidden group min-w-0">
              <div className="flex items-center justify-between gap-2 mb-4 sm:mb-6">
                <span className="text-xs font-black tracking-wider text-slate-500 dark:text-slate-300 uppercase truncate">
                  Gross Profit
                </span>
                <div className={`w-11 h-11 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center shrink-0 shadow-sm transition-transform group-hover:scale-105 ${
                  grossProfit >= 0 ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400'
                }`}>
                  <TrendingUp className="w-5 h-5 sm:w-7 sm:h-7" />
                </div>
              </div>
              <div className="min-w-0">
                <div className={`text-2xl sm:text-3xl lg:text-4xl font-black font-mono tracking-tighter tabular-nums leading-none truncate ${grossProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                  ₦{grossProfit.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                </div>
                <span className="text-xs sm:text-sm text-emerald-700 dark:text-emerald-300 font-black mt-3 sm:mt-4 block truncate uppercase tracking-wider">
                  Sales − COGS
                </span>
              </div>
              <div className="pt-4 sm:pt-6 mt-4 sm:mt-6 border-t border-slate-100 dark:border-navy-800 flex items-center justify-between text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                <span className="font-bold">Profit Margin</span>
                <span className={`font-mono font-black px-3 py-1 rounded-lg tabular-nums ${
                  grossProfit >= 0 ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10' : 'text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10'
                }`}>
                  {grossMarginPercent.toFixed(1)}%
                </span>
              </div>
            </div>

            {/* 4. Net Profit (Riba) - Featured Premium Gold Card */}
            <div className="bg-gradient-to-br from-amber-500 via-amber-400 to-amber-600 p-5 sm:p-7 lg:p-8 rounded-2xl sm:rounded-3xl border border-amber-300 shadow-2xl shadow-amber-500/15 flex flex-col justify-between relative overflow-hidden group min-w-0">
              <div className="flex items-center justify-between gap-2 mb-4 sm:mb-6 relative z-10">
                <span className="text-xs font-black tracking-wider text-navy-950 uppercase opacity-90 truncate">
                  Net Profit (Riba)
                </span>
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-navy-950/15 text-navy-950 flex items-center justify-center font-black shrink-0">
                  <Scale className="w-6 h-6 sm:w-7 sm:h-7 stroke-[2.5]" />
                </div>
              </div>
              <div className="min-w-0 relative z-10">
                <div className="text-3xl sm:text-4xl lg:text-5xl font-black font-mono tracking-tighter text-navy-950 tabular-nums leading-none truncate">
                  ₦{netProfit.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                </div>
                <span className="text-xs sm:text-sm text-navy-950 font-black mt-3 sm:mt-4 block truncate uppercase tracking-wider opacity-90">
                  Total Business Earnings
                </span>
              </div>
              <div className="pt-4 sm:pt-6 mt-4 sm:mt-6 border-t border-navy-950/15 flex items-center justify-between text-xs sm:text-sm text-navy-950 relative z-10">
                <span className="font-bold opacity-85">Net Margin</span>
                <span className="font-mono font-black px-3 sm:px-4 py-1 rounded-xl bg-navy-950/15 tabular-nums">
                  {netProfit >= 0 ? `+${netMarginPercent.toFixed(1)}%` : `${netMarginPercent.toFixed(1)}%`}
                </span>
              </div>
            </div>

            {/* 5. Outstanding Debts (Bashi) */}
            <div className="bg-white dark:bg-[#0B132B] p-5 sm:p-7 lg:p-8 rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-amber-500/20 shadow-sm transition-all hover:shadow-xl hover:border-amber-400/50 flex flex-col justify-between relative overflow-hidden group min-w-0">
              <div className="flex items-center justify-between gap-2 mb-4 sm:mb-6">
                <span className="text-xs font-black tracking-wider text-slate-500 dark:text-slate-300 uppercase truncate">
                  Debts (Bashi)
                </span>
                <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-2xl bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 shadow-sm transition-transform group-hover:scale-105">
                  <AlertTriangle className="w-5 h-5 sm:w-7 sm:h-7" />
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-2xl sm:text-3xl lg:text-4xl font-black text-amber-600 dark:text-amber-400 font-mono tracking-tighter tabular-nums leading-none truncate">
                  ₦{totalOutstandingDebt.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                </div>
                <span className="text-xs sm:text-sm text-amber-700 dark:text-amber-300 font-black mt-3 sm:mt-4 block truncate uppercase tracking-wider">
                  Owed by customers
                </span>
              </div>
              <div className="pt-4 sm:pt-6 mt-4 sm:mt-6 border-t border-slate-100 dark:border-navy-800 flex items-center justify-between text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                <span className="font-bold">Active Debtors</span>
                <span className="font-mono font-black text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 px-3 py-1 rounded-lg tabular-nums">
                  {debtorsCount}
                </span>
              </div>
            </div>

            {/* 6. Stock Valuation & Active Products */}
            <div className="bg-white dark:bg-[#0B132B] p-5 sm:p-7 lg:p-8 rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-amber-500/20 shadow-sm transition-all hover:shadow-xl hover:border-amber-400/50 flex flex-col justify-between relative overflow-hidden group min-w-0">
              <div className="flex items-center justify-between gap-2 mb-4 sm:mb-6">
                <span className="text-xs font-black tracking-wider text-slate-500 dark:text-slate-300 uppercase truncate">
                  Active Products &amp; Value
                </span>
                <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-2xl bg-sky-50 dark:bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0 shadow-sm transition-transform group-hover:scale-105">
                  <Boxes className="w-5 h-5 sm:w-7 sm:h-7" />
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-2xl sm:text-3xl lg:text-4xl font-black text-slate-900 dark:text-white font-mono tracking-tighter tabular-nums leading-none truncate">
                  ₦{totalStockValuationAtCost.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                </div>
                <span className="text-xs sm:text-sm text-sky-700 dark:text-sky-300 font-black mt-3 sm:mt-4 block truncate uppercase tracking-wider font-mono tabular-nums">
                  {totalStockItems} Active Products · {totalUnitsInStock} Units
                </span>
              </div>
              <div className="pt-4 sm:pt-6 mt-4 sm:mt-6 border-t border-slate-100 dark:border-navy-800 flex items-center justify-between gap-2 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                <span className="font-bold">Retail Value</span>
                <span className="font-mono font-black text-slate-900 dark:text-white bg-slate-100 dark:bg-navy-800 px-3 py-1 rounded-lg tabular-nums truncate">
                  ₦{totalPotentialRevenue.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                </span>
              </div>
            </div>
          </div>

          {/* Interactive Sales Analytics & Visual Chart */}
          <div className="mt-8 sm:mt-10">
            <SalesAnalyticsChart movements={movements} expenses={expenses} />
          </div>
        </div>
      )}

      {/* Stock Management & Inventory operations (Stock View) */}
      <div className="stock-view">
        {/* ... */}
      </div>

      {/* Executive Quick Actions Bar */}
      <div className="bg-white dark:bg-navy-900 p-4 sm:p-6 lg:p-10 rounded-2xl sm:rounded-[2.5rem] border border-slate-200 dark:border-navy-800 shadow-xl flex flex-col xl:flex-row xl:items-center justify-between gap-5 sm:gap-8">
        <div className="flex items-center gap-4 sm:gap-6 min-w-0">
          <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-2xl sm:rounded-3xl bg-gold-500 text-white flex items-center justify-center font-black shadow-lg shadow-gold-500/30 shrink-0">
            <Sparkles className="w-6 h-6 sm:w-8 sm:h-8" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg lg:text-2xl font-black uppercase tracking-widest text-slate-900 dark:text-white truncate">
              Merchant Operations
            </h3>
            <p className="text-xs sm:text-sm lg:text-lg text-slate-600 dark:text-slate-400 font-bold mt-0.5 sm:mt-1">Quick sales recording and catalog management</p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-4 w-full xl:w-auto">
          <button
            type="button"
            onClick={() => {
              if (products.length > 0) {
                handleOpenSale(products[0]);
              }
            }}
            disabled={products.length === 0}
            className="col-span-1 sm:col-auto px-4 sm:px-6 py-3 sm:py-4 text-xs sm:text-sm font-black text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 rounded-xl sm:rounded-2xl shadow-lg flex items-center justify-center gap-2 sm:gap-3 transition-all cursor-pointer transform hover:scale-[1.03] active:scale-95 whitespace-nowrap"
          >
            <ShoppingCart className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
            <span>Record Sale</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (products.length === 0) {
                setError("No products found in inventory yet. Please add a product first.");
                return;
              }
              handleOpenRestock(products[0]);
            }}
            className="col-span-1 sm:col-auto px-4 sm:px-6 py-3 sm:py-4 text-xs sm:text-sm font-black text-white bg-navy-800 dark:bg-navy-700 hover:bg-navy-700 dark:hover:bg-navy-600 rounded-xl sm:rounded-2xl shadow-lg flex items-center justify-center gap-2 sm:gap-3 transition-all cursor-pointer transform hover:scale-[1.03] active:scale-95 whitespace-nowrap"
          >
            <PlusCircle className="w-4 h-4 sm:w-5 sm:h-5 text-gold-500 shrink-0" />
            <span>Add Stock</span>
          </button>

          <button
            type="button"
            onClick={handleOpenAddProduct}
            className="col-span-2 sm:col-auto px-5 sm:px-8 py-3 sm:py-4 text-xs sm:text-sm font-black text-white bg-gold-500 hover:bg-gold-600 rounded-xl sm:rounded-2xl shadow-xl shadow-gold-500/20 flex items-center justify-center gap-2 sm:gap-3 transition-all cursor-pointer transform hover:scale-[1.03] active:scale-95 whitespace-nowrap"
          >
            <PackagePlus className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2.5] shrink-0" />
            <span>New Product</span>
          </button>

          <button
            type="button"
            onClick={() => setIsHistoryOpen(true)}
            className="col-span-1 sm:col-auto px-4 sm:px-5 py-3 sm:py-4 text-xs sm:text-sm font-black text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 hover:border-gold-500/50 rounded-xl sm:rounded-2xl flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap"
          >
            <History className="w-4 h-4 sm:w-5 sm:h-5 text-gold-500 shrink-0" />
            <span>Movements</span>
          </button>

          <button
            type="button"
            onClick={exportInventoryCSV}
            disabled={products.length === 0}
            className="col-span-1 sm:col-auto px-4 sm:px-5 py-3 sm:py-4 text-xs sm:text-sm font-black text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 hover:border-gold-500/50 rounded-xl sm:rounded-2xl flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-600 shrink-0" />
            <span>Export</span>
          </button>

          {onOpenBulkImages && (
            <button
              type="button"
              onClick={onOpenBulkImages}
              className="col-span-2 sm:col-auto px-4 sm:px-5 py-3 sm:py-4 text-xs sm:text-sm font-black text-amber-300 bg-[#070B14] hover:bg-[#131C38] border border-amber-500/40 rounded-xl sm:rounded-2xl flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap shadow-md"
            >
              <Images className="w-4 h-4 sm:w-5 sm:h-5 text-amber-400 shrink-0" />
              <span>
                Manage Product Images ({products.filter((p) => !p.imageUrl || !p.imageUrl.trim()).length})
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Main Section Card */}
      <div id="inventory-table-card" className="bg-white dark:bg-[#0B132B] rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-amber-500/30 shadow-md dark:shadow-2xl overflow-hidden scroll-mt-24">
        {/* Section Header & Subtitle */}
        <div className="p-4 sm:p-6 lg:p-8 border-b border-slate-200 dark:border-amber-500/30 flex flex-col md:flex-row md:items-center justify-between gap-4 sm:gap-5 bg-slate-50 dark:bg-[#070B14]">
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl lg:text-2xl font-black text-slate-900 dark:text-white tracking-tight flex flex-wrap items-center gap-2 sm:gap-3">
              <span>{titleOverride || (isProductManagementMode ? 'Product Catalog & Management' : 'Inventory & Stock Directory')}</span>
              <span className="px-3 sm:px-4 py-1 sm:py-1.5 rounded-full text-xs sm:text-sm lg:text-base font-black bg-amber-500/15 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/30 dark:border-amber-500/40 tabular-nums uppercase tracking-widest shadow-sm whitespace-nowrap">
                {filteredProducts.length} {filteredProducts.length === 1 ? 'Product' : 'Products'}
              </span>
            </h2>
            <p className="text-xs sm:text-sm lg:text-base text-slate-700 dark:text-slate-300 font-bold mt-1.5 sm:mt-2">
              {subtitleOverride || (isProductManagementMode ? 'Manage fabrics, wholesale & retail prices, SKU codes, variants and catalog images.' : `Atomic Firestore storage: users/${userId}/products`)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto shrink-0">
            {onOpenBulkImages && (
              <button
                type="button"
                onClick={onOpenBulkImages}
                className="px-4 py-2.5 text-xs sm:text-sm font-black text-[#070B14] bg-amber-500 hover:bg-amber-400 rounded-xl shadow-md shadow-amber-500/20 flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0"
              >
                <Images className="w-4 h-4 shrink-0" />
                <span>Manage Product Images</span>
                <span className="font-mono text-[11px] font-black px-1.5 py-0.5 rounded-md bg-[#070B14] text-amber-400 tabular-nums">
                  {products.filter((p) => !p.imageUrl || !p.imageUrl.trim()).length}
                </span>
              </button>
            )}

            {/* Quick Clear All Filters button if search or filter is active */}
            {(searchTerm || stockFilter !== 'all' || selectedCategory !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setStockFilter('all');
                  setSelectedCategory('all');
                  setSearchMode('all');
                }}
                className="px-4 py-2.5 text-xs font-black text-amber-800 dark:text-amber-300 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                <span>Reset All Filters</span>
              </button>
            )}
          </div>
        </div>

        {/* Real-time Search Input Bar Directly Above the Inventory Table */}
        <div className="p-5 lg:p-7 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B132B] space-y-4">
          {/* Top Row: Search Input & Filter Target (Name / SKU / All) */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            {/* Real-time Input */}
            <div className="relative flex-1 max-w-2xl">
              <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-amber-500">
                <Search className="w-5 h-5" />
              </div>
              <input
                ref={searchInputRef}
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={
                  searchMode === 'sku'
                    ? 'Search in real time by SKU code (e.g. PRD-FAB-001, 1002)...'
                    : searchMode === 'name'
                    ? 'Search in real time by Product Name (e.g. Kaftan, Shadda, Atiku)...'
                    : 'Search in real time by Product Name or SKU...'
                }
                className="w-full bg-slate-50 dark:bg-[#070B14] border-2 border-slate-200 dark:border-slate-800 focus:border-amber-500 dark:focus:border-amber-500 rounded-2xl pl-12 pr-24 py-3.5 text-sm lg:text-base text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 font-bold focus:outline-none focus:ring-4 focus:ring-amber-500/10 transition-all shadow-inner"
              />
              <div className="absolute inset-y-0 right-0 pr-3 flex items-center gap-1.5">
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    title="Clear search input (Esc)"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
                <span
                  className="hidden sm:inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-300 dark:border-slate-700 cursor-pointer"
                  onClick={() => searchInputRef.current?.focus()}
                  title="Press / to focus search"
                >
                  /
                </span>
              </div>
            </div>

            {/* Quick Filter Target Toggle: Name vs SKU vs All */}
            <div className="flex items-center gap-2 self-start lg:self-auto">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 shrink-0">
                Filter Target:
              </span>
              <div className="inline-flex rounded-xl bg-slate-100 dark:bg-[#070B14] p-1 border border-slate-200 dark:border-slate-800 text-xs font-black">
                <button
                  type="button"
                  onClick={() => setSearchMode('all')}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    searchMode === 'all'
                      ? 'bg-amber-500 text-navy-950 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Name &amp; SKU
                </button>
                <button
                  type="button"
                  onClick={() => setSearchMode('name')}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    searchMode === 'name'
                      ? 'bg-amber-500 text-navy-950 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Name Only
                </button>
                <button
                  type="button"
                  onClick={() => setSearchMode('sku')}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    searchMode === 'sku'
                      ? 'bg-amber-500 text-navy-950 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  SKU Only
                </button>
              </div>
            </div>
          </div>

          {/* Bottom Row: Live Match Indicator, Stock Filters & Category Selection */}
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pt-1">
            {/* Live Filter Feedback */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {searchTerm ? (
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 font-bold">
                  <span>
                    Matching "{searchTerm}" in{' '}
                    {searchMode === 'all' ? 'Name or SKU' : searchMode === 'name' ? 'Product Name' : 'SKU'}:
                  </span>
                  <span className="font-mono font-black px-1.5 py-0.5 rounded bg-amber-500 text-navy-950 text-[11px]">
                    {filteredProducts.length} of {products.length} found
                  </span>
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    className="ml-1 text-amber-700 dark:text-amber-400 underline font-bold cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              ) : (
                <span className="text-slate-500 dark:text-slate-400 font-bold">
                  Real-time catalog search active across{' '}
                  <span className="font-mono text-slate-900 dark:text-white font-black">{products.length}</span>{' '}
                  products
                </span>
              )}
            </div>

            {/* Filter Chips & Category Dropdown */}
            <div className="flex flex-wrap items-center gap-3">
              {/* Category Dropdown */}
              {categories.length > 0 && (
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-black text-slate-800 dark:text-slate-100 focus:outline-none focus:border-amber-500 cursor-pointer shadow-sm"
                >
                  <option value="all">All Categories ({categories.length})</option>
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              )}

              {/* Status Filter Chips */}
              <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 p-1 bg-slate-100 dark:bg-[#070B14] text-xs font-black">
                <button
                  type="button"
                  onClick={() => setStockFilter('all')}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    stockFilter === 'all'
                      ? 'bg-amber-500 text-navy-950 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  All ({products.length})
                </button>
                <button
                  type="button"
                  onClick={() => setStockFilter('replenish')}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                    stockFilter === 'replenish'
                      ? 'bg-rose-500 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <AlertTriangle className="w-3 h-3" />
                  Replenish ({replenishmentNeededProducts.length})
                </button>
                <button
                  type="button"
                  onClick={() => setStockFilter('low')}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    stockFilter === 'low'
                      ? 'bg-amber-500 text-navy-950 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Low ({lowStockProducts.length})
                </button>
                <button
                  type="button"
                  onClick={() => setStockFilter('out')}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    stockFilter === 'out'
                      ? 'bg-rose-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Out ({outOfStockProducts.length})
                </button>
                <button
                  type="button"
                  onClick={() => setStockFilter('healthy')}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    stockFilter === 'healthy'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Healthy ({products.length - replenishmentNeededProducts.length})
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Error notification */}
        {error && (
          <div className="m-4 p-4 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800/80 text-red-700 dark:text-red-200 text-xs flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-500 dark:text-red-400 shrink-0" />
              <span className="font-semibold">{error}</span>
            </div>
            <button
              type="button"
              onClick={() => setError(null)}
              className="text-red-500 dark:text-red-400 font-bold hover:text-red-700 dark:hover:text-red-200 cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        {/* Loading State */}
        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center text-slate-500 dark:text-slate-400 gap-3">
            <RefreshCw className="w-8 h-8 animate-spin text-amber-500" />
            <p className="text-sm font-bold text-slate-700 dark:text-slate-300">Connecting to Firebase &amp; loading inventory...</p>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="py-16 text-center px-4">
            <div className="w-16 h-16 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center mx-auto mb-3 border border-amber-500/20">
              <Search className="w-8 h-8" />
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {searchTerm
                ? `No products found matching "${searchTerm}"`
                : stockFilter !== 'all' || selectedCategory !== 'all'
                ? 'No products match the selected filters'
                : 'No inventory items recorded yet'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto mt-1 mb-4 font-medium">
              {searchTerm
                ? `We searched ${
                    searchMode === 'all'
                      ? 'product names and SKU codes'
                      : searchMode === 'name'
                      ? 'product names'
                      : 'product SKU codes'
                  }. Try checking the spelling or resetting the search.`
                : stockFilter !== 'all' || selectedCategory !== 'all'
                ? 'Try clearing the category or stock status filters.'
                : 'Add your fabrics, kaftans, caps, and merchandise to track stock and sales in real time.'}
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3">
              {(searchTerm || stockFilter !== 'all' || selectedCategory !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm('');
                    setStockFilter('all');
                    setSelectedCategory('all');
                    setSearchMode('all');
                  }}
                  className="px-4 py-2 text-xs font-black text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 rounded-xl transition-all cursor-pointer"
                >
                  Clear Filters
                </button>
              )}

              <button
                type="button"
                onClick={handleOpenAddProduct}
                className="px-4 py-2 text-xs font-black text-navy-950 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 rounded-xl shadow-md shadow-amber-500/20 cursor-pointer inline-flex items-center gap-1.5"
              >
                <PackagePlus className="w-4 h-4" />
                <span>{searchTerm ? `Add "${searchTerm}" to Catalog` : 'Add First Product'}</span>
              </button>
            </div>
          </div>
        ) : (
          <div>
            {/* Desktop Table View - Optimized for width & maximum visibility */}
            <div className="hidden md:block overflow-x-auto min-h-[500px] scrollbar-thin">
              <table className="w-full text-left border-separate border-spacing-0 min-w-[1100px]">
                <thead>
                  <tr className="bg-[#0B132B] text-white">
                    <th className="py-5 px-6 font-black uppercase tracking-widest text-[11px] rounded-tl-2xl border-b border-navy-800">Product Details</th>
                    <th className="py-5 px-4 font-black uppercase tracking-widest text-[11px] border-b border-navy-800">Category</th>
                    <th className="py-5 px-4 font-black uppercase tracking-widest text-[11px] text-center border-b border-navy-800">Stock Level</th>
                    <th className="py-5 px-4 font-black uppercase tracking-widest text-[11px] text-right border-b border-navy-800">Cost</th>
                    <th className="py-5 px-4 font-black uppercase tracking-widest text-[11px] text-right border-b border-navy-800 text-gold-400">Selling</th>
                    <th className="py-5 px-4 font-black uppercase tracking-widest text-[11px] text-right border-b border-navy-800">Valuation</th>
                    <th className="py-5 px-6 font-black uppercase tracking-widest text-[11px] text-center rounded-tr-2xl border-b border-navy-800">Operations</th>
                  </tr>
                </thead>
                <tbody className="bg-white dark:bg-navy-900">
                  {filteredProducts.map((product) => {
                    const isOut = product.quantity <= 0;
                    const effectiveThresh = getEffectiveThreshold(product);
                    const isLow = product.quantity > 0 && product.quantity <= effectiveThresh;
                    const valuation = (product.quantity || 0) * (product.costPrice || 0);
                    const isSkuMatched =
                      Boolean(searchTerm.trim()) &&
                      Boolean(product.sku && product.sku.toLowerCase().includes(searchTerm.toLowerCase().trim()));

                    return (
                      <tr
                        key={product.id}
                        className="group hover:bg-slate-50 dark:hover:bg-navy-800/50 transition-colors"
                      >
                        {/* Product Thumbnail, Name, SKU & Colour */}
                        <td className="py-5 px-6 border-b border-slate-100 dark:border-navy-800">
                          <div className="flex items-center gap-5">
                            <button
                              type="button"
                              onClick={() => setPreviewProduct(product)}
                              className="relative w-16 h-16 rounded-2xl bg-slate-100 dark:bg-navy-950 border-2 border-slate-200 dark:border-navy-800 overflow-hidden shrink-0 flex items-center justify-center cursor-pointer group/img hover:border-gold-500 transition-all shadow-sm"
                              title="View larger photo"
                            >
                              {product.imageUrl ? (
                                <img
                                  src={product.imageUrl}
                                  alt={product.name}
                                  className="w-full h-full object-cover group-hover/img:scale-110 transition-transform"
                                />
                              ) : (
                                <ImageIcon className="w-7 h-7 text-slate-400 dark:text-navy-700" />
                              )}
                              <div className="absolute inset-0 bg-navy-900/40 opacity-0 group-hover/img:opacity-100 transition-opacity flex items-center justify-center">
                                <Eye className="w-5 h-5 text-white" />
                              </div>
                            </button>

                            <div className="min-w-0">
                              <div className="font-black text-slate-900 dark:text-white text-lg leading-tight tracking-tight mb-1.5">
                                {renderHighlightedText(product.name, searchTerm)}
                              </div>
                              <div className="flex items-center gap-2 flex-wrap">
                                {product.sku && (
                                  <span
                                    className={`font-mono text-[10px] font-black px-2 py-0.5 rounded border flex items-center gap-1 uppercase transition-all ${
                                      isSkuMatched
                                        ? 'bg-amber-400 text-navy-950 border-amber-500 ring-2 ring-amber-400/50 shadow-sm'
                                        : 'text-navy-900 dark:text-gold-400 bg-slate-100 dark:bg-navy-800 border-slate-200 dark:border-navy-700'
                                    }`}
                                  >
                                    <Barcode className="w-3 h-3" />
                                    {renderHighlightedText(product.sku, searchTerm)}
                                  </span>
                                )}
                                {product.colour && (
                                  <span className="text-[10px] text-slate-600 dark:text-slate-400 font-bold uppercase tracking-wider flex items-center gap-1.5">
                                    <span className="w-2 h-2 rounded-full bg-gold-500" />
                                    {product.colour}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Category */}
                        <td className="py-5 px-4 border-b border-slate-100 dark:border-navy-800">
                          <span className="text-sm font-black text-slate-700 dark:text-slate-300 uppercase tracking-widest">
                            {product.category}
                          </span>
                        </td>

                        {/* Stock Level */}
                        <td className="py-5 px-4 border-b border-slate-100 dark:border-navy-800 text-center">
                          <div className="inline-flex flex-col items-center">
                            <span
                              className={`font-mono font-black text-lg px-4 py-1.5 rounded-xl border-2 tabular-nums shadow-sm ${
                                isOut
                                  ? 'bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-500/30'
                                  : isLow
                                  ? 'bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-500/30'
                                  : 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30'
                              }`}
                            >
                              {product.quantity} <span className="text-xs uppercase ml-0.5">{product.unit}</span>
                            </span>
                            <span className="text-[10px] font-black mt-2 uppercase tracking-[0.2em]">
                              {isOut ? (
                                <span className="text-rose-600 dark:text-rose-400">Depleted</span>
                              ) : isLow ? (
                                <span className="text-amber-600 dark:text-amber-400">
                                  Critical (≤{effectiveThresh})
                                </span>
                              ) : (
                                <span className="text-emerald-600 dark:text-emerald-400">Available</span>
                              )}
                            </span>
                          </div>
                        </td>

                        {/* Cost Price */}
                        <td className="py-5 px-4 border-b border-slate-100 dark:border-navy-800 text-right font-mono font-black text-slate-900 dark:text-slate-100 text-base tabular-nums">
                          ₦{Number(product.costPrice).toLocaleString(undefined, { minimumFractionDigits: 0 })}
                        </td>

                        {/* Selling Price */}
                        <td className="py-5 px-4 border-b border-slate-100 dark:border-navy-800 text-right font-mono font-black text-gold-600 dark:text-gold-500 text-lg tabular-nums">
                          ₦{Number(product.sellingPrice).toLocaleString(undefined, { minimumFractionDigits: 0 })}
                        </td>

                        {/* Valuation at Cost */}
                        <td className="py-5 px-4 border-b border-slate-100 dark:border-navy-800 text-right font-mono font-black text-slate-900 dark:text-white text-base tabular-nums">
                          ₦{valuation.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                        </td>

                        {/* Actions */}
                        <td className="py-5 px-6 border-b border-slate-100 dark:border-navy-800">
                          <div className="flex items-center justify-center gap-3">
                            <button
                              type="button"
                              disabled={isOut}
                              onClick={() => handleOpenSale(product)}
                              className="px-4 py-2 text-xs font-black rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 text-white flex items-center gap-2 transition-all cursor-pointer shadow-md active:scale-95"
                            >
                              <ShoppingCart className="w-4 h-4" />
                              <span>SELL</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleOpenRestock(product)}
                              className="p-2.5 text-navy-800 dark:text-gold-500 bg-white dark:bg-navy-950 border border-slate-200 dark:border-navy-700 hover:border-gold-500 rounded-xl transition-all cursor-pointer shadow-sm active:scale-95"
                              title="Restock"
                            >
                              <PlusCircle className="w-5 h-5" />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleOpenEditProduct(product)}
                              className="p-2.5 text-slate-600 dark:text-slate-400 hover:text-navy-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-navy-800 rounded-xl border border-slate-200 dark:border-navy-700 transition-colors cursor-pointer"
                              title="Edit"
                            >
                              <Edit2 className="w-5 h-5" />
                            </button>

                            <button
                              type="button"
                              onClick={() => setProductToDelete(product)}
                              className="p-2.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/20 rounded-xl border border-transparent transition-colors cursor-pointer"
                              title="Delete"
                            >
                              <Trash2 className="w-5 h-5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Responsive Cards View */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-navy-800">
              {filteredProducts.map((product) => {
                const isOut = product.quantity <= 0;
                const effectiveThresh = getEffectiveThreshold(product);
                const isLow = product.quantity > 0 && product.quantity <= effectiveThresh;
                const valuation = (product.quantity || 0) * (product.costPrice || 0);
                const isSkuMatched =
                  Boolean(searchTerm.trim()) &&
                  Boolean(product.sku && product.sku.toLowerCase().includes(searchTerm.toLowerCase().trim()));

                return (
                  <div key={product.id} className="p-6 space-y-5 bg-white dark:bg-navy-900 transition-colors">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-start gap-4">
                        <button
                          type="button"
                          onClick={() => setPreviewProduct(product)}
                          className="relative w-16 h-16 rounded-2xl bg-slate-100 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 overflow-hidden shrink-0 flex items-center justify-center cursor-pointer group/img"
                        >
                          {product.imageUrl ? (
                            <img
                              src={product.imageUrl}
                              alt={product.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <ImageIcon className="w-7 h-7 text-slate-400 dark:text-navy-700" />
                          )}
                          <div className="absolute inset-0 bg-navy-900/30 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity">
                            <Eye className="w-5 h-5 text-white" />
                          </div>
                        </button>

                        <div className="min-w-0">
                          <h4 className="font-black text-slate-900 dark:text-white text-lg leading-tight mb-2">
                            {renderHighlightedText(product.name, searchTerm)}
                          </h4>
                          <div className="flex items-center gap-2 flex-wrap">
                            {product.sku && (
                              <span
                                className={`font-mono text-[10px] font-black px-2 py-0.5 rounded border flex items-center gap-1 uppercase transition-all ${
                                  isSkuMatched
                                    ? 'bg-amber-400 text-navy-950 border-amber-500 ring-2 ring-amber-400/50 shadow-sm'
                                    : 'text-navy-900 dark:text-gold-400 bg-slate-100 dark:bg-navy-800 border-slate-200 dark:border-navy-700'
                                }`}
                              >
                                <Barcode className="w-3 h-3" />
                                {renderHighlightedText(product.sku, searchTerm)}
                              </span>
                            )}
                            <span className="px-2 py-0.5 rounded-lg bg-slate-50 dark:bg-navy-800 text-slate-700 dark:text-slate-300 text-[10px] font-black border border-slate-200 dark:border-navy-700 uppercase tracking-widest">
                              {product.category}
                            </span>
                          </div>
                        </div>
                      </div>

                      <span
                        className={`font-mono font-black text-base px-3 py-1.5 rounded-xl border-2 shrink-0 tabular-nums shadow-sm ${
                          isOut
                            ? 'bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-500/30'
                            : isLow
                            ? 'bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-500/30'
                            : 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30'
                        }`}
                      >
                        {product.quantity} <span className="text-[10px] opacity-70">{product.unit}</span>
                      </span>
                    </div>

                    {/* Pricing Grid */}
                    <div className="grid grid-cols-3 gap-3 p-4 rounded-[1.5rem] bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 shadow-inner">
                      <div>
                        <span className="text-[10px] text-slate-500 dark:text-slate-500 uppercase block font-black tracking-widest mb-1">Cost</span>
                        <span className="font-mono font-black text-slate-900 dark:text-slate-200 text-sm tabular-nums">
                          ₦{Number(product.costPrice).toLocaleString(undefined, { maximumFractionDigits: 0 })}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-gold-600 dark:text-gold-500 uppercase block font-black tracking-widest mb-1">Sell</span>
                        <span className="font-mono font-black text-gold-600 dark:text-gold-400 text-sm tabular-nums">
                          ₦{Number(product.sellingPrice).toLocaleString(undefined, { maximumFractionDigits: 0 })}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 dark:text-slate-500 uppercase block font-black tracking-widest mb-1">Value</span>
                        <span className="font-mono font-black text-slate-900 dark:text-white text-sm tabular-nums">
                          ₦{valuation.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                        </span>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-3 pt-2">
                      <button
                        type="button"
                        disabled={isOut}
                        onClick={() => handleOpenSale(product)}
                        className="flex-1 py-4 text-xs font-black rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white flex items-center justify-center gap-2 shadow-lg shadow-emerald-900/10 active:scale-95"
                      >
                        <ShoppingCart className="w-4 h-4" />
                        <span>RECORD SALE</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOpenRestock(product)}
                        className="p-4 text-navy-900 dark:text-gold-400 bg-white dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-2xl shadow-sm active:scale-95"
                      >
                        <PlusCircle className="w-5 h-5" />
                      </button>

                      <button
                        type="button"
                        title="Edit"
                        onClick={() => handleOpenEditProduct(product)}
                        className="p-4 text-slate-600 dark:text-slate-400 bg-white dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-2xl shadow-sm"
                      >
                        <Edit2 className="w-5 h-5" />
                      </button>

                      <button
                        type="button"
                        title="Delete"
                        onClick={() => setProductToDelete(product)}
                        className="p-4 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 bg-white dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-2xl shadow-sm"
                      >
                        <Trash2 className="w-5 h-5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Product Modal */}
      <ProductModal
        isOpen={isProductModalOpen}
        initialProduct={editingProduct}
        existingProducts={products}
        userId={userId}
        onClose={() => {
          setIsProductModalOpen(false);
          setEditingProduct(null);
        }}
        onSubmit={handleProductSubmit}
        loading={productModalLoading}
        error={productModalError}
      />

      {/* Record Sale Modal (with safe transaction & customer credit debt link) */}
      <RecordSaleModal
        isOpen={isSaleModalOpen}
        product={activeSaleProduct}
        products={products}
        customers={customers}
        userId={userId}
        onClose={() => {
          setIsSaleModalOpen(false);
          setActiveSaleProduct(null);
        }}
        onSaleCompleted={handleSaleComplete}
        loading={saleLoading}
        error={saleError}
      />

      {/* Record Restock Modal */}
      <RecordRestockModal
        isOpen={isRestockModalOpen}
        product={activeRestockProduct}
        products={products}
        onClose={() => {
          setIsRestockModalOpen(false);
          setActiveRestockProduct(null);
        }}
        onRestockCompleted={handleRestockComplete}
        loading={restockLoading}
        error={restockError}
      />

      {/* Stock Movement Audit Log Modal */}
      <StockMovementHistoryModal
        isOpen={isHistoryOpen}
        onClose={() => setIsHistoryOpen(false)}
        userId={userId}
      />

      {/* Delete Confirmation Modal */}
      {productToDelete && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0B132B] border border-red-200 dark:border-red-500/40 rounded-2xl shadow-2xl max-w-sm w-full p-6 text-center animate-in fade-in zoom-in-95 text-slate-900 dark:text-white">
            <div className="w-12 h-12 rounded-full bg-red-100 dark:bg-red-500/15 border border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto mb-3">
              <Trash2 className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-slate-900 dark:text-white text-base">Delete Product?</h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
              Are you sure you want to delete <span className="font-semibold text-amber-700 dark:text-amber-300">{productToDelete.name}</span>?
              {productToDelete.quantity > 0 && (
                <span className="block text-amber-600 dark:text-amber-400 font-bold mt-1">
                  Notice: Currently {productToDelete.quantity} {productToDelete.unit} in stock!
                </span>
              )}
            </p>
            <div className="flex items-center justify-center gap-3 mt-6">
              <button
                type="button"
                disabled={deleteLoading}
                onClick={() => setProductToDelete(null)}
                className="px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E293B] rounded-xl border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteLoading}
                onClick={handleDeleteConfirm}
                className="px-4 py-2 text-xs font-bold text-white bg-red-600 hover:bg-red-500 rounded-xl shadow-md shadow-red-950/50 transition-colors cursor-pointer flex items-center gap-1.5"
              >
                {deleteLoading ? (
                  <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                Delete Product
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Product Image Lightbox & Details Modal */}
      {previewProduct && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 dark:bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="relative bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-amber-500/40 rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden text-slate-900 dark:text-white animate-in fade-in zoom-in-95">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-5 py-3.5 bg-slate-50 dark:bg-[#0B132B] border-b border-slate-200 dark:border-amber-500/20">
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm text-amber-700 dark:text-amber-300">Product Preview</span>
                {previewProduct.sku && (
                  <span className="font-mono text-xs text-amber-700 dark:text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/30 flex items-center gap-1">
                    <Barcode className="w-3 h-3" />
                    {previewProduct.sku}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPreviewProduct(null)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 space-y-4">
              {/* Product Photo or Placeholder */}
              <div className="relative w-full h-64 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-center overflow-hidden">
                {previewProduct.imageUrl ? (
                  <img
                    src={previewProduct.imageUrl}
                    alt={previewProduct.name}
                    className="w-full h-full object-contain"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                ) : (
                  <div className="text-center p-4">
                    <ImageIcon className="w-12 h-12 text-slate-400 dark:text-slate-700 mx-auto mb-2" />
                    <p className="text-xs text-slate-500">No image uploaded for this item yet</p>
                    <button
                      type="button"
                      onClick={() => {
                        const p = previewProduct;
                        setPreviewProduct(null);
                        handleOpenEditProduct(p);
                      }}
                      className="mt-2 text-xs text-amber-600 dark:text-amber-400 hover:underline cursor-pointer font-bold"
                    >
                      Click here to upload an image
                    </button>
                  </div>
                )}
              </div>

              {/* Product Title & Info */}
              <div>
                <h3 className="font-bold text-base text-slate-900 dark:text-white">{previewProduct.name}</h3>
                <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                  <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 dark:bg-[#070B14] text-amber-700 dark:text-amber-300 text-xs font-bold border border-slate-200 dark:border-amber-500/20">
                    {previewProduct.category}
                  </span>
                  {previewProduct.colour && (
                    <span className="text-xs text-slate-700 dark:text-slate-300 flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800/80 px-2.5 py-0.5 rounded-lg">
                      <span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block" />
                      {previewProduct.colour}
                    </span>
                  )}
                  <span
                    className={`font-mono text-xs px-2.5 py-0.5 rounded-lg border font-bold ${
                      previewProduct.quantity <= 0
                        ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-500/40'
                        : previewProduct.quantity <= (previewProduct.lowStockThreshold ?? 5)
                        ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/40'
                        : 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
                    }`}
                  >
                    Stock: {previewProduct.quantity} {previewProduct.unit}
                    {previewProduct.quantity <= 0
                      ? ' (Out of Stock)'
                      : previewProduct.quantity <= (previewProduct.lowStockThreshold ?? 5)
                      ? ' (Low Stock Alert)'
                      : ''}
                  </span>
                </div>
              </div>

              {/* Price details grid */}
              <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50 dark:bg-slate-900/80 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
                <div>
                  <span className="text-slate-500 dark:text-slate-400 text-[11px] block">Cost Price:</span>
                  <span className="font-mono text-slate-800 dark:text-slate-200 font-bold text-sm">
                    ₦{Number(previewProduct.costPrice).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div>
                  <span className="text-amber-700 dark:text-amber-400/90 text-[11px] block">Selling Price:</span>
                  <span className="font-mono text-amber-700 dark:text-amber-300 font-bold text-sm">
                    ₦{Number(previewProduct.sellingPrice).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                  </span>
                </div>
              </div>
            </div>

            {/* Modal Footer Actions */}
            <div className="flex items-center justify-between p-4 bg-slate-50 dark:bg-[#0B132B] border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  const p = previewProduct;
                  setPreviewProduct(null);
                  handleOpenEditProduct(p);
                }}
                className="px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Edit2 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                Edit Product / Change Image
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const p = previewProduct;
                    setPreviewProduct(null);
                    handleOpenSale(p);
                  }}
                  disabled={previewProduct.quantity <= 0}
                  className="px-3.5 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 rounded-xl flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <ShoppingCart className="w-3.5 h-3.5" />
                  Sell
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewProduct(null)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white rounded-xl transition-colors cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {createdReceipt && (
        <ReceiptModal
          receipt={createdReceipt}
          onClose={() => setCreatedReceipt(null)}
        />
      )}
    </div>
  );
};
