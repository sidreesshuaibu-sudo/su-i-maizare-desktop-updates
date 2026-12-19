import React, { useState, useEffect, useMemo } from 'react';
import {
  StockMovement,
  Product,
  Customer,
  Supplier,
  SupplierInput,
  StockMovementType,
  ReceiptData,
  ReceiptLineItem,
  RecordSaleInput,
  RecordRestockInput,
  RecordAdjustmentInput,
  RecordReturnInput,
  PaymentMethod
} from '../types';
import {
  subscribeToStockMovements,
  subscribeToUserProducts,
  executeSaleTransaction,
  executeRestockTransaction,
  executeAdjustmentTransaction,
  executeReturnTransaction,
} from '../services/inventoryService';
import { subscribeToUserCustomers } from '../services/customerService';
import { subscribeToUserSuppliers, createSupplierRecord } from '../services/supplierService';
import { RecordSaleModal } from './RecordSaleModal';
import { RecordRestockModal } from './RecordRestockModal';
import { StockAdjustmentModal } from './StockAdjustmentModal';
import { StockReturnModal } from './StockReturnModal';
import { CreateInvoiceModal, EditingSaleInvoiceInput } from './CreateInvoiceModal';
import { ReceiptModal } from './ReceiptModal';
import { DailyPurchasePrintReportModal } from './DailyPurchasePrintReportModal';
import { getHumanReadableErrorMessage } from '../firebaseErrors';
import { aggregateSaleInvoiceMovements, buildSaleReceiptFromMovements, roundMoney } from '../utils/saleReceiptBuilder';
import {
  extractDateString,
  formatNigerianDateLabel,
  formatNigerianTime,
  getDateRangeForPreset,
  getNigerianTodayDate,
  isDateInRange,
} from '../utils/profitLossCalculator';
import {
  History,
  ArrowUpRight,
  ArrowDownRight,
  SlidersHorizontal,
  RotateCcw,
  Search,
  Filter,
  Calendar,
  FileSpreadsheet,
  TrendingUp,
  Boxes,
  AlertCircle,
  RefreshCw,
  PlusCircle,
  CheckCircle2,
  CalendarRange,
  Receipt,
  Image as ImageIcon,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  X,
  Building2,
  User,
  DollarSign,
  Layers,
  Printer,
  Barcode,
  CreditCard,
  Sparkles,
  Plus,
  ShoppingCart,
  PackagePlus,
  Eye,
  FileText,
  Clock,
  ArrowUpDown,
  Banknote,
  Edit2
} from 'lucide-react';

interface StockHistorySectionProps {
  userId: string;
  initialTypeFilter?: 'all' | StockMovementType;
  initialViewMode?: 'log' | 'invoice' | 'daily' | 'monthly';
  titleOverride?: string;
  subtitleOverride?: string;
}

