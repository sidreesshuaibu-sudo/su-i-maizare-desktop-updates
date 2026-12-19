import React, { useState, useEffect } from 'react';
import { StockMovement } from '../types';
import { subscribeToStockMovements } from '../services/inventoryService';
import { getHumanReadableErrorMessage } from '../firebaseErrors';
import { formatNigerianDateLabel, formatNigerianTime, getNigerianTodayDate } from '../utils/profitLossCalculator';
import {
  X,
  History,
  ArrowDownRight,
  ArrowUpRight,
  Filter,
  Search,
  FileSpreadsheet,
  RefreshCw,
  AlertCircle,
  Calendar,
  Layers,
  User,
  Barcode,
  Image as ImageIcon
} from 'lucide-react';

interface StockMovementHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  userId: string;
}

export const StockMovementHistoryModal: React.FC<StockMovementHistoryModalProps> = ({
  isOpen,
  onClose,
  userId,
}) => {
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<'all' | 'sale' | 'restock'>('all');
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setLoading(true);
    setError(null);

    const unsubscribe = subscribeToStockMovements(
      userId,
      (list) => {
        setMovements(list);
        setLoading(false);
      },
      (err) => {
        setError(getHumanReadableErrorMessage(err));
        setLoading(false);
      },
      150
    );

    return () => unsubscribe();
  }, [isOpen, userId]);

  if (!isOpen) return null;

  const filteredMovements = movements.filter((m) => {
    if (typeFilter !== 'all' && m.type !== typeFilter) return false;
    if (!searchTerm) return true;
    const term = searchTerm.toLowerCase();
    return (
      m.productName.toLowerCase().includes(term) ||
      (m.sku && m.sku.toLowerCase().includes(term)) ||
      (m.customerName && m.customerName.toLowerCase().includes(term)) ||
      (m.supplierName && m.supplierName.toLowerCase().includes(term)) ||
      (m.invoiceNumber && m.invoiceNumber.toLowerCase().includes(term)) ||
      (m.note && m.note.toLowerCase().includes(term))
    );
  });

  const exportMovementsCSV = () => {
    if (movements.length === 0) return;
    const headers = [
      'Date/Time',
      'Transaction Type',
      'Product Name',
      'Quantity Changed',
      'Quantity Before',
      'Quantity After',
      'Unit',
      'Unit Price',
      'Total Value',
      'Supplier Name',
      'Invoice / Ref No.',
      'Customer / Buyer',
      'Note',
    ];
    const rows = movements.map((m) => [
      `"${formatNigerianDateLabel(m.createdAt, { month: 'short', day: 'numeric', year: 'numeric' })} ${formatNigerianTime(m.createdAt)}"`,
      `"${m.type.toUpperCase()}"`,
      `"${m.productName.replace(/"/g, '""')}"`,
      m.quantityChanged,
      m.quantityBefore,
      m.quantityAfter,
      `"${m.unit}"`,
      m.unitPrice || 0,
      m.totalAmount,
      `"${(m.supplierName || (m.type === 'restock' ? 'General Supplier' : '')).replace(/"/g, '""')}"`,
      `"${(m.invoiceNumber || (m.type === 'restock' ? '—' : '')).replace(/"/g, '""')}"`,
      `"${(m.customerName || '').replace(/"/g, '""')}"`,
      `"${(m.note || '').replace(/"/g, '""')}"`,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `SU_MAIZARE_Stock_History_${getNigerianTodayDate()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="relative bg-white dark:bg-[#0F172A] rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-900 text-white shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold">
              <History className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-base leading-tight">Stock Movement & Audit Ledger</h3>
              <p className="text-xs text-slate-400">Complete historical log of sales and restocking transactions</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={exportMovementsCSV}
              disabled={movements.length === 0}
              className="px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
              Export
            </button>
            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Filters and search */}
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
          <div className="relative w-full sm:w-72">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
              <Search className="w-4 h-4" />
            </div>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search product, supplier, invoice, note..."
              className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="flex items-center gap-1.5 w-full sm:w-auto">
            <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 p-0.5 bg-white dark:bg-slate-900 text-xs font-medium">
              <button
                type="button"
                onClick={() => setTypeFilter('all')}
                className={`px-3 py-1 rounded-md transition-colors ${
                  typeFilter === 'all' ? 'bg-slate-900 dark:bg-slate-700 text-white font-semibold' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                All ({movements.length})
              </button>
              <button
                type="button"
                onClick={() => setTypeFilter('sale')}
                className={`px-3 py-1 rounded-md transition-colors flex items-center gap-1 ${
                  typeFilter === 'sale' ? 'bg-red-600 text-white font-semibold' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <ArrowDownRight className="w-3 h-3" />
                Sales
              </button>
              <button
                type="button"
                onClick={() => setTypeFilter('restock')}
                className={`px-3 py-1 rounded-md transition-colors flex items-center gap-1 ${
                  typeFilter === 'restock' ? 'bg-emerald-600 text-white font-semibold' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <ArrowUpRight className="w-3 h-3" />
                Restocks
              </button>
            </div>
          </div>
        </div>

        {/* Content list */}
        <div className="flex-1 overflow-y-auto p-4">
          {error && (
            <div className="p-3 mb-4 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-xl text-red-700 dark:text-red-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div className="py-20 flex flex-col items-center justify-center text-slate-400 gap-2">
              <RefreshCw className="w-7 h-7 animate-spin text-emerald-500" />
              <p className="text-xs font-medium">Loading audit history from Firestore...</p>
            </div>
          ) : filteredMovements.length === 0 ? (
            <div className="py-16 text-center text-slate-400 text-xs">
              <History className="w-10 h-10 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
              <p className="font-semibold text-slate-600 dark:text-slate-300">No stock movements found</p>
              <p className="mt-1">Completed sales and restocking events will be recorded here automatically.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredMovements.map((m) => {
                const isSale = m.type === 'sale';
                const isRestock = m.type === 'restock';
                const isReturn = m.type === 'return';
                const isAdjustment = m.type === 'adjustment';
                const isNegativeAdjustment = isAdjustment && m.quantityAfter < m.quantityBefore;
                const isOutgoing = isSale || isNegativeAdjustment;
                const typeBadgeLabel = isSale
                  ? 'Sale / Out'
                  : isRestock
                  ? 'Restock / In'
                  : isReturn
                  ? 'Return / In'
                  : 'Adjustment';
                const typeBadgeStyle = isSale
                  ? 'bg-red-100 dark:bg-red-950 text-red-800 dark:text-red-300'
                  : isRestock
                  ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                  : isReturn
                  ? 'bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300'
                  : 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300';

                return (
                  <div key={m.id} className="py-3 px-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-slate-800/50 rounded-xl transition-colors">
                    <div className="flex items-start gap-3">
                      <div className="relative w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 overflow-hidden shrink-0 flex items-center justify-center">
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

                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-1 ${
                          isOutgoing
                            ? 'bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 border border-red-200/60 dark:border-red-800'
                            : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-800'
                        }`}
                      >
                        {isOutgoing ? <ArrowDownRight className="w-4 h-4" /> : <ArrowUpRight className="w-4 h-4" />}
                      </div>

                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-slate-900 dark:text-white">{m.productName}</span>
                          {m.sku && (
                            <span className="font-mono text-[10px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 px-1 py-0.5 rounded border border-amber-200 dark:border-amber-800 flex items-center gap-0.5 font-bold">
                              <Barcode className="w-2.5 h-2.5 text-amber-600 dark:text-amber-400" />
                              {m.sku}
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${typeBadgeStyle}`}
                          >
                            {typeBadgeLabel}
                          </span>
                        </div>

                        <div className="flex items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400 mt-1.5 flex-wrap">
                          <span>
                            Balance: <strong className="font-mono text-slate-700 dark:text-slate-300">{m.quantityBefore}</strong> →{' '}
                            <strong className="font-mono text-emerald-700 dark:text-emerald-400">{m.quantityAfter} {m.unit}</strong>
                          </span>
                          <span>•</span>
                          <span className="text-slate-600 dark:text-slate-300 font-medium">
                            Date & Time: {formatNigerianDateLabel(m.createdAt, { month: 'short', day: 'numeric', year: 'numeric' })} at {formatNigerianTime(m.createdAt)}
                          </span>

                          {isRestock && (
                            <>
                              <span>•</span>
                              <span className="text-slate-700 dark:text-slate-200 font-medium">
                                Supplier Name: <strong className="text-emerald-600 dark:text-emerald-400 font-bold">{m.supplierName || 'General Supplier'}</strong>
                              </span>
                              <span>•</span>
                              <span className="text-slate-700 dark:text-slate-200 font-medium">
                                Invoice / Ref No.: <strong className="font-mono text-slate-800 dark:text-slate-200 font-bold bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700">{m.invoiceNumber || '—'}</strong>
                              </span>
                              <span>•</span>
                              <span className="text-slate-700 dark:text-slate-200 font-medium">
                                Unit Cost: <strong className="font-mono text-slate-800 dark:text-slate-200">₦{Number(m.purchaseCost ?? m.unitPrice ?? (m.quantityChanged ? m.totalAmount / m.quantityChanged : 0)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                              </span>
                              <span>•</span>
                              <span className="text-slate-700 dark:text-slate-200 font-medium">
                                Purchase Ref: <span className="italic text-slate-600 dark:text-slate-400">{m.note || 'Not recorded'}</span>
                              </span>
                            </>
                          )}

                          {(isSale || isReturn) && m.customerName && (
                            <>
                              <span>•</span>
                              <span className="flex items-center gap-1 text-slate-700 dark:text-slate-300 font-medium">
                                <User className="w-3 h-3 text-slate-400" />
                                Customer: {m.customerName}
                              </span>
                            </>
                          )}
                          {!isRestock && m.note && (
                            <>
                              <span>•</span>
                              <span className="text-slate-600 dark:text-slate-400 italic">"{m.note}"</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="sm:text-right shrink-0 pl-12 sm:pl-0">
                      <div
                        className={`text-sm font-bold font-mono ${
                          isOutgoing ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {isOutgoing ? '-' : '+'}{Math.abs(m.quantityChanged)} {m.unit}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-400 font-mono mt-0.5">
                        {isRestock ? 'Total Cost: ' : ''}₦{Number(m.totalAmount).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
