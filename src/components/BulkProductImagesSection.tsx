import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Product } from '../types';
import { updateProductImageOnly } from '../services/inventoryService';
import { uploadProductImageWithProgress } from '../services/imageService';
import { getHumanReadableErrorMessage } from '../firebaseErrors';
import { ProductImageFrame } from './storefront/ProductImageFrame';
import {
  Camera,
  Image as ImageIcon,
  Upload,
  CheckCircle2,
  AlertCircle,
  Search,
  X,
  CheckSquare,
  Square,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Images,
  Lock,
  ArrowLeft,
  Eye,
} from 'lucide-react';

interface BulkProductImagesSectionProps {
  userId: string;
  products: Product[];
  onBackToProducts?: () => void;
}

type ItemUploadStatus = 'idle' | 'staged' | 'uploading' | 'success' | 'error';

interface StagedImageEntry {
  file: File;
  previewUrl: string;
  progress: number;
  status: ItemUploadStatus;
  message?: string;
}

interface CompletedUploadSummary {
  productId: string;
  productName: string;
  destination: 'firebase-storage' | 'embedded-fallback';
  previewUrl: string;
  completedAt: string;
}

export const BulkProductImagesSection: React.FC<BulkProductImagesSectionProps> = ({
  userId,
  products,
  onBackToProducts,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [showProtectedList, setShowProtectedList] = useState(false);

  // Multi-select checkboxes & staged image uploads keyed by productId
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [stagedMap, setStagedMap] = useState<Record<string, StagedImageEntry>>({});

  // Batch upload progress state
  const [isUploadingBatch, setIsUploadingBatch] = useState(false);
  const [batchStats, setBatchStats] = useState<{
    total: number;
    completed: number;
    succeeded: number;
    failed: number;
    activeProductName: string;
  } | null>(null);
  const [globalBanner, setGlobalBanner] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [recentUploads, setRecentUploads] = useState<CompletedUploadSummary[]>([]);
  const [previewProductId, setPreviewProductId] = useState<string | null>(null);
  const [usedEmbeddedFallback, setUsedEmbeddedFallback] = useState(false);

  // Per-row hidden inputs & batch multi-file input
  const batchGalleryInputRef = useRef<HTMLInputElement>(null);
  const rowFileInputsRef = useRef<Record<string, HTMLInputElement | null>>({});
  const rowCameraInputsRef = useRef<Record<string, HTMLInputElement | null>>({});

  // Track active preview URLs for clean unmount revocation
  const previewUrlsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const urls = previewUrlsRef.current;
    return () => {
      urls.forEach((u) => {
        try {
          URL.revokeObjectURL(u);
        } catch {}
      });
      urls.clear();
    };
  }, []);

  // Products genuinely missing an imageUrl vs products protected with an existing image
  const missingImageProducts = useMemo(
    () => products.filter((p) => !p.imageUrl || !p.imageUrl.trim()),
    [products]
  );

  const protectedProducts = useMemo(
    () => products.filter((p) => Boolean(p.imageUrl && p.imageUrl.trim())),
    [products]
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    missingImageProducts.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [missingImageProducts]);

  const filteredMissingProducts = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return missingImageProducts.filter((p) => {
      if (selectedCategory !== 'all' && p.category !== selectedCategory) return false;
      if (!term) return true;
      return (
        p.name.toLowerCase().includes(term) ||
        (p.category || '').toLowerCase().includes(term) ||
        (p.sku || '').toLowerCase().includes(term) ||
        (p.colour || '').toLowerCase().includes(term)
      );
    });
  }, [missingImageProducts, searchTerm, selectedCategory]);

  // Clean up selections if products disappear or get imaged externally
  useEffect(() => {
    const missingIdSet = new Set(missingImageProducts.map((p) => p.id));
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (missingIdSet.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [missingImageProducts]);

  const toggleSelectProduct = (productId: string) => {
    if (isUploadingBatch) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  };

  const handleSelectAllVisible = () => {
    if (isUploadingBatch) return;
    const allVisibleSelected =
      filteredMissingProducts.length > 0 &&
      filteredMissingProducts.every((p) => selectedIds.has(p.id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        filteredMissingProducts.forEach((p) => next.delete(p.id));
      } else {
        filteredMissingProducts.forEach((p) => next.add(p.id));
      }
      return next;
    });
  };

  const stageFileForProduct = (productId: string, file: File) => {
    if (!file.type.startsWith('image/')) {
      setGlobalBanner({
        type: 'error',
        text: `"${file.name}" is not a valid image file. Please use JPEG, PNG, or WebP.`,
      });
      return;
    }

    const previewUrl = URL.createObjectURL(file);
    previewUrlsRef.current.add(previewUrl);

    setStagedMap((prev) => {
      const existing = prev[productId];
      if (existing?.previewUrl) {
        try {
          URL.revokeObjectURL(existing.previewUrl);
          previewUrlsRef.current.delete(existing.previewUrl);
        } catch {}
      }
      return {
        ...prev,
        [productId]: {
          file,
          previewUrl,
          progress: 0,
          status: 'staged',
          message: 'Ready to upload',
        },
      };
    });

    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.add(productId);
      return next;
    });
  };

  const clearStagedForProduct = (productId: string) => {
    if (isUploadingBatch) return;
    setStagedMap((prev) => {
      const copy = { ...prev };
      const existing = copy[productId];
      if (existing?.previewUrl) {
        try {
          URL.revokeObjectURL(existing.previewUrl);
          previewUrlsRef.current.delete(existing.previewUrl);
        } catch {}
      }
      delete copy[productId];
      return copy;
    });
  };

  const handleRowFileSelect = (productId: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    stageFileForProduct(productId, file);
  };

  // Multi-file gallery picker: maps multiple selected images onto selected missing-image products
  const handleBatchFilesPicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).filter((f) => f.type.startsWith('image/'));
    e.target.value = '';
    if (files.length === 0) return;

    // Candidate targets: checked visible/missing products first; if none checked, all visible missing products
    const checkedMissing = filteredMissingProducts.filter((p) => selectedIds.has(p.id));
    const targetPool =
      checkedMissing.length > 0
        ? checkedMissing
        : filteredMissingProducts.filter((p) => !stagedMap[p.id]);

    const fallbackPool = targetPool.length > 0 ? targetPool : filteredMissingProducts;

    if (fallbackPool.length === 0) {
      setGlobalBanner({
        type: 'info',
        text: 'All visible products already have images.',
      });
      return;
    }

    const assignedProductIds = new Set<string>();
    const remainingFiles: File[] = [];

    // Pass 1: Smart match by filename against product name or SKU
    for (const file of files) {
      const baseName = file.name.replace(/\.[^.]+$/, '').toLowerCase().replace(/[_-]+/g, ' ').trim();
      const matched = fallbackPool.find(
        (p) =>
          !assignedProductIds.has(p.id) &&
          baseName.length >= 2 &&
          (p.name.toLowerCase().includes(baseName) ||
            baseName.includes(p.name.toLowerCase()) ||
            (p.sku && baseName.includes(p.sku.toLowerCase())))
      );
      if (matched) {
        stageFileForProduct(matched.id, file);
        assignedProductIds.add(matched.id);
      } else {
        remainingFiles.push(file);
      }
    }

    // Pass 2: Sequentially assign remaining files to unselected/unstaged target products
    const unAssignedPool = fallbackPool.filter((p) => !assignedProductIds.has(p.id));
    let assignedCount = assignedProductIds.size;
    for (let i = 0; i < remainingFiles.length && i < unAssignedPool.length; i++) {
      stageFileForProduct(unAssignedPool[i].id, remainingFiles[i]);
      assignedCount++;
    }

    const skippedCount = files.length - assignedCount;
    setGlobalBanner({
      type: 'info',
      text:
        skippedCount > 0
          ? `Assigned ${assignedCount} photo${assignedCount === 1 ? '' : 's'} to products missing images (${skippedCount} extra file${skippedCount === 1 ? '' : 's'} ignored).`
          : `Staged ${assignedCount} photo${assignedCount === 1 ? '' : 's'} for upload. Review below and tap "Upload Selected".`,
    });
  };

  // Upload a single product's staged image safely (Storage -> updateProductImageOnly)
  const uploadSingleProduct = async (product: Product, file: File, previewUrl: string) => {
    // Extra runtime safety guard: never overwrite an existing product image
    if (product.imageUrl && product.imageUrl.trim()) {
      throw new Error(`"${product.name}" already has an image and is protected from overwrite.`);
    }

    setStagedMap((prev) => ({
      ...prev,
      [product.id]: {
        ...(prev[product.id] || { file, previewUrl }),
        progress: 5,
        status: 'uploading',
        message: 'Compressing & uploading image...',
      },
    }));

    const uploadRes = await uploadProductImageWithProgress(userId, product.id, file, (pct) => {
      setStagedMap((prev) => {
        const cur = prev[product.id];
        if (!cur) return prev;
        return {
          ...prev,
          [product.id]: {
            ...cur,
            progress: pct,
            status: 'uploading',
            message: pct < 90 ? `Uploading image (${pct}%)...` : 'Saving image link to Firestore...',
          },
        };
      });
    });

    await updateProductImageOnly(userId, product.id, uploadRes.url);

    setStagedMap((prev) => {
      const cur = prev[product.id];
      if (!cur) return prev;
      return {
        ...prev,
        [product.id]: {
          ...cur,
          progress: 100,
          status: 'success',
          message:
            uploadRes.destination === 'firebase-storage'
              ? 'Uploaded to Firebase Storage & saved!'
              : 'Compressed & saved to product catalog!',
        },
      };
    });

    setRecentUploads((prev) => [
      {
        productId: product.id,
        productName: product.name,
        destination: uploadRes.destination,
        previewUrl: uploadRes.url,
        completedAt: new Date().toLocaleTimeString(),
      },
      ...prev.filter((r) => r.productId !== product.id),
    ].slice(0, 12));

    if (uploadRes.destination === 'embedded-fallback') {
      setUsedEmbeddedFallback(true);
    }
  };

  // Upload all staged (or selected+staged) products with batch progress tracking
  const runBatchUpload = async (onlyFailed = false) => {
    if (isUploadingBatch) return;

    const queue = missingImageProducts.filter((p) => {
      const entry = stagedMap[p.id];
      if (!entry) return false;
      if (onlyFailed) return entry.status === 'error';
      const isCheckedOrStaged = selectedIds.size === 0 || selectedIds.has(p.id);
      return isCheckedOrStaged && (entry.status === 'staged' || entry.status === 'error');
    });

    if (queue.length === 0) {
      setGlobalBanner({
        type: 'info',
        text: 'Select products and capture or pick photos first before uploading.',
      });
      return;
    }

    setIsUploadingBatch(true);
    setGlobalBanner(null);
    let succeeded = 0;
    let failed = 0;

    setBatchStats({
      total: queue.length,
      completed: 0,
      succeeded: 0,
      failed: 0,
      activeProductName: queue[0].name,
    });

    for (let i = 0; i < queue.length; i++) {
      const product = queue[i];
      const entry = stagedMap[product.id];
      if (!entry) continue;

      setBatchStats({
        total: queue.length,
        completed: i,
        succeeded,
        failed,
        activeProductName: product.name,
      });

      try {
        await uploadSingleProduct(product, entry.file, entry.previewUrl);
        succeeded++;
      } catch (err: any) {
        failed++;
        const readableErr = getHumanReadableErrorMessage(err);
        setStagedMap((prev) => {
          const cur = prev[product.id];
          if (!cur) return prev;
          return {
            ...prev,
            [product.id]: {
              ...cur,
              progress: 0,
              status: 'error',
              message: readableErr,
            },
          };
        });
      }

      setBatchStats({
        total: queue.length,
        completed: i + 1,
        succeeded,
        failed,
        activeProductName: product.name,
      });
    }

    setIsUploadingBatch(false);
    setGlobalBanner({
      type: failed === 0 ? 'success' : succeeded > 0 ? 'info' : 'error',
      text:
        failed === 0
          ? `Successfully uploaded ${succeeded} product image${succeeded === 1 ? '' : 's'}. Existing prices, stock, and images were preserved.`
          : `Upload finished: ${succeeded} succeeded, ${failed} failed. Review error details below or tap Retry Failed.`,
    });
  };

  const handleSingleRowUpload = async (product: Product) => {
    const entry = stagedMap[product.id];
    if (!entry || isUploadingBatch) return;

    setIsUploadingBatch(true);
    setGlobalBanner(null);
    setBatchStats({
      total: 1,
      completed: 0,
      succeeded: 0,
      failed: 0,
      activeProductName: product.name,
    });

    try {
      await uploadSingleProduct(product, entry.file, entry.previewUrl);
      setBatchStats({
        total: 1,
        completed: 1,
        succeeded: 1,
        failed: 0,
        activeProductName: product.name,
      });
      setGlobalBanner({
        type: 'success',
        text: `Image saved for "${product.name}".`,
      });
    } catch (err: any) {
      const readableErr = getHumanReadableErrorMessage(err);
      setStagedMap((prev) => {
        const cur = prev[product.id];
        if (!cur) return prev;
        return {
          ...prev,
          [product.id]: {
            ...cur,
            progress: 0,
            status: 'error',
            message: readableErr,
          },
        };
      });
      setBatchStats({
        total: 1,
        completed: 1,
        succeeded: 0,
        failed: 1,
        activeProductName: product.name,
      });
      setGlobalBanner({
        type: 'error',
        text: `Failed to upload "${product.name}": ${readableErr}`,
      });
    } finally {
      setIsUploadingBatch(false);
    }
  };

  const stagedReadyCount = useMemo(() => {
    return missingImageProducts.filter((p) => {
      const e = stagedMap[p.id];
      if (!e) return false;
      const matchSelection = selectedIds.size === 0 || selectedIds.has(p.id);
      return matchSelection && (e.status === 'staged' || e.status === 'error');
    }).length;
  }, [missingImageProducts, stagedMap, selectedIds]);

  const failedCount = useMemo(() => {
    return Object.values(stagedMap).filter((e) => e.status === 'error').length;
  }, [stagedMap]);

  const allVisibleSelected =
    filteredMissingProducts.length > 0 &&
    filteredMissingProducts.every((p) => selectedIds.has(p.id));

  const overallPercent = batchStats && batchStats.total > 0
    ? Math.round((batchStats.completed / batchStats.total) * 100)
    : 0;

  return (
    <div className="space-y-5 sm:space-y-6 pb-24">
      {/* Hidden multi-file picker */}
      <input
        ref={batchGalleryInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={handleBatchFilesPicked}
      />

      {/* Header Card */}
      <div className="bg-gradient-to-br from-[#070B14] via-[#0B132B] to-[#070B14] text-white rounded-2xl border border-amber-500/30 p-4 sm:p-6 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              {onBackToProducts && (
                <button
                  type="button"
                  onClick={onBackToProducts}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#131C38] hover:bg-[#1C2541] border border-amber-500/30 text-xs font-bold text-amber-300 cursor-pointer transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Products</span>
                </button>
              )}
              <h2 className="text-lg sm:text-2xl font-black tracking-tight text-white">
                Manage Product Images
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-slate-300 font-medium max-w-2xl">
              Select products missing photos, preview your image from computer or phone before saving, and update only{' '}
              <span className="font-mono text-amber-400 font-bold">imageUrl</span>—prices, stock quantities, and existing images stay untouched.
            </p>
          </div>

          {/* Tabular Summary Counters */}
          <div className="grid grid-cols-3 gap-2 sm:gap-3 shrink-0">
            <div className="px-3 py-2.5 rounded-xl bg-[#131C38] border border-amber-500/30 text-center">
              <div className="text-lg sm:text-xl font-black text-amber-400 tabular-nums leading-none">
                {missingImageProducts.length}
              </div>
              <div className="text-[10px] sm:text-[11px] font-bold text-slate-300 mt-1">
                Missing Photo
              </div>
            </div>
            <div className="px-3 py-2.5 rounded-xl bg-[#131C38] border border-emerald-500/30 text-center">
              <div className="text-lg sm:text-xl font-black text-emerald-400 tabular-nums leading-none">
                {protectedProducts.length}
              </div>
              <div className="text-[10px] sm:text-[11px] font-bold text-slate-300 mt-1">
                Protected
              </div>
            </div>
            <div className="px-3 py-2.5 rounded-xl bg-[#131C38] border border-slate-700 text-center">
              <div className="text-lg sm:text-xl font-black text-white tabular-nums leading-none">
                {products.length}
              </div>
              <div className="text-[10px] sm:text-[11px] font-bold text-slate-300 mt-1">
                Total Items
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Global Status Banner */}
      {globalBanner && (
        <div
          className={`p-3.5 sm:p-4 rounded-xl border flex items-start justify-between gap-3 text-xs sm:text-sm font-bold ${
            globalBanner.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-200'
              : globalBanner.type === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-200'
              : 'bg-amber-50 dark:bg-amber-500/10 border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-200'
          }`}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            {globalBanner.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle
                className={`w-5 h-5 shrink-0 mt-0.5 ${
                  globalBanner.type === 'error' ? 'text-rose-500' : 'text-amber-500'
                }`}
              />
            )}
            <span>{globalBanner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setGlobalBanner(null)}
            className="p-1 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer shrink-0"
            aria-label="Dismiss message"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {usedEmbeddedFallback && (
        <div className="p-3 sm:p-3.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/35 text-xs text-amber-900 dark:text-amber-200 font-medium flex items-start justify-between gap-3">
          <span>
            Note: Firebase Storage bucket (<span className="font-mono font-bold">su-i-maizare-3fc63.firebasestorage.app</span>) is not yet enabled in Firebase Console, so photos were safely compressed and saved directly to Firestore <span className="font-mono font-bold">imageUrl</span> for immediate live display in the Online Shop.
          </span>
          <button
            type="button"
            onClick={() => setUsedEmbeddedFallback(false)}
            className="p-1 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer shrink-0"
            aria-label="Dismiss storage notice"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Overall Batch Progress Bar */}
      {batchStats && (
        <div className="bg-white dark:bg-[#0B132B] rounded-2xl border border-amber-500/35 p-4 space-y-2.5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-bold">
            <div className="flex items-center gap-2 text-[#070B14] dark:text-white min-w-0">
              {isUploadingBatch ? (
                <RefreshCw className="w-4 h-4 text-amber-500 animate-spin shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              )}
              <span className="truncate">
                {isUploadingBatch
                  ? `Uploading "${batchStats.activeProductName}" (${batchStats.completed}/${batchStats.total})`
                  : `Batch Complete: ${batchStats.succeeded} uploaded · ${batchStats.failed} failed`}
              </span>
            </div>
            <span className="font-mono font-black text-amber-600 dark:text-amber-400 tabular-nums shrink-0">
              {overallPercent}%
            </span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-[#070B14] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                batchStats.failed > 0 && !isUploadingBatch ? 'bg-amber-500' : 'bg-emerald-500'
              }`}
              style={{ width: `${Math.max(4, overallPercent)}%` }}
            />
          </div>
        </div>
      )}

      {/* Recently Uploaded Confirmations in This Session */}
      {recentUploads.length > 0 && (
        <div className="bg-white dark:bg-[#0B132B] rounded-2xl border border-emerald-500/30 p-3.5 sm:p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              Recently Uploaded ({recentUploads.length})
            </span>
            <button
              type="button"
              onClick={() => setRecentUploads([])}
              className="text-xs font-bold text-slate-500 hover:text-[#070B14] dark:hover:text-white cursor-pointer"
            >
              Clear
            </button>
          </div>
          <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-1">
            {recentUploads.map((item) => (
              <div
                key={item.productId}
                className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-[#070B14] border border-emerald-500/25 shrink-0 max-w-[230px]"
              >
                <div className="w-10 h-12 rounded-lg overflow-hidden shrink-0 bg-white">
                  <ProductImageFrame src={item.previewUrl} alt={item.productName} priority />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#070B14] dark:text-white truncate">
                    {item.productName}
                  </div>
                  <div className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                    Saved · {item.completedAt}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Search, Category Filter & Multi-Product Controls */}
      <div className="bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200 dark:border-amber-500/25 p-3.5 sm:p-5 space-y-3.5 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-amber-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search products missing images by name, SKU, or category..."
              className="w-full pl-10 pr-9 py-2.5 bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-navy-800 rounded-xl text-xs sm:text-sm font-semibold text-[#070B14] dark:text-white placeholder-slate-400 focus:outline-none focus:border-amber-500"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#070B14] dark:hover:text-white cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Category Filter */}
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            aria-label="Filter missing-image products by category"
            className="px-3.5 py-2.5 bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-navy-800 rounded-xl text-xs sm:text-sm font-bold text-[#070B14] dark:text-white focus:outline-none focus:border-amber-500 cursor-pointer"
          >
            <option value="all">All Categories ({missingImageProducts.length})</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        {/* Multi-Select & Batch Action Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-100 dark:border-navy-800">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSelectAllVisible}
              disabled={filteredMissingProducts.length === 0 || isUploadingBatch}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#070B14] hover:bg-slate-200 dark:hover:bg-[#131C38] border border-slate-200 dark:border-navy-800 text-xs font-extrabold text-[#070B14] dark:text-white disabled:opacity-40 cursor-pointer transition-colors"
            >
              {allVisibleSelected ? (
                <CheckSquare className="w-4 h-4 text-amber-500" />
              ) : (
                <Square className="w-4 h-4 text-slate-400" />
              )}
              <span>
                {allVisibleSelected ? 'Deselect All' : `Select All (${filteredMissingProducts.length})`}
              </span>
            </button>

            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 tabular-nums">
              {selectedIds.size} selected
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={filteredMissingProducts.length === 0 || isUploadingBatch}
              onClick={() => batchGalleryInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#070B14] dark:bg-[#131C38] hover:bg-[#131C38] dark:hover:bg-[#1C2541] text-amber-400 border border-amber-500/35 text-xs font-extrabold disabled:opacity-40 cursor-pointer transition-all"
            >
              <Images className="w-4 h-4" />
              <span>
                {selectedIds.size > 0
                  ? `Pick Photos for Selected (${selectedIds.size})`
                  : 'Pick Multiple Gallery Photos'}
              </span>
            </button>

            {failedCount > 0 && (
              <button
                type="button"
                disabled={isUploadingBatch}
                onClick={() => runBatchUpload(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold disabled:opacity-40 cursor-pointer transition-all"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry Failed ({failedCount})</span>
              </button>
            )}

            <button
              type="button"
              disabled={stagedReadyCount === 0 || isUploadingBatch}
              onClick={() => runBatchUpload(false)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#070B14] text-xs font-extrabold shadow-md disabled:opacity-40 cursor-pointer transition-all"
            >
              {isUploadingBatch ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Upload className="w-4 h-4" />
              )}
              <span>
                {isUploadingBatch
                  ? 'Uploading...'
                  : `Upload Selected (${stagedReadyCount})`}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Dedicated List of Products with Missing Images */}
      {filteredMissingProducts.length === 0 ? (
        <div className="py-14 px-4 bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200 dark:border-amber-500/25 text-center space-y-3 shadow-sm">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
            <CheckCircle2 className="w-8 h-8 text-emerald-500" />
          </div>
          <h3 className="text-base sm:text-lg font-black text-[#070B14] dark:text-white">
            {missingImageProducts.length === 0
              ? 'All Products Have Images!'
              : 'No Matching Products Missing Images'}
          </h3>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {missingImageProducts.length === 0
              ? 'Every product in your SU & I MAIZARE catalog now has an image. Existing product images remain safely protected.'
              : 'Try clearing your search or category filter to view other products missing photos.'}
          </p>
          {(searchTerm || selectedCategory !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setSelectedCategory('all');
              }}
              className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-[#070B14] text-xs font-extrabold rounded-xl cursor-pointer"
            >
              Clear Filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 sm:gap-4">
          {filteredMissingProducts.map((product) => {
            const isSelected = selectedIds.has(product.id);
            const staged = stagedMap[product.id];
            const isUploading = staged?.status === 'uploading';
            const isError = staged?.status === 'error';
            const isSuccess = staged?.status === 'success';

            return (
              <div
                key={product.id}
                className={`bg-white dark:bg-[#0B132B] rounded-2xl border transition-all p-3.5 sm:p-4 flex flex-col justify-between gap-3 shadow-sm ${
                  isSelected
                    ? 'border-amber-500 ring-2 ring-amber-500/20'
                    : 'border-slate-200 dark:border-navy-800 hover:border-amber-500/50'
                }`}
              >
                {/* Hidden Camera & Gallery inputs per product (mobile rear camera + gallery) */}
                <input
                  ref={(el) => {
                    rowCameraInputsRef.current[product.id] = el;
                  }}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => handleRowFileSelect(product.id, e)}
                />
                <input
                  ref={(el) => {
                    rowFileInputsRef.current[product.id] = el;
                  }}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleRowFileSelect(product.id, e)}
                />

                {/* Top Row: Selection Checkbox + Thumbnail Preview + Product Info */}
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() => toggleSelectProduct(product.id)}
                    disabled={isUploadingBatch}
                    aria-label={`Select ${product.name}`}
                    className="mt-1 p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-[#131C38] cursor-pointer shrink-0"
                  >
                    {isSelected ? (
                      <CheckSquare className="w-5 h-5 text-amber-500" />
                    ) : (
                      <Square className="w-5 h-5 text-slate-400" />
                    )}
                  </button>

                  {/* 3:4 Preview Thumbnail (click to inspect full preview before saving) */}
                  <div className="relative w-20 h-[106px] rounded-xl overflow-hidden bg-slate-100 dark:bg-[#070B14] border border-slate-200 dark:border-navy-800 shrink-0 flex items-center justify-center group">
                    {staged?.previewUrl ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setPreviewProductId(product.id)}
                          title="Preview photo before saving"
                          className="w-full h-full block cursor-pointer"
                        >
                          <img
                            src={staged.previewUrl}
                            alt={product.name}
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute inset-x-0 bottom-0 py-0.5 bg-[#070B14]/80 text-amber-300 text-[10px] font-bold flex items-center justify-center gap-1">
                            <Eye className="w-3 h-3" />
                            <span>Preview</span>
                          </div>
                        </button>
                        {!isUploading && !isSuccess && (
                          <button
                            type="button"
                            onClick={() => clearStagedForProduct(product.id)}
                            title="Remove staged photo"
                            className="absolute top-1 right-1 p-1 rounded-md bg-[#070B14]/85 text-white hover:bg-rose-600 cursor-pointer z-10"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => rowFileInputsRef.current[product.id]?.click()}
                        className="w-full h-full text-center p-2 flex flex-col items-center justify-center hover:bg-slate-200/70 dark:hover:bg-[#131C38] cursor-pointer transition-colors"
                        title="Choose photo"
                      >
                        <ImageIcon className="w-6 h-6 text-slate-400 dark:text-slate-600 mx-auto mb-1" />
                        <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 block leading-tight">
                          No Photo
                        </span>
                      </button>
                    )}
                  </div>

                  {/* Product Details (Read-Only Preserved Metadata) */}
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="text-[11px] font-bold text-amber-600 dark:text-amber-400 truncate">
                      {product.category || 'General'}
                    </div>
                    <h3 className="text-sm font-extrabold text-[#070B14] dark:text-white line-clamp-2 leading-snug">
                      {product.name}
                    </h3>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                      <span>₦{product.sellingPrice.toLocaleString()}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Stock: {product.quantity.toLocaleString()} {product.unit || 'pcs'}
                      </span>
                    </div>
                    {product.sku && (
                      <div className="text-[11px] font-mono text-slate-400 truncate">
                        {product.sku}
                      </div>
                    )}
                  </div>
                </div>

                {/* Per-Item Upload Progress & Status Feedback */}
                {staged && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between gap-2 text-xs font-bold">
                      <span
                        className={`truncate ${
                          isError
                            ? 'text-rose-600 dark:text-rose-400'
                            : isSuccess
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : isUploading
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {staged.message || 'Ready'}
                      </span>
                      {isUploading && (
                        <span className="font-mono tabular-nums text-amber-600 dark:text-amber-400 shrink-0">
                          {staged.progress}%
                        </span>
                      )}
                    </div>
                    {(isUploading || isSuccess) && (
                      <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-[#070B14] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-200 ${
                            isSuccess ? 'bg-emerald-500' : 'bg-amber-500'
                          }`}
                          style={{ width: `${staged.progress}%` }}
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* Touch-Friendly Mobile Capture & Gallery Buttons */}
                <div className="grid grid-cols-2 sm:flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-navy-800">
                  <button
                    type="button"
                    disabled={isUploadingBatch || isUploading}
                    onClick={() => rowCameraInputsRef.current[product.id]?.click()}
                    className="min-h-[42px] px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#070B14] hover:bg-slate-200 dark:hover:bg-[#131C38] border border-slate-200 dark:border-navy-800 text-xs font-extrabold text-[#070B14] dark:text-white flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer transition-colors"
                  >
                    <Camera className="w-4 h-4 text-amber-500 shrink-0" />
                    <span>Camera</span>
                  </button>

                  <button
                    type="button"
                    disabled={isUploadingBatch || isUploading}
                    onClick={() => rowFileInputsRef.current[product.id]?.click()}
                    className="min-h-[42px] px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#070B14] hover:bg-slate-200 dark:hover:bg-[#131C38] border border-slate-200 dark:border-navy-800 text-xs font-extrabold text-[#070B14] dark:text-white flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer transition-colors"
                  >
                    <ImageIcon className="w-4 h-4 text-amber-500 shrink-0" />
                    <span>Gallery</span>
                  </button>

                  {staged && !isSuccess && (
                    <div className="col-span-2 sm:col-span-1 sm:ml-auto flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPreviewProductId(product.id)}
                        className="min-h-[42px] px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#070B14] hover:bg-slate-200 dark:hover:bg-[#131C38] border border-slate-200 dark:border-navy-800 text-xs font-extrabold text-[#070B14] dark:text-amber-300 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                        title="Preview image before saving"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Preview</span>
                      </button>
                      <button
                        type="button"
                        disabled={isUploadingBatch || isUploading}
                        onClick={() => handleSingleRowUpload(product)}
                        className="flex-1 min-h-[42px] px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#070B14] text-xs font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer shadow-sm transition-all"
                      >
                        {isUploading ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Upload className="w-3.5 h-3.5" />
                        )}
                        <span>{isError ? 'Retry' : 'Save'}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Protected Already-Imaged Products Section (Read-Only Guarantee) */}
      {protectedProducts.length > 0 && (
        <div className="bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200 dark:border-navy-800 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowProtectedList((v) => !v)}
            className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-[#131C38] cursor-pointer transition-colors"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <ShieldCheck className="w-5 h-5 text-emerald-500 shrink-0" />
              <div className="min-w-0">
                <span className="text-xs sm:text-sm font-extrabold text-[#070B14] dark:text-white block">
                  Protected Products With Existing Images ({protectedProducts.length})
                </span>
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">
                  Locked from bulk overwrite to preserve existing product photos
                </span>
              </div>
            </div>
            <span className="text-xs font-extrabold text-amber-600 dark:text-amber-400 shrink-0">
              {showProtectedList ? 'Hide' : 'View'}
            </span>
          </button>

          {showProtectedList && (
            <div className="p-4 border-t border-slate-100 dark:border-navy-800 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
              {protectedProducts.map((p) => (
                <div
                  key={p.id}
                  className="rounded-xl border border-slate-200 dark:border-navy-800 overflow-hidden bg-slate-50 dark:bg-[#070B14]"
                >
                  <div className="relative aspect-[3/4] w-full">
                    <ProductImageFrame src={p.imageUrl} alt={p.name} />
                    <div className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-[#070B14]/85 text-emerald-400 text-[10px] font-bold flex items-center gap-1">
                      <Lock className="w-3 h-3" />
                      <span>Protected</span>
                    </div>
                  </div>
                  <div className="p-2">
                    <div className="text-xs font-bold text-[#070B14] dark:text-white truncate">
                      {p.name}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Full-Size Image Preview Modal Before Saving */}
      {previewProductId && (() => {
        const previewProduct = products.find((p) => p.id === previewProductId);
        const previewStaged = stagedMap[previewProductId];
        if (!previewProduct || !previewStaged) return null;
        const isUploading = previewStaged.status === 'uploading';

        return (
          <div
            className="fixed inset-0 z-50 bg-[#070B14]/85 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setPreviewProductId(null)}
          >
            <div
              className="bg-white dark:bg-[#0B132B] border border-amber-500/40 rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-3.5 bg-[#070B14] text-white border-b border-amber-500/30 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-amber-400 uppercase tracking-wider">
                    Preview Image Before Saving
                  </div>
                  <h3 className="text-sm sm:text-base font-black text-white truncate">
                    {previewProduct.name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewProductId(null)}
                  className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
                  aria-label="Close preview"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 bg-slate-100 dark:bg-[#070B14] flex items-center justify-center">
                <img
                  src={previewStaged.previewUrl}
                  alt={previewProduct.name}
                  className="max-h-[55vh] w-auto rounded-xl object-contain border border-slate-200 dark:border-navy-800 shadow-md"
                />
              </div>

              <div className="p-4 space-y-3 border-t border-slate-200 dark:border-navy-800">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                  <span>{previewProduct.category || 'General'}</span>
                  <span>
                    Selling: ₦{previewProduct.sellingPrice.toLocaleString()} · Stock: {previewProduct.quantity} {previewProduct.unit || 'pcs'} (Unchanged)
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isUploading}
                    onClick={() => {
                      rowFileInputsRef.current[previewProduct.id]?.click();
                    }}
                    className="px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#070B14] hover:bg-slate-200 dark:hover:bg-[#131C38] border border-slate-200 dark:border-navy-800 text-xs font-extrabold text-[#070B14] dark:text-white cursor-pointer"
                  >
                    Change Photo
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewProductId(null)}
                    className="px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#070B14] hover:bg-slate-200 dark:hover:bg-[#131C38] text-xs font-extrabold text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    disabled={isUploading || isUploadingBatch}
                    onClick={async () => {
                      await handleSingleRowUpload(previewProduct);
                      setPreviewProductId(null);
                    }}
                    className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#070B14] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow-md disabled:opacity-50"
                  >
                    {isUploading ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <Upload className="w-4 h-4" />
                    )}
                    <span>Save Product Image</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Mobile Sticky Bottom Action Bar when images are staged */}
      {stagedReadyCount > 0 && (
        <div className="fixed bottom-3 left-3 right-3 md:left-68 lg:left-76 z-30 bg-[#070B14]/95 backdrop-blur-md text-white border border-amber-500/40 rounded-2xl p-3 shadow-2xl flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-extrabold text-white truncate">
              {stagedReadyCount} {stagedReadyCount === 1 ? 'photo' : 'photos'} ready to upload
            </div>
            <div className="text-[11px] font-medium text-amber-300 truncate">
              Updates only imageUrl in Firebase
            </div>
          </div>
          <button
            type="button"
            disabled={isUploadingBatch}
            onClick={() => runBatchUpload(false)}
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#070B14] text-xs font-extrabold flex items-center gap-2 shrink-0 cursor-pointer shadow-lg disabled:opacity-50"
          >
            {isUploadingBatch ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <Upload className="w-4 h-4" />
            )}
            <span>{isUploadingBatch ? 'Uploading...' : `Upload (${stagedReadyCount})`}</span>
          </button>
        </div>
      )}
    </div>
  );
};
