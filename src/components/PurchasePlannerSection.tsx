import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  PurchasePlan,
  PurchasePlanInput,
  PurchasePlanItem,
  PurchasePlanItemInput,
  PurchasePlanStatus,
  Product,
  Supplier,
} from '../types';
import {
  subscribeToPurchasePlans,
  createPurchasePlan,
  updatePurchasePlan,
  updatePurchasePlanStatus,
  deletePurchasePlan,
  subscribeToPurchasePlanItems,
  addPurchasePlanItem,
  updatePurchasePlanItem,
  markPurchasePlanItemStatus,
  deletePurchasePlanItem,
  computePlanSummary,
  confirmPurchaseAndSyncInventoryTransaction,
} from '../services/purchasePlannerService';
import { subscribeToUserProducts } from '../services/inventoryService';
import { subscribeToUserSuppliers } from '../services/supplierService';
import { PurchasePlanModal } from './PurchasePlanModal';
import { PurchasePlanItemModal } from './PurchasePlanItemModal';
import { MarkPurchasedModal, MarkPurchasedConfirmPayload } from './MarkPurchasedModal';
import { getHumanReadableErrorMessage } from '../firebaseErrors';
import {
  ClipboardList,
  Plus,
  Search,
  Calendar,
  MapPin,
  Edit2,
  Trash2,
  CheckCircle2,
  Circle,
  AlertCircle,
  RefreshCw,
  ShoppingBag,
  TrendingDown,
  TrendingUp,
  Scale,
  Building2,
  Package,
  Check,
  X,
  FileText,
  Wallet,
} from 'lucide-react';

interface PurchasePlannerSectionProps {
  userId: string;
}

const STATUS_CONFIG: Record<
  PurchasePlanStatus,
  { label: string; shortLabel: string; badgeClass: string }
> = {
  draft: {
    label: 'Planning (Pre-Trip)',
    shortLabel: 'Planning',
    badgeClass:
      'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30',
  },
  shopping: {
    label: 'Shopping (At Market)',
    shortLabel: 'Shopping',
    badgeClass:
      'bg-sky-500/15 text-sky-600 dark:text-sky-400 border border-sky-500/30',
  },
  completed: {
    label: 'Completed',
    shortLabel: 'Completed',
    badgeClass:
      'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30',
  },
};

