import React, { useState, useEffect, useMemo } from 'react';
import { Supplier, SupplierInput, StockMovement, Product, RecordRestockInput } from '../types';
import {
  subscribeToUserSuppliers,
  createSupplierRecord,
  updateSupplierRecord,
  deleteSupplierRecord,
} from '../services/supplierService';
import { subscribeToStockMovements, executeRestockTransaction, subscribeToUserProducts } from '../services/inventoryService';
import { SupplierModal } from './SupplierModal';
import { SupplierDetailModal } from './SupplierDetailModal';
import { RecordRestockModal } from './RecordRestockModal';
import { getHumanReadableErrorMessage } from '../firebaseErrors';
import { formatNigerianDateLabel, getNigerianTodayDate } from '../utils/profitLossCalculator';
import {
  Building2,
  Plus,
  Search,
  Phone,
  Mail,
  MapPin,
  TrendingUp,
  Boxes,
  FileSpreadsheet,
  Edit2,
  Trash2,
  Eye,
  PlusCircle,
  AlertCircle,
  RefreshCw,
  CheckCircle2,
  Calendar,
  UserCheck,
  ShoppingBag,
  ArrowUpRight
} from 'lucide-react';

interface SuppliersSectionProps {
  userId: string;
}

export const SuppliersSection: React.FC<SuppliersSectionProps> = ({ userId }) => {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Search & Filter
  const [searchTerm, setSearchTerm] = useState('');

  // Modals state
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [viewingSupplier, setViewingSupplier] = useState<Supplier | null>(null);
  const [restockSupplier, setRestockSupplier] = useState<Supplier | null>(null);

  const [modalLoading, setModalLoading] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  useEffect(() => {
    setLoading(true);
    setError(null);

    // 1. Subscribe to suppliers
    const unsubSuppliers = subscribeToUserSuppliers(
      userId,
      (list) => {
        setSuppliers(list);
        setLoading(false);
      },
      (err) => {
        setError(getHumanReadableErrorMessage(err));
        setLoading(false);
      }
    );

    // 2. Subscribe to stock movements for calculating supplier restock totals
    const unsubMovements = subscribeToStockMovements(
      userId,
      (movs) => setMovements(movs),
      () => {}
    );

    // 3. Subscribe to products for restocking modal
    const unsubProducts = subscribeToUserProducts(
      userId,
      (prods) => setProducts(prods),
      () => {}
    );

    return () => {
      unsubSuppliers();
      unsubMovements();
      unsubProducts();
    };
  }, [userId]);

  // Aggregate supplier statistics accurately from movements
  const supplierStatsMap = useMemo(() => {
    const map = new Map<
      string,
      {
        count: number;
        totalValue: number;
        lastDate?: string;
      }
    >();

    movements.forEach((m) => {
      if (m.type !== 'restock') return;
      const key = m.supplierId || m.supplierName?.toLowerCase();
      if (!key) return;

      const existing = map.get(key) || { count: 0, totalValue: 0 };
      const val = m.totalAmount || (m.quantityChanged * (m.purchaseCost || m.unitPrice || 0));

      existing.count += 1;
      existing.totalValue += val;

      if (!existing.lastDate || new Date(m.createdAt) > new Date(existing.lastDate)) {
        existing.lastDate = m.createdAt;
      }

      map.set(key, existing);
    });

    return map;
  }, [movements]);

  // Enriched suppliers with live calculated stats
  const enrichedSuppliers = useMemo(() => {
    return suppliers.map((sup) => {
      const statsById = supplierStatsMap.get(sup.id);
      const statsByName = supplierStatsMap.get(sup.supplierName.toLowerCase());

      const count = statsById?.count ?? statsByName?.count ?? sup.totalPurchasesCount ?? 0;
      const totalVal = statsById?.totalValue ?? statsByName?.totalValue ?? sup.totalAmountPurchased ?? 0;
      const lastDate = statsById?.lastDate ?? statsByName?.lastDate ?? sup.lastPurchaseDate;

      return {
        ...sup,
        calculatedCount: count,
        calculatedTotalValue: totalVal,
        calculatedLastDate: lastDate,
      };
    });
  }, [suppliers, supplierStatsMap]);

  // Filtered suppliers by search
  const filteredSuppliers = useMemo(() => {
    if (!searchTerm.trim()) return enrichedSuppliers;
    const term = searchTerm.toLowerCase();
    return enrichedSuppliers.filter(
      (s) =>
        s.supplierName.toLowerCase().includes(term) ||
        (s.supplierCode && s.supplierCode.toLowerCase().includes(term)) ||
        (s.contactPerson && s.contactPerson.toLowerCase().includes(term)) ||
        (s.phoneNumber && s.phoneNumber.toLowerCase().includes(term)) ||
        (s.email && s.email.toLowerCase().includes(term))
    );
  }, [enrichedSuppliers, searchTerm]);

  // Overall Summary Analytics
  const totalSuppliers = enrichedSuppliers.length;
  const activeSuppliers = enrichedSuppliers.filter((s) => s.calculatedCount > 0).length;
  const totalPurchasesCount = enrichedSuppliers.reduce((sum, s) => sum + s.calculatedCount, 0);
  const totalPurchaseValue = enrichedSuppliers.reduce((sum, s) => sum + s.calculatedTotalValue, 0);

  const topSupplier = useMemo(() => {
    if (enrichedSuppliers.length === 0) return null;
    return [...enrichedSuppliers].sort((a, b) => b.calculatedTotalValue - a.calculatedTotalValue)[0];
  }, [enrichedSuppliers]);

  // Modal Handlers
  const handleAddSupplierSubmit = async (input: SupplierInput): Promise<Supplier> => {
    setModalLoading(true);
    setModalError(null);
    try {
      const created = await createSupplierRecord(userId, input);
      setIsAddModalOpen(false);
      showToast(`Supplier ${created.supplierName} (${created.supplierCode}) registered!`);
      return created;
    } catch (err: any) {
      setModalError(getHumanReadableErrorMessage(err));
      throw err;
    } finally {
      setModalLoading(false);
    }
  };

  const handleEditSupplierSubmit = async (input: SupplierInput) => {
    if (!editingSupplier) return;
    setModalLoading(true);
    setModalError(null);
    try {
      await updateSupplierRecord(userId, editingSupplier.id, input);
      setEditingSupplier(null);
      showToast('Supplier record updated successfully!');
    } catch (err: any) {
      setModalError(getHumanReadableErrorMessage(err));
    } finally {
      setModalLoading(false);
    }
  };

  const handleDeleteSupplier = async (sup: Supplier) => {
    if (!window.confirm(`Are you sure you want to delete supplier "${sup.supplierName}"? Existing stock movements will remain intact.`)) {
      return;
    }
    try {
      await deleteSupplierRecord(userId, sup.id);
      showToast(`Supplier "${sup.supplierName}" removed.`);
    } catch (err) {
      setError(getHumanReadableErrorMessage(err));
    }
  };

  const handleRestockSubmit = async (restockInput: RecordRestockInput) => {
    setModalLoading(true);
    setModalError(null);
    try {
      await executeRestockTransaction(userId, restockInput);
      setRestockSupplier(null);
      showToast('Restock purchase recorded and supplier stats updated!');
    } catch (err) {
      setModalError(getHumanReadableErrorMessage(err));
    } finally {
      setModalLoading(false);
    }
  };

  const exportSuppliersDirectoryCSV = () => {
    if (enrichedSuppliers.length === 0) return;
    const headers = [
      'Supplier Code',
      'Supplier Business Name',
      'Contact Representative',
      'Phone Number',
      'Email Address',
      'Business Address',
      'Total Restock Transactions',
      'Total Purchase Amount (₦)',
      'Last Purchase Date',
      'Registration Date',
    ];
    const rows = enrichedSuppliers.map((s) => [
      `"${s.supplierCode}"`,
      `"${s.supplierName.replace(/"/g, '""')}"`,
      `"${(s.contactPerson || '').replace(/"/g, '""')}"`,
      `"${(s.phoneNumber || '').replace(/"/g, '""')}"`,
      `"${(s.email || '').replace(/"/g, '""')}"`,
      `"${(s.address || '').replace(/"/g, '""')}"`,
      s.calculatedCount,
      s.calculatedTotalValue,
      `"${s.calculatedLastDate ? formatNigerianDateLabel(s.calculatedLastDate) : 'Never'}"`,
      `"${formatNigerianDateLabel(s.createdAt)}"`,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `SU_MAIZARE_Suppliers_Directory_${getNigerianTodayDate()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 bg-navy-950 text-amber-400 border border-amber-500/40 px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2 text-xs font-semibold animate-in slide-in-from-bottom duration-200">
          <CheckCircle2 className="w-4 h-4 text-amber-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Analytics Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Total Registered Suppliers */}
        <div className="bg-white dark:bg-[#0B132B] p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-amber-500/20 shadow-sm flex items-center justify-between gap-3 min-w-0">
          <div className="min-w-0">
            <span className="text-xs font-black uppercase tracking-widest text-slate-900 dark:text-slate-200 block truncate">
              Registered Vendors
            </span>
            <div className="text-2xl lg:text-3xl font-black text-slate-900 dark:text-white font-mono mt-1 truncate">
              {totalSuppliers}
            </div>
            <span className="text-[11px] text-amber-600 dark:text-amber-400 mt-1 block font-bold truncate">
              {activeSuppliers} active with restocks
            </span>
          </div>
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center font-bold shrink-0">
            <Building2 className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
        </div>

        {/* Total Restock Transactions */}
        <div className="bg-white dark:bg-[#0B132B] p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-amber-500/20 shadow-sm flex items-center justify-between gap-3 min-w-0">
          <div className="min-w-0">
            <span className="text-xs font-black uppercase tracking-widest text-slate-900 dark:text-slate-200 block truncate">
              Total Purchases
            </span>
            <div className="text-2xl lg:text-3xl font-black text-emerald-700 dark:text-emerald-400 font-mono mt-1 truncate">
              {totalPurchasesCount}
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block font-bold truncate">
              Restock batches recorded
            </span>
          </div>
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold shrink-0">
            <Boxes className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
        </div>

        {/* Total Procurement Value */}
        <div className="bg-white dark:bg-[#0B132B] p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-amber-500/20 shadow-sm flex items-center justify-between gap-3 min-w-0">
          <div className="min-w-0 flex-1">
            <span className="text-xs font-black uppercase tracking-widest text-slate-900 dark:text-slate-200 block truncate">
              Procurement Value
            </span>
            <div className="text-xl lg:text-2xl font-black text-slate-900 dark:text-white font-mono mt-1 truncate">
              ₦{totalPurchaseValue.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
            </div>
            <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold mt-1 block uppercase truncate">
              Total capital invested
            </span>
          </div>
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-teal-500/10 text-teal-600 dark:text-teal-400 flex items-center justify-center font-bold shrink-0">
            <TrendingUp className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
        </div>

        {/* Top Supplier */}
        <div className="bg-white dark:bg-[#0B132B] p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-amber-500/20 shadow-sm flex items-center justify-between gap-3 min-w-0">
          <div className="min-w-0 flex-1">
            <span className="text-xs font-black uppercase tracking-widest text-slate-900 dark:text-slate-200 block truncate">
              Top Supplier (Value)
            </span>
            <div className="text-base font-black text-amber-600 dark:text-amber-400 truncate mt-1">
              {topSupplier ? topSupplier.supplierName : 'None registered'}
            </div>
            <span className="text-[11px] text-slate-500 font-mono font-bold mt-1 block truncate">
              {topSupplier ? `₦${topSupplier.calculatedTotalValue.toLocaleString()}` : '—'}
            </span>
          </div>
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-navy-900 text-amber-400 flex items-center justify-center font-bold border border-navy-800 shrink-0">
            <UserCheck className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
        </div>
      </div>

      {/* Main Container Card */}
      <div className="bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200 dark:border-amber-500/20 shadow-sm overflow-hidden">
        {/* Header and Quick Actions */}
        <div className="p-5 border-b border-slate-200 dark:border-amber-500/15 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-50/50 dark:bg-[#070B14]/60">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                <Building2 className="w-5 h-5 text-amber-500" />
                <span>Supplier Directory &amp; Procurement Management</span>
              </h2>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                {filteredSuppliers.length} Registered
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Manage wholesale vendors, track purchase histories, and link restock transactions.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setModalError(null);
                setIsAddModalOpen(true);
              }}
              className="px-4 py-2 text-xs font-bold text-navy-950 bg-amber-500 hover:bg-amber-400 rounded-xl shadow-md flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add New Supplier</span>
            </button>

            <button
              type="button"
              onClick={exportSuppliersDirectoryCSV}
              disabled={enrichedSuppliers.length === 0}
              className="px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/80 rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Export Directory</span>
            </button>
          </div>
        </div>

        {/* Search Bar */}
        <div className="p-4 border-b border-slate-200 dark:border-amber-500/15 bg-white dark:bg-[#0B132B]">
          <div className="relative w-full md:w-96">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
              <Search className="w-4 h-4" />
            </div>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search supplier, code (SUP-1001), phone, representative..."
              className="w-full bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500 font-medium"
            />
          </div>
        </div>

        {/* Error notification */}
        {error && (
          <div className="m-4 p-4 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => setError(null)}
              className="text-red-500 font-bold hover:text-red-800 dark:hover:text-red-200"
            >
              ✕
            </button>
          </div>
        )}

        {/* Directory Content */}
        <div className="min-h-[350px]">
          {loading ? (
            <div className="py-20 flex flex-col items-center justify-center text-slate-400 gap-3">
              <RefreshCw className="w-8 h-8 animate-spin text-amber-500" />
              <p className="text-sm font-medium">Loading supplier directory from Firestore...</p>
            </div>
          ) : filteredSuppliers.length === 0 ? (
            <div className="py-20 text-center px-4">
              <div className="w-16 h-16 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto mb-3">
                <Building2 className="w-8 h-8 text-amber-500 opacity-60" />
              </div>
              <h3 className="text-base font-semibold text-slate-800 dark:text-slate-200">No suppliers found</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto mt-1 mb-4">
                {searchTerm
                  ? 'No matching supplier record found. Try clearing your search.'
                  : 'Register your wholesale vendors to track restock transactions, supplier balances, and procurement history.'}
              </p>
              {!searchTerm && (
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(true)}
                  className="px-4 py-2 text-xs font-bold text-navy-950 bg-amber-500 hover:bg-amber-400 rounded-xl shadow-md inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Register First Supplier</span>
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Mobile Cards View (< md) */}
              <div className="block md:hidden p-4 space-y-4">
                {filteredSuppliers.map((sup) => (
                  <div
                    key={sup.id}
                    className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 rounded-2xl p-4 shadow-sm space-y-3"
                  >
                    {/* Top: Code & Name */}
                    <div className="flex items-center justify-between border-b border-slate-100 dark:border-navy-800 pb-2.5">
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="font-black text-slate-900 dark:text-white text-sm">{sup.supplierName}</h4>
                          <span className="font-mono text-[9px] font-bold bg-amber-500/20 text-amber-400 px-1.5 py-0.5 rounded border border-amber-500/30 uppercase">
                            {sup.supplierCode}
                          </span>
                        </div>
                        {sup.contactPerson && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                            Rep: {sup.contactPerson}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setViewingSupplier(sup)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-navy-800 transition-colors"
                          title="View Purchase History"
                        >
                          <Eye className="w-4 h-4 text-amber-500" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setModalError(null);
                            setEditingSupplier(sup);
                          }}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-navy-800 transition-colors"
                          title="Edit Supplier"
                        >
                          <Edit2 className="w-4 h-4 text-indigo-400" />
                        </button>
                      </div>
                    </div>

                    {/* Contact details */}
                    <div className="text-xs space-y-1 text-slate-600 dark:text-slate-300">
                      <div className="flex items-center gap-2 font-mono font-bold">
                        <Phone className="w-3.5 h-3.5 text-slate-400" />
                        <span>{sup.phoneNumber || 'No phone'}</span>
                      </div>
                      {sup.address && (
                        <div className="flex items-center gap-2 text-[11px]">
                          <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate">{sup.address}</span>
                        </div>
                      )}
                    </div>

                    {/* Stats */}
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-navy-800 text-xs">
                      <div className="bg-slate-50 dark:bg-navy-950/60 p-2.5 rounded-xl">
                        <span className="text-[9px] font-bold text-slate-400 uppercase block">Restock Batches</span>
                        <span className="font-mono font-black text-amber-600 dark:text-amber-400">
                          {sup.calculatedCount} purchases
                        </span>
                      </div>

                      <div className="bg-slate-50 dark:bg-navy-950/60 p-2.5 rounded-xl">
                        <span className="text-[9px] font-bold text-slate-400 uppercase block">Total Value</span>
                        <span className="font-mono font-black text-emerald-600 dark:text-emerald-400">
                          ₦{sup.calculatedTotalValue.toLocaleString()}
                        </span>
                      </div>
                    </div>

                    {/* Quick Restock Action Button */}
                    <div className="pt-1 flex items-center justify-between gap-2">
                      <span className="text-[10px] text-slate-400">
                        Last restock: {sup.calculatedLastDate ? new Date(sup.calculatedLastDate).toLocaleDateString() : 'Never'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setRestockSupplier(sup)}
                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <PlusCircle className="w-3.5 h-3.5" />
                        <span>Record Restock</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Directory Table View (hidden md:block) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-separate border-spacing-0 min-w-[1000px]">
                  <thead>
                    <tr className="bg-[#0B132B] text-white">
                      <th className="py-5 px-6 font-black uppercase tracking-widest text-[11px] rounded-tl-2xl border-b border-navy-800">Supplier Info</th>
                      <th className="py-5 px-4 font-black uppercase tracking-widest text-[11px] border-b border-navy-800">Phone &amp; Contact</th>
                      <th className="py-5 px-4 font-black uppercase tracking-widest text-[11px] border-b border-navy-800">Address</th>
                      <th className="py-5 px-4 font-black uppercase tracking-widest text-[11px] text-center border-b border-navy-800">Restock Count</th>
                      <th className="py-5 px-4 font-black uppercase tracking-widest text-[11px] text-right border-b border-navy-800 text-emerald-400">Total Purchases (₦)</th>
                      <th className="py-5 px-4 font-black uppercase tracking-widest text-[11px] border-b border-navy-800">Last Restock</th>
                      <th className="py-5 px-6 font-black uppercase tracking-widest text-[11px] rounded-tr-2xl border-b border-navy-800 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="bg-white dark:bg-navy-900 divide-y divide-slate-100 dark:divide-navy-800">
                    {filteredSuppliers.map((sup) => (
                      <tr key={sup.id} className="hover:bg-slate-50 dark:hover:bg-navy-800/50 transition-colors">
                        {/* Supplier Info */}
                        <td className="py-4 px-6 border-b border-slate-100 dark:border-navy-800">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center font-bold shrink-0 border border-amber-500/20">
                              <Building2 className="w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
                                <span className="truncate">{sup.supplierName}</span>
                              </div>
                              <span className="font-mono text-[9px] font-bold text-amber-500 uppercase block mt-0.5">
                                {sup.supplierCode}
                              </span>
                            </div>
                          </div>
                        </td>

                        {/* Phone & Contact Person */}
                        <td className="py-4 px-4 border-b border-slate-100 dark:border-navy-800">
                          <div className="font-mono font-bold text-slate-800 dark:text-slate-200 text-xs">
                            {sup.phoneNumber || '—'}
                          </div>
                          {sup.contactPerson && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                              Rep: {sup.contactPerson}
                            </div>
                          )}
                        </td>

                        {/* Address */}
                        <td className="py-4 px-4 border-b border-slate-100 dark:border-navy-800 text-xs text-slate-600 dark:text-slate-300 max-w-[200px] truncate">
                          {sup.address || '—'}
                        </td>

                        {/* Restock Count */}
                        <td className="py-4 px-4 border-b border-slate-100 dark:border-navy-800 text-center font-mono font-bold text-slate-900 dark:text-white">
                          <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-navy-800 border border-slate-200 dark:border-navy-700">
                            {sup.calculatedCount}
                          </span>
                        </td>

                        {/* Total Purchases Value */}
                        <td className="py-4 px-4 border-b border-slate-100 dark:border-navy-800 text-right font-mono font-black text-emerald-600 dark:text-emerald-400 text-sm">
                          ₦{sup.calculatedTotalValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>

                        {/* Last Restock Date */}
                        <td className="py-4 px-4 border-b border-slate-100 dark:border-navy-800 text-xs font-mono text-slate-500 dark:text-slate-400">
                          {sup.calculatedLastDate ? new Date(sup.calculatedLastDate).toLocaleDateString() : 'Never'}
                        </td>

                        {/* Actions */}
                        <td className="py-4 px-6 border-b border-slate-100 dark:border-navy-800 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setViewingSupplier(sup)}
                              className="px-2.5 py-1.5 rounded-lg text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-navy-800 text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer border border-amber-500/20"
                              title="View Purchase History"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>History</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setRestockSupplier(sup)}
                              className="px-2.5 py-1.5 rounded-lg text-white bg-emerald-600 hover:bg-emerald-500 text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer shadow-xs"
                              title="Record Restock"
                            >
                              <PlusCircle className="w-3.5 h-3.5" />
                              <span>Restock</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setModalError(null);
                                setEditingSupplier(sup);
                              }}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-navy-800 transition-colors cursor-pointer"
                              title="Edit Supplier"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDeleteSupplier(sup)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors cursor-pointer"
                              title="Delete Supplier"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Modal: Add New Supplier */}
      {isAddModalOpen && (
        <SupplierModal
          isOpen={isAddModalOpen}
          onClose={() => setIsAddModalOpen(false)}
          onSubmit={handleAddSupplierSubmit}
          loading={modalLoading}
          error={modalError}
        />
      )}

      {/* Modal: Edit Existing Supplier */}
      {editingSupplier && (
        <SupplierModal
          isOpen={Boolean(editingSupplier)}
          onClose={() => setEditingSupplier(null)}
          onSubmit={handleEditSupplierSubmit}
          initialSupplier={editingSupplier}
          loading={modalLoading}
          error={modalError}
        />
      )}

      {/* Modal: View Supplier Detail & Purchase History */}
      {viewingSupplier && (
        <SupplierDetailModal
          isOpen={Boolean(viewingSupplier)}
          onClose={() => setViewingSupplier(null)}
          supplier={viewingSupplier}
          movements={movements}
          onOpenRestockWithSupplier={(sup) => setRestockSupplier(sup)}
        />
      )}

      {/* Modal: Record Restock directly for selected supplier */}
      {restockSupplier && (
        <RecordRestockModal
          isOpen={Boolean(restockSupplier)}
          onClose={() => setRestockSupplier(null)}
          product={products[0] || null}
          products={products}
          suppliers={suppliers}
          onRestockCompleted={handleRestockSubmit}
          onQuickCreateSupplier={handleAddSupplierSubmit}
          loading={modalLoading}
          error={modalError}
        />
      )}
    </div>
  );
};
