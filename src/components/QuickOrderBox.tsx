import React, { useState, useMemo, useEffect } from 'react';
import { Product } from '../types';
import {
  parseAndMatchQuickOrder,
  ParsedQuickOrderLine,
  QuickOrderLineOverride,
} from '../utils/quickOrderParser';
import { QUANTITY_UNIT_OPTIONS, formatUnitLabel } from '../utils/unitConverter';
import { roundMoney } from '../utils/saleReceiptBuilder';
import {
  ClipboardPaste,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  AlertCircle,
  Trash2,
  Receipt,
  RotateCcw,
  PackageSearch,
  Sparkles,
  HelpCircle,
} from 'lucide-react';

export interface QuickOrderLinePrefill {
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  unit: string;
  colour?: string;
}

interface QuickOrderBoxProps {
  products: Product[];
  onGenerateInvoice: (items: QuickOrderLinePrefill[]) => void;
  resetTrigger?: number;
}

export const QuickOrderBox: React.FC<QuickOrderBoxProps> = ({
  products,
  onGenerateInvoice,
  resetTrigger = 0,
}) => {
  const [orderText, setOrderText] = useState('');
  const [overrides, setOverrides] = useState<Record<string, QuickOrderLineOverride>>({});
  const [removedLineIds, setRemovedLineIds] = useState<Set<string>>(new Set());
  const [loadedBanner, setLoadedBanner] = useState<string | null>(null);

  useEffect(() => {
    setOrderText('');
    setOverrides({});
    setRemovedLineIds(new Set());
    setLoadedBanner(null);
  }, [resetTrigger]);

  const parsedLines = useMemo(
    () => parseAndMatchQuickOrder(orderText, products, overrides, removedLineIds),
    [orderText, products, overrides, removedLineIds]
  );

  const summary = useMemo(() => {
    let matchedCount = 0;
    let missingQuantityCount = 0;
    let ambiguousCount = 0;
    let invalidUnitCount = 0;
    let insufficientCount = 0;
    let unmatchedCount = 0;
    let invalidFormatCount = 0;
    let matchedSubtotal = 0;

    for (const line of parsedLines) {
      if (line.status === 'matched') {
        matchedCount++;
        matchedSubtotal = roundMoney(matchedSubtotal + line.lineTotal);
      } else if (line.status === 'missing_quantity') {
        missingQuantityCount++;
      } else if (line.status === 'ambiguous') {
        ambiguousCount++;
      } else if (line.status === 'invalid_unit') {
        invalidUnitCount++;
      } else if (line.status === 'insufficient_stock') {
        insufficientCount++;
        matchedSubtotal = roundMoney(matchedSubtotal + line.lineTotal);
      } else if (line.status === 'unmatched') {
        unmatchedCount++;
      } else {
        invalidFormatCount++;
      }
    }

    return {
      totalLines: parsedLines.length,
      matchedCount,
      missingQuantityCount,
      ambiguousCount,
      invalidUnitCount,
      insufficientCount,
      unmatchedCount,
      invalidFormatCount,
      hasBlockingIssues:
        missingQuantityCount > 0 ||
        ambiguousCount > 0 ||
        invalidUnitCount > 0 ||
        insufficientCount > 0 ||
        unmatchedCount > 0 ||
        invalidFormatCount > 0,
      matchedSubtotal,
    };
  }, [parsedLines]);

  const handleTextChange = (nextText: string) => {
    setOrderText(nextText);
    setLoadedBanner(null);
    if (!nextText.trim()) {
      setOverrides({});
      setRemovedLineIds(new Set());
      return;
    }
    const activeLineIds = new Set<string>();
    nextText.split(/\r?\n/).forEach((line, idx) => {
      const trimmed = line.trim();
      if (trimmed) {
        activeLineIds.add(`qo-${idx}-${trimmed.toLowerCase()}`);
      }
    });
    setOverrides((prev) => {
      const next: Record<string, QuickOrderLineOverride> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (activeLineIds.has(k)) {
          next[k] = v;
        }
      }
      return next;
    });
    setRemovedLineIds((prev) => {
      if (prev.size === 0) return prev;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (activeLineIds.has(id)) next.add(id);
      });
      return next;
    });
  };

  const handleClear = () => {
    setOrderText('');
    setOverrides({});
    setRemovedLineIds(new Set());
    setLoadedBanner(null);
  };

  const handleOverrideProduct = (lineId: string, productId: string) => {
    setOverrides((prev) => ({
      ...prev,
      [lineId]: {
        ...prev[lineId],
        productId: productId || null,
      },
    }));
    setLoadedBanner(null);
  };

  const handleOverrideQuantity = (lineId: string, rawQty: string) => {
    const trimmed = rawQty.trim();
    if (!trimmed) {
      setOverrides((prev) => ({
        ...prev,
        [lineId]: {
          ...prev[lineId],
          quantity: 0,
        },
      }));
      setLoadedBanner(null);
      return;
    }
    const parsed = parseFloat(trimmed);
    setOverrides((prev) => ({
      ...prev,
      [lineId]: {
        ...prev[lineId],
        quantity: Number.isFinite(parsed) && parsed > 0 ? parsed : 0,
      },
    }));
    setLoadedBanner(null);
  };

  const handleOverrideUnit = (lineId: string, unit: string) => {
    setOverrides((prev) => ({
      ...prev,
      [lineId]: {
        ...prev[lineId],
        unit,
      },
    }));
    setLoadedBanner(null);
  };

  const handleRemoveLine = (lineId: string) => {
    setRemovedLineIds((prev) => {
      const next = new Set(prev);
      next.add(lineId);
      return next;
    });
    setLoadedBanner(null);
  };

  const buildPrefillItems = (lines: ParsedQuickOrderLine[]): QuickOrderLinePrefill[] => {
    return lines
      .filter(
        (line) =>
          line.status === 'matched' &&
          line.matchedProduct &&
          line.quantity > 0 &&
          line.unitValid
      )
      .map((line) => {
        const prod = line.matchedProduct!;
        const formattedName = prod.colour ? `${prod.name} (${prod.colour})` : prod.name;
        return {
          productId: prod.id,
          productName: formattedName,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          unit: line.effectiveUnit || prod.unit || 'Pcs',
          colour: prod.colour || '',
        };
      });
  };

  const handleGenerateClick = () => {
    if (summary.hasBlockingIssues || summary.matchedCount === 0) return;
    const prefillItems = buildPrefillItems(parsedLines);
    if (prefillItems.length !== parsedLines.length || prefillItems.length === 0) return;
    onGenerateInvoice(prefillItems);
    setLoadedBanner(
      `Loaded ${prefillItems.length} item${prefillItems.length > 1 ? 's' : ''} into Invoice Line Items below.`
    );
  };

  const getUnitOptionsForLine = (line: ParsedQuickOrderLine) => {
    const baseOptions: string[] = [...QUANTITY_UNIT_OPTIONS];
    const extraUnits = [
      line.matchedProduct?.unit,
      line.requestedUnit,
      line.effectiveUnit,
    ].filter((u): u is string => Boolean(u && u.trim()));

    for (const u of extraUnits) {
      const hasExact = baseOptions.some(
        (opt) => opt.toLowerCase() === u.trim().toLowerCase()
      );
      if (!hasExact) {
        baseOptions.unshift(u.trim());
      }
    }
    return baseOptions;
  };

  const formatProductDisplayName = (p: Product) =>
    p.colour ? `${p.name} (${p.colour})` : p.name;

  const getOptionLabel = (p: Product) => {
    const base = formatProductDisplayName(p);
    const unit = formatUnitLabel(p.unit);
    return `${base} — ₦${p.sellingPrice.toLocaleString()} (${p.quantity} ${unit})`;
  };

  const renderStatusBadge = (line: ParsedQuickOrderLine) => {
    if (line.status === 'matched') {
      return (
        <span className="inline-flex items-start gap-1 font-bold text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{line.statusMessage}</span>
        </span>
      );
    }
    if (line.status === 'missing_quantity') {
      return (
        <div className="space-y-1">
          <span className="inline-flex items-start gap-1 font-extrabold text-rose-600 dark:text-rose-400">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{line.statusMessage}</span>
          </span>
          {line.matchedProduct && !line.unitValid && (
            <button
              type="button"
              onClick={() => handleOverrideUnit(line.lineId, line.matchedProduct!.unit || 'Pcs')}
              className="block text-[11px] font-bold underline text-amber-700 dark:text-amber-300 cursor-pointer"
            >
              Use inventory unit ({line.matchedProduct.unit || 'Pcs'})
            </button>
          )}
        </div>
      );
    }
    if (line.status === 'invalid_unit') {
      return (
        <div className="space-y-1.5">
          <span className="inline-flex items-start gap-1 font-extrabold text-rose-600 dark:text-rose-400">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{line.statusMessage}</span>
          </span>
          {line.matchedProduct && (
            <button
              type="button"
              onClick={() => handleOverrideUnit(line.lineId, line.matchedProduct!.unit || 'Pcs')}
              className="inline-flex items-center px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-[11px] font-bold text-amber-800 dark:text-amber-300 cursor-pointer"
            >
              Switch to {line.matchedProduct.unit || 'Pcs'}
            </button>
          )}
        </div>
      );
    }
    if (line.status === 'ambiguous') {
      return (
        <span className="inline-flex items-start gap-1 font-bold text-amber-700 dark:text-amber-300">
          <HelpCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-500" />
          <span>{line.statusMessage}</span>
        </span>
      );
    }
    if (line.status === 'insufficient_stock') {
      return (
        <span className="inline-flex items-start gap-1 font-bold text-amber-700 dark:text-amber-300">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-500" />
          <span>{line.statusMessage}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-start gap-1 font-bold text-rose-600 dark:text-rose-400">
        <XCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
        <span>{line.statusMessage}</span>
      </span>
    );
  };

  return (
    <section
      aria-label="Quick Order Box"
      data-testid="quick-order-box"
      className="p-4 sm:p-5 bg-white dark:bg-navy-950/60 rounded-2xl border border-amber-500/35 shadow-sm space-y-4 min-w-0"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="min-w-0">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-2">
            <ClipboardPaste className="w-4 h-4 shrink-0" />
            <span>Quick Order Box</span>
          </h3>
          <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
            Paste WhatsApp order lines (e.g. Toyobo 1 yard, Zip 2 pcs, Zare babba - 4). Missing quantities, uncertain matches, and incompatible units must be confirmed before generating an invoice.
          </p>
        </div>

        {orderText.trim().length > 0 && (
          <button
            type="button"
            onClick={handleClear}
            className="self-start sm:self-center px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-navy-900 dark:hover:bg-navy-800 border border-slate-200 dark:border-navy-700 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5 text-amber-500" />
            <span>Clear</span>
          </button>
        )}
      </div>

      {/* Multiline Text Area — preserves customer's original pasted text */}
      <textarea
        id="quick-order-textarea"
        rows={4}
        value={orderText}
        onChange={(e) => handleTextChange(e.target.value)}
        placeholder="Paste customer order here…"
        className="w-full min-h-[116px] bg-slate-50 dark:bg-navy-900 border border-slate-300 dark:border-navy-700 rounded-xl px-4 py-3 text-base sm:text-sm font-mono leading-relaxed text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition-all resize-y"
      />

      {/* Loaded confirmation message */}
      {loadedBanner && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{loadedBanner}</span>
        </div>
      )}

      {/* Live Smart Match Preview */}
      {parsedLines.length > 0 && (
        <div className="space-y-3 pt-1">
          {/* Summary Strip */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-900 border border-slate-200 dark:border-navy-800">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-semibold">
              <span className="text-slate-700 dark:text-slate-200 font-bold">
                Preview ({summary.totalLines})
              </span>
              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{summary.matchedCount} Ready</span>
              </span>
              {summary.missingQuantityCount > 0 && (
                <>
                  <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-bold">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{summary.missingQuantityCount} Missing Quantity</span>
                  </span>
                </>
              )}
              {summary.ambiguousCount > 0 && (
                <>
                  <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-bold">
                    <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{summary.ambiguousCount} Confirm Product</span>
                  </span>
                </>
              )}
              {summary.invalidUnitCount > 0 && (
                <>
                  <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-bold">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{summary.invalidUnitCount} Invalid Unit</span>
                  </span>
                </>
              )}
              {summary.insufficientCount > 0 && (
                <>
                  <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-bold">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{summary.insufficientCount} Low Stock</span>
                  </span>
                </>
              )}
              {(summary.unmatchedCount > 0 || summary.invalidFormatCount > 0) && (
                <>
                  <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-bold">
                    <XCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{summary.unmatchedCount + summary.invalidFormatCount} Unmatched</span>
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Preview Total:
              </span>
              <span className="text-base font-mono font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                ₦{summary.matchedSubtotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
          </div>

          {/* Desktop Preview Table */}
          <div className="hidden md:block overflow-x-auto rounded-xl border border-slate-200 dark:border-navy-800">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-navy-800 bg-slate-50 dark:bg-navy-900 text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-3">Order Text &amp; Matched Inventory</th>
                  <th className="py-2.5 px-3 text-center">Quantity</th>
                  <th className="py-2.5 px-3 text-right">Unit Price</th>
                  <th className="py-2.5 px-3 text-right">Subtotal</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-2 text-center">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-navy-800 text-xs">
                {parsedLines.map((line) => {
                  const isMissingQty = line.status === 'missing_quantity';
                  const isErrorRow =
                    line.status === 'unmatched' ||
                    line.status === 'invalid_format' ||
                    line.status === 'invalid_unit' ||
                    isMissingQty;
                  const isAmbiguous = line.status === 'ambiguous';
                  const isShort = line.status === 'insufficient_stock';
                  const rowBgClass = isErrorRow
                    ? 'bg-rose-50/85 dark:bg-rose-950/30'
                    : isAmbiguous || isShort
                    ? 'bg-amber-50/85 dark:bg-amber-950/25'
                    : 'bg-white dark:bg-navy-900/60';

                  const showPrimarySuggestions =
                    !line.matchedProduct && line.suggestions.length > 0;
                  const alternativeSuggestions =
                    line.matchedProduct && line.suggestions.length > 1
                      ? line.suggestions.filter((s) => s.product.id !== line.matchedProduct?.id).slice(0, 3)
                      : [];

                  return (
                    <tr key={line.lineId} className={rowBgClass}>
                      <td className="py-2.5 px-3 align-top min-w-[260px] max-w-[360px]">
                        <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          Ordered: <span className="font-bold text-slate-800 dark:text-slate-100">{line.parsedName}</span>
                        </div>

                        {line.matchedProduct ? (
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                            <span className="font-extrabold text-emerald-700 dark:text-emerald-400 break-words">
                              Matched: {formatProductDisplayName(line.matchedProduct)}
                            </span>
                            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                              · Stock: {line.availableStock} {line.matchedProduct.unit || 'Pcs'}
                            </span>
                          </div>
                        ) : (
                          <div className="mt-0.5 text-xs font-bold text-amber-700 dark:text-amber-300">
                            {isAmbiguous
                              ? 'Confirm matching inventory product:'
                              : 'No automatic match — choose product:'}
                          </div>
                        )}

                        {showPrimarySuggestions && (
                          <div className="mt-2 space-y-1">
                            <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1">
                              <Sparkles className="w-3 h-3 shrink-0" />
                              <span>Closest Inventory Matches</span>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {line.suggestions.map((sug) => (
                                <button
                                  key={sug.product.id}
                                  type="button"
                                  onClick={() => handleOverrideProduct(line.lineId, sug.product.id)}
                                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-navy-950 border border-amber-400/70 hover:border-amber-500 hover:bg-amber-50 dark:hover:bg-navy-800 text-left text-[11px] font-bold text-slate-900 dark:text-white transition-colors cursor-pointer"
                                >
                                  <span>{formatProductDisplayName(sug.product)}</span>
                                  <span className="ml-1.5 font-mono text-emerald-600 dark:text-emerald-400">
                                    ₦{sug.product.sellingPrice.toLocaleString()}
                                  </span>
                                  <span className="ml-1 text-[10px] font-normal text-slate-500 dark:text-slate-400">
                                    ({sug.product.quantity} {sug.product.unit})
                                  </span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        <select
                          aria-label={`Matched product for ${line.parsedName}`}
                          value={line.matchedProduct?.id || ''}
                          onChange={(e) => handleOverrideProduct(line.lineId, e.target.value)}
                          className={`mt-2 w-full min-w-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold border bg-white dark:bg-navy-950 text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 cursor-pointer ${
                            !line.matchedProduct
                              ? 'border-amber-400 dark:border-amber-500/60'
                              : !line.unitValid
                              ? 'border-rose-400 dark:border-rose-500/60'
                              : 'border-slate-300 dark:border-navy-700'
                          }`}
                        >
                          <option value="">-- Select Inventory Product --</option>
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {getOptionLabel(p)}
                            </option>
                          ))}
                        </select>

                        {alternativeSuggestions.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
                            <span>Similar:</span>
                            {alternativeSuggestions.map((sug) => (
                              <button
                                key={sug.product.id}
                                type="button"
                                onClick={() => handleOverrideProduct(line.lineId, sug.product.id)}
                                className="underline hover:text-amber-600 dark:hover:text-amber-400 font-semibold cursor-pointer"
                              >
                                {formatProductDisplayName(sug.product)}
                              </button>
                            ))}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 align-top">
                        <div className="flex items-center justify-center gap-1.5">
                          <input
                            key={`${line.lineId}-desktop-qty`}
                            type="number"
                            step="any"
                            min="0.01"
                            inputMode="decimal"
                            autoComplete="off"
                            placeholder="Qty"
                            aria-label={`Quantity for ${line.parsedName}`}
                            value={line.quantity > 0 ? String(line.quantity) : ''}
                            onChange={(e) => handleOverrideQuantity(line.lineId, e.target.value)}
                            className={`w-20 rounded-lg px-2 py-1.5 text-xs font-mono font-bold text-center tabular-nums bg-white dark:bg-navy-950 border text-slate-900 dark:text-white placeholder:text-rose-400 focus:outline-none focus:border-amber-500 ${
                              isMissingQty || isShort || line.status === 'invalid_format'
                                ? 'border-rose-500 ring-1 ring-rose-500/40'
                                : 'border-slate-300 dark:border-navy-700'
                            }`}
                          />
                          <select
                            aria-label={`Unit for ${line.parsedName}`}
                            value={line.effectiveUnit}
                            onChange={(e) => handleOverrideUnit(line.lineId, e.target.value)}
                            className={`min-w-[100px] rounded-lg px-2 py-1.5 text-xs font-bold bg-white dark:bg-navy-950 border text-slate-800 dark:text-slate-200 cursor-pointer ${
                              !line.unitValid
                                ? 'border-rose-500 ring-1 ring-rose-500/40'
                                : 'border-slate-300 dark:border-navy-700'
                            }`}
                          >
                            {getUnitOptionsForLine(line).map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                        </div>
                      </td>

                      <td className="py-2.5 px-3 align-top text-right font-mono font-bold text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                        {line.matchedProduct && line.unitValid
                          ? `₦${line.unitPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                          : '—'}
                      </td>

                      <td className="py-2.5 px-3 align-top text-right font-mono font-black text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                        {line.matchedProduct && line.quantity > 0 && line.unitValid
                          ? `₦${line.lineTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                          : '—'}
                      </td>

                      <td className="py-2.5 px-3 align-top min-w-[170px]">
                        {renderStatusBadge(line)}
                      </td>

                      <td className="py-2.5 px-2 align-top text-center">
                        <button
                          type="button"
                          onClick={() => handleRemoveLine(line.lineId)}
                          aria-label={`Remove ${line.parsedName}`}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Responsive Preview Cards */}
          <div className="block md:hidden space-y-3">
            {parsedLines.map((line) => {
              const isMissingQty = line.status === 'missing_quantity';
              const isErrorRow =
                line.status === 'unmatched' ||
                line.status === 'invalid_format' ||
                line.status === 'invalid_unit' ||
                isMissingQty;
              const isAmbiguous = line.status === 'ambiguous';
              const isShort = line.status === 'insufficient_stock';
              const showPrimarySuggestions =
                !line.matchedProduct && line.suggestions.length > 0;
              const alternativeSuggestions =
                line.matchedProduct && line.suggestions.length > 1
                  ? line.suggestions.filter((s) => s.product.id !== line.matchedProduct?.id).slice(0, 3)
                  : [];

              return (
                <div
                  key={line.lineId}
                  data-testid="quick-order-mobile-card"
                  className={`p-3.5 rounded-xl border space-y-3 min-w-0 ${
                    isErrorRow
                      ? 'bg-rose-50/90 dark:bg-rose-950/30 border-rose-300 dark:border-rose-500/40'
                      : isAmbiguous || isShort
                      ? 'bg-amber-50/90 dark:bg-amber-950/25 border-amber-300 dark:border-amber-500/40'
                      : 'bg-white dark:bg-navy-900 border-slate-200 dark:border-navy-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 min-w-0">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 break-words">
                        Ordered: <span className="font-bold text-slate-900 dark:text-white">{line.parsedName}</span>
                      </div>
                      {line.matchedProduct ? (
                        <div className="text-xs font-extrabold text-emerald-700 dark:text-emerald-400 break-words">
                          Matched: {formatProductDisplayName(line.matchedProduct)}
                        </div>
                      ) : (
                        <div className="text-xs font-bold text-amber-700 dark:text-amber-300 break-words">
                          {isAmbiguous
                            ? 'Confirm matching inventory product below'
                            : 'Select matching inventory product'}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRemoveLine(line.lineId)}
                      aria-label={`Remove ${line.parsedName}`}
                      className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-500 shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {showPrimarySuggestions && (
                    <div className="space-y-1.5">
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1">
                        <Sparkles className="w-3 h-3 shrink-0" />
                        <span>Tap to Confirm Closest Match</span>
                      </div>
                      <div className="flex flex-col gap-1.5">
                        {line.suggestions.map((sug) => (
                          <button
                            key={sug.product.id}
                            type="button"
                            onClick={() => handleOverrideProduct(line.lineId, sug.product.id)}
                            className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white dark:bg-navy-950 border border-amber-400/70 hover:border-amber-500 text-left flex items-center justify-between gap-2 text-xs font-bold text-slate-900 dark:text-white cursor-pointer"
                          >
                            <span className="break-words min-w-0 flex-1">
                              {formatProductDisplayName(sug.product)}
                            </span>
                            <span className="font-mono text-emerald-600 dark:text-emerald-400 shrink-0 whitespace-nowrap tabular-nums">
                              ₦{sug.product.sellingPrice.toLocaleString()} · {sug.product.quantity} {sug.product.unit}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-1 min-w-0">
                    <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Inventory Product
                    </label>
                    <select
                      aria-label={`Matched product for ${line.parsedName}`}
                      value={line.matchedProduct?.id || ''}
                      onChange={(e) => handleOverrideProduct(line.lineId, e.target.value)}
                      className={`w-full min-w-0 max-w-full min-h-[44px] rounded-xl px-3 py-2.5 text-sm font-semibold border bg-white dark:bg-navy-950 text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 ${
                        !line.matchedProduct
                          ? 'border-amber-400 dark:border-amber-500/60'
                          : !line.unitValid
                          ? 'border-rose-400 dark:border-rose-500/60'
                          : 'border-slate-300 dark:border-navy-700'
                      }`}
                    >
                      <option value="">-- Select Inventory Product --</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {getOptionLabel(p)}
                        </option>
                      ))}
                    </select>
                    {alternativeSuggestions.length > 0 && (
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>Similar:</span>
                        {alternativeSuggestions.map((sug) => (
                          <button
                            key={sug.product.id}
                            type="button"
                            onClick={() => handleOverrideProduct(line.lineId, sug.product.id)}
                            className="underline font-semibold text-amber-700 dark:text-amber-400 cursor-pointer"
                          >
                            {formatProductDisplayName(sug.product)}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1 min-w-0">
                    <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Quantity &amp; Unit
                    </label>
                    <div className="flex items-stretch gap-2 w-full min-w-0">
                      <input
                        key={`${line.lineId}-mobile-qty`}
                        type="number"
                        step="any"
                        min="0.01"
                        inputMode="decimal"
                        autoComplete="off"
                        placeholder="Qty"
                        aria-label={`Quantity for ${line.parsedName}`}
                        value={line.quantity > 0 ? String(line.quantity) : ''}
                        onChange={(e) => handleOverrideQuantity(line.lineId, e.target.value)}
                        className={`flex-1 min-w-[96px] min-h-[44px] rounded-xl px-3 py-2 text-base font-mono font-bold bg-white dark:bg-navy-950 border text-slate-900 dark:text-white placeholder:text-rose-400 tabular-nums focus:outline-none focus:border-amber-500 ${
                          isMissingQty || isShort || line.status === 'invalid_format'
                            ? 'border-rose-500 ring-1 ring-rose-500/40'
                            : 'border-slate-300 dark:border-navy-700'
                        }`}
                      />
                      <select
                        aria-label={`Unit for ${line.parsedName}`}
                        value={line.effectiveUnit}
                        onChange={(e) => handleOverrideUnit(line.lineId, e.target.value)}
                        className={`min-w-[122px] max-w-[54%] min-h-[44px] rounded-xl px-3 py-2 text-xs sm:text-sm font-bold bg-white dark:bg-navy-950 border text-slate-800 dark:text-slate-200 shrink-0 focus:outline-none focus:border-amber-500 ${
                          !line.unitValid
                            ? 'border-rose-500 ring-1 ring-rose-500/40'
                            : 'border-slate-300 dark:border-navy-700'
                        }`}
                      >
                        {getUnitOptionsForLine(line).map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200/70 dark:border-navy-800">
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                        Unit Price
                      </div>
                      <div className="text-xs font-mono font-bold text-slate-800 dark:text-slate-200 tabular-nums break-words">
                        {line.matchedProduct && line.unitValid
                          ? `₦${line.unitPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                          : '—'}
                      </div>
                    </div>

                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                        In Stock
                      </div>
                      <div className="text-xs font-mono font-bold text-slate-800 dark:text-slate-200 tabular-nums break-words">
                        {line.matchedProduct
                          ? `${line.availableStock} ${line.matchedProduct.unit || 'Pcs'}`
                          : '—'}
                      </div>
                    </div>

                    <div className="min-w-0 text-right">
                      <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                        Subtotal
                      </div>
                      <div className="text-xs font-mono font-black text-emerald-700 dark:text-emerald-400 tabular-nums break-words">
                        {line.matchedProduct && line.quantity > 0 && line.unitValid
                          ? `₦${line.lineTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                          : '—'}
                      </div>
                    </div>
                  </div>

                  <div className="pt-1.5 border-t border-slate-200/70 dark:border-navy-800 text-[11px]">
                    {renderStatusBadge(line)}
                  </div>
                </div>
              );
            })}
          </div>

          {summary.hasBlockingIssues && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 flex items-start gap-2.5 text-xs font-semibold text-rose-800 dark:text-rose-200">
              <PackageSearch className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
              <span>
                {summary.missingQuantityCount > 0
                  ? `Please enter the missing quantity for the ${summary.missingQuantityCount} flagged item${summary.missingQuantityCount > 1 ? 's' : ''} above (and resolve any product, unit, or stock warnings) before generating an invoice.`
                  : 'Resolve all product confirmations, invalid unit conversions, and stock issues above to enable Generate Invoice.'}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Always-visible Generate Invoice Action Row */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
        <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
          Items load into Invoice Line Items below without deducting stock until you finalize.
        </span>

        <div className="flex flex-wrap items-center gap-2 ml-auto">
          <button
            type="button"
            disabled={summary.matchedCount === 0 || summary.hasBlockingIssues}
            onClick={handleGenerateClick}
            className="px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-navy-950 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-md transition-all disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer active:scale-95 whitespace-nowrap"
          >
            <Receipt className="w-4 h-4 shrink-0" />
            <span>Generate Invoice</span>
          </button>
        </div>
      </div>
    </section>
  );
};