export const PurchasePlannerSection: React.FC<PurchasePlannerSectionProps> = ({ userId }) => {
  const [plans, setPlans] = useState<PurchasePlan[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [items, setItems] = useState<PurchasePlanItem[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);

  const [plansLoading, setPlansLoading] = useState(true);
  const [itemsLoading, setItemsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [planSearch, setPlanSearch] = useState('');
  const [planStatusFilter, setPlanStatusFilter] = useState<'all' | PurchasePlanStatus>('all');
  const [itemSearch, setItemSearch] = useState('');
  const [itemStatusFilter, setItemStatusFilter] = useState<'all' | 'pending' | 'purchased'>('all');

  // Modals state
  const [isPlanModalOpen, setIsPlanModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<PurchasePlan | null>(null);
  const [isItemModalOpen, setIsItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<PurchasePlanItem | null>(null);
  const [markingItem, setMarkingItem] = useState<PurchasePlanItem | null>(null);

  // Custom Confirm Delete Modal
  const [confirmDelete, setConfirmDelete] = useState<
    | { type: 'plan'; plan: PurchasePlan }
    | { type: 'item'; item: PurchasePlanItem }
    | null
  >(null);

  const [modalLoading, setModalLoading] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const isConfirmingPurchaseRef = useRef(false);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Subscribe to purchase plans + read-only products/suppliers for quick suggestions
  useEffect(() => {
    setPlansLoading(true);
    setError(null);

    const unsubPlans = subscribeToPurchasePlans(
      userId,
      (fetchedPlans) => {
        setPlans(fetchedPlans);
        setPlansLoading(false);
        setSelectedPlanId((prev) => {
          if (prev && fetchedPlans.some((p) => p.id === prev)) return prev;
          return fetchedPlans.length > 0 ? fetchedPlans[0].id : null;
        });
      },
      (err) => {
        setError(getHumanReadableErrorMessage(err));
        setPlansLoading(false);
      }
    );

    const unsubProducts = subscribeToUserProducts(
      userId,
      (prods) => setProducts(prods),
      () => {}
    );

    const unsubSuppliers = subscribeToUserSuppliers(
      userId,
      (sups) => setSuppliers(sups),
      () => {}
    );

    return () => {
      unsubPlans();
      unsubProducts();
      unsubSuppliers();
    };
  }, [userId]);

  // Subscribe to items of currently selected shopping list
  useEffect(() => {
    if (!selectedPlanId) {
      setItems([]);
      setItemsLoading(false);
      return;
    }

    setItemsLoading(true);
    const unsubItems = subscribeToPurchasePlanItems(
      userId,
      selectedPlanId,
      (fetchedItems) => {
        setItems(fetchedItems);
        setItemsLoading(false);
      },
      (err) => {
        setError(getHumanReadableErrorMessage(err));
        setItemsLoading(false);
      }
    );

    return () => unsubItems();
  }, [userId, selectedPlanId]);

  const activePlan = useMemo(
    () => plans.find((p) => p.id === selectedPlanId) || null,
    [plans, selectedPlanId]
  );

  const filteredPlans = useMemo(() => {
    return plans.filter((p) => {
      if (planStatusFilter !== 'all' && p.status !== planStatusFilter) return false;
      if (!planSearch.trim()) return true;
      const q = planSearch.toLowerCase();
      return (
        p.title.toLowerCase().includes(q) ||
        (p.marketLocation && p.marketLocation.toLowerCase().includes(q)) ||
        p.tripDate.toLowerCase().includes(q)
      );
    });
  }, [plans, planSearch, planStatusFilter]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (itemStatusFilter === 'pending' && item.isPurchased) return false;
      if (itemStatusFilter === 'purchased' && !item.isPurchased) return false;
      if (!itemSearch.trim()) return true;
      const q = itemSearch.toLowerCase();
      return (
        item.productName.toLowerCase().includes(q) ||
        (item.supplierName && item.supplierName.toLowerCase().includes(q)) ||
        (item.notes && item.notes.toLowerCase().includes(q))
      );
    });
  }, [items, itemSearch, itemStatusFilter]);

  // Live Budget vs Actual metrics for active list
  const liveMetrics = useMemo(() => {
    const summary = computePlanSummary(items);
    let estimatedOfPurchased = 0;
    let estimatedOfRemaining = 0;

    for (const item of items) {
      const est = (item.plannedQuantity || 0) * (item.expectedBuyingPrice || 0);
      if (item.isPurchased) {
        estimatedOfPurchased += est;
      } else {
        estimatedOfRemaining += est;
      }
    }

    const purchasedVariance = summary.actualTotal - estimatedOfPurchased;
    const totalBudgetVariance = summary.actualTotal - summary.estimatedTotal;
    const progressPercent =
      summary.itemCount > 0 ? Math.round((summary.purchasedCount / summary.itemCount) * 100) : 0;

    return {
      ...summary,
      estimatedOfPurchased,
      estimatedOfRemaining,
      purchasedVariance,
      totalBudgetVariance,
      progressPercent,
    };
  }, [items]);

  // Handlers
  const handleCreateOrUpdatePlan = async (input: PurchasePlanInput) => {
    setModalLoading(true);
    setModalError(null);
    try {
      if (editingPlan) {
        await updatePurchasePlan(userId, editingPlan.id, input);
        showToast(`Shopping list "${input.title}" updated.`);
      } else {
        const created = await createPurchasePlan(userId, input);
        setSelectedPlanId(created.id);
        showToast(`Shopping list "${created.title}" created.`);
      }
      setIsPlanModalOpen(false);
      setEditingPlan(null);
    } catch (err) {
      setModalError(getHumanReadableErrorMessage(err));
    } finally {
      setModalLoading(false);
    }
  };

  const handleStatusChange = async (planId: string, nextStatus: PurchasePlanStatus) => {
    try {
      await updatePurchasePlanStatus(userId, planId, nextStatus);
      showToast(`List status updated to ${STATUS_CONFIG[nextStatus].shortLabel}.`);
    } catch (err) {
      setError(getHumanReadableErrorMessage(err));
    }
  };

  const handleCreateOrUpdateItem = async (input: PurchasePlanItemInput) => {
    if (!activePlan) return;
    setModalLoading(true);
    setModalError(null);
    try {
      if (editingItem) {
        await updatePurchasePlanItem(userId, activePlan.id, editingItem.id, input);
        showToast(`Updated "${input.productName}".`);
      } else {
        await addPurchasePlanItem(userId, activePlan.id, input);
        showToast(`Added "${input.productName}" to shopping list.`);
      }
      setIsItemModalOpen(false);
      setEditingItem(null);
    } catch (err) {
      setModalError(getHumanReadableErrorMessage(err));
    } finally {
      setModalLoading(false);
    }
  };

  const openMarkPurchasedModal = (item: PurchasePlanItem) => {
    setModalError(null);
    setMarkingItem(item);
  };

  const handleConfirmMarkPurchased = async (data: MarkPurchasedConfirmPayload) => {
    if (!activePlan || !markingItem) return;
    if (isConfirmingPurchaseRef.current) return;

    isConfirmingPurchaseRef.current = true;
    setModalLoading(true);
    setModalError(null);
    try {
      if (markingItem.isPurchased) {
        await markPurchasePlanItemStatus(userId, activePlan.id, markingItem, {
          isPurchased: true,
          actualQuantity: data.actualQuantity,
          actualBuyingPrice: data.actualBuyingPrice,
        });
        showToast(
          `Updated actuals for "${markingItem.productName}" (no duplicate inventory stock added).`
        );
      } else {
        const result = await confirmPurchaseAndSyncInventoryTransaction(
          userId,
          activePlan,
          markingItem,
          data
        );
        const actionLabel = result.createdNewProduct
          ? `Created "${result.productName}" in Inventory with ${result.newStockQuantity} in stock`
          : `Added +${result.quantityAddedToStock} to "${result.productName}" (New stock: ${result.newStockQuantity})`;
        showToast(`${actionLabel} & recorded in Purchase History.`);
      }
      setMarkingItem(null);
    } catch (err) {
      setModalError(getHumanReadableErrorMessage(err));
    } finally {
      isConfirmingPurchaseRef.current = false;
      setModalLoading(false);
    }
  };

  const handleUnmarkPurchased = async (item: PurchasePlanItem) => {
    if (!activePlan) return;
    try {
      await markPurchasePlanItemStatus(userId, activePlan.id, item, {
        isPurchased: false,
      });
      showToast(`"${item.productName}" marked as Not Purchased.`);
    } catch (err) {
      setError(getHumanReadableErrorMessage(err));
    }
  };

  const handleExecuteDelete = async () => {
    if (!confirmDelete) return;
    setModalLoading(true);
    try {
      if (confirmDelete.type === 'plan') {
        await deletePurchasePlan(userId, confirmDelete.plan.id);
        showToast(`Deleted shopping list "${confirmDelete.plan.title}".`);
        if (selectedPlanId === confirmDelete.plan.id) {
          setSelectedPlanId(null);
        }
      } else if (activePlan) {
        await deletePurchasePlanItem(userId, activePlan.id, confirmDelete.item.id);
        showToast(`Removed "${confirmDelete.item.productName}" from list.`);
      }
      setConfirmDelete(null);
    } catch (err) {
      setError(getHumanReadableErrorMessage(err));
    } finally {
      setModalLoading(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Toast Feedback Banner */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2.5 bg-navy-950 text-white border border-amber-500/40 px-4 py-3 rounded-2xl shadow-2xl animate-in slide-in-from-bottom-4 duration-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="text-xs font-bold">{toastMessage}</span>
        </div>
      )}

      {/* Top Module Header */}
      <div className="bg-gradient-to-br from-navy-950 via-navy-900 to-[#0B132B] rounded-2xl p-5 sm:p-6 border border-navy-800 shadow-xl text-white">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start sm:items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
              <ClipboardList className="w-6 h-6 text-amber-400" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white">
                  Purchase Planner &amp; Shopping List
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-400 border border-amber-500/30">
                  Pre-Trip Procurement
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-300 mt-1">
                Plan stock before market trips, track supplier expectations, mark purchased items, and compare estimated budget vs actual spending.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setEditingPlan(null);
              setModalError(null);
              setIsPlanModalOpen(true);
            }}
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-navy-950 font-black text-xs sm:text-sm shadow-lg shadow-amber-500/20 flex items-center justify-center gap-2 transition-all cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>New Shopping List</span>
          </button>
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 flex items-center justify-between gap-3 text-rose-700 dark:text-rose-300 text-xs sm:text-sm">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-5 h-5 text-rose-500 shrink-0" />
            <span className="font-semibold">{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            className="p-1 rounded-lg hover:bg-rose-200/40 dark:hover:bg-rose-900/40 cursor-pointer"
            aria-label="Dismiss error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Responsive Grid: Lists Sidebar + Active Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Panel: Previous & Active Shopping Lists */}
        <section className="lg:col-span-4 xl:col-span-3 bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200 dark:border-navy-800 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-navy-800 bg-slate-50/70 dark:bg-navy-950/60 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-amber-500" />
                <span>Shopping Lists</span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-black bg-navy-900 text-amber-400">
                  {plans.length}
                </span>
              </h3>
            </div>

            {/* Search Lists */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={planSearch}
                onChange={(e) => setPlanSearch(e.target.value)}
                placeholder="Search trip or market..."
                className="w-full bg-white dark:bg-[#070B14] border border-slate-200 dark:border-navy-700 rounded-xl pl-9 pr-3 py-2 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            {/* Status Filter Chips */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {(['all', 'draft', 'shopping', 'completed'] as const).map((statusKey) => (
                <button
                  key={statusKey}
                  type="button"
                  onClick={() => setPlanStatusFilter(statusKey)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap ${
                    planStatusFilter === statusKey
                      ? 'bg-amber-500 text-navy-950 shadow-sm'
                      : 'bg-slate-100 dark:bg-navy-900 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-navy-800'
                  }`}
                >
                  {statusKey === 'all' ? 'All' : STATUS_CONFIG[statusKey].shortLabel}
                </button>
              ))}
            </div>
          </div>

          <div className="p-3 space-y-2 max-h-[420px] lg:max-h-[680px] overflow-y-auto custom-scrollbar">
            {plansLoading ? (
              <div className="py-10 flex flex-col items-center justify-center text-slate-400 gap-2">
                <RefreshCw className="w-5 h-5 animate-spin text-amber-500" />
                <span className="text-xs font-semibold">Loading shopping lists...</span>
              </div>
            ) : filteredPlans.length === 0 ? (
              <div className="py-8 px-4 text-center space-y-2.5">
                <ClipboardList className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  {plans.length === 0
                    ? 'No shopping lists created yet.'
                    : 'No shopping lists match your filter.'}
                </p>
                {plans.length === 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPlan(null);
                      setIsPlanModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 text-navy-950 text-xs font-black cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Create First List</span>
                  </button>
                )}
              </div>
            ) : (
              filteredPlans.map((plan) => {
                const isSelected = plan.id === selectedPlanId;
                const progress =
                  plan.itemCount > 0 ? Math.round((plan.purchasedCount / plan.itemCount) * 100) : 0;

                return (
                  <div
                    key={plan.id}
                    onClick={() => setSelectedPlanId(plan.id)}
                    className={`group rounded-xl p-3.5 border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-navy-950 text-white border-amber-500 shadow-lg shadow-amber-500/10'
                        : 'bg-slate-50/70 dark:bg-navy-950/50 border-slate-200 dark:border-navy-800 hover:border-amber-500/50 text-slate-900 dark:text-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <h4 className="text-xs sm:text-sm font-extrabold truncate">{plan.title}</h4>
                        <div
                          className={`flex items-center gap-2 mt-1 text-[11px] flex-wrap ${
                            isSelected ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          <span className="inline-flex items-center gap-1 font-mono">
                            <Calendar className="w-3 h-3 text-amber-500" />
                            {plan.tripDate}
                          </span>
                          {plan.marketLocation && (
                            <span className="inline-flex items-center gap-1 truncate max-w-[140px]">
                              <MapPin className="w-3 h-3 text-amber-500 shrink-0" />
                              <span className="truncate">{plan.marketLocation}</span>
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingPlan(plan);
                            setModalError(null);
                            setIsPlanModalOpen(true);
                          }}
                          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                            isSelected
                              ? 'text-slate-300 hover:text-white hover:bg-navy-900'
                              : 'text-slate-400 hover:text-amber-500 hover:bg-slate-200/70 dark:hover:bg-navy-900'
                          }`}
                          title="Edit list details"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDelete({ type: 'plan', plan });
                          }}
                          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                            isSelected
                              ? 'text-slate-300 hover:text-rose-400 hover:bg-navy-900'
                              : 'text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                          }`}
                          title="Delete shopping list"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px]">
                      <span
                        className={`px-2 py-0.5 rounded-md font-bold ${STATUS_CONFIG[plan.status].badgeClass}`}
                      >
                        {STATUS_CONFIG[plan.status].shortLabel}
                      </span>
                      <span className="font-mono font-bold tabular-nums text-amber-500">
                        Est. ₦{(plan.estimatedTotal || 0).toLocaleString()}
                      </span>
                    </div>

                    <div className="mt-2 space-y-1">
                      <div className="flex items-center justify-between text-[10px] font-semibold">
                        <span className={isSelected ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'}>
                          {plan.purchasedCount}/{plan.itemCount} bought
                        </span>
                        <span className={isSelected ? 'text-emerald-400' : 'text-emerald-600 dark:text-emerald-400'}>
                          Spent: ₦{(plan.actualTotal || 0).toLocaleString()}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-200 dark:bg-navy-900 overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Right Panel: Active Shopping List Workspace */}
        <section className="lg:col-span-8 xl:col-span-9 space-y-5 min-w-0">
          {!activePlan ? (
            <div className="bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200 dark:border-navy-800 p-10 text-center space-y-4 shadow-sm">
              <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mx-auto">
                <ClipboardList className="w-8 h-8 text-amber-500" />
              </div>
              <div className="max-w-md mx-auto space-y-1.5">
                <h3 className="text-lg font-black text-slate-900 dark:text-white">
                  Plan Your Next Stock Buying Trip
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  Create a shopping list before travelling to the market. Add products, expected buying prices, suppliers, and track actual spending on the spot.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingPlan(null);
                  setModalError(null);
                  setIsPlanModalOpen(true);
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-navy-950 font-black text-xs sm:text-sm shadow-lg shadow-amber-500/20 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                <span>Create New Shopping List</span>
              </button>
            </div>
          ) : (
            <>
              {/* Active List Banner & Controls */}
              <div className="bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200 dark:border-navy-800 p-5 shadow-sm space-y-4">
                <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h3 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white truncate">
                        {activePlan.title}
                      </h3>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${STATUS_CONFIG[activePlan.status].badgeClass}`}
                      >
                        {STATUS_CONFIG[activePlan.status].label}
                      </span>
                    </div>

                    <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
                      <span className="inline-flex items-center gap-1.5 font-semibold">
                        <Calendar className="w-3.5 h-3.5 text-amber-500" />
                        <span className="font-mono">{activePlan.tripDate}</span>
                      </span>
                      {activePlan.marketLocation && (
                        <span className="inline-flex items-center gap-1.5 font-semibold">
                          <MapPin className="w-3.5 h-3.5 text-amber-500" />
                          <span>{activePlan.marketLocation}</span>
                        </span>
                      )}
                    </div>

                    {activePlan.notes && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-navy-950/70 border border-slate-200 dark:border-navy-800 rounded-xl px-3 py-2 flex items-start gap-2 mt-2">
                        <FileText className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                        <span>{activePlan.notes}</span>
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <select
                      aria-label="Update shopping list status"
                      value={activePlan.status}
                      onChange={(e) =>
                        handleStatusChange(activePlan.id, e.target.value as PurchasePlanStatus)
                      }
                      className="bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-navy-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer"
                    >
                      <option value="draft">Planning (Pre-Trip)</option>
                      <option value="shopping">Shopping (At Market)</option>
                      <option value="completed">Completed</option>
                    </select>

                    <button
                      type="button"
                      onClick={() => {
                        setEditingPlan(activePlan);
                        setModalError(null);
                        setIsPlanModalOpen(true);
                      }}
                      className="px-3 py-2 rounded-xl border border-slate-200 dark:border-navy-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-navy-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Edit2 className="w-3.5 h-3.5 text-amber-500" />
                      <span>Edit List</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setConfirmDelete({ type: 'plan', plan: activePlan })}
                      className="px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setEditingItem(null);
                        setModalError(null);
                        setIsItemModalOpen(true);
                      }}
                      className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-navy-950 font-black text-xs shadow-md shadow-amber-500/20 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-4 h-4 stroke-[2.5]" />
                      <span>Add Item</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Estimated Budget vs Actual Spending KPI Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {/* 1. Estimated Total Budget */}
                <div className="bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200 dark:border-navy-800 p-4 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Estimated Budget
                    </span>
                    <Wallet className="w-4 h-4 text-amber-500" />
                  </div>
                  <p className="text-xl sm:text-2xl font-mono font-black tabular-nums text-slate-900 dark:text-white mt-2">
                    ₦{liveMetrics.estimatedTotal.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    Planned total across {liveMetrics.itemCount} item{liveMetrics.itemCount === 1 ? '' : 's'}
                  </p>
                </div>

                {/* 2. Actual Spending */}
                <div className="bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200 dark:border-navy-800 p-4 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Actual Spending
                    </span>
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  </div>
                  <p className="text-xl sm:text-2xl font-mono font-black tabular-nums text-emerald-600 dark:text-emerald-400 mt-2">
                    ₦{liveMetrics.actualTotal.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    Est. for bought items: ₦{liveMetrics.estimatedOfPurchased.toLocaleString()}
                  </p>
                </div>

                {/* 3. Budget Variance (Purchased Actual vs Purchased Expected) */}
                <div className="bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200 dark:border-navy-800 p-4 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Price Variance (Bought)
                    </span>
                    <Scale className="w-4 h-4 text-amber-500" />
                  </div>
                  {liveMetrics.purchasedCount === 0 ? (
                    <>
                      <p className="text-xl sm:text-2xl font-mono font-black tabular-nums text-slate-400 mt-2">
                        ₦0
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                        Mark items purchased to track variance
                      </p>
                    </>
                  ) : (
                    <>
                      <p
                        className={`text-xl sm:text-2xl font-mono font-black tabular-nums mt-2 flex items-center gap-1.5 ${
                          liveMetrics.purchasedVariance > 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : liveMetrics.purchasedVariance < 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {liveMetrics.purchasedVariance > 0 ? (
                          <TrendingUp className="w-5 h-5 shrink-0" />
                        ) : liveMetrics.purchasedVariance < 0 ? (
                          <TrendingDown className="w-5 h-5 shrink-0" />
                        ) : null}
                        <span>
                          {liveMetrics.purchasedVariance > 0
                            ? `+₦${liveMetrics.purchasedVariance.toLocaleString()}`
                            : liveMetrics.purchasedVariance < 0
                            ? `-₦${Math.abs(liveMetrics.purchasedVariance).toLocaleString()}`
                            : '₦0'}
                        </span>
                      </p>
                      <p className="text-[11px] font-semibold mt-1 text-slate-500 dark:text-slate-400">
                        {liveMetrics.purchasedVariance > 0
                          ? 'Over expected price on bought items'
                          : liveMetrics.purchasedVariance < 0
                          ? 'Saved below expected buying prices'
                          : 'Exactly matched expected prices'}
                      </p>
                    </>
                  )}
                </div>

                {/* 4. Progress & Remaining Est. */}
                <div className="bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200 dark:border-navy-800 p-4 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Shopping Progress
                    </span>
                    <span className="text-xs font-mono font-black text-amber-500">
                      {liveMetrics.progressPercent}%
                    </span>
                  </div>
                  <p className="text-xl sm:text-2xl font-mono font-black tabular-nums text-slate-900 dark:text-white mt-2">
                    {liveMetrics.purchasedCount} / {liveMetrics.itemCount}{' '}
                    <span className="text-xs font-sans font-bold text-slate-500 dark:text-slate-400">
                      Items
                    </span>
                  </p>
                  <div className="mt-2 h-2 rounded-full bg-slate-100 dark:bg-navy-900 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-amber-500 to-emerald-500 rounded-full transition-all duration-300"
                      style={{ width: `${liveMetrics.progressPercent}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Estimated Budget vs Actual Spending Comparison Bar */}
              {liveMetrics.itemCount > 0 && (
                <div className="bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200 dark:border-navy-800 p-4 sm:p-5 shadow-sm space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Scale className="w-4 h-4 text-amber-500 shrink-0" />
                      <h4 className="text-xs sm:text-sm font-black uppercase tracking-wider text-slate-900 dark:text-white">
                        Estimated Budget vs Actual Spending
                      </h4>
                    </div>
                    <div className="flex items-center gap-4 text-xs font-bold flex-wrap">
                      <span className="text-slate-600 dark:text-slate-300">
                        Est. Budget:{' '}
                        <span className="font-mono font-black text-amber-600 dark:text-amber-400">
                          ₦{liveMetrics.estimatedTotal.toLocaleString()}
                        </span>
                      </span>
                      <span className="text-slate-600 dark:text-slate-300">
                        Actual Spent:{' '}
                        <span className="font-mono font-black text-emerald-600 dark:text-emerald-400">
                          ₦{liveMetrics.actualTotal.toLocaleString()}
                        </span>
                      </span>
                      <span className="text-slate-600 dark:text-slate-300">
                        Est. Left to Buy:{' '}
                        <span className="font-mono font-black text-slate-900 dark:text-white">
                          ₦{liveMetrics.estimatedOfRemaining.toLocaleString()}
                        </span>
                      </span>
                    </div>
                  </div>

                  {(() => {
                    const spendPct =
                      liveMetrics.estimatedTotal > 0
                        ? Math.min(100, Math.round((liveMetrics.actualTotal / liveMetrics.estimatedTotal) * 100))
                        : 0;
                    const isOverTotalBudget =
                      liveMetrics.estimatedTotal > 0 && liveMetrics.actualTotal > liveMetrics.estimatedTotal;

                    return (
                      <div className="space-y-1.5">
                        <div className="h-3 rounded-full bg-slate-100 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              isOverTotalBudget
                                ? 'bg-gradient-to-r from-amber-500 to-rose-500'
                                : 'bg-gradient-to-r from-amber-500 to-emerald-500'
                            }`}
                            style={{ width: `${spendPct}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          <span>
                            {liveMetrics.estimatedTotal > 0
                              ? `${Math.round((liveMetrics.actualTotal / liveMetrics.estimatedTotal) * 100)}% of total estimated budget spent`
                              : 'Add expected prices to compare budget'}
                          </span>
                          <span
                            className={`font-mono font-bold ${
                              liveMetrics.totalBudgetVariance > 0
                                ? 'text-rose-500'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {liveMetrics.totalBudgetVariance > 0
                              ? `₦${liveMetrics.totalBudgetVariance.toLocaleString()} over total budget`
                              : `₦${Math.abs(liveMetrics.totalBudgetVariance).toLocaleString()} budget remaining`}
                          </span>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* Items Table / Checklist Container */}
              <div className="bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200 dark:border-navy-800 shadow-sm overflow-hidden">
                {/* Filter Toolbar */}
                <div className="p-4 border-b border-slate-200 dark:border-navy-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-slate-50/70 dark:bg-navy-950/60">
                  <div className="flex items-center gap-2 flex-wrap">
                    {[
                      { key: 'all', label: `All (${items.length})` },
                      {
                        key: 'pending',
                        label: `Not Purchased (${items.filter((i) => !i.isPurchased).length})`,
                      },
                      {
                        key: 'purchased',
                        label: `Purchased (${items.filter((i) => i.isPurchased).length})`,
                      },
                    ].map((tab) => (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setItemStatusFilter(tab.key as any)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                          itemStatusFilter === tab.key
                            ? 'bg-navy-950 dark:bg-amber-500 text-white dark:text-navy-950 shadow-sm'
                            : 'bg-white dark:bg-navy-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-navy-800 hover:border-amber-500/40'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <div className="relative w-full sm:w-64">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={itemSearch}
                      onChange={(e) => setItemSearch(e.target.value)}
                      placeholder="Filter product or supplier..."
                      className="w-full bg-white dark:bg-[#070B14] border border-slate-200 dark:border-navy-700 rounded-xl pl-9 pr-3 py-2 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                </div>

                {itemsLoading ? (
                  <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-400">
                    <RefreshCw className="w-6 h-6 animate-spin text-amber-500" />
                    <span className="text-xs font-semibold">Loading items...</span>
                  </div>
                ) : filteredItems.length === 0 ? (
                  <div className="py-12 px-4 text-center space-y-3">
                    <Package className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
                    <div>
                      <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                        {items.length === 0
                          ? 'This shopping list has no items yet'
                          : 'No items match the current filter'}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        {items.length === 0
                          ? 'Add products with planned quantities, expected buying prices, and suppliers.'
                          : 'Try clearing your search or switching the status tab.'}
                      </p>
                    </div>
                    {items.length === 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingItem(null);
                          setModalError(null);
                          setIsItemModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-navy-950 font-black text-xs cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Add First Item</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    {/* Desktop Table View */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-navy-800 bg-slate-50/50 dark:bg-navy-950/40 text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            <th className="py-3 px-4">Status</th>
                            <th className="py-3 px-4">Product &amp; Notes</th>
                            <th className="py-3 px-4">Supplier</th>
                            <th className="py-3 px-4 text-right">Planned (Qty × Price)</th>
                            <th className="py-3 px-4 text-right">Est. Total</th>
                            <th className="py-3 px-4 text-right">Actual (Qty × Price)</th>
                            <th className="py-3 px-4 text-right">Actual Total</th>
                            <th className="py-3 px-4 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-navy-800/70 text-xs">
                          {filteredItems.map((item) => {
                            const estTotal = item.plannedQuantity * item.expectedBuyingPrice;
                            const actualQty = item.actualQuantity ?? item.plannedQuantity;
                            const actualPrice = item.actualBuyingPrice ?? item.expectedBuyingPrice;
                            const actualTotal = item.isPurchased ? actualQty * actualPrice : 0;
                            const diff = item.isPurchased ? actualTotal - estTotal : 0;

                            return (
                              <tr
                                key={item.id}
                                className={`transition-colors ${
                                  item.isPurchased
                                    ? 'bg-emerald-500/[0.03] hover:bg-emerald-500/[0.06]'
                                    : 'hover:bg-slate-50 dark:hover:bg-navy-900/40'
                                }`}
                              >
                                <td className="py-3.5 px-4 align-top">
                                  {item.isPurchased ? (
                                    <button
                                      type="button"
                                      onClick={() => handleUnmarkPurchased(item)}
                                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 font-bold hover:bg-emerald-500/25 cursor-pointer whitespace-nowrap"
                                      title="Click to mark as Not Purchased"
                                    >
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      <span>Purchased</span>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => openMarkPurchasedModal(item)}
                                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-navy-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-navy-700 font-bold hover:border-emerald-500 hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer whitespace-nowrap"
                                      title="Mark as Purchased & enter actual price"
                                    >
                                      <Circle className="w-3.5 h-3.5" />
                                      <span>Mark Bought</span>
                                    </button>
                                  )}
                                </td>

                                <td className="py-3.5 px-4 align-top max-w-[240px]">
                                  <div className="font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                                    <span className={item.isPurchased ? 'line-through decoration-emerald-500/60' : ''}>
                                      {item.productName}
                                    </span>
                                    <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-navy-900 text-[10px] font-bold text-slate-500 dark:text-slate-400">
                                      {item.unit}
                                    </span>
                                  </div>
                                  {item.notes && (
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
                                      {item.notes}
                                    </p>
                                  )}
                                </td>

                                <td className="py-3.5 px-4 align-top">
                                  {item.supplierName ? (
                                    <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300 font-semibold">
                                      <Building2 className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                      <span>{item.supplierName}</span>
                                    </span>
                                  ) : (
                                    <span className="text-slate-400">—</span>
                                  )}
                                </td>

                                <td className="py-3.5 px-4 align-top text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                  {item.plannedQuantity} × ₦{item.expectedBuyingPrice.toLocaleString()}
                                </td>

                                <td className="py-3.5 px-4 align-top text-right font-mono font-bold tabular-nums text-amber-600 dark:text-amber-400">
                                  ₦{estTotal.toLocaleString()}
                                </td>

                                <td className="py-3.5 px-4 align-top text-right font-mono tabular-nums">
                                  {item.isPurchased ? (
                                    <button
                                      type="button"
                                      onClick={() => openMarkPurchasedModal(item)}
                                      className="text-emerald-600 dark:text-emerald-400 hover:underline font-semibold cursor-pointer"
                                      title="Edit actual quantity or buying price"
                                    >
                                      {actualQty} × ₦{actualPrice.toLocaleString()}
                                    </button>
                                  ) : (
                                    <span className="text-slate-400">—</span>
                                  )}
                                </td>

                                <td className="py-3.5 px-4 align-top text-right font-mono tabular-nums">
                                  {item.isPurchased ? (
                                    <div>
                                      <span className="font-black text-emerald-600 dark:text-emerald-400 block">
                                        ₦{actualTotal.toLocaleString()}
                                      </span>
                                      {diff !== 0 && (
                                        <span
                                          className={`text-[10px] font-bold ${
                                            diff > 0
                                              ? 'text-rose-500'
                                              : 'text-emerald-500'
                                          }`}
                                        >
                                          {diff > 0 ? `+₦${diff.toLocaleString()}` : `-₦${Math.abs(diff).toLocaleString()}`}
                                        </span>
                                      )}
                                    </div>
                                  ) : (
                                    <span className="text-slate-400">—</span>
                                  )}
                                </td>

                                <td className="py-3.5 px-4 align-top text-right">
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingItem(item);
                                        setModalError(null);
                                        setIsItemModalOpen(true);
                                      }}
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-amber-500 hover:bg-slate-100 dark:hover:bg-navy-900 cursor-pointer"
                                      title="Edit item"
                                    >
                                      <Edit2 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDelete({ type: 'item', item })}
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                                      title="Delete item"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Card View */}
                    <div className="md:hidden divide-y divide-slate-200 dark:divide-navy-800">
                      {filteredItems.map((item) => {
                        const estTotal = item.plannedQuantity * item.expectedBuyingPrice;
                        const actualQty = item.actualQuantity ?? item.plannedQuantity;
                        const actualPrice = item.actualBuyingPrice ?? item.expectedBuyingPrice;
                        const actualTotal = item.isPurchased ? actualQty * actualPrice : 0;

                        return (
                          <div
                            key={item.id}
                            className={`p-4 space-y-3 ${
                              item.isPurchased ? 'bg-emerald-500/[0.04]' : ''
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <h4
                                    className={`text-sm font-black text-slate-900 dark:text-white ${
                                      item.isPurchased ? 'line-through decoration-emerald-500/60' : ''
                                    }`}
                                  >
                                    {item.productName}
                                  </h4>
                                  <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-navy-900 text-[10px] font-bold text-slate-500 dark:text-slate-400">
                                    {item.unit}
                                  </span>
                                </div>
                                {item.supplierName && (
                                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1">
                                    <Building2 className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                    <span>{item.supplierName}</span>
                                  </p>
                                )}
                                {item.notes && (
                                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                                    {item.notes}
                                  </p>
                                )}
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingItem(item);
                                    setModalError(null);
                                    setIsItemModalOpen(true);
                                  }}
                                  className="p-2 rounded-lg text-slate-400 hover:text-amber-500 bg-slate-100 dark:bg-navy-900 cursor-pointer"
                                  aria-label="Edit item"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDelete({ type: 'item', item })}
                                  className="p-2 rounded-lg text-slate-400 hover:text-rose-500 bg-slate-100 dark:bg-navy-900 cursor-pointer"
                                  aria-label="Delete item"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-navy-950/70 border border-slate-200 dark:border-navy-800 text-xs">
                              <div>
                                <span className="text-[10px] font-bold uppercase text-slate-400 block">
                                  Planned Estimate
                                </span>
                                <span className="font-mono font-bold text-slate-700 dark:text-slate-300">
                                  {item.plannedQuantity} × ₦{item.expectedBuyingPrice.toLocaleString()}
                                </span>
                                <span className="font-mono font-black text-amber-600 dark:text-amber-400 block mt-0.5">
                                  ₦{estTotal.toLocaleString()}
                                </span>
                              </div>
                              <div>
                                <span className="text-[10px] font-bold uppercase text-slate-400 block">
                                  Actual Purchase
                                </span>
                                {item.isPurchased ? (
                                  <>
                                    <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                                      {actualQty} × ₦{actualPrice.toLocaleString()}
                                    </span>
                                    <span className="font-mono font-black text-emerald-600 dark:text-emerald-400 block mt-0.5">
                                      ₦{actualTotal.toLocaleString()}
                                    </span>
                                  </>
                                ) : (
                                  <span className="text-slate-400 font-semibold">Not bought yet</span>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              {item.isPurchased ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openMarkPurchasedModal(item)}
                                    className="flex-1 py-2 px-3 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                    <span>Edit Actual Price/Qty</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleUnmarkPurchased(item)}
                                    className="py-2 px-3 rounded-xl bg-slate-100 dark:bg-navy-900 text-slate-600 dark:text-slate-300 text-xs font-bold cursor-pointer"
                                  >
                                    Unmark
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => openMarkPurchasedModal(item)}
                                  className="w-full py-2.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-navy-950 text-xs font-black flex items-center justify-center gap-2 shadow-sm cursor-pointer"
                                >
                                  <Check className="w-4 h-4 stroke-[2.5]" />
                                  <span>Mark as Purchased &amp; Enter Actual Price</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </section>
      </div>

      {/* Create / Edit Shopping List Modal */}
      <PurchasePlanModal
        isOpen={isPlanModalOpen}
        onClose={() => {
          setIsPlanModalOpen(false);
          setEditingPlan(null);
        }}
        onSubmit={handleCreateOrUpdatePlan}
        initialPlan={editingPlan}
        loading={modalLoading}
        error={modalError}
      />

      {/* Add / Edit Item Modal */}
      <PurchasePlanItemModal
        isOpen={isItemModalOpen}
        onClose={() => {
          setIsItemModalOpen(false);
          setEditingItem(null);
        }}
        onSubmit={handleCreateOrUpdateItem}
        initialItem={editingItem}
        products={products}
        suppliers={suppliers}
        loading={modalLoading}
        error={modalError}
      />

      {/* Mark Purchased & Enter Actuals Modal */}
      <MarkPurchasedModal
        isOpen={Boolean(markingItem)}
        item={markingItem}
        onClose={() => {
          if (!modalLoading) {
            setModalError(null);
            setMarkingItem(null);
          }
        }}
        onConfirm={handleConfirmMarkPurchased}
        products={products}
        suppliers={suppliers}
        marketLocation={activePlan?.marketLocation}
        loading={modalLoading}
        error={modalError}
      />

      {/* Custom Confirm Delete Modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-navy-950/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-navy-800 rounded-2xl max-w-sm w-full p-6 shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-500 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-black text-slate-900 dark:text-white">
                  {confirmDelete.type === 'plan' ? 'Delete Shopping List?' : 'Remove Item?'}
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {confirmDelete.type === 'plan'
                    ? `Are you sure you want to delete "${confirmDelete.plan.title}" and all its items? This cannot be undone.`
                    : `Remove "${confirmDelete.item.productName}" from this shopping list?`}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={modalLoading}
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-navy-900 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={modalLoading}
                onClick={handleExecuteDelete}
                className="px-4 py-2 rounded-xl text-xs font-black bg-rose-600 hover:bg-rose-500 text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {modalLoading && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