export const StockHistorySection: React.FC<StockHistorySectionProps> = ({
  userId,
  initialTypeFilter = 'all',
  initialViewMode = 'log',
  titleOverride,
  subtitleOverride,
}) => {
  // Data State
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // View & Filter States
  const [viewMode, setViewMode] = useState<'log' | 'invoice' | 'daily' | 'monthly'>(initialViewMode);
  const [typeFilter, setTypeFilter] = useState<'all' | StockMovementType>(initialTypeFilter);
  const [selectedProductId, setSelectedProductId] = useState<string>('all');
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | 'yesterday' | 'week' | 'month' | 'year' | 'custom'>('all');
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState('');

  // Pagination
  const [currentPage, setCurrentPage] = useState<number>(1);
  const itemsPerPage = 20;

  // Invoice History Expanded Items
  const [expandedInvoiceId, setExpandedInvoiceId] = useState<string | null>(null);

  // Modals & Action States
  const [isRestockOpen, setIsRestockOpen] = useState(false);
  const [isSaleOpen, setIsSaleOpen] = useState(false);
  const [isCreateInvoiceOpen, setIsCreateInvoiceOpen] = useState(false);
  const [createInvoiceInitialMode, setCreateInvoiceInitialMode] = useState<'invoice' | 'debt'>('invoice');
  const [editingInvoice, setEditingInvoice] = useState<EditingSaleInvoiceInput | null>(null);
  const [createdReceiptData, setCreatedReceiptData] = useState<ReceiptData | null>(null);
  const [reprintReceiptData, setReprintReceiptData] = useState<ReceiptData | null>(null);
  const [isAdjustmentOpen, setIsAdjustmentOpen] = useState(false);
  const [isReturnOpen, setIsReturnOpen] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isDailyPurchaseReportOpen, setIsDailyPurchaseReportOpen] = useState(false);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Synchronize when switching between Sales, Purchases, and Invoices tab in App.tsx
  useEffect(() => {
    setTypeFilter(initialTypeFilter);
    setViewMode(initialViewMode);
    setCurrentPage(1);
    setSearchTerm('');
    setSelectedProductId('all');
    setSelectedPaymentMethod('all');
  }, [initialTypeFilter, initialViewMode]);

  // Real-time Firestore Subscriptions
  useEffect(() => {
    setLoading(true);
    setError(null);

    const unsubMovements = subscribeToStockMovements(
      userId,
      (list) => {
        setMovements(list);
        setLoading(false);
      },
      (err) => {
        setError(getHumanReadableErrorMessage(err));
        setLoading(false);
      },
      0
    );

    const unsubProducts = subscribeToUserProducts(
      userId,
      (prods) => setProducts(prods),
      (err) => console.error('[StockHistorySection] products subscription error:', err)
    );

    const unsubCustomers = subscribeToUserCustomers(
      userId,
      (custs) => setCustomers(custs),
      (err) => console.error('[StockHistorySection] customers subscription error:', err)
    );

    const unsubSuppliers = subscribeToUserSuppliers(
      userId,
      (sups) => setSuppliers(sups),
      (err) => console.error('[StockHistorySection] suppliers subscription error:', err)
    );

    return () => {
      unsubMovements();
      unsubProducts();
      unsubCustomers();
      unsubSuppliers();
    };
  }, [userId]);

  // Date Calculations for Filters & Metrics (Nigerian local time, Africa/Lagos)
  const todayStr = getNigerianTodayDate();
  const yesterdayRange = getDateRangeForPreset('yesterday');
  const weekRange = getDateRangeForPreset('this_week');
  const monthRange = getDateRangeForPreset('this_month');
  const yearRange = getDateRangeForPreset('this_year');
  const yesterdayStr = yesterdayRange.startDate;

  // Mode helpers
  const isSaleMode = initialTypeFilter === 'sale' || typeFilter === 'sale';
  const isRestockMode = initialTypeFilter === 'restock' || typeFilter === 'restock';

  // Dynamic Titles
  const pageTitle =
    titleOverride ||
    (isSaleMode
      ? 'Sales Terminal & Ledger'
      : isRestockMode
      ? 'Purchases & Restock Ledger'
      : 'Stock Movement & Transaction Ledger');

  const pageSubtitle =
    subtitleOverride ||
    (isSaleMode
      ? 'Live sales transactions, customer receipts, and payment method audit.'
      : isRestockMode
      ? 'Incoming supplier restocks, purchase cost tracking, and inventory intake.'
      : 'Complete audit trail of sales, restocks, adjustments, and returns.');

  // Executive KPI Calculations
  const metrics = useMemo(() => {
    const targetMovements = movements.filter((m) => {
      if (initialTypeFilter === 'sale') return m.type === 'sale';
      if (initialTypeFilter === 'restock') return m.type === 'restock';
      if (typeFilter !== 'all') return m.type === typeFilter;
      return true;
    });

    let todayTotal = 0;
    let todayCount = 0;
    let weekTotal = 0;
    let monthTotal = 0;
    let allTimeTotal = 0;
    let allTimeUnits = 0;

    targetMovements.forEach((m) => {
      const mDateStr = extractDateString(m.createdAt);
      const amount = m.totalAmount || 0;
      const units = m.quantityChanged || 0;

      allTimeTotal += amount;
      allTimeUnits += units;

      if (mDateStr === todayStr) {
        todayTotal += amount;
        todayCount++;
      }

      if (isDateInRange(mDateStr, weekRange)) {
        weekTotal += amount;
      }

      if (isDateInRange(mDateStr, monthRange)) {
        monthTotal += amount;
      }
    });

    return {
      todayTotal: roundMoney(todayTotal),
      todayCount,
      weekTotal: roundMoney(weekTotal),
      monthTotal: roundMoney(monthTotal),
      allTimeTotal: roundMoney(allTimeTotal),
      allTimeUnits: Math.round(allTimeUnits * 100) / 100,
      recordCount: targetMovements.length,
    };
  }, [movements, initialTypeFilter, typeFilter, todayStr, weekRange, monthRange]);

  // Filtered Movements for Table & Views
  const filteredMovements = useMemo(() => {
    return movements.filter((m) => {
      // 1. Type Filter
      if (typeFilter !== 'all' && m.type !== typeFilter) {
        return false;
      }

      // 2. Product Filter
      if (selectedProductId !== 'all' && m.productId !== selectedProductId) {
        return false;
      }

      // 3. Payment Method Filter (for sales)
      if (selectedPaymentMethod !== 'all' && m.paymentMethod !== selectedPaymentMethod) {
        return false;
      }

      // 4. Date Filter
      if (dateFilter !== 'all') {
        const mDateStr = extractDateString(m.createdAt);

        if (dateFilter === 'today') {
          if (mDateStr !== todayStr) return false;
        } else if (dateFilter === 'yesterday') {
          if (mDateStr !== yesterdayStr) return false;
        } else if (dateFilter === 'week') {
          if (!isDateInRange(mDateStr, weekRange)) return false;
        } else if (dateFilter === 'month') {
          if (!isDateInRange(mDateStr, monthRange)) return false;
        } else if (dateFilter === 'year') {
          if (!isDateInRange(mDateStr, yearRange)) return false;
        } else if (dateFilter === 'custom') {
          if (customStartDate && mDateStr < customStartDate) return false;
          if (customEndDate && mDateStr > customEndDate) return false;
        }
      }

      // 5. Search Filter
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        const matches =
          (m.productName && m.productName.toLowerCase().includes(term)) ||
          (m.sku && m.sku.toLowerCase().includes(term)) ||
          (m.customerName && m.customerName.toLowerCase().includes(term)) ||
          (m.supplierName && m.supplierName.toLowerCase().includes(term)) ||
          (m.invoiceNumber && m.invoiceNumber.toLowerCase().includes(term)) ||
          (m.note && m.note.toLowerCase().includes(term)) ||
          (m.paymentMethod && m.paymentMethod.toLowerCase().includes(term));
        if (!matches) return false;
      }

      return true;
    });
  }, [
    movements,
    typeFilter,
    selectedProductId,
    selectedPaymentMethod,
    dateFilter,
    todayStr,
    yesterdayStr,
    weekRange,
    monthRange,
    yearRange,
    customStartDate,
    customEndDate,
    searchTerm,
  ]);

  // Pagination Slice
  const totalPages = Math.ceil(filteredMovements.length / itemsPerPage) || 1;
  const paginatedMovements = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    return filteredMovements.slice(startIndex, startIndex + itemsPerPage);
  }, [filteredMovements, currentPage, itemsPerPage]);

  // Grouped Invoices for "Invoice History" Tab
  const invoiceSummaries = useMemo(() => {
    const map = new Map<
      string,
      {
        invoiceNumber: string;
        date: string;
        customerName: string;
        customerId?: string;
        paymentMethod: string;
        paymentStatus: string;
        totalAmount: number;
        paidAmount: number;
        creditDebtAmount: number;
        movements: StockMovement[];
      }
    >();

    const salesGroupedMap = new Map<string, StockMovement[]>();

    filteredMovements.forEach((m) => {
      // Group sales with invoice numbers or fallback to individual sales
      if (m.type === 'sale') {
        const key = m.invoiceNumber || `SALE-${m.id.slice(0, 8)}`;
        if (!salesGroupedMap.has(key)) {
          salesGroupedMap.set(key, []);
        }
        salesGroupedMap.get(key)!.push(m);
      } else if (m.type === 'restock' && initialTypeFilter === 'restock') {
        // For purchases, group by supplier invoice number if present
        const key = m.invoiceNumber || `PO-${m.id.slice(0, 8)}`;
        if (!map.has(key)) {
          map.set(key, {
            invoiceNumber: m.invoiceNumber || key,
            date: m.createdAt,
            customerName: m.supplierName || 'General Supplier',
            customerId: m.supplierId,
            paymentMethod: 'Bank / Cash',
            paymentStatus: 'Received',
            totalAmount: 0,
            paidAmount: 0,
            creditDebtAmount: 0,
            movements: [],
          });
        }
        const entry = map.get(key)!;
        entry.totalAmount += m.totalAmount || 0;
        entry.movements.push(m);
      }
    });

    salesGroupedMap.forEach((group, key) => {
      const first = group[0];
      const agg = aggregateSaleInvoiceMovements(group);
      map.set(key, {
        invoiceNumber: first.invoiceNumber || key,
        date: first.createdAt,
        customerName: first.customerName || 'Walk-in Customer',
        customerId: first.customerId,
        paymentMethod: agg.paymentMethod,
        paymentStatus: agg.paymentStatus,
        totalAmount: agg.netTotalAmount,
        paidAmount: agg.paidAmount,
        creditDebtAmount: agg.creditDebtAmount,
        movements: group,
      });
    });

    return Array.from(map.values()).sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );
  }, [filteredMovements, initialTypeFilter]);

  // Daily Summary Aggregations
  const dailySummaries = useMemo(() => {
    const map = new Map<
      string,
      {
        dateStr: string;
        dateLabel: string;
        count: number;
        totalQuantity: number;
        totalAmount: number;
        items: StockMovement[];
      }
    >();

    filteredMovements.forEach((m) => {
      const dateStr = extractDateString(m.createdAt);
      if (!dateStr) return;

      if (!map.has(dateStr)) {
        map.set(dateStr, {
          dateStr,
          dateLabel: formatNigerianDateLabel(dateStr, {
            weekday: 'short',
            year: 'numeric',
            month: 'short',
            day: 'numeric',
          }),
          count: 0,
          totalQuantity: 0,
          totalAmount: 0,
          items: [],
        });
      }

      const entry = map.get(dateStr)!;
      entry.count += 1;
      entry.totalQuantity += m.quantityChanged || 0;
      entry.totalAmount += m.totalAmount || 0;
      entry.items.push(m);
    });

    return Array.from(map.values()).sort((a, b) => b.dateStr.localeCompare(a.dateStr));
  }, [filteredMovements]);

  // Monthly Summary Aggregations
  const monthlySummaries = useMemo(() => {
    const map = new Map<
      string,
      {
        monthKey: string;
        monthLabel: string;
        count: number;
        totalQuantity: number;
        totalAmount: number;
      }
    >();

    filteredMovements.forEach((m) => {
      const dateStr = extractDateString(m.createdAt);
      if (!dateStr || dateStr.length < 7) return;
      const monthKey = dateStr.slice(0, 7);

      if (!map.has(monthKey)) {
        map.set(monthKey, {
          monthKey,
          monthLabel: formatNigerianDateLabel(`${monthKey}-01`, {
            year: 'numeric',
            month: 'long',
          }),
          count: 0,
          totalQuantity: 0,
          totalAmount: 0,
        });
      }

      const entry = map.get(monthKey)!;
      entry.count += 1;
      entry.totalQuantity += m.quantityChanged || 0;
      entry.totalAmount += m.totalAmount || 0;
    });

    return Array.from(map.values()).sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  }, [filteredMovements]);

  // Receipt Generation from Individual Movement or Invoice
  const handleViewReceiptForMovement = (m: StockMovement) => {
    if (m.type === 'restock') {
      let related = [m];
      if (m.invoiceNumber) {
        related = movements.filter((other) => other.type === 'restock' && other.invoiceNumber === m.invoiceNumber);
        if (related.length === 0) related = [m];
      }
      const purchaseItems: ReceiptLineItem[] = related.map((item) => {
        const qty = item.quantityChanged || 0;
        const unitPrice = item.purchaseCost || item.unitPrice || 0;
        const subtotal = item.totalAmount || qty * unitPrice;
        return {
          name: `${item.productName}${item.colour ? ` (${item.colour})` : ''}${item.sku ? ` [${item.sku}]` : ''}`,
          quantity: qty,
          unit: item.unit || 'pcs',
          unitPrice,
          subtotal,
        };
      });
      const totalCost = purchaseItems.reduce((sum, it) => sum + it.subtotal, 0);

      const receipt: ReceiptData = {
        id: m.invoiceNumber || `PO-${m.id.slice(0, 8).toUpperCase()}`,
        date: extractDateString(m.createdAt),
        time: formatNigerianTime(m.createdAt),
        amount: m.paidAmount !== undefined ? m.paidAmount : totalCost,
        paymentMethod: m.paymentMethod || 'Bank Transfer',
        description:
          related.length > 1
            ? `Multi-Item Purchase Intake (${related.length} items)`
            : `Purchase / Inward Stock: ${m.productName}`,
        customerName: m.supplierName || 'General Textile Supplier',
        customerId: m.supplierId || 'SUP-001',
        customerAddress: 'Main Warehouse / K/Arewa, Hadejia, Jigawa State, Nigeria',
        subtotalAmount: totalCost,
        totalPurchaseAmount: totalCost,
        previousBalance: 0,
        remainingBalance: m.creditDebtAmount || 0,
        source: 'Purchase Order & Inward Supply Ledger',
        productDetails: related
          .map(
            (item) =>
              `${item.productName}${item.colour ? ` (${item.colour})` : ''} - ${item.quantityChanged} ${item.unit || 'pcs'} @ ₦${(item.purchaseCost || item.unitPrice || 0).toLocaleString()} = ₦${(item.totalAmount || (item.quantityChanged * (item.purchaseCost || item.unitPrice || 0))).toLocaleString()}`
          )
          .join('\n'),
        items: purchaseItems,
        note: m.note || undefined,
        receiptType: 'purchase',
      };

      setReprintReceiptData(receipt);
      return;
    }

    let related = [m];
    if (m.invoiceNumber) {
      related = movements.filter((other) => other.type === 'sale' && other.invoiceNumber === m.invoiceNumber);
      if (related.length === 0) related = [m];
    }

    const cust = m.customerId ? customers.find((c) => c.id === m.customerId) || null : null;
    setReprintReceiptData(buildSaleReceiptFromMovements(related, cust));
  };

  const handleReprintInvoice = (inv: typeof invoiceSummaries[0]) => {
    const firstM = inv.movements[0];
    if (firstM?.type === 'restock') {
      const purchaseItems: ReceiptLineItem[] = inv.movements.map((m) => {
        const qty = m.quantityChanged || 0;
        const unitPrice = m.purchaseCost || m.unitPrice || 0;
        const subtotal = m.totalAmount || qty * unitPrice;
        return {
          name: `${m.productName}${m.colour ? ` (${m.colour})` : ''}${m.sku ? ` [${m.sku}]` : ''}`,
          quantity: qty,
          unit: m.unit || 'pcs',
          unitPrice,
          subtotal,
        };
      });
      const receipt: ReceiptData = {
        id: inv.invoiceNumber,
        date: extractDateString(inv.date),
        time: formatNigerianTime(inv.date),
        amount: inv.totalAmount,
        paymentMethod: firstM.paymentMethod || inv.paymentMethod || 'Bank Transfer',
        description: `Purchase Order: ${inv.invoiceNumber} (${inv.movements.length} items)`,
        customerName: inv.customerName,
        customerId: inv.customerId || 'SUP-001',
        subtotalAmount: inv.totalAmount,
        totalPurchaseAmount: inv.totalAmount,
        previousBalance: 0,
        remainingBalance: 0,
        source: 'Purchase Order & Inward Supply Ledger',
        productDetails: inv.movements
          .map(
            (m) =>
              `${m.productName}${m.colour ? ` (${m.colour})` : ''} - ${m.quantityChanged} ${m.unit || 'pcs'} @ ₦${(m.purchaseCost || m.unitPrice || 0).toLocaleString()} = ₦${(m.totalAmount || 0).toLocaleString()}`
          )
          .join('\n'),
        items: purchaseItems,
        note: firstM.note || undefined,
        receiptType: 'purchase',
      };
      setReprintReceiptData(receipt);
      return;
    }

    const cust = inv.customerId ? customers.find((c) => c.id === inv.customerId) || null : null;
    setReprintReceiptData(buildSaleReceiptFromMovements(inv.movements, cust, inv.invoiceNumber));
  };

  const handleEditInvoice = (inv: typeof invoiceSummaries[0]) => {
    const firstM = inv.movements[0];
    if (firstM?.type !== 'sale') return;
    const allInvoiceMovements = firstM.invoiceNumber
      ? movements.filter((m) => m.type === 'sale' && m.invoiceNumber === firstM.invoiceNumber)
      : inv.movements;
    const targetMovements = allInvoiceMovements.length > 0 ? allInvoiceMovements : inv.movements;
    setEditingInvoice({
      invoiceNumber: inv.invoiceNumber,
      createdAt: inv.date,
      movements: targetMovements,
      customerId: inv.customerId,
      customerName: inv.customerName,
    });
    setCreateInvoiceInitialMode('invoice');
    setIsCreateInvoiceOpen(true);
  };

  // CSV Export
  const exportCSV = () => {
    if (filteredMovements.length === 0) return;

    if (isSaleMode) {
      const headers = [
        'Date/Time',
        'Invoice / Ref No.',
        'Product Name',
        'SKU',
        'Quantity Sold',
        'Unit',
        'Unit Price (₦)',
        'Total Amount (₦)',
        'Customer Name',
        'Payment Method',
        'Payment Status',
        'Paid Amount (₦)',
        'Credit Debt (₦)',
        'Note',
      ];
      const rows = filteredMovements.map((m) => [
        `"${new Date(m.createdAt).toLocaleString()}"`,
        `"${(m.invoiceNumber || '—').replace(/"/g, '""')}"`,
        `"${m.productName.replace(/"/g, '""')}"`,
        `"${(m.sku || '').replace(/"/g, '""')}"`,
        m.quantityChanged,
        `"${m.unit || 'pcs'}"`,
        m.unitPrice || 0,
        m.totalAmount || 0,
        `"${(m.customerName || 'Walk-in Customer').replace(/"/g, '""')}"`,
        `"${m.paymentMethod || 'Cash'}"`,
        `"${m.paymentStatus || (m.isCreditSale ? 'Credit' : 'Paid')}"`,
        m.paidAmount || 0,
        m.creditDebtAmount || 0,
        `"${(m.note || '').replace(/"/g, '""')}"`,
      ]);

      const csvContent =
        'data:text/csv;charset=utf-8,' +
        [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
      const encodedUri = encodeURI(csvContent);
      const link = document.createElement('a');
      link.setAttribute('href', encodedUri);
      link.setAttribute('download', `SU_MAIZARE_Sales_${getNigerianTodayDate()}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } else {
      const headers = [
        'Date/Time',
        'Transaction Type',
        'Product Name',
        'SKU',
        'Quantity Changed',
        'Balance Before',
        'Balance After',
        'Unit',
        'Unit Cost (₦)',
        'Total Cost (₦)',
        'Supplier Name',
        'Invoice / Ref No.',
        'Notes',
      ];
      const rows = filteredMovements.map((m) => [
        `"${new Date(m.createdAt).toLocaleString()}"`,
        `"${m.type.toUpperCase()}"`,
        `"${m.productName.replace(/"/g, '""')}"`,
        `"${(m.sku || '').replace(/"/g, '""')}"`,
        m.quantityChanged,
        m.quantityBefore,
        m.quantityAfter,
        `"${m.unit || 'pcs'}"`,
        m.purchaseCost || m.unitPrice || 0,
        m.totalAmount || 0,
        `"${(m.supplierName || (m.type === 'restock' ? 'General Supplier' : '—')).replace(/"/g, '""')}"`,
        `"${(m.invoiceNumber || '—').replace(/"/g, '""')}"`,
        `"${(m.note || '').replace(/"/g, '""')}"`,
      ]);

      const csvContent =
        'data:text/csv;charset=utf-8,' +
        [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
      const encodedUri = encodeURI(csvContent);
      const link = document.createElement('a');
      link.setAttribute('href', encodedUri);
      link.setAttribute(
        'download',
        `SU_MAIZARE_Purchases_Ledger_${getNigerianTodayDate()}.csv`
      );
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  return (
    <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-200">
      {/* Toast Notification Banner */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-emerald-600 text-white px-5 py-3 rounded-2xl shadow-2xl flex items-center gap-3 animate-in slide-in-from-bottom-4 duration-300">
          <CheckCircle2 className="w-5 h-5 text-white shrink-0" />
          <span className="text-sm font-bold">{toastMessage}</span>
        </div>
      )}

      {/* Header Section: Titles, Brand Tag, Record Badge & Action Buttons */}
      <div className="bg-white dark:bg-[#0B132B] rounded-3xl p-5 sm:p-7 md:p-8 border border-slate-200 dark:border-navy-800 shadow-sm relative overflow-hidden flex flex-col xl:flex-row xl:items-center justify-between gap-5 transition-all">
        {/* Subtle royal gold accent banner */}
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-amber-500 via-amber-400 to-amber-600" />

        {/* Title, Badge & Subtitle */}
        <div className="space-y-1.5 min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span className="text-[10px] sm:text-xs font-black tracking-[0.2em] text-amber-600 dark:text-amber-400 uppercase">
              SU &amp; I MAIZARE
            </span>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
            <span className="text-[10px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              {isSaleMode
                ? 'Point of Sale & Audit Ledger'
                : isRestockMode
                ? 'Procurement & Inventory Inflow'
                : 'Stock Movements & Ledger'}
            </span>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 flex-wrap">
            <h1 className="text-2xl sm:text-3xl md:text-3xl font-black text-slate-900 dark:text-white tracking-tight uppercase">
              {pageTitle}
            </h1>
            <span className="px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 shrink-0">
              {filteredMovements.length} Records
            </span>
          </div>

          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-medium leading-relaxed max-w-3xl mt-1">
            {pageSubtitle}
          </p>
        </div>

        {/* Action Buttons Toolbar */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 shrink-0 mt-1 xl:mt-0">
          {isSaleMode ? (
            <>
              {/* Primary: Multi-Item Invoice */}
              <button
                type="button"
                onClick={() => {
                  setEditingInvoice(null);
                  setCreateInvoiceInitialMode('invoice');
                  setIsCreateInvoiceOpen(true);
                }}
                className="px-4 py-2.5 bg-gradient-to-r from-amber-500 via-amber-400 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-black rounded-xl text-xs sm:text-sm flex items-center gap-2 shadow-md shadow-amber-500/20 transition-all cursor-pointer min-h-[42px] active:scale-95 shrink-0"
              >
                <Plus className="w-4 h-4 stroke-[3]" />
                <span>+ Create Invoice (POS)</span>
              </button>

              {/* Add Debt Without Items */}
              <button
                type="button"
                onClick={() => {
                  setEditingInvoice(null);
                  setCreateInvoiceInitialMode('debt');
                  setIsCreateInvoiceOpen(true);
                }}
                className="px-4 py-2.5 bg-navy-900 hover:bg-navy-800 dark:bg-navy-950 dark:hover:bg-navy-800 text-amber-400 font-black rounded-xl text-xs sm:text-sm border-2 border-amber-500/70 flex items-center gap-2 shadow-md transition-all cursor-pointer min-h-[42px] active:scale-95 shrink-0"
              >
                <Banknote className="w-4 h-4 shrink-0" />
                <span>ADD DEBT WITHOUT ITEMS</span>
              </button>

              {/* Secondary: Quick Single Sale */}
              <button
                type="button"
                onClick={() => setIsSaleOpen(true)}
                className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-navy-800 dark:hover:bg-navy-700 text-slate-900 dark:text-slate-100 font-bold rounded-xl text-xs sm:text-sm border border-slate-200 dark:border-navy-700 flex items-center gap-2 transition-all cursor-pointer min-h-[42px] active:scale-95 shrink-0"
              >
                <ShoppingCart className="w-4 h-4 text-amber-500" />
                <span>Quick Sale</span>
              </button>

              {/* Return Stock */}
              <button
                type="button"
                onClick={() => setIsReturnOpen(true)}
                className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-navy-800 dark:hover:bg-navy-700 text-slate-900 dark:text-slate-100 font-bold rounded-xl text-xs sm:text-sm border border-slate-200 dark:border-navy-700 flex items-center gap-1.5 transition-all cursor-pointer min-h-[42px] active:scale-95 shrink-0"
              >
                <RotateCcw className="w-4 h-4 text-rose-500" />
                <span>Customer Return</span>
              </button>

              {/* Stock Adjustment */}
              <button
                type="button"
                onClick={() => setIsAdjustmentOpen(true)}
                className="px-3 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-navy-800 dark:hover:bg-navy-700 text-slate-900 dark:text-slate-100 font-bold rounded-xl text-xs sm:text-sm border border-slate-200 dark:border-navy-700 flex items-center gap-1.5 transition-all cursor-pointer min-h-[42px] active:scale-95 shrink-0"
              >
                <SlidersHorizontal className="w-4 h-4 text-slate-400" />
                <span>Adjust</span>
              </button>
            </>
          ) : isRestockMode ? (
            <>
              {/* Primary: Record Restock */}
              <button
                type="button"
                onClick={() => setIsRestockOpen(true)}
                className="px-4 py-2.5 bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-700 hover:to-emerald-800 text-white font-black rounded-xl text-xs sm:text-sm flex items-center gap-2 shadow-md shadow-emerald-900/20 transition-all cursor-pointer min-h-[42px] active:scale-95 shrink-0"
              >
                <PackagePlus className="w-4 h-4 text-emerald-200" />
                <span>+ Record Restock / PO</span>
              </button>

              {/* Print Today's Purchases Report */}
              <button
                type="button"
                onClick={() => setIsDailyPurchaseReportOpen(true)}
                className="px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black rounded-xl text-xs sm:text-sm flex items-center gap-2 shadow-md shadow-amber-500/20 transition-all cursor-pointer min-h-[42px] active:scale-95 shrink-0"
              >
                <Printer className="w-4 h-4" />
                <span>Print Today's Purchases</span>
              </button>

              {/* Stock Adjustment */}
              <button
                type="button"
                onClick={() => setIsAdjustmentOpen(true)}
                className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-navy-800 dark:hover:bg-navy-700 text-slate-900 dark:text-slate-100 font-bold rounded-xl text-xs sm:text-sm border border-slate-200 dark:border-navy-700 flex items-center gap-1.5 transition-all cursor-pointer min-h-[42px] active:scale-95 shrink-0"
              >
                <SlidersHorizontal className="w-4 h-4 text-slate-400" />
                <span>Stock Audit Adjust</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setEditingInvoice(null);
                  setCreateInvoiceInitialMode('invoice');
                  setIsCreateInvoiceOpen(true);
                }}
                className="px-4 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-black rounded-xl text-xs sm:text-sm flex items-center gap-1.5 cursor-pointer min-h-[42px] active:scale-95 shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>+ Invoice Sale</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingInvoice(null);
                  setCreateInvoiceInitialMode('debt');
                  setIsCreateInvoiceOpen(true);
                }}
                className="px-4 py-2.5 bg-navy-900 hover:bg-navy-800 text-amber-400 font-black rounded-xl text-xs sm:text-sm border-2 border-amber-500/70 flex items-center gap-1.5 cursor-pointer min-h-[42px] active:scale-95 shrink-0"
              >
                <Banknote className="w-4 h-4" />
                <span>ADD DEBT WITHOUT ITEMS</span>
              </button>
              <button
                type="button"
                onClick={() => setIsRestockOpen(true)}
                className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs sm:text-sm flex items-center gap-1.5 cursor-pointer min-h-[42px] active:scale-95 shrink-0"
              >
                <PackagePlus className="w-4 h-4" />
                <span>+ Restock</span>
              </button>
            </>
          )}

          {/* Export CSV */}
          <button
            type="button"
            onClick={exportCSV}
            disabled={filteredMovements.length === 0}
            className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-navy-800 dark:hover:bg-navy-700 text-slate-900 dark:text-slate-100 font-bold rounded-xl text-xs sm:text-sm border border-slate-200 dark:border-navy-700 flex items-center gap-1.5 transition-all disabled:opacity-50 cursor-pointer min-h-[42px] active:scale-95 shrink-0"
            title="Download CSV Spreadsheet"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-500" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Executive KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-6">
        {/* Card 1: Today */}
        <div className="bg-white dark:bg-navy-900 p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-navy-800 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {isSaleMode ? "Today's Sales" : isRestockMode ? "Today's Restocks" : 'Today'}
            </span>
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isSaleMode
                  ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20'
                  : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
              }`}
            >
              {isSaleMode ? <ShoppingCart className="w-5 h-5" /> : <PackagePlus className="w-5 h-5" />}
            </div>
          </div>
          <div>
            <div className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white font-mono tabular-nums leading-none">
              ₦{metrics.todayTotal.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-2 block font-bold">
              {metrics.todayCount} transactions logged today
            </span>
          </div>
        </div>

        {/* Card 2: This Week */}
        <div className="bg-white dark:bg-navy-900 p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-navy-800 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
              This Week
            </span>
            <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 flex items-center justify-center shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
          </div>
          <div>
            <div className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white font-mono tabular-nums leading-none">
              ₦{metrics.weekTotal.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-2 block font-bold">
              Monday — Sunday
            </span>
          </div>
        </div>

        {/* Card 3: This Month */}
        <div className="bg-white dark:bg-navy-900 p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-navy-800 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
              This Month
            </span>
            <div className="w-10 h-10 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20 flex items-center justify-center shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
          <div>
            <div className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white font-mono tabular-nums leading-none">
              ₦{metrics.monthTotal.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-2 block font-bold">
              {formatNigerianDateLabel(todayStr, { month: 'long', year: 'numeric' })}
            </span>
          </div>
        </div>

        {/* Card 4: All-Time Outturn */}
        <div className="bg-white dark:bg-navy-900 p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-navy-800 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {isSaleMode ? 'Total Gross Sales' : isRestockMode ? 'Total Purchases Outlay' : 'All-Time Volume'}
            </span>
            <div className="w-10 h-10 rounded-xl bg-slate-500/10 text-slate-700 dark:text-slate-300 border border-slate-500/20 flex items-center justify-center shrink-0">
              <Boxes className="w-5 h-5" />
            </div>
          </div>
          <div>
            <div className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white font-mono tabular-nums leading-none">
              ₦{metrics.allTimeTotal.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-2 block font-bold">
              {metrics.allTimeUnits.toLocaleString()} units • {metrics.recordCount} total entries
            </span>
          </div>
        </div>
      </div>

      {/* Main Ledger Card Container */}
      <div className="bg-white dark:bg-navy-900 rounded-3xl border border-slate-200 dark:border-navy-800 shadow-sm overflow-hidden">
        {/* Navigation Tabs Bar: Log, Invoice History, Daily, Monthly */}
        <div className="p-4 sm:p-6 border-b border-slate-100 dark:border-navy-800 bg-slate-50/70 dark:bg-navy-950/60 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
          <div className="inline-flex rounded-2xl bg-slate-200/80 dark:bg-navy-900 p-1.5 border border-slate-300/60 dark:border-navy-800 self-start sm:self-auto overflow-x-auto max-w-full">
            <button
              type="button"
              onClick={() => {
                setViewMode('log');
                setCurrentPage(1);
              }}
              className={`px-4 sm:px-5 py-2 rounded-xl text-xs sm:text-sm font-extrabold transition-all cursor-pointer whitespace-nowrap flex items-center gap-2 ${
                viewMode === 'log'
                  ? 'bg-white dark:bg-navy-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <History className="w-4 h-4 text-amber-500" />
              <span>Transactions Log</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setViewMode('invoice');
                setCurrentPage(1);
              }}
              className={`px-4 sm:px-5 py-2 rounded-xl text-xs sm:text-sm font-extrabold transition-all cursor-pointer whitespace-nowrap flex items-center gap-2 ${
                viewMode === 'invoice'
                  ? 'bg-white dark:bg-navy-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Receipt className="w-4 h-4 text-amber-500" />
              <span>Invoice History ({invoiceSummaries.length})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setViewMode('daily');
                setCurrentPage(1);
              }}
              className={`px-4 sm:px-5 py-2 rounded-xl text-xs sm:text-sm font-extrabold transition-all cursor-pointer whitespace-nowrap flex items-center gap-2 ${
                viewMode === 'daily'
                  ? 'bg-white dark:bg-navy-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Calendar className="w-4 h-4 text-amber-500" />
              <span>Daily Breakdown</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setViewMode('monthly');
                setCurrentPage(1);
              }}
              className={`px-4 sm:px-5 py-2 rounded-xl text-xs sm:text-sm font-extrabold transition-all cursor-pointer whitespace-nowrap flex items-center gap-2 ${
                viewMode === 'monthly'
                  ? 'bg-white dark:bg-navy-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <TrendingUp className="w-4 h-4 text-amber-500" />
              <span>Monthly Summary</span>
            </button>
          </div>

          {/* Quick Stats or Refresh */}
          <div className="flex items-center gap-2 self-end sm:self-auto">
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setTimeout(() => setLoading(false), 300);
              }}
              className="p-2.5 rounded-xl border border-slate-200 dark:border-navy-800 bg-white dark:bg-navy-900 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-navy-800 transition-colors cursor-pointer"
              title="Refresh ledger"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-amber-500' : ''}`} />
            </button>
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="p-4 sm:p-6 border-b border-slate-100 dark:border-navy-800 bg-white dark:bg-navy-900 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 sm:gap-4">
            {/* Search Input */}
            <div className="md:col-span-4 relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                <Search className="w-4 h-4" />
              </div>
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder={
                  isSaleMode
                    ? 'Search product, invoice #, customer...'
                    : isRestockMode
                    ? 'Search product, supplier, ref #...'
                    : 'Search transaction records...'
                }
                className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-xl sm:rounded-2xl pl-10 pr-9 py-2.5 sm:py-3 text-xs sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/30 font-medium"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Product Selector Filter */}
            <div className="md:col-span-3">
              <select
                value={selectedProductId}
                onChange={(e) => {
                  setSelectedProductId(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-xl sm:rounded-2xl px-3.5 py-2.5 sm:py-3 text-xs sm:text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/30 font-semibold cursor-pointer"
              >
                <option value="all">All Products ({products.length})</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} {p.colour ? `(${p.colour})` : ''} — Stock: {p.quantity} {p.unit}
                  </option>
                ))}
              </select>
            </div>

            {/* Payment Method Filter (for sales) or Type Filter (for all) */}
            {isSaleMode ? (
              <div className="md:col-span-2">
                <select
                  value={selectedPaymentMethod}
                  onChange={(e) => {
                    setSelectedPaymentMethod(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-xl sm:rounded-2xl px-3.5 py-2.5 sm:py-3 text-xs sm:text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/30 font-semibold cursor-pointer"
                >
                  <option value="all">All Payments</option>
                  <option value="Cash">Cash</option>
                  <option value="Transfer">Bank Transfer</option>
                  <option value="POS">POS Terminal</option>
                  <option value="Credit">Credit / Debt</option>
                </select>
              </div>
            ) : (
              <div className="md:col-span-2">
                <select
                  value={typeFilter}
                  onChange={(e) => {
                    setTypeFilter(e.target.value as any);
                    setCurrentPage(1);
                  }}
                  className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-xl sm:rounded-2xl px-3.5 py-2.5 sm:py-3 text-xs sm:text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/30 font-semibold cursor-pointer"
                >
                  <option value="all">All Movement Types</option>
                  <option value="sale">Sales</option>
                  <option value="restock">Restocks / Purchases</option>
                  <option value="adjustment">Stock Adjustments</option>
                  <option value="return">Customer Returns</option>
                </select>
              </div>
            )}

            {/* Date Quick Filter Pills */}
            <div className="md:col-span-3 flex items-center gap-1 overflow-x-auto pb-1 md:pb-0">
              {(['all', 'today', 'yesterday', 'week', 'month', 'year', 'custom'] as const).map((df) => (
                <button
                  key={df}
                  type="button"
                  onClick={() => {
                    setDateFilter(df);
                    setCurrentPage(1);
                  }}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold capitalize transition-all whitespace-nowrap cursor-pointer ${
                    dateFilter === df
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'bg-slate-100 dark:bg-navy-950 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {df === 'all'
                    ? 'All'
                    : df === 'week'
                    ? 'Week'
                    : df === 'month'
                    ? 'Month'
                    : df === 'year'
                    ? 'Year'
                    : df}
                </button>
              ))}
            </div>
          </div>

          {/* Custom Date Range Picker Row (when custom is active) */}
          {dateFilter === 'custom' && (
            <div className="p-3 bg-slate-50 dark:bg-navy-950 rounded-2xl border border-slate-200 dark:border-navy-800 flex flex-wrap items-center gap-3">
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <CalendarRange className="w-4 h-4 text-amber-500" />
                Custom Date Range:
              </span>
              <div className="flex items-center gap-2">
                <label className="text-xs text-slate-500">From:</label>
                <input
                  type="date"
                  value={customStartDate}
                  onChange={(e) => setCustomStartDate(e.target.value)}
                  className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 rounded-lg px-2.5 py-1 text-xs text-slate-800 dark:text-white"
                />
              </div>
              <div className="flex items-center gap-2">
                <label className="text-xs text-slate-500">To:</label>
                <input
                  type="date"
                  value={customEndDate}
                  onChange={(e) => setCustomEndDate(e.target.value)}
                  className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 rounded-lg px-2.5 py-1 text-xs text-slate-800 dark:text-white"
                />
              </div>
              {(customStartDate || customEndDate) && (
                <button
                  type="button"
                  onClick={() => {
                    setCustomStartDate('');
                    setCustomEndDate('');
                  }}
                  className="text-xs text-amber-600 dark:text-amber-400 font-bold hover:underline"
                >
                  Reset dates
                </button>
              )}
            </div>
          )}
        </div>

        {/* Error Alert if any */}
        {error && (
          <div className="p-4 m-4 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-2xl text-rose-700 dark:text-rose-300 text-xs sm:text-sm flex items-center gap-2">
            <AlertCircle className="w-5 h-5 text-rose-500 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Loading Spinner */}
        {loading ? (
          <div className="py-24 flex flex-col items-center justify-center text-slate-400 gap-3">
            <RefreshCw className="w-8 h-8 animate-spin text-amber-500" />
            <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
              Loading transactions from Firestore...
            </p>
          </div>
        ) : filteredMovements.length === 0 ? (
          /* Empty State */
          <div className="py-20 px-4 text-center">
            <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-slate-100 dark:bg-navy-950 flex items-center justify-center text-slate-400">
              {isSaleMode ? <ShoppingCart className="w-8 h-8" /> : <PackagePlus className="w-8 h-8" />}
            </div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              No transactions match your search
            </h3>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1 mb-6">
              {isSaleMode
                ? 'No sales records found with current filters. Click below to record your first sale.'
                : isRestockMode
                ? 'No restock records found with current filters. Click below to record incoming stock.'
                : 'No inventory audit movements found matching your criteria.'}
            </p>
            {isSaleMode ? (
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setEditingInvoice(null);
                    setCreateInvoiceInitialMode('invoice');
                    setIsCreateInvoiceOpen(true);
                  }}
                  className="px-6 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded-xl text-xs sm:text-sm inline-flex items-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>+ Create Sale Invoice</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingInvoice(null);
                    setCreateInvoiceInitialMode('debt');
                    setIsCreateInvoiceOpen(true);
                  }}
                  className="px-6 py-2.5 bg-navy-900 hover:bg-navy-800 text-amber-400 border border-amber-500/70 font-black rounded-xl text-xs sm:text-sm inline-flex items-center gap-2 cursor-pointer"
                >
                  <Banknote className="w-4 h-4" />
                  <span>ADD DEBT WITHOUT ITEMS</span>
                </button>
              </div>
            ) : isRestockMode ? (
              <button
                type="button"
                onClick={() => setIsRestockOpen(true)}
                className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs sm:text-sm inline-flex items-center gap-2 cursor-pointer"
              >
                <PackagePlus className="w-4 h-4" />
                <span>+ Record Restock</span>
              </button>
            ) : null}
          </div>
        ) : (
          <>
            {/* VIEW 1: TRANSACTIONS LOG VIEW */}
            {viewMode === 'log' && (
              <div>
                {/* Desktop View Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-navy-800 bg-slate-50 dark:bg-navy-950/70 text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        <th className="py-3.5 px-4 sm:px-6">Date & Time</th>
                        <th className="py-3.5 px-4">Product Details</th>
                        <th className="py-3.5 px-4">Type</th>
                        <th className="py-3.5 px-4 text-center">Qty & Balance</th>
                        <th className="py-3.5 px-4 text-right">Unit Price</th>
                        <th className="py-3.5 px-4 text-right">Total (₦)</th>
                        <th className="py-3.5 px-4">Party / Note</th>
                        <th className="py-3.5 px-4 text-center">Payment</th>
                        <th className="py-3.5 px-4 sm:px-6 text-center">Receipt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-navy-800/80 text-xs sm:text-sm">
                      {paginatedMovements.map((m) => {
                        const isSale = m.type === 'sale';
                        const isRestock = m.type === 'restock';
                        const isAdjustment = m.type === 'adjustment';
                        const isReturn = m.type === 'return';

                        return (
                          <tr
                            key={m.id}
                            className="hover:bg-slate-50/70 dark:hover:bg-navy-800/40 transition-colors"
                          >
                            {/* Date */}
                            <td className="py-3.5 px-4 sm:px-6 whitespace-nowrap">
                              <div className="font-bold text-slate-900 dark:text-white">
                                {formatNigerianDateLabel(m.createdAt, {
                                  month: 'short',
                                  day: 'numeric',
                                  year: 'numeric',
                                })}
                              </div>
                              <div className="text-[11px] text-slate-400 font-medium">
                                {formatNigerianTime(m.createdAt)}
                              </div>
                            </td>

                            {/* Product */}
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 overflow-hidden shrink-0 flex items-center justify-center">
                                  {m.imageUrl ? (
                                    <img
                                      src={m.imageUrl}
                                      alt={m.productName}
                                      className="w-full h-full object-cover"
                                      onError={(e) => {
                                        e.currentTarget.style.display = 'none';
                                      }}
                                    />
                                  ) : (
                                    <ImageIcon className="w-5 h-5 text-slate-400" />
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <span className="font-bold text-slate-900 dark:text-white block truncate max-w-xs">
                                    {m.productName}
                                  </span>
                                  <div className="flex items-center gap-2 mt-0.5">
                                    {m.colour && (
                                      <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                                        {m.colour}
                                      </span>
                                    )}
                                    {m.sku && (
                                      <span className="font-mono text-[10px] bg-slate-100 dark:bg-navy-950 text-slate-600 dark:text-slate-400 px-1.5 py-0.5 rounded border border-slate-200 dark:border-navy-800 font-bold">
                                        {m.sku}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </td>

                            {/* Type Pill */}
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider ${
                                  isSale
                                    ? 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border border-rose-500/20'
                                    : isRestock
                                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20'
                                    : isReturn
                                    ? 'bg-blue-500/10 text-blue-700 dark:text-blue-400 border border-blue-500/20'
                                    : 'bg-purple-500/10 text-purple-700 dark:text-purple-400 border border-purple-500/20'
                                }`}
                              >
                                {isSale && <ArrowDownRight className="w-3 h-3" />}
                                {isRestock && <ArrowUpRight className="w-3 h-3" />}
                                {isReturn && <RotateCcw className="w-3 h-3" />}
                                {isAdjustment && <SlidersHorizontal className="w-3 h-3" />}
                                <span>{m.type}</span>
                              </span>
                            </td>

                            {/* Qty & Balance */}
                            <td className="py-3.5 px-4 text-center whitespace-nowrap">
                              <div
                                className={`font-mono font-black text-sm ${
                                  isSale
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : isRestock
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-slate-800 dark:text-slate-200'
                                }`}
                              >
                                {isSale ? '-' : '+'}{m.quantityChanged} {m.unit || 'pcs'}
                              </div>
                              <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                                {m.quantityBefore} → {m.quantityAfter}
                              </div>
                            </td>

                            {/* Unit Price */}
                            <td className="py-3.5 px-4 text-right font-mono text-xs font-bold text-slate-600 dark:text-slate-400 whitespace-nowrap">
                              ₦{(m.unitPrice || m.purchaseCost || 0).toLocaleString()}
                            </td>

                            {/* Total Amount */}
                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                              <span className="font-mono font-black text-slate-900 dark:text-white tabular-nums">
                                ₦{Number(m.totalAmount || 0).toLocaleString(undefined, {
                                  minimumFractionDigits: 0,
                                  maximumFractionDigits: 0,
                                })}
                              </span>
                            </td>

                            {/* Party & Notes */}
                            <td className="py-3.5 px-4">
                              <div className="min-w-0 max-w-xs">
                                {isSale ? (
                                  <div className="font-semibold text-slate-900 dark:text-white truncate">
                                    {m.customerName || 'Walk-in Customer'}
                                  </div>
                                ) : isRestock ? (
                                  <div className="font-semibold text-emerald-600 dark:text-emerald-400 truncate">
                                    {m.supplierName || 'General Supplier'}
                                  </div>
                                ) : null}
                                {m.invoiceNumber && (
                                  <div className="text-[10px] text-slate-400 font-mono">
                                    Ref: {m.invoiceNumber}
                                  </div>
                                )}
                                {m.note && (
                                  <div className="text-[11px] text-slate-500 italic truncate mt-0.5">
                                    "{m.note}"
                                  </div>
                                )}
                              </div>
                            </td>

                            {/* Payment */}
                            <td className="py-3.5 px-4 text-center whitespace-nowrap">
                              {isSale ? (
                                <span className="inline-block px-2.5 py-0.5 rounded-lg text-[11px] font-bold bg-slate-100 dark:bg-navy-950 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-navy-800">
                                  {m.paymentMethod || 'Cash'}
                                </span>
                              ) : (
                                <span className="text-slate-400 text-xs">—</span>
                              )}
                            </td>

                            {/* Receipt Action */}
                            <td className="py-3.5 px-4 sm:px-6 text-center whitespace-nowrap">
                              {(isSale || isRestock) ? (
                                <button
                                  type="button"
                                  onClick={() => handleViewReceiptForMovement(m)}
                                  className="px-3 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 rounded-lg text-xs font-bold flex items-center gap-1.5 mx-auto transition-colors cursor-pointer"
                                  title={isRestock ? 'View Purchase Invoice' : 'Reprint Receipt'}
                                >
                                  <Printer className="w-3.5 h-3.5" />
                                  <span>{isRestock ? 'PO Invoice' : 'Receipt'}</span>
                                </button>
                              ) : (
                                <span className="text-slate-400 text-xs font-mono">
                                  {m.invoiceNumber || '—'}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile View: High-Fidelity Responsive Card List */}
                <div className="block md:hidden divide-y divide-slate-100 dark:divide-navy-800">
                  {paginatedMovements.map((m) => {
                    const isSale = m.type === 'sale';
                    const isRestock = m.type === 'restock';

                    return (
                      <div key={m.id} className="p-4 space-y-3">
                        {/* Row 1: Product, SKU and Type Badge */}
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 overflow-hidden shrink-0 flex items-center justify-center">
                              {m.imageUrl ? (
                                <img
                                  src={m.imageUrl}
                                  alt={m.productName}
                                  className="w-full h-full object-cover"
                                  onError={(e) => {
                                    e.currentTarget.style.display = 'none';
                                  }}
                                />
                              ) : (
                                <ImageIcon className="w-5 h-5 text-slate-400" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <h4 className="font-black text-sm text-slate-900 dark:text-white truncate">
                                {m.productName}
                              </h4>
                              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                                {m.colour && (
                                  <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                                    {m.colour}
                                  </span>
                                )}
                                {m.sku && (
                                  <span className="font-mono text-[10px] bg-slate-100 dark:bg-navy-950 text-slate-600 dark:text-slate-400 px-1.5 py-0.5 rounded border border-slate-200 dark:border-navy-800 font-bold">
                                    {m.sku}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <span
                            className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider ${
                              isSale
                                ? 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border border-rose-500/20'
                                : isRestock
                                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20'
                                : 'bg-slate-500/10 text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {isSale && <ArrowDownRight className="w-3 h-3" />}
                            {isRestock && <ArrowUpRight className="w-3 h-3" />}
                            <span>{m.type}</span>
                          </span>
                        </div>

                        {/* Row 2: Quantity & Financial Amount */}
                        <div className="bg-slate-50 dark:bg-navy-950/70 p-3 rounded-2xl border border-slate-100 dark:border-navy-800/80 flex items-center justify-between">
                          <div>
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                              Quantity & Balance
                            </span>
                            <div
                              className={`font-mono font-black text-base mt-0.5 ${
                                isSale
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : isRestock
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-900 dark:text-white'
                              }`}
                            >
                              {isSale ? '-' : '+'}{m.quantityChanged} {m.unit || 'pcs'}
                            </div>
                            <span className="text-[10px] text-slate-500 font-mono">
                              Stock: {m.quantityBefore} → {m.quantityAfter}
                            </span>
                          </div>

                          <div className="text-right">
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                              Total Value
                            </span>
                            <div className="font-mono font-black text-lg text-slate-900 dark:text-white tabular-nums mt-0.5">
                              ₦{Number(m.totalAmount || 0).toLocaleString()}
                            </div>
                            <span className="text-[10px] text-slate-500 font-mono">
                              @ ₦{(m.unitPrice || m.purchaseCost || 0).toLocaleString()} / {m.unit || 'pcs'}
                            </span>
                          </div>
                        </div>

                        {/* Row 3: Meta details, Party & Receipt button */}
                        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 pt-1">
                          <div className="min-w-0 pr-2">
                            <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                              {isSale ? (
                                <span className="flex items-center gap-1">
                                  <User className="w-3.5 h-3.5 text-slate-400" />
                                  {m.customerName || 'Walk-in Customer'}
                                </span>
                              ) : isRestock ? (
                                <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                                  <Building2 className="w-3.5 h-3.5" />
                                  {m.supplierName || 'General Supplier'}
                                </span>
                              ) : (
                                <span>{m.note || 'Audit Adjustment'}</span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1.5">
                              <Clock className="w-3 h-3" />
                              <span>{formatNigerianDateLabel(m.createdAt, { year: 'numeric', month: 'short', day: 'numeric' })} {formatNigerianTime(m.createdAt)}</span>
                              {m.paymentMethod && (
                                <>
                                  <span>•</span>
                                  <span className="font-bold text-amber-600 dark:text-amber-400">{m.paymentMethod}</span>
                                </>
                              )}
                            </div>
                          </div>

                          {(isSale || isRestock) && (
                            <button
                              type="button"
                              onClick={() => handleViewReceiptForMovement(m)}
                              className="px-3.5 py-2 bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/20 rounded-xl text-xs font-black flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer min-h-[36px]"
                              title={isRestock ? 'View Purchase Invoice' : 'Reprint Receipt'}
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>{isRestock ? 'PO Invoice' : 'Receipt'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Pagination Toolbar */}
                {totalPages > 1 && (
                  <div className="p-4 sm:p-6 border-t border-slate-100 dark:border-navy-800 bg-slate-50/50 dark:bg-navy-950/40 flex items-center justify-between gap-4">
                    <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                      Showing {(currentPage - 1) * itemsPerPage + 1} to{' '}
                      {Math.min(currentPage * itemsPerPage, filteredMovements.length)} of{' '}
                      {filteredMovements.length} records
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
                        disabled={currentPage === 1}
                        className="p-2 rounded-xl border border-slate-200 dark:border-navy-800 bg-white dark:bg-navy-900 text-slate-700 dark:text-slate-300 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-navy-800 cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <span className="text-xs font-bold text-slate-900 dark:text-white px-2">
                        {currentPage} / {totalPages}
                      </span>
                      <button
                        type="button"
                        onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
                        disabled={currentPage === totalPages}
                        className="p-2 rounded-xl border border-slate-200 dark:border-navy-800 bg-white dark:bg-navy-900 text-slate-700 dark:text-slate-300 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-navy-800 cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* VIEW 2: INVOICE HISTORY VIEW */}
            {viewMode === 'invoice' && (
              <div className="p-4 sm:p-6 space-y-4">
                {invoiceSummaries.length === 0 ? (
                  <div className="py-16 text-center text-slate-400">
                    <Receipt className="w-12 h-12 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                    <p className="font-bold text-slate-700 dark:text-slate-300">
                      No invoices found
                    </p>
                    <p className="text-xs mt-1">
                      Invoices recorded through POS will be summarized here with item breakdowns.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {invoiceSummaries.map((inv) => {
                      const isExpanded = expandedInvoiceId === inv.invoiceNumber;

                      return (
                        <div
                          key={inv.invoiceNumber}
                          className="bg-white dark:bg-navy-950 p-4 sm:p-6 rounded-2xl border border-slate-200 dark:border-navy-800 shadow-sm transition-all"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono font-black text-base text-slate-900 dark:text-white">
                                  #{inv.invoiceNumber}
                                </span>
                                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                                  {inv.paymentMethod}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                    inv.paymentStatus === 'Paid'
                                      ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                                      : 'bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300'
                                  }`}
                                >
                                  {inv.paymentStatus}
                                </span>
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-2 flex-wrap">
                                <span>{new Date(inv.date).toLocaleString()}</span>
                                <span>•</span>
                                <span className="font-semibold text-slate-700 dark:text-slate-200">
                                  {inv.customerName}
                                </span>
                                <span>•</span>
                                <span>{inv.movements.length} item(s)</span>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-end gap-2.5 sm:gap-3 self-end sm:self-auto">
                              <div className="text-right">
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                                  Invoice Total
                                </span>
                                <span className="text-lg sm:text-xl font-black font-mono text-slate-900 dark:text-white tabular-nums">
                                  ₦{inv.totalAmount.toLocaleString()}
                                </span>
                              </div>

                              {inv.movements[0]?.type === 'sale' && (
                                <button
                                  type="button"
                                  onClick={() => handleEditInvoice(inv)}
                                  className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-navy-800 dark:hover:bg-navy-700 text-slate-900 dark:text-white border border-slate-200 dark:border-navy-700 font-bold rounded-xl text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                                  title="Edit Invoice Items & Totals"
                                >
                                  <Edit2 className="w-3.5 h-3.5 text-amber-500" />
                                  <span>Edit</span>
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => handleReprintInvoice(inv)}
                                className="px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black rounded-xl text-xs flex items-center gap-1.5 transition-colors cursor-pointer shadow-sm"
                              >
                                <Printer className="w-4 h-4" />
                                <span>Reprint</span>
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedInvoiceId(isExpanded ? null : inv.invoiceNumber)
                                }
                                className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-navy-800 transition-colors"
                                aria-label="Toggle item details"
                              >
                                {isExpanded ? (
                                  <ChevronUp className="w-5 h-5" />
                                ) : (
                                  <ChevronDown className="w-5 h-5" />
                                )}
                              </button>
                            </div>
                          </div>

                          {/* Expanded Line Items */}
                          {isExpanded && (
                            <div className="mt-4 pt-4 border-t border-slate-100 dark:border-navy-800 space-y-2">
                              <h5 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                                Invoice Line Items
                              </h5>
                              <div className="divide-y divide-slate-100 dark:divide-navy-900">
                                {inv.movements.map((item, idx) => (
                                  <div
                                    key={idx}
                                    className="py-2 flex items-center justify-between text-xs"
                                  >
                                    <div className="flex items-center gap-2">
                                      <span className="font-bold text-slate-800 dark:text-slate-200">
                                        {item.productName}
                                      </span>
                                      {item.colour && (
                                        <span className="text-slate-400">({item.colour})</span>
                                      )}
                                      <span className="text-slate-500 font-mono">
                                        × {item.quantityChanged} {item.unit || 'pcs'}
                                      </span>
                                    </div>
                                    <div className="font-mono font-bold text-slate-900 dark:text-white">
                                      ₦{(item.totalAmount || 0).toLocaleString()}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* VIEW 3: DAILY BREAKDOWN VIEW */}
            {viewMode === 'daily' && (
              <div className="p-4 sm:p-6 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {dailySummaries.map((ds) => (
                    <div
                      key={ds.dateStr}
                      className="bg-white dark:bg-navy-950 p-5 rounded-2xl border border-slate-200 dark:border-navy-800 shadow-sm space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-sm text-slate-900 dark:text-white">
                          {ds.dateLabel}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-amber-500/10 text-amber-600 dark:text-amber-400">
                          {ds.count} events
                        </span>
                      </div>
                      <div className="pt-2 border-t border-slate-100 dark:border-navy-800 flex items-center justify-between">
                        <div>
                          <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">
                            Volume
                          </span>
                          <span className="font-mono font-bold text-slate-700 dark:text-slate-300 text-sm">
                            {ds.totalQuantity} units
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">
                            Total Value
                          </span>
                          <span className="font-mono font-black text-slate-900 dark:text-white text-base">
                            ₦{ds.totalAmount.toLocaleString()}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* VIEW 4: MONTHLY SUMMARY VIEW */}
            {viewMode === 'monthly' && (
              <div className="p-4 sm:p-6 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {monthlySummaries.map((ms) => (
                    <div
                      key={ms.monthKey}
                      className="bg-white dark:bg-navy-950 p-6 rounded-2xl border border-slate-200 dark:border-navy-800 shadow-sm flex items-center justify-between"
                    >
                      <div>
                        <h4 className="font-black text-lg text-slate-900 dark:text-white">
                          {ms.monthLabel}
                        </h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                          {ms.count} transactions • {ms.totalQuantity.toLocaleString()} units
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="text-xs font-bold text-slate-400 uppercase tracking-wider block">
                          Net Outturn
                        </span>
                        <span className="text-2xl font-black font-mono text-amber-600 dark:text-amber-400">
                          ₦{ms.totalAmount.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* ALL MODALS INTEGRATED */}
      {/* 1. Quick Single Sale Modal */}
      <RecordSaleModal
        isOpen={isSaleOpen}
        onClose={() => setIsSaleOpen(false)}
        product={null}
        products={products}
        customers={customers}
        userId={userId}
        onSaleCompleted={async (input) => {
          setActionLoading(true);
          try {
            const receipt = await executeSaleTransaction(userId, input);
            setIsSaleOpen(false);
            setCreatedReceiptData(receipt);
            showToast('Sale recorded successfully!');
          } catch (err: any) {
            throw err;
          } finally {
            setActionLoading(false);
          }
        }}
        loading={actionLoading}
      />

      {/* 2. Full Multi-Item POS Invoice Modal */}
      <CreateInvoiceModal
        isOpen={isCreateInvoiceOpen}
        onClose={() => {
          setIsCreateInvoiceOpen(false);
          setEditingInvoice(null);
        }}
        products={products}
        customers={customers}
        userId={userId}
        initialMode={createInvoiceInitialMode}
        editingInvoice={editingInvoice}
        onSaleSuccess={(receipt) => {
          const wasEditing = Boolean(editingInvoice);
          setIsCreateInvoiceOpen(false);
          setEditingInvoice(null);
          setCreatedReceiptData(receipt);
          showToast(
            wasEditing
              ? `Invoice #${receipt.id} updated successfully!`
              : 'Sale invoice recorded successfully!'
          );
        }}
        onDebtSuccess={(info) => {
          setIsCreateInvoiceOpen(false);
          setEditingInvoice(null);
          showToast(
            `₦${info.amount.toLocaleString()} debt added to ${info.customerName}. New balance: ₦${info.newBalance.toLocaleString()}`
          );
        }}
      />

      {/* 3. Record Restock / Purchase Modal */}
      <RecordRestockModal
        isOpen={isRestockOpen}
        onClose={() => setIsRestockOpen(false)}
        product={null}
        products={products}
        suppliers={suppliers}
        onRestockCompleted={async (input) => {
          setActionLoading(true);
          try {
            await executeRestockTransaction(userId, input);
            setIsRestockOpen(false);
            showToast('Incoming stock recorded successfully!');
          } catch (err: any) {
            throw err;
          } finally {
            setActionLoading(false);
          }
        }}
        onQuickCreateSupplier={async (supInput: SupplierInput) => {
          const newSup = await createSupplierRecord(userId, supInput);
          return newSup;
        }}
        loading={actionLoading}
      />

      {/* 4. Stock Adjustment Modal */}
      <StockAdjustmentModal
        isOpen={isAdjustmentOpen}
        onClose={() => setIsAdjustmentOpen(false)}
        products={products}
        onAdjustmentCompleted={async (input) => {
          setActionLoading(true);
          try {
            await executeAdjustmentTransaction(userId, input);
            setIsAdjustmentOpen(false);
            showToast('Inventory balance adjusted!');
          } catch (err: any) {
            throw err;
          } finally {
            setActionLoading(false);
          }
        }}
        loading={actionLoading}
      />

      {/* 5. Customer Stock Return Modal */}
      <StockReturnModal
        isOpen={isReturnOpen}
        onClose={() => setIsReturnOpen(false)}
        products={products}
        customers={customers}
        onReturnCompleted={async (input) => {
          setActionLoading(true);
          try {
            await executeReturnTransaction(userId, input);
            setIsReturnOpen(false);
            showToast('Customer stock return processed!');
          } catch (err: any) {
            throw err;
          } finally {
            setActionLoading(false);
          }
        }}
        loading={actionLoading}
      />

      {/* 6. Receipt Modal for Instant Print / PDF Export */}
      {(createdReceiptData || reprintReceiptData) && (
        <ReceiptModal
          receipt={createdReceiptData || reprintReceiptData}
          onClose={() => {
            setCreatedReceiptData(null);
            setReprintReceiptData(null);
          }}
        />
      )}

      {/* 7. Daily Purchase Print Report Modal */}
      <DailyPurchasePrintReportModal
        isOpen={isDailyPurchaseReportOpen}
        onClose={() => setIsDailyPurchaseReportOpen(false)}
        movements={movements}
      />
    </div>
  );
};
