import React, { useState, useMemo } from 'react';
import { StockMovement, ReceiptData, ReceiptLineItem } from '../types';
import { Printer, Calendar, FileText, X, PackagePlus } from 'lucide-react';
import { ReceiptModal } from './ReceiptModal';
import { extractDateString, formatNigerianTime, getNigerianTodayDate } from '../utils/profitLossCalculator';

interface DailyPurchasePrintReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  movements: StockMovement[];
  shopAddress?: string;
  shopPhone?: string;
  shopEmail?: string;
}

export const DailyPurchasePrintReportModal: React.FC<DailyPurchasePrintReportModalProps> = ({
  isOpen,
  onClose,
  movements,
  shopAddress = 'K/Arewa, Hadejia, Jigawa State, Nigeria.',
  shopPhone = '08063585078',
}) => {
  const [selectedDate, setSelectedDate] = useState<string>(() => getNigerianTodayDate());
  const [activeReceipt, setActiveReceipt] = useState<ReceiptData | null>(null);
  const [printFormat, setPrintFormat] = useState<'58mm' | 'a4'>('a4');

  // Filter restock movements for the selected Nigerian calendar date
  const selectedDateRestocks = useMemo(() => {
    return movements.filter((m) => {
      if (m.type !== 'restock') return false;
      if (!m.createdAt) return false;
      const mDateStr = extractDateString(m.createdAt);
      return mDateStr === selectedDate;
    });
  }, [movements, selectedDate]);

  // Group purchases separately by invoice number (or individual id if no invoice number)
  // Ensures purchases are NOT merged even when they contain the same products.
  const purchaseInvoices = useMemo(() => {
    const invoiceMap = new Map<string, StockMovement[]>();

    selectedDateRestocks.forEach((m) => {
      const invKey = m.invoiceNumber?.trim() || `PO-INTAKE-${m.id}`;
      if (!invoiceMap.has(invKey)) {
        invoiceMap.set(invKey, []);
      }
      invoiceMap.get(invKey)!.push(m);
    });

    const result: {
      invoiceNumber: string;
      date: string;
      time: string;
      supplierName: string;
      paymentMethod: string;
      items: {
        name: string;
        colour?: string;
        sku?: string;
        quantity: number;
        unit: string;
        unitPrice: number;
        total: number;
      }[];
      invoiceTotal: number;
      note?: string;
    }[] = [];

    invoiceMap.forEach((itemsList, invNum) => {
      const first = itemsList[0];
      const timeStr = formatNigerianTime(first.createdAt, '12:00 PM');

      let invoiceTotal = 0;
      const formattedItems = itemsList.map((m) => {
        const qty = m.quantityChanged || 0;
        const unitPrice = m.purchaseCost || m.unitPrice || 0;
        const total = m.totalAmount || qty * unitPrice;
        invoiceTotal += total;
        return {
          name: m.productName,
          colour: m.colour,
          sku: m.sku,
          quantity: qty,
          unit: m.unit || 'pcs',
          unitPrice,
          total,
        };
      });

      result.push({
        invoiceNumber: invNum,
        date: selectedDate,
        time: timeStr,
        supplierName: first.supplierName || 'General Supplier',
        paymentMethod: first.paymentMethod || 'Bank Transfer',
        items: formattedItems,
        invoiceTotal,
        note: first.note,
      });
    });

    return result.sort((a, b) => b.invoiceNumber.localeCompare(a.invoiceNumber));
  }, [selectedDateRestocks, selectedDate]);

  // Calculate Daily Grand Total
  const dailyGrandTotal = useMemo(() => {
    return purchaseInvoices.reduce((sum, inv) => sum + inv.invoiceTotal, 0);
  }, [purchaseInvoices]);

  const totalUnitsCount = useMemo(() => {
    return purchaseInvoices.reduce(
      (sum, inv) => sum + inv.items.reduce((s, it) => s + (it.quantity || 0), 0),
      0
    );
  }, [purchaseInvoices]);

  // Generate ReceiptData wrapper for printing via ReceiptModal (58mm or A4)
  // Preserves all separate invoices, suppliers, payment methods, quantities, prices, and totals.
  const handleGeneratePrintableReport = (format: '58mm' | 'a4') => {
    if (purchaseInvoices.length === 0) return;

    let consolidatedDetails = '';
    const allReceiptLineItems: ReceiptLineItem[] = [];

    purchaseInvoices.forEach((inv) => {
      consolidatedDetails += `\n--- INVOICE #${inv.invoiceNumber} (${inv.supplierName} | ${inv.paymentMethod}) ---\n`;
      inv.items.forEach((it) => {
        consolidatedDetails += `${it.quantity} ${it.unit} - ${it.name}${it.colour ? ` (${it.colour})` : ''} @ ₦${it.unitPrice.toLocaleString()} = ₦${it.total.toLocaleString()}\n`;
        allReceiptLineItems.push({
          name: `${inv.invoiceNumber}: ${it.name}${it.colour ? ` (${it.colour})` : ''}`,
          quantity: it.quantity,
          unit: it.unit,
          unitPrice: it.unitPrice,
          subtotal: it.total,
        });
      });
    });

    const paymentMethodsSummary = Array.from(
      new Set(purchaseInvoices.map((inv) => inv.paymentMethod).filter(Boolean))
    ).join(', ');

    const reportReceipt: ReceiptData = {
      id: `DAILY-PURCHASE-${selectedDate.replace(/-/g, '')}`,
      date: selectedDate,
      time: formatNigerianTime(),
      amount: dailyGrandTotal,
      paymentMethod: paymentMethodsSummary || 'Multiple / Restock Invoices',
      description: `Daily Purchase Audit Report for ${selectedDate} (${purchaseInvoices.length} separate invoices, ${purchaseInvoices.reduce((s, i) => s + i.items.length, 0)} line items)`,
      customerName: `Daily Purchase Audit Report (${selectedDate})`,
      customerId: 'SUP-AUDIT-SUMMARY',
      customerAddress: shopAddress,
      customerPhone: shopPhone,
      totalPurchaseAmount: dailyGrandTotal,
      subtotalAmount: dailyGrandTotal,
      previousBalance: 0,
      remainingBalance: 0,
      source: 'Restocking & Purchases Daily Audit',
      productDetails: consolidatedDetails.trim(),
      items: allReceiptLineItems,
      receiptType: 'daily_purchase_report',
      purchaseInvoices,
      totalUnitsCount,
    };

    setPrintFormat(format);
    setActiveReceipt(reportReceipt);
  };

  // Print a single purchase invoice directly from the audit report
  const handlePrintSingleInvoice = (
    inv: (typeof purchaseInvoices)[number],
    format: '58mm' | 'a4'
  ) => {
    const lineItems: ReceiptLineItem[] = inv.items.map((it) => ({
      name: `${it.name}${it.colour ? ` (${it.colour})` : ''}${it.sku ? ` [${it.sku}]` : ''}`,
      quantity: it.quantity,
      unit: it.unit,
      unitPrice: it.unitPrice,
      subtotal: it.total,
    }));

    const singleReceipt: ReceiptData = {
      id: inv.invoiceNumber,
      date: inv.date,
      time: inv.time,
      amount: inv.invoiceTotal,
      paymentMethod: inv.paymentMethod || 'Bank Transfer',
      description: `Purchase Order #${inv.invoiceNumber} (${inv.items.length} ${inv.items.length === 1 ? 'item' : 'items'})`,
      customerName: inv.supplierName || 'General Supplier',
      customerId: 'SUPPLIER',
      customerAddress: shopAddress,
      customerPhone: shopPhone,
      totalPurchaseAmount: inv.invoiceTotal,
      subtotalAmount: inv.invoiceTotal,
      previousBalance: 0,
      remainingBalance: 0,
      source: 'Purchase Order & Inward Supply Ledger',
      productDetails: inv.items
        .map(
          (it) =>
            `${it.name}${it.colour ? ` (${it.colour})` : ''} - ${it.quantity} ${it.unit} @ ₦${it.unitPrice.toLocaleString()} = ₦${it.total.toLocaleString()}`
        )
        .join('\n'),
      items: lineItems,
      note: inv.note,
      receiptType: 'purchase',
    };

    setPrintFormat(format);
    setActiveReceipt(singleReceipt);
  };

  if (!isOpen) return null;

  return (
    <>
      <div className="fixed inset-0 z-50 overflow-y-auto bg-navy-950/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-5 print:hidden">
        <div className="relative bg-white dark:bg-navy-900 text-slate-900 dark:text-white rounded-3xl shadow-2xl border border-amber-500/30 max-w-4xl w-full h-[90vh] max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
          
          {/* Header - Fixed at Top */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3.5 sm:py-4 bg-navy-950 text-white border-b border-amber-500/30 shrink-0 z-10 shadow-md">
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-2 sm:p-2.5 bg-amber-500/20 text-amber-400 rounded-xl border border-amber-500/30 shrink-0">
                <PackagePlus className="w-5 h-5 sm:w-6 sm:h-6" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-sm sm:text-base md:text-lg font-black tracking-tight uppercase text-white">
                  DAILY PURCHASE PRINT REPORT
                </h2>
                <p className="text-[11px] sm:text-xs font-bold text-amber-400 uppercase tracking-wider mt-0.5 leading-snug">
                  SU &amp; I MAIZARE Restocking Audit &amp; Summary
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-white p-2 rounded-xl hover:bg-navy-900 transition-colors cursor-pointer shrink-0"
              aria-label="Close modal"
            >
              <X className="w-5 h-5 sm:w-6 sm:h-6" />
            </button>
          </div>

          {/* Body Content - Independently scrollable with generous bottom padding so footer never obscures last invoice */}
          <div className="p-3.5 sm:p-6 space-y-4 sm:space-y-6 flex-1 min-h-0 overflow-y-auto custom-scrollbar bg-slate-50 dark:bg-navy-950/50 pb-36 sm:pb-40">
            
            {/* Date Picker Banner */}
            <div className="p-3.5 sm:p-5 bg-white dark:bg-navy-900 rounded-2xl border border-slate-200 dark:border-navy-800 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <label htmlFor="daily-purchase-date-picker" className="text-xs font-black uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-amber-500" />
                  <span>Select Purchase Date</span>
                </label>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Loads all supplier purchases recorded for the chosen date in Nigerian local time.
                </p>
              </div>

              <div className="flex items-center gap-2 sm:gap-3 w-full sm:w-auto">
                <input
                  id="daily-purchase-date-picker"
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="w-full sm:w-auto bg-slate-50 dark:bg-navy-950 border border-slate-300 dark:border-navy-700 rounded-xl px-3 sm:px-4 py-2.5 text-xs sm:text-sm font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 transition-all"
                />
                <button
                  type="button"
                  onClick={() => setSelectedDate(getNigerianTodayDate())}
                  className="px-3 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-navy-800 dark:hover:bg-navy-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0"
                >
                  Today
                </button>
              </div>
            </div>

            {/* Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
              <div className="bg-white dark:bg-navy-900 p-4 rounded-2xl border border-slate-200 dark:border-navy-800 shadow-sm">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                  Purchases Count
                </span>
                <span className="text-lg sm:text-xl font-mono font-black text-slate-900 dark:text-white mt-1 block">
                  {purchaseInvoices.length} Invoices
                </span>
              </div>
              <div className="bg-white dark:bg-navy-900 p-4 rounded-2xl border border-slate-200 dark:border-navy-800 shadow-sm">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                  Total Items Stocked
                </span>
                <span className="text-lg sm:text-xl font-mono font-black text-emerald-600 dark:text-emerald-400 mt-1 block">
                  {purchaseInvoices.reduce((sum, inv) => sum + inv.items.reduce((s, it) => s + it.quantity, 0), 0).toLocaleString()} Units
                </span>
              </div>
              <div className="bg-white dark:bg-navy-900 p-4 rounded-2xl border border-amber-500/30 shadow-sm">
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-600 dark:text-amber-400 block">
                  Daily Grand Total
                </span>
                <span className="text-lg sm:text-2xl font-mono font-black text-amber-500 dark:text-amber-400 mt-1 block tabular-nums">
                  ₦{dailyGrandTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
            </div>

            {/* Individual Purchase Invoices Breakdown List */}
            <div className="space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Separate Purchase Invoices for {selectedDate} ({purchaseInvoices.length})
                </h3>
                <span className="text-[11px] text-slate-400 font-medium">
                  Each purchase is displayed separately (unmerged)
                </span>
              </div>

              {purchaseInvoices.length === 0 ? (
                <div className="p-10 sm:p-12 bg-white dark:bg-navy-900 rounded-2xl border border-slate-200 dark:border-navy-800 text-center text-slate-400 space-y-2">
                  <PackagePlus className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600" />
                  <p className="font-bold text-slate-700 dark:text-slate-300 text-sm">
                    No purchase records found for {selectedDate}
                  </p>
                  <p className="text-xs text-slate-500">
                    Select a different date or record a new restock intake in the Restocking tab.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {purchaseInvoices.map((inv) => (
                    <div
                      key={inv.invoiceNumber}
                      className="bg-white dark:bg-navy-900 rounded-2xl border border-slate-200 dark:border-navy-800 shadow-sm overflow-hidden"
                    >
                      {/* Invoice Header Bar */}
                      <div className="px-3.5 sm:px-4 py-3 bg-slate-100 dark:bg-navy-950 border-b border-slate-200 dark:border-navy-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <span className="font-mono font-black text-xs text-amber-600 dark:text-amber-400 bg-amber-500/10 px-2.5 py-1 rounded-lg border border-amber-500/20 shrink-0">
                            PO #{inv.invoiceNumber}
                          </span>
                          <span className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate max-w-[220px] sm:max-w-xs">
                            Supplier: {inv.supplierName}
                          </span>
                          <span className="text-xs text-slate-400 shrink-0">
                            • {inv.time}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 sm:gap-3 pt-1 sm:pt-0 border-t sm:border-t-0 border-slate-200 dark:border-navy-800">
                          <span className="text-[11px] font-mono font-bold text-slate-500 dark:text-slate-400">
                            {inv.paymentMethod}
                          </span>
                          <span className="font-mono font-black text-sm text-slate-900 dark:text-white tabular-nums">
                            ₦{inv.invoiceTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handlePrintSingleInvoice(inv, '58mm')}
                              title={`Print invoice #${inv.invoiceNumber} on 58mm POS`}
                              className="px-2 py-1 rounded-lg bg-slate-200 hover:bg-amber-400 dark:bg-navy-800 dark:hover:bg-amber-500 text-slate-800 dark:text-amber-300 hover:text-navy-950 text-[10px] font-black flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              <Printer className="w-3 h-3" />
                              <span>58mm</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handlePrintSingleInvoice(inv, 'a4')}
                              title={`Print invoice #${inv.invoiceNumber} on A4`}
                              className="px-2 py-1 rounded-lg bg-navy-900 hover:bg-navy-800 text-amber-400 text-[10px] font-black flex items-center gap-1 border border-amber-500/30 transition-colors cursor-pointer"
                            >
                              <FileText className="w-3 h-3" />
                              <span>A4</span>
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Responsive Line Items: Desktop Table + Mobile Stacked Card View */}
                      <div className="p-3.5 sm:p-4">
                        {/* Desktop Table View (hidden on mobile) */}
                        <div className="hidden md:block overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead>
                              <tr className="border-b border-slate-100 dark:border-navy-800 text-[10px] font-black uppercase text-slate-400">
                                <th className="pb-2">Product Name</th>
                                <th className="pb-2 text-center">Quantity</th>
                                <th className="pb-2 text-right">Unit Cost (₦)</th>
                                <th className="pb-2 text-right">Total (₦)</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-navy-900">
                              {inv.items.map((it, iIdx) => (
                                <tr key={iIdx} className="font-medium">
                                  <td className="py-2.5 text-slate-900 dark:text-white font-semibold pr-3">
                                    {it.name} {it.colour ? `(${it.colour})` : ''}
                                    {it.sku && <span className="text-[10px] text-slate-400 font-mono ml-2">SKU: {it.sku}</span>}
                                  </td>
                                  <td className="py-2.5 text-center font-mono font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                                    +{it.quantity} {it.unit}
                                  </td>
                                  <td className="py-2.5 text-right font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                                    ₦{it.unitPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                  </td>
                                  <td className="py-2.5 text-right font-mono font-black text-slate-900 dark:text-white whitespace-nowrap">
                                    ₦{it.total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        {/* Mobile Stacked Card View (hidden on desktop) */}
                        <div className="block md:hidden divide-y divide-slate-100 dark:divide-navy-800/80">
                          {inv.items.map((it, iIdx) => (
                            <div key={iIdx} className="py-3 first:pt-0 last:pb-0 space-y-1.5">
                              <div className="flex items-start justify-between gap-2">
                                <span className="font-bold text-xs text-slate-900 dark:text-white leading-snug">
                                  {it.name} {it.colour ? `(${it.colour})` : ''}
                                </span>
                                <span className="font-mono font-black text-xs text-slate-900 dark:text-white shrink-0">
                                  ₦{it.total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </span>
                              </div>
                              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                                <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded">
                                  Qty: +{it.quantity} {it.unit}
                                </span>
                                <span className="font-mono">
                                  @ ₦{it.unitPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} / {it.unit}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>

                        {inv.note && (
                          <div className="mt-3 pt-2 border-t border-slate-100 dark:border-navy-800 text-[11px] text-slate-500 italic">
                            Note: "{inv.note}"
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

          </div>

          {/* Footer Action Bar - Absolutely Sticky at Bottom */}
          <div className="absolute bottom-0 left-0 right-0 p-3.5 sm:p-5 bg-navy-950 border-t border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0 z-20 shadow-2xl">
            <div className="text-white space-y-0.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                Daily Grand Total ({selectedDate})
              </span>
              <span className="text-lg sm:text-2xl font-black font-mono text-amber-400 tabular-nums">
                ₦{dailyGrandTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold rounded-xl text-xs transition-colors cursor-pointer"
              >
                Close
              </button>

              {/* Option A: Print 58mm POS */}
              <button
                type="button"
                disabled={purchaseInvoices.length === 0}
                onClick={() => handleGeneratePrintableReport('58mm')}
                className="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 border border-amber-500/40 text-amber-300 font-black rounded-xl text-xs flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-40 shadow-sm"
              >
                <Printer className="w-4 h-4 text-amber-400" />
                <span>Print 58mm POS</span>
              </button>

              {/* Option B: Print A4 Report */}
              <button
                type="button"
                disabled={purchaseInvoices.length === 0}
                onClick={() => handleGeneratePrintableReport('a4')}
                className="px-4 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-navy-950 font-black rounded-xl text-xs flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-40 shadow-lg shadow-amber-500/25"
              >
                <FileText className="w-4 h-4" />
                <span>Print A4 Report</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Printable Receipt Modal Viewer */}
      {activeReceipt && (
        <ReceiptModal
          receipt={activeReceipt}
          defaultFormat={printFormat}
          onClose={() => setActiveReceipt(null)}
        />
      )}
    </>
  );
};
