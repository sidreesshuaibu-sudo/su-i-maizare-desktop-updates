import React, { useState } from 'react';
import { Supplier, StockMovement } from '../types';
import {
  X,
  Building2,
  Phone,
  Mail,
  MapPin,
  Calendar,
  FileSpreadsheet,
  Package,
  Barcode,
  Search,
  Filter,
  ArrowUpRight,
  Boxes,
  FileText,
  Image as ImageIcon
} from 'lucide-react';

interface SupplierDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  supplier: Supplier | null;
  movements: StockMovement[];
  onOpenRestockWithSupplier?: (supplier: Supplier) => void;
}

export const SupplierDetailModal: React.FC<SupplierDetailModalProps> = ({
  isOpen,
  onClose,
  supplier,
  movements,
  onOpenRestockWithSupplier,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [dateFilter, setDateFilter] = useState<'all' | '30days' | '90days' | 'year'>('all');

  if (!isOpen || !supplier) return null;

  // Filter restock movements for this supplier
  const supplierMovements = movements.filter((m) => {
    if (m.type !== 'restock') return false;
    const isSupplierMatch =
      (m.supplierId && m.supplierId === supplier.id) ||
      (m.supplierName && m.supplierName.toLowerCase() === supplier.supplierName.toLowerCase());
    if (!isSupplierMatch) return false;

    // Search filter
    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      const matchesSearch =
        m.productName.toLowerCase().includes(term) ||
        (m.sku && m.sku.toLowerCase().includes(term)) ||
        (m.invoiceNumber && m.invoiceNumber.toLowerCase().includes(term)) ||
        (m.note && m.note.toLowerCase().includes(term));
      if (!matchesSearch) return false;
    }

    // Date range filter
    if (dateFilter !== 'all') {
      const txDate = new Date(m.createdAt).getTime();
      const now = Date.now();
      const dayMs = 24 * 60 * 60 * 1000;
      if (dateFilter === '30days' && now - txDate > 30 * dayMs) return false;
      if (dateFilter === '90days' && now - txDate > 90 * dayMs) return false;
      if (dateFilter === 'year' && now - txDate > 365 * dayMs) return false;
    }

    return true;
  });

  const totalRestockOutlay = supplierMovements.reduce(
    (sum, m) => sum + (m.totalAmount || (m.quantityChanged * (m.purchaseCost || m.unitPrice || 0))),
    0
  );

  const totalUnitsPurchased = supplierMovements.reduce((sum, m) => sum + m.quantityChanged, 0);

  const exportSupplierHistoryCSV = () => {
    if (supplierMovements.length === 0) return;
    const headers = [
      'Date & Time',
      'Invoice / Ref No.',
      'Product Name',
      'SKU',
      'Colour',
      'Quantity Purchased',
      'Unit',
      'Unit Purchase Price (₦)',
      'Total Purchase Amount (₦)',
      'Notes',
    ];
    const rows = supplierMovements.map((m) => [
      `"${new Date(m.createdAt).toLocaleString()}"`,
      `"${(m.invoiceNumber || '—').replace(/"/g, '""')}"`,
      `"${m.productName.replace(/"/g, '""')}"`,
      `"${(m.sku || '').replace(/"/g, '""')}"`,
      `"${(m.colour || '').replace(/"/g, '""')}"`,
      m.quantityChanged,
      `"${m.unit}"`,
      m.purchaseCost || m.unitPrice || 0,
      m.totalAmount || 0,
      `"${(m.note || '').replace(/"/g, '""')}"`,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute(
      'download',
      `SU_MAIZARE_Supplier_${supplier.supplierName.replace(/[^a-zA-Z0-9]/g, '_')}_Purchases_${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-navy-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="relative bg-white dark:bg-[#0F172A] rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 bg-navy-950 text-white shrink-0 border-b border-navy-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center font-bold border border-amber-500/30 shrink-0">
              <Building2 className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-lg text-white truncate">{supplier.supplierName}</h3>
                <span className="font-mono text-[10px] font-bold bg-amber-500/20 text-amber-400 px-2 py-0.5 rounded border border-amber-500/30 uppercase">
                  {supplier.supplierCode}
                </span>
              </div>
              <p className="text-xs text-slate-400 truncate">
                Supplier Profile &amp; Procurement History
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onOpenRestockWithSupplier && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenRestockWithSupplier(supplier);
                }}
                className="px-3.5 py-1.5 text-xs font-bold text-navy-950 bg-amber-500 hover:bg-amber-400 rounded-xl flex items-center gap-1.5 transition-all cursor-pointer shadow-sm"
              >
                <ArrowUpRight className="w-4 h-4" />
                <span>Restock Stock</span>
              </button>
            )}
            <button
              type="button"
              onClick={exportSupplierHistoryCSV}
              disabled={supplierMovements.length === 0}
              className="px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white bg-navy-900 hover:bg-navy-800 rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer border border-navy-800"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-white p-1 rounded-xl hover:bg-navy-900 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Profile Stats & Contact Info Card */}
        <div className="p-5 bg-slate-50 dark:bg-[#070B14] border-b border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-3 gap-4 shrink-0">
          <div className="space-y-1.5 text-xs">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">Contact Representative</span>
            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Building2 className="w-3.5 h-3.5 text-amber-500" />
              <span>{supplier.contactPerson || 'General Representative'}</span>
            </div>
            <div className="font-mono text-slate-700 dark:text-slate-300 flex items-center gap-2">
              <Phone className="w-3.5 h-3.5 text-slate-400" />
              <span>{supplier.phoneNumber || 'No phone recorded'}</span>
            </div>
            {supplier.email && (
              <div className="text-slate-600 dark:text-slate-400 flex items-center gap-2 truncate">
                <Mail className="w-3.5 h-3.5 text-slate-400" />
                <span className="truncate">{supplier.email}</span>
              </div>
            )}
          </div>

          <div className="space-y-1.5 text-xs">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">Business Address</span>
            <div className="text-slate-700 dark:text-slate-300 flex items-start gap-2">
              <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
              <span>{supplier.address || 'Address not registered'}</span>
            </div>
            {supplier.notes && (
              <div className="text-slate-500 dark:text-slate-400 italic text-[11px] flex items-start gap-2 mt-1">
                <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                <span className="line-clamp-2">"{supplier.notes}"</span>
              </div>
            )}
          </div>

          {/* Cumulative Procurement KPI */}
          <div className="p-3.5 bg-navy-950 text-white rounded-xl border border-navy-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Total Procurement Value</span>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/20 text-amber-400 border border-amber-500/30">
                {supplierMovements.length} Restocks
              </span>
            </div>
            <div className="text-2xl font-black font-mono text-emerald-400">
              ₦{totalRestockOutlay.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div className="text-[11px] text-slate-300 flex justify-between font-medium">
              <span>Units Inflow: <strong className="text-white font-mono">{totalUnitsPurchased.toLocaleString()}</strong></span>
              <span>Registered: <strong className="text-slate-400 font-mono">{new Date(supplier.createdAt).toLocaleDateString()}</strong></span>
            </div>
          </div>
        </div>

        {/* Filters and search */}
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
          <div className="relative w-full sm:w-72">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
              <Search className="w-4 h-4" />
            </div>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search product, invoice, notes..."
              className="w-full bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <select
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value as any)}
              className="bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
            >
              <option value="all">All Time Purchases</option>
              <option value="30days">Past 30 Days</option>
              <option value="90days">Past 90 Days</option>
              <option value="year">Past 1 Year</option>
            </select>
          </div>
        </div>

        {/* Purchase History Table / List */}
        <div className="flex-1 overflow-y-auto p-4">
          {supplierMovements.length === 0 ? (
            <div className="py-16 text-center text-slate-400 text-xs">
              <Boxes className="w-12 h-12 mx-auto mb-2 opacity-40 text-slate-500" />
              <p className="font-bold text-slate-700 dark:text-slate-300 text-sm">No restock transactions found for this supplier</p>
              <p className="text-slate-500 mt-1">When you record purchases from {supplier.supplierName}, all transaction history will appear here.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-separate border-spacing-0 min-w-[800px]">
                <thead>
                  <tr className="bg-navy-950 text-white text-[11px] uppercase tracking-widest font-black">
                    <th className="py-3.5 px-4 rounded-tl-xl border-b border-navy-800">Date &amp; Time</th>
                    <th className="py-3.5 px-4 border-b border-navy-800 text-gold-400">Invoice / Ref No.</th>
                    <th className="py-3.5 px-4 border-b border-navy-800">Product Specification</th>
                    <th className="py-3.5 px-4 border-b border-navy-800 text-center">Quantity</th>
                    <th className="py-3.5 px-4 border-b border-navy-800 text-right">Unit Price</th>
                    <th className="py-3.5 px-4 rounded-tr-xl border-b border-navy-800 text-right text-emerald-400">Total Purchase</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {supplierMovements.map((m) => {
                    const unitPrice = m.purchaseCost || m.unitPrice || (m.quantityChanged ? m.totalAmount / m.quantityChanged : 0);
                    return (
                      <tr key={m.id} className="hover:bg-slate-50 dark:hover:bg-navy-900/50 transition-colors">
                        <td className="py-3.5 px-4 font-mono font-medium text-slate-800 dark:text-slate-200">
                          <div>{new Date(m.createdAt).toLocaleDateString()}</div>
                          <div className="text-[10px] text-slate-400">{new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                        </td>

                        <td className="py-3.5 px-4 font-mono">
                          <span className="px-2 py-0.5 bg-amber-50 dark:bg-navy-950 text-amber-800 dark:text-gold-400 border border-amber-200 dark:border-navy-700 rounded font-bold text-xs">
                            {m.invoiceNumber || '—'}
                          </span>
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 overflow-hidden shrink-0 flex items-center justify-center">
                              {m.imageUrl ? (
                                <img src={m.imageUrl} alt={m.productName} className="w-full h-full object-cover" />
                              ) : (
                                <ImageIcon className="w-4 h-4 text-slate-400" />
                              )}
                            </div>
                            <div>
                              <div className="font-bold text-slate-900 dark:text-white">{m.productName}</div>
                              {m.sku && (
                                <span className="text-[9px] font-mono font-bold text-amber-500 uppercase">
                                  [{m.sku}] {m.colour ? `· ${m.colour}` : ''}
                                </span>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-center font-mono font-bold text-emerald-600 dark:text-emerald-400">
                          +{m.quantityChanged} {m.unit}
                        </td>

                        <td className="py-3.5 px-4 text-right font-mono text-slate-700 dark:text-slate-300">
                          ₦{unitPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>

                        <td className="py-3.5 px-4 text-right font-mono font-black text-slate-900 dark:text-white">
                          ₦{m.totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
