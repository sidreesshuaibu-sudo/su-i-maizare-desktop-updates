import { collection, getDocs, query, orderBy } from 'firebase/firestore';
import { db, testConnection } from '../firebase';
import {
  Product,
  PublicProduct,
  StockMovement,
  Customer,
  DebtPayment,
  DebtAdjustment,
  Expense,
  OnlineOrder,
  ProfitLossMetrics,
} from '../types';
import {
  calculateProfitLoss,
  generateDailyReport,
  getDateRangeForPreset,
  extractDateString,
  getNigerianTodayDate,
} from '../utils/profitLossCalculator';
import { roundCurrency, deduplicateRecordsById } from '../utils/debtReceiptSync';
import { toBaseStockQuantity } from '../utils/unitConverter';
import { aggregateSaleInvoiceMovements, roundMoney } from '../utils/saleReceiptBuilder';

export type DiagnosticStatus = 'PASS' | 'FAIL' | 'NEEDS REVIEW';

export interface DiagnosticIssue {
  severity: 'error' | 'warning' | 'info';
  code: string;
  message: string;
  recordId?: string;
  details?: string;
}

export interface DiagnosticStat {
  label: string;
  value: string;
}

export interface DiagnosticSampleRecord {
  id: string;
  title: string;
  subtitle: string;
  amountOrQty: string;
}

export interface DiagnosticSectionResult {
  id:
    | 'inventory'
    | 'stock_history'
    | 'sales_restocking'
    | 'adjustments_returns'
    | 'customer_debt'
    | 'expenses'
    | 'pl_dashboard';
  title: string;
  subtitle: string;
  status: DiagnosticStatus;
  collectionsInspected: string[];
  recordCount: number;
  stats: DiagnosticStat[];
  discrepancies: DiagnosticIssue[];
  samples: DiagnosticSampleRecord[];
  summaryText: string;
}

export interface DiagnosticAuditReport {
  generatedAtIso: string;
  nigerianDate: string;
  merchantId: string;
  ownerEmail: string;
  liveServerConnected: boolean;
  overallStatus: DiagnosticStatus;
  counts: {
    pass: number;
    fail: number;
    needsReview: number;
  };
  sections: DiagnosticSectionResult[];
  plSnapshots: {
    today: ProfitLossMetrics;
    thisWeek: ProfitLossMetrics;
    thisMonth: ProfitLossMetrics;
    thisYear: ProfitLossMetrics;
    allTime: ProfitLossMetrics;
  };
  collectionErrors: Array<{ collection: string; message: string }>;
}

function formatNaira(amount: number): string {
  return `₦${roundCurrency(amount).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function deriveOverallStatus(sections: DiagnosticSectionResult[]): DiagnosticStatus {
  if (sections.some((s) => s.status === 'FAIL')) return 'FAIL';
  if (sections.some((s) => s.status === 'NEEDS REVIEW')) return 'NEEDS REVIEW';
  return 'PASS';
}

/**
 * Strictly READ-ONLY live audit of existing Firebase Firestore production collections.
 * Uses only Firestore read APIs (`getDocs`) under the currently authenticated Firebase user session.
 * Never creates, updates, deletes, or overwrites any Firestore document.
 */
export async function runReadOnlyLiveAudit(params: {
  merchantId: string;
  ownerEmail: string;
}): Promise<DiagnosticAuditReport> {
  const { merchantId, ownerEmail } = params;
  const liveServerConnected = await testConnection().catch(() => false);
  const collectionErrors: Array<{ collection: string; message: string }> = [];

  async function safeReadCollection<T>(
    colName: string,
    mapper: (id: string, data: Record<string, any>) => T,
    orderByField?: string
  ): Promise<T[]> {
    try {
      const colRef = collection(db, 'users', merchantId, colName);
      const qRef = orderByField ? query(colRef, orderBy(orderByField, 'desc')) : colRef;
      const snap = await getDocs(qRef);
      const rows: T[] = [];
      snap.forEach((docSnap) => {
        rows.push(mapper(docSnap.id, docSnap.data() as Record<string, any>));
      });
      return rows;
    } catch (err: any) {
      // Fallback without orderBy in case an index or field is missing on legacy docs
      if (orderByField) {
        try {
          const colRef = collection(db, 'users', merchantId, colName);
          const snap = await getDocs(colRef);
          const rows: T[] = [];
          snap.forEach((docSnap) => {
            rows.push(mapper(docSnap.id, docSnap.data() as Record<string, any>));
          });
          return rows;
        } catch (fallbackErr: any) {
          collectionErrors.push({
            collection: colName,
            message: fallbackErr?.message || String(fallbackErr),
          });
          return [];
        }
      }
      collectionErrors.push({
        collection: colName,
        message: err?.message || String(err),
      });
      return [];
    }
  }

  // Parallel strictly read-only reads across production collections
  const [
    products,
    publicProducts,
    movements,
    customers,
    debtPayments,
    debtAdjustments,
    expenses,
    onlineOrders,
  ] = await Promise.all([
    safeReadCollection<Product>('products', (id, d) => ({
      id,
      userId: d.userId || merchantId,
      name: d.name || '',
      category: d.category || 'General',
      colour: d.colour || '',
      sku: d.sku || '',
      imageUrl: d.imageUrl || '',
      quantity: typeof d.quantity === 'number' ? d.quantity : Number(d.quantity ?? 0),
      unit: d.unit || 'pcs',
      costPrice: typeof d.costPrice === 'number' ? d.costPrice : Number(d.costPrice ?? 0),
      sellingPrice: typeof d.sellingPrice === 'number' ? d.sellingPrice : Number(d.sellingPrice ?? 0),
      lowStockThreshold: typeof d.lowStockThreshold === 'number' ? d.lowStockThreshold : 5,
      conversionSettings: d.conversionSettings,
      createdAt: d.createdAt || '',
      updatedAt: d.updatedAt || '',
    })),
    safeReadCollection<PublicProduct & { hasCostPriceLeak?: boolean }>('public_products', (id, d) => ({
      id,
      userId: d.userId || merchantId,
      name: d.name || '',
      category: d.category || 'General',
      colour: d.colour || '',
      sku: d.sku || '',
      imageUrl: d.imageUrl || '',
      quantity: typeof d.quantity === 'number' ? d.quantity : Number(d.quantity ?? 0),
      unit: d.unit || 'pcs',
      sellingPrice: typeof d.sellingPrice === 'number' ? d.sellingPrice : Number(d.sellingPrice ?? 0),
      inStock: Boolean(d.inStock),
      updatedAt: d.updatedAt || '',
      hasCostPriceLeak: 'costPrice' in d,
    })),
    safeReadCollection<StockMovement>(
      'stock_movements',
      (id, d) => ({
        id,
        userId: d.userId || merchantId,
        productId: d.productId || '',
        productName: d.productName || 'Product',
        colour: d.colour || '',
        sku: d.sku || '',
        imageUrl: d.imageUrl || '',
        type: d.type || 'adjustment',
        quantityChanged: typeof d.quantityChanged === 'number' ? d.quantityChanged : Number(d.quantityChanged ?? 0),
        quantityBefore: typeof d.quantityBefore === 'number' ? d.quantityBefore : Number(d.quantityBefore ?? 0),
        quantityAfter: typeof d.quantityAfter === 'number' ? d.quantityAfter : Number(d.quantityAfter ?? 0),
        unit: d.unit || 'pcs',
        unitPrice: typeof d.unitPrice === 'number' ? d.unitPrice : Number(d.unitPrice ?? 0),
        purchaseCost: typeof d.purchaseCost === 'number' ? d.purchaseCost : Number(d.purchaseCost ?? 0),
        totalAmount: typeof d.totalAmount === 'number' ? d.totalAmount : Number(d.totalAmount ?? 0),
        customerId: d.customerId,
        customerName: d.customerName,
        supplierId: d.supplierId,
        supplierName: d.supplierName,
        invoiceNumber: d.invoiceNumber,
        note: d.note,
        paymentMethod: d.paymentMethod,
        paymentStatus: d.paymentStatus,
        isCreditSale: typeof d.isCreditSale === 'boolean' ? d.isCreditSale : undefined,
        creditDebtAmount: typeof d.creditDebtAmount === 'number' ? d.creditDebtAmount : undefined,
        paidAmount: typeof d.paidAmount === 'number' ? d.paidAmount : undefined,
        createdAt: d.createdAt || '',
      }),
      'createdAt'
    ),
    safeReadCollection<Customer>('customers', (id, d) => ({
      id,
      userId: d.userId || merchantId,
      customerName: d.customerName || '',
      phoneNumber: d.phoneNumber || '',
      address: d.address || '',
      notice: d.notice || '',
      totalPurchase: typeof d.totalPurchase === 'number' ? d.totalPurchase : Number(d.totalPurchase ?? 0),
      outstandingDebt: typeof d.outstandingDebt === 'number' ? d.outstandingDebt : Number(d.outstandingDebt ?? 0),
      createdAt: d.createdAt || '',
      updatedAt: d.updatedAt || '',
    })),
    safeReadCollection<DebtPayment>('debt_payments', (id, d) => ({
      id,
      userId: d.userId || merchantId,
      customerId: d.customerId || '',
      customerName: d.customerName || '',
      amount: typeof d.amount === 'number' ? d.amount : Number(d.amount ?? 0),
      paymentMethod: d.paymentMethod || 'Cash',
      date: d.date || extractDateString(d.createdAt) || '',
      note: d.note || '',
      createdAt: d.createdAt || '',
      isInitialSalePayment: Boolean(d.isInitialSalePayment || id.startsWith('init-pay-')),
      saleId: d.saleId,
    })),
    safeReadCollection<DebtAdjustment>('debt_adjustments', (id, d) => ({
      id,
      userId: d.userId || merchantId,
      customerId: d.customerId || '',
      customerName: d.customerName || '',
      amount: typeof d.amount === 'number' ? d.amount : Number(d.amount ?? 0),
      date: d.date || extractDateString(d.createdAt) || '',
      reason: d.reason || '',
      createdAt: d.createdAt || '',
    })),
    safeReadCollection<Expense>(
      'expenses',
      (id, d) => ({
        id,
        userId: d.userId || merchantId,
        title: d.title || '',
        category: d.category || 'Other Expenses',
        amount: typeof d.amount === 'number' ? d.amount : Number(d.amount ?? 0),
        date: d.date || extractDateString(d.createdAt) || '',
        paymentMethod: d.paymentMethod || 'Cash',
        description: d.description || '',
        createdAt: d.createdAt || '',
        updatedAt: d.updatedAt || '',
      }),
      'date'
    ),
    safeReadCollection<OnlineOrder>('online_orders', (id, d) => ({
      id,
      userId: d.userId || merchantId,
      orderNumber: d.orderNumber || id,
      customerName: d.customerName || '',
      customerPhone: d.customerPhone || '',
      fulfillmentType: d.fulfillmentType || 'pickup',
      deliveryAddress: d.deliveryAddress,
      paymentPreference: d.paymentPreference || 'pay_on_delivery',
      items: Array.isArray(d.items) ? d.items : [],
      totalAmount: typeof d.totalAmount === 'number' ? d.totalAmount : Number(d.totalAmount ?? 0),
      status: d.status || 'Received',
      notes: d.notes,
      stockDeducted: Boolean(d.stockDeducted),
      isTest: Boolean(d.isTest),
      createdAt: d.createdAt || '',
      updatedAt: d.updatedAt || '',
    })),
  ]);

  const productMap = new Map(products.map((p) => [p.id, p]));
  const publicMap = new Map(publicProducts.map((p) => [p.id, p]));

  const hasReadError = (cols: string[]) =>
    collectionErrors.filter((e) => cols.includes(e.collection));

  // =====================================================================
  // 1. INVENTORY & PUBLIC STOREFRONT SYNC
  // =====================================================================
  const invIssues: DiagnosticIssue[] = [];
  hasReadError(['products', 'public_products']).forEach((e) =>
    invIssues.push({ severity: 'error', code: 'READ_DENIED', message: `Could not read ${e.collection}: ${e.message}` })
  );

  let totalInventoryUnits = 0;
  let totalCostValuation = 0;
  let totalRetailValuation = 0;
  let negativeStockCount = 0;
  let missingCostCount = 0;
  let missingImageCount = 0;
  let publicSyncMismatchCount = 0;

  products.forEach((p) => {
    const qty = Number.isFinite(p.quantity) ? p.quantity : 0;
    const cost = Number.isFinite(p.costPrice) ? p.costPrice : 0;
    const sell = Number.isFinite(p.sellingPrice) ? p.sellingPrice : 0;

    totalInventoryUnits += qty;
    totalCostValuation += qty * cost;
    totalRetailValuation += qty * sell;

    if (qty < 0) {
      negativeStockCount++;
      invIssues.push({
        severity: 'error',
        code: 'NEGATIVE_STOCK',
        recordId: p.id,
        message: `"${p.name}" has negative stock (${qty} ${p.unit}).`,
      });
    }
    if (cost < 0 || sell < 0) {
      invIssues.push({
        severity: 'error',
        code: 'NEGATIVE_PRICE',
        recordId: p.id,
        message: `"${p.name}" has negative pricing (cost: ${cost}, selling: ${sell}).`,
      });
    }
    if (cost <= 0) {
      missingCostCount++;
      invIssues.push({
        severity: 'warning',
        code: 'ZERO_COST_PRICE',
        recordId: p.id,
        message: `"${p.name}" has ₦0 costPrice (COGS may be understated on future sales).`,
      });
    }
    if (sell > 0 && cost > sell) {
      invIssues.push({
        severity: 'warning',
        code: 'COST_EXCEEDS_SELLING',
        recordId: p.id,
        message: `"${p.name}" costPrice (${formatNaira(cost)}) exceeds sellingPrice (${formatNaira(sell)}).`,
      });
    }
    if (!p.imageUrl || !p.imageUrl.trim()) {
      missingImageCount++;
    }

    const pub = publicMap.get(p.id);
    if (!pub) {
      publicSyncMismatchCount++;
      invIssues.push({
        severity: 'warning',
        code: 'MISSING_PUBLIC_MIRROR',
        recordId: p.id,
        message: `"${p.name}" is missing from public_products storefront mirror.`,
      });
    } else {
      if (Math.abs((pub.quantity || 0) - qty) > 0.001 || Math.abs((pub.sellingPrice || 0) - sell) > 0.01) {
        publicSyncMismatchCount++;
        invIssues.push({
          severity: 'warning',
          code: 'PUBLIC_MIRROR_OUT_OF_SYNC',
          recordId: p.id,
          message: `"${p.name}" private (${qty} @ ${formatNaira(sell)}) differs from public_products (${pub.quantity} @ ${formatNaira(pub.sellingPrice)}).`,
        });
      }
      if ((pub as any).hasCostPriceLeak) {
        invIssues.push({
          severity: 'error',
          code: 'PUBLIC_COST_LEAK',
          recordId: p.id,
          message: `"${p.name}" in public_products exposes a costPrice field!`,
        });
      }
    }
  });

  publicProducts.forEach((pub) => {
    if (!productMap.has(pub.id)) {
      publicSyncMismatchCount++;
      invIssues.push({
        severity: 'warning',
        code: 'ORPHAN_PUBLIC_PRODUCT',
        recordId: pub.id,
        message: `public_products item "${pub.name}" (${pub.id}) has no matching private product record.`,
      });
    }
  });

  if (missingImageCount > 0) {
    invIssues.push({
      severity: 'info',
      code: 'MISSING_IMAGES_INFO',
      message: `${missingImageCount} of ${products.length} products currently have no imageUrl.`,
    });
  }

  const invStatus: DiagnosticStatus = invIssues.some((i) => i.severity === 'error')
    ? 'FAIL'
    : invIssues.some((i) => i.severity === 'warning')
    ? 'NEEDS REVIEW'
    : 'PASS';

  const sectionInventory: DiagnosticSectionResult = {
    id: 'inventory',
    title: '1. Inventory & Public Storefront Catalog',
    subtitle: 'Verifies private product quantities, cost/selling prices, negative stock guards, and public_products mirror parity.',
    status: invStatus,
    collectionsInspected: ['products', 'public_products'],
    recordCount: products.length + publicProducts.length,
    stats: [
      { label: 'Private Products', value: `${products.length}` },
      { label: 'Public Mirror Items', value: `${publicProducts.length}` },
      { label: 'Total Stock Units', value: `${Math.round(totalInventoryUnits * 100) / 100}` },
      { label: 'Cost Valuation', value: formatNaira(totalCostValuation) },
      { label: 'Retail Valuation', value: formatNaira(totalRetailValuation) },
      { label: 'Mirror Mismatches', value: `${publicSyncMismatchCount}` },
    ],
    discrepancies: invIssues,
    samples: products.slice(0, 6).map((p) => ({
      id: p.id,
      title: p.name,
      subtitle: `${p.category}${p.sku ? ` · ${p.sku}` : ''}`,
      amountOrQty: `${p.quantity} ${p.unit} · Cost ${formatNaira(p.costPrice)} / Sell ${formatNaira(p.sellingPrice)}`,
    })),
    summaryText: `Inspected ${products.length} private products (${Math.round(totalInventoryUnits * 100) / 100} units, ${negativeStockCount} negative) and ${publicProducts.length} public catalog items (${publicSyncMismatchCount} sync mismatches, ${missingCostCount} zero-cost).`,
  };

  // =====================================================================
  // 2. STOCK HISTORY AUDIT (stock_movements + online_orders)
  // =====================================================================
  const historyIssues: DiagnosticIssue[] = [];
  hasReadError(['stock_movements', 'online_orders']).forEach((e) =>
    historyIssues.push({ severity: 'error', code: 'READ_DENIED', message: `Could not read ${e.collection}: ${e.message}` })
  );

  const salesMovs = movements.filter((m) => m.type === 'sale');
  const restockMovs = movements.filter((m) => m.type === 'restock');
  const adjustmentMovs = movements.filter((m) => m.type === 'adjustment');
  const returnMovs = movements.filter((m) => m.type === 'return');

  let badDirectionCount = 0;
  let duplicateMovementCount = 0;
  let chainGapCount = 0;

  movements.forEach((m) => {
    if (m.quantityChanged <= 0 || m.quantityBefore < 0 || m.quantityAfter < 0) {
      badDirectionCount++;
      historyIssues.push({
        severity: 'error',
        code: 'INVALID_MOVEMENT_QTY',
        recordId: m.id,
        message: `${m.type.toUpperCase()} "${m.productName}" has invalid quantities (changed: ${m.quantityChanged}, before: ${m.quantityBefore}, after: ${m.quantityAfter}).`,
      });
    }
    const isManual = m.productId.startsWith('manual-');
    if (!isManual) {
      if (m.type === 'sale' && m.quantityAfter > m.quantityBefore + 0.0001) {
        badDirectionCount++;
        historyIssues.push({
          severity: 'error',
          code: 'SALE_INCREASED_STOCK',
          recordId: m.id,
          message: `Sale "${m.productName}" increased stock (${m.quantityBefore} -> ${m.quantityAfter}).`,
        });
      }
      if ((m.type === 'restock' || m.type === 'return') && m.quantityAfter < m.quantityBefore - 0.0001) {
        badDirectionCount++;
        historyIssues.push({
          severity: 'error',
          code: 'INFLOW_DECREASED_STOCK',
          recordId: m.id,
          message: `${m.type.toUpperCase()} "${m.productName}" decreased stock (${m.quantityBefore} -> ${m.quantityAfter}).`,
        });
      }
      if (m.type === 'adjustment' && Math.abs(m.quantityAfter - m.quantityBefore) < 0.0001) {
        badDirectionCount++;
        historyIssues.push({
          severity: 'error',
          code: 'ZERO_ADJUSTMENT',
          recordId: m.id,
          message: `Adjustment "${m.productName}" recorded 0 balance change.`,
        });
      }
    }
  });

  // Check chronological chain per catalog product & duplicate movement detection
  const movsByProduct = new Map<string, StockMovement[]>();
  movements.forEach((m) => {
    if (!m.productId || m.productId.startsWith('manual-')) return;
    if (!movsByProduct.has(m.productId)) movsByProduct.set(m.productId, []);
    movsByProduct.get(m.productId)!.push(m);
  });

  movsByProduct.forEach((list, pid) => {
    const asc = [...list].sort(
      (a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()
    );
    for (let i = 1; i < asc.length; i++) {
      const prev = asc[i - 1];
      const curr = asc[i];
      if (Math.abs(prev.quantityAfter - curr.quantityBefore) > 0.01) {
        chainGapCount++;
        if (chainGapCount <= 15) {
          historyIssues.push({
            severity: 'warning',
            code: 'MOVEMENT_CHAIN_GAP',
            recordId: curr.id,
            message: `"${curr.productName}" balance jumped between movements (${prev.quantityAfter} after ${prev.type} -> ${curr.quantityBefore} before ${curr.type}). Usually caused by a direct product edit.`,
          });
        }
      }
    }
    const latest = asc[asc.length - 1];
    const prod = productMap.get(pid);
    if (prod && latest && Math.abs(latest.quantityAfter - prod.quantity) > 0.01) {
      chainGapCount++;
      historyIssues.push({
        severity: 'warning',
        code: 'LATEST_BALANCE_DIFFERS',
        recordId: pid,
        message: `"${prod.name}" catalog quantity (${prod.quantity} ${prod.unit}) differs from latest Stock History balanceAfter (${latest.quantityAfter}).`,
      });
    }
  });

  // Duplicate movement fingerprint check (within 5 seconds, identical fields & different IDs)
  const seenBuckets = new Map<string, StockMovement[]>();
  movements.forEach((m) => {
    const key = `${m.productId}|${m.type}|${m.quantityChanged}|${roundMoney(m.totalAmount || 0)}|${m.invoiceNumber || ''}`;
    if (!seenBuckets.has(key)) seenBuckets.set(key, []);
    seenBuckets.get(key)!.push(m);
  });
  seenBuckets.forEach((bucket) => {
    if (bucket.length < 2) return;
    const sorted = [...bucket].sort(
      (a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()
    );
    for (let i = 1; i < sorted.length; i++) {
      const dt = Math.abs(
        new Date(sorted[i].createdAt || 0).getTime() - new Date(sorted[i - 1].createdAt || 0).getTime()
      );
      if (dt <= 5000) {
        duplicateMovementCount++;
        historyIssues.push({
          severity: 'warning',
          code: 'POTENTIAL_DUPLICATE_MOVEMENT',
          recordId: sorted[i].id,
          message: `Possible duplicate ${sorted[i].type} for "${sorted[i].productName}" (${sorted[i].quantityChanged} ${sorted[i].unit}, ${formatNaira(sorted[i].totalAmount)}) within ${Math.round(dt / 1000)}s.`,
        });
      }
    }
  });

  // Online order deduction check
  onlineOrders
    .filter((o) => !o.isTest)
    .forEach((o) => {
      if (o.status === 'Completed' && !o.stockDeducted) {
        historyIssues.push({
          severity: 'error',
          code: 'COMPLETED_ORDER_NOT_DEDUCTED',
          recordId: o.id,
          message: `Online order #${o.orderNumber} is Completed but stockDeducted is false.`,
        });
      }
      if (o.status === 'Cancelled' && o.stockDeducted) {
        historyIssues.push({
          severity: 'warning',
          code: 'CANCELLED_ORDER_STILL_DEDUCTED',
          recordId: o.id,
          message: `Online order #${o.orderNumber} is Cancelled but stockDeducted is still true.`,
        });
      }
    });

  const historyStatus: DiagnosticStatus = historyIssues.some((i) => i.severity === 'error')
    ? 'FAIL'
    : historyIssues.some((i) => i.severity === 'warning')
    ? 'NEEDS REVIEW'
    : 'PASS';

  const sectionStockHistory: DiagnosticSectionResult = {
    id: 'stock_history',
    title: '2. Stock History Audit Trail',
    subtitle: 'Audits all stock_movements records, directionality, balance continuity, duplicates, and online order sync.',
    status: historyStatus,
    collectionsInspected: ['stock_movements', 'online_orders'],
    recordCount: movements.length,
    stats: [
      { label: 'Total Movements', value: `${movements.length}` },
      { label: 'Sales Logs', value: `${salesMovs.length}` },
      { label: 'Restock Logs', value: `${restockMovs.length}` },
      { label: 'Adjustments / Returns', value: `${adjustmentMovs.length} / ${returnMovs.length}` },
      { label: 'Duplicate Suspects', value: `${duplicateMovementCount}` },
      { label: 'Chain Gaps', value: `${chainGapCount}` },
    ],
    discrepancies: historyIssues,
    samples: movements.slice(0, 6).map((m) => ({
      id: m.id,
      title: `${m.type.toUpperCase()} · ${m.productName}`,
      subtitle: `${extractDateString(m.createdAt)} · ${m.quantityBefore} -> ${m.quantityAfter} ${m.unit}`,
      amountOrQty: `${m.quantityChanged} ${m.unit} · ${formatNaira(m.totalAmount || 0)}`,
    })),
    summaryText: `Inspected ${movements.length} stock movements (${salesMovs.length} sales, ${restockMovs.length} restocks, ${adjustmentMovs.length} adjustments, ${returnMovs.length} returns). Found ${badDirectionCount} invalid entries, ${duplicateMovementCount} duplicate suspects, and ${chainGapCount} balance gaps.`,
  };

  // =====================================================================
  // 3. SALES & RESTOCKING VERIFICATION
  // =====================================================================
  const salesIssues: DiagnosticIssue[] = [];
  hasReadError(['stock_movements']).forEach((e) =>
    salesIssues.push({ severity: 'error', code: 'READ_DENIED', message: `Could not read ${e.collection}: ${e.message}` })
  );

  let totalSalesAmount = 0;
  let totalRestockAmount = 0;
  let zeroAmountSales = 0;

  // Group sales by invoiceNumber to verify payment split & discount parity without false flags
  const salesByInvoice = new Map<string, StockMovement[]>();
  salesMovs.forEach((s) => {
    totalSalesAmount += s.totalAmount || 0;
    if ((s.totalAmount || 0) <= 0) {
      zeroAmountSales++;
      salesIssues.push({
        severity: 'warning',
        code: 'ZERO_VALUE_SALE',
        recordId: s.id,
        message: `Sale of "${s.productName}" (${s.quantityChanged} ${s.unit}) has totalAmount ₦0.`,
      });
    }
    const key = s.invoiceNumber || `SINGLE-${s.id}`;
    if (!salesByInvoice.has(key)) salesByInvoice.set(key, []);
    salesByInvoice.get(key)!.push(s);
  });

  salesByInvoice.forEach((group, invKey) => {
    const agg = aggregateSaleInvoiceMovements(group);
    if (agg.paidAmount + agg.creditDebtAmount > agg.netTotalAmount + 0.05) {
      salesIssues.push({
        severity: 'error',
        code: 'INVOICE_PAYMENT_EXCEEDS_TOTAL',
        recordId: group[0].id,
        message: `Invoice ${invKey} paid (${formatNaira(agg.paidAmount)}) + debt (${formatNaira(agg.creditDebtAmount)}) exceeds net total (${formatNaira(agg.netTotalAmount)}).`,
      });
    }
    if (agg.creditDebtAmount > 0 && !group.some((m) => m.customerId)) {
      salesIssues.push({
        severity: 'warning',
        code: 'CREDIT_SALE_MISSING_CUSTOMER_ID',
        recordId: group[0].id,
        message: `Credit/Part-Payment invoice ${invKey} (${formatNaira(agg.creditDebtAmount)} unpaid) has no linked customerId.`,
      });
    }
  });

  restockMovs.forEach((r) => {
    totalRestockAmount += r.totalAmount || 0;
    if (r.isCreditSale || (r.creditDebtAmount || 0) > 0) {
      salesIssues.push({
        severity: 'error',
        code: 'RESTOCK_MARKED_AS_CREDIT_SALE',
        recordId: r.id,
        message: `Restock "${r.productName}" carries customer credit-sale flags.`,
      });
    }
  });

  const salesStatus: DiagnosticStatus = salesIssues.some((i) => i.severity === 'error')
    ? 'FAIL'
    : salesIssues.some((i) => i.severity === 'warning')
    ? 'NEEDS REVIEW'
    : 'PASS';

  const sectionSalesRestock: DiagnosticSectionResult = {
    id: 'sales_restocking',
    title: '3. Sales & Restocking Verification',
    subtitle: 'Checks invoice totals, payment splits, customer credit links, and strict separation of restocks from sales revenue.',
    status: salesStatus,
    collectionsInspected: ['stock_movements'],
    recordCount: salesMovs.length + restockMovs.length,
    stats: [
      { label: 'Sale Line Items', value: `${salesMovs.length}` },
      { label: 'Distinct Invoices', value: `${salesByInvoice.size}` },
      { label: 'Gross Sales Value', value: formatNaira(totalSalesAmount) },
      { label: 'Restock Entries', value: `${restockMovs.length}` },
      { label: 'Total Restock Cost', value: formatNaira(totalRestockAmount) },
      { label: '₦0 Value Sales', value: `${zeroAmountSales}` },
    ],
    discrepancies: salesIssues,
    samples: [...salesMovs.slice(0, 3), ...restockMovs.slice(0, 3)].map((m) => ({
      id: m.id,
      title: `${m.type === 'sale' ? 'SALE' : 'RESTOCK'} · ${m.productName}`,
      subtitle: `${m.invoiceNumber || 'No Ref'} · ${m.type === 'sale' ? m.customerName || 'Walk-in' : m.supplierName || 'General Supplier'}`,
      amountOrQty: `${m.quantityChanged} ${m.unit} · ${formatNaira(m.totalAmount || 0)}`,
    })),
    summaryText: `Verified ${salesMovs.length} sale records across ${salesByInvoice.size} invoices totaling ${formatNaira(totalSalesAmount)}, plus ${restockMovs.length} restock entries totaling ${formatNaira(totalRestockAmount)} (excluded from revenue).`,
  };

  // =====================================================================
  // 4. ADJUSTMENTS & RETURNS
  // =====================================================================
  const adjRetIssues: DiagnosticIssue[] = [];
  hasReadError(['stock_movements']).forEach((e) =>
    adjRetIssues.push({ severity: 'error', code: 'READ_DENIED', message: `Could not read ${e.collection}: ${e.message}` })
  );

  let adjMissingReasonCount = 0;
  let totalReturnsAmount = 0;
  let totalAdjDeltaUnits = 0;

  adjustmentMovs.forEach((a) => {
    const delta = (a.quantityAfter || 0) - (a.quantityBefore || 0);
    totalAdjDeltaUnits += delta;
    if (!a.note || !a.note.trim()) {
      adjMissingReasonCount++;
      adjRetIssues.push({
        severity: 'warning',
        code: 'ADJUSTMENT_NO_REASON',
        recordId: a.id,
        message: `Adjustment for "${a.productName}" (${a.quantityBefore} -> ${a.quantityAfter}) has no justification note.`,
      });
    }
  });

  returnMovs.forEach((r) => {
    totalReturnsAmount += r.totalAmount || 0;
    if ((r.totalAmount || 0) <= 0) {
      adjRetIssues.push({
        severity: 'warning',
        code: 'ZERO_VALUE_RETURN',
        recordId: r.id,
        message: `Return for "${r.productName}" (${r.quantityChanged} ${r.unit}) has ₦0 return value.`,
      });
    }
  });

  const adjRetStatus: DiagnosticStatus = adjRetIssues.some((i) => i.severity === 'error')
    ? 'FAIL'
    : adjRetIssues.some((i) => i.severity === 'warning')
    ? 'NEEDS REVIEW'
    : 'PASS';

  const sectionAdjReturns: DiagnosticSectionResult = {
    id: 'adjustments_returns',
    title: '4. Stock Adjustments & Customer Returns',
    subtitle: 'Audits stock audit adjustments, justification notes, and customer return restocking entries.',
    status: adjRetStatus,
    collectionsInspected: ['stock_movements'],
    recordCount: adjustmentMovs.length + returnMovs.length,
    stats: [
      { label: 'Adjustments Count', value: `${adjustmentMovs.length}` },
      { label: 'Net Adjustment Units', value: `${totalAdjDeltaUnits >= 0 ? '+' : ''}${Math.round(totalAdjDeltaUnits * 100) / 100}` },
      { label: 'Returns Count', value: `${returnMovs.length}` },
      { label: 'Total Return Value', value: formatNaira(totalReturnsAmount) },
      { label: 'Missing Adj. Notes', value: `${adjMissingReasonCount}` },
    ],
    discrepancies: adjRetIssues,
    samples: [...adjustmentMovs.slice(0, 3), ...returnMovs.slice(0, 3)].map((m) => ({
      id: m.id,
      title: `${m.type.toUpperCase()} · ${m.productName}`,
      subtitle: `${m.note || 'No note'} · ${m.quantityBefore} -> ${m.quantityAfter} ${m.unit}`,
      amountOrQty: `${m.quantityChanged} ${m.unit} · ${formatNaira(m.totalAmount || 0)}`,
    })),
    summaryText: `Inspected ${adjustmentMovs.length} stock adjustments (net ${totalAdjDeltaUnits >= 0 ? '+' : ''}${Math.round(totalAdjDeltaUnits * 100) / 100} units) and ${returnMovs.length} customer returns (${formatNaira(totalReturnsAmount)}).`,
  };

  // =====================================================================
  // 5. CUSTOMER DEBTS & PAYMENT RECEIPTS
  // =====================================================================
  const debtIssues: DiagnosticIssue[] = [];
  hasReadError(['customers', 'debt_payments', 'debt_adjustments']).forEach((e) =>
    debtIssues.push({ severity: 'error', code: 'READ_DENIED', message: `Could not read ${e.collection}: ${e.message}` })
  );

  const uniqueCustomers = deduplicateRecordsById(customers);
  const uniquePayments = deduplicateRecordsById(debtPayments);
  const uniqueAdjustments = deduplicateRecordsById(debtAdjustments);

  let totalOutstandingDebt = 0;
  let debtorsCount = 0;
  let totalRecoveryPayments = 0;
  let totalInitPayments = 0;
  let totalDebtAdditions = 0;
  let duplicatePaymentSuspects = 0;

  uniquePayments.forEach((p) => {
    if ((p.amount || 0) <= 0) {
      debtIssues.push({
        severity: 'error',
        code: 'INVALID_DEBT_PAYMENT_AMOUNT',
        recordId: p.id,
        message: `Debt payment for "${p.customerName}" has non-positive amount (${p.amount}).`,
      });
    }
    if (p.isInitialSalePayment || p.id.startsWith('init-pay-') || (p.saleId && p.saleId !== 'historical')) {
      totalInitPayments += p.amount || 0;
    } else {
      totalRecoveryPayments += p.amount || 0;
    }
  });

  uniqueAdjustments.forEach((a) => {
    totalDebtAdditions += a.amount || 0;
    if ((a.amount || 0) <= 0) {
      debtIssues.push({
        severity: 'error',
        code: 'INVALID_DEBT_ADJUSTMENT',
        recordId: a.id,
        message: `Debt addition for "${a.customerName}" has non-positive amount (${a.amount}).`,
      });
    }
  });

  // Duplicate non-initial debt payment detection
  const payBuckets = new Map<string, DebtPayment[]>();
  uniquePayments
    .filter((p) => !p.isInitialSalePayment && !p.id.startsWith('init-pay-'))
    .forEach((p) => {
      const key = `${p.customerId}|${roundCurrency(p.amount)}|${p.paymentMethod}|${p.date}`;
      if (!payBuckets.has(key)) payBuckets.set(key, []);
      payBuckets.get(key)!.push(p);
    });
  payBuckets.forEach((bucket) => {
    if (bucket.length < 2) return;
    const sorted = [...bucket].sort(
      (a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()
    );
    for (let i = 1; i < sorted.length; i++) {
      const dt = Math.abs(
        new Date(sorted[i].createdAt || 0).getTime() - new Date(sorted[i - 1].createdAt || 0).getTime()
      );
      if (dt <= 10000) {
        duplicatePaymentSuspects++;
        debtIssues.push({
          severity: 'warning',
          code: 'DUPLICATE_PAYMENT_SUSPECT',
          recordId: sorted[i].id,
          message: `Possible duplicate debt receipt for "${sorted[i].customerName}" (${formatNaira(sorted[i].amount)} on ${sorted[i].date}) recorded ${Math.round(dt / 1000)}s apart.`,
        });
      }
    }
  });

  uniqueCustomers.forEach((c) => {
    const debt = roundCurrency(c.outstandingDebt || 0);
    const purch = roundCurrency(c.totalPurchase || 0);
    totalOutstandingDebt += debt;
    if (debt > 0) debtorsCount++;

    if (debt < 0 || purch < 0) {
      debtIssues.push({
        severity: 'error',
        code: 'NEGATIVE_CUSTOMER_BALANCE',
        recordId: c.id,
        message: `Customer "${c.customerName}" has negative balance (outstandingDebt: ${debt}, totalPurchase: ${purch}).`,
      });
    }
    if (debt > purch + 0.05 && purch > 0) {
      debtIssues.push({
        severity: 'warning',
        code: 'DEBT_EXCEEDS_TOTAL_PURCHASE',
        recordId: c.id,
        message: `Customer "${c.customerName}" outstandingDebt (${formatNaira(debt)}) exceeds totalPurchase (${formatNaira(purch)}).`,
      });
    }

    // Reconcile ledger additions vs payments
    const custCreditSales = salesMovs
      .filter((m) => (m.customerId ? m.customerId === c.id : m.customerName === c.customerName) && (m.isCreditSale || (m.creditDebtAmount || 0) > 0))
      .reduce((s, m) => s + (m.creditDebtAmount !== undefined ? m.creditDebtAmount : m.totalAmount || 0), 0);
    const custAdj = uniqueAdjustments
      .filter((a) => (a.customerId ? a.customerId === c.id : a.customerName === c.customerName))
      .reduce((s, a) => s + (a.amount || 0), 0);
    const custPaid = uniquePayments
      .filter(
        (p) =>
          (p.customerId ? p.customerId === c.id : p.customerName === c.customerName) &&
          !p.isInitialSalePayment &&
          !p.id.startsWith('init-pay-') &&
          !(p.saleId && p.saleId !== 'historical')
      )
      .reduce((s, p) => s + (p.amount || 0), 0);

    const trackedNet = roundCurrency(Math.max(0, custCreditSales + custAdj - custPaid));
    if (Math.abs(trackedNet - debt) > 1 && (custCreditSales > 0 || custAdj > 0 || custPaid > 0)) {
      debtIssues.push({
        severity: 'warning',
        code: 'CUSTOMER_LEDGER_OFFSET',
        recordId: c.id,
        message: `"${c.customerName}" stored debt (${formatNaira(debt)}) differs from tracked ledger net (${formatNaira(trackedNet)}; sales credit ${formatNaira(custCreditSales)} + additions ${formatNaira(custAdj)} - repayments ${formatNaira(custPaid)}). May reflect an unitemized historical opening balance.`,
      });
    }
  });

  const debtStatus: DiagnosticStatus = debtIssues.some((i) => i.severity === 'error')
    ? 'FAIL'
    : debtIssues.some((i) => i.severity === 'warning')
    ? 'NEEDS REVIEW'
    : 'PASS';

  const sectionCustomerDebt: DiagnosticSectionResult = {
    id: 'customer_debt',
    title: '5. Customer Debts & Payment Receipts',
    subtitle: 'Reconciles customer outstanding balances, debt repayments, initial sale payments, and debt additions.',
    status: debtStatus,
    collectionsInspected: ['customers', 'debt_payments', 'debt_adjustments'],
    recordCount: uniqueCustomers.length + uniquePayments.length + uniqueAdjustments.length,
    stats: [
      { label: 'Total Customers', value: `${uniqueCustomers.length}` },
      { label: 'Active Debtors', value: `${debtorsCount}` },
      { label: 'Total Owed (Bashi)', value: formatNaira(totalOutstandingDebt) },
      { label: 'Debt Repayments', value: `${formatNaira(totalRecoveryPayments)} (${uniquePayments.filter((p) => !p.isInitialSalePayment && !p.id.startsWith('init-pay-')).length})` },
      { label: 'Initial Sale Receipts', value: formatNaira(totalInitPayments) },
      { label: 'Itemless Debt Adds', value: `${formatNaira(totalDebtAdditions)} (${uniqueAdjustments.length})` },
    ],
    discrepancies: debtIssues,
    samples: uniqueCustomers
      .filter((c) => c.outstandingDebt > 0)
      .slice(0, 6)
      .map((c) => ({
        id: c.id,
        title: c.customerName,
        subtitle: c.phoneNumber || 'No phone',
        amountOrQty: `Owed: ${formatNaira(c.outstandingDebt)} · Total Purchased: ${formatNaira(c.totalPurchase)}`,
      })),
    summaryText: `Inspected ${uniqueCustomers.length} customers (${debtorsCount} debtors owing ${formatNaira(totalOutstandingDebt)}), ${uniquePayments.length} payment receipts, and ${uniqueAdjustments.length} debt additions (${duplicatePaymentSuspects} duplicate payment suspects).`,
  };

  // =====================================================================
  // 6. EXPENSES
  // =====================================================================
  const expIssues: DiagnosticIssue[] = [];
  hasReadError(['expenses']).forEach((e) =>
    expIssues.push({ severity: 'error', code: 'READ_DENIED', message: `Could not read ${e.collection}: ${e.message}` })
  );

  let totalExpensesValue = 0;
  let duplicateExpenseSuspects = 0;
  const expBuckets = new Map<string, Expense[]>();

  expenses.forEach((exp) => {
    totalExpensesValue += exp.amount || 0;
    if ((exp.amount || 0) <= 0) {
      expIssues.push({
        severity: 'error',
        code: 'INVALID_EXPENSE_AMOUNT',
        recordId: exp.id,
        message: `Expense "${exp.title || exp.id}" has non-positive amount (${exp.amount}).`,
      });
    }
    if (!exp.date || !/^\d{4}-\d{2}-\d{2}/.test(exp.date)) {
      expIssues.push({
        severity: 'error',
        code: 'INVALID_EXPENSE_DATE',
        recordId: exp.id,
        message: `Expense "${exp.title || exp.id}" has invalid or missing date ("${exp.date}").`,
      });
    }
    const key = `${(exp.title || '').trim().toLowerCase()}|${roundCurrency(exp.amount)}|${extractDateString(exp.date)}`;
    if (!expBuckets.has(key)) expBuckets.set(key, []);
    expBuckets.get(key)!.push(exp);
  });

  expBuckets.forEach((bucket) => {
    if (bucket.length > 1) {
      duplicateExpenseSuspects += bucket.length - 1;
      expIssues.push({
        severity: 'warning',
        code: 'DUPLICATE_EXPENSE_SUSPECT',
        recordId: bucket[0].id,
        message: `Expense "${bucket[0].title}" (${formatNaira(bucket[0].amount)} on ${extractDateString(bucket[0].date)}) appears ${bucket.length} times.`,
      });
    }
  });

  const expStatus: DiagnosticStatus = expIssues.some((i) => i.severity === 'error')
    ? 'FAIL'
    : expIssues.some((i) => i.severity === 'warning')
    ? 'NEEDS REVIEW'
    : 'PASS';

  const sectionExpenses: DiagnosticSectionResult = {
    id: 'expenses',
    title: '6. Operating Expenses',
    subtitle: 'Validates operating expense records, dates, categories, and potential duplicate entries.',
    status: expStatus,
    collectionsInspected: ['expenses'],
    recordCount: expenses.length,
    stats: [
      { label: 'Expense Records', value: `${expenses.length}` },
      { label: 'Total OpEx', value: formatNaira(totalExpensesValue) },
      { label: 'Duplicate Suspects', value: `${duplicateExpenseSuspects}` },
    ],
    discrepancies: expIssues,
    samples: expenses.slice(0, 6).map((e) => ({
      id: e.id,
      title: e.title || 'Untitled Expense',
      subtitle: `${e.category} · ${extractDateString(e.date)} · ${e.paymentMethod}`,
      amountOrQty: formatNaira(e.amount || 0),
    })),
    summaryText: `Inspected ${expenses.length} operating expense records totaling ${formatNaira(totalExpensesValue)} (${duplicateExpenseSuspects} duplicate suspects).`,
  };

  // =====================================================================
  // 7. DASHBOARD & PROFIT & LOSS RECONCILIATION
  // =====================================================================
  const plIssues: DiagnosticIssue[] = [...collectionErrors.map((e) => ({
    severity: 'error' as const,
    code: 'READ_DENIED',
    message: `Cannot fully audit P&L because ${e.collection} read failed: ${e.message}`,
  }))];

  const todayRange = getDateRangeForPreset('today');
  const weekRange = getDateRangeForPreset('this_week');
  const monthRange = getDateRangeForPreset('this_month');
  const yearRange = getDateRangeForPreset('this_year');
  const allTimeRange = getDateRangeForPreset('all_time');

  const plToday = calculateProfitLoss(movements, expenses, debtPayments, customers, todayRange, products);
  const plWeek = calculateProfitLoss(movements, expenses, debtPayments, customers, weekRange, products);
  const plMonth = calculateProfitLoss(movements, expenses, debtPayments, customers, monthRange, products);
  const plYear = calculateProfitLoss(movements, expenses, debtPayments, customers, yearRange, products);
  const plAll = calculateProfitLoss(movements, expenses, debtPayments, customers, allTimeRange, products);

  // Dashboard parity check (Dashboard passes [] for debtPayments; netProfit/grossProfit/netSales/COGS/expenses must match identically)
  const dashboardParity = calculateProfitLoss(movements, expenses, [], customers, allTimeRange, products);
  if (
    Math.abs(dashboardParity.netSalesRevenue - plAll.netSalesRevenue) > 0.01 ||
    Math.abs(dashboardParity.costOfGoodsSold - plAll.costOfGoodsSold) > 0.01 ||
    Math.abs(dashboardParity.grossProfit - plAll.grossProfit) > 0.01 ||
    Math.abs(dashboardParity.totalOperatingExpenses - plAll.totalOperatingExpenses) > 0.01 ||
    Math.abs(dashboardParity.netProfit - plAll.netProfit) > 0.01
  ) {
    plIssues.push({
      severity: 'error',
      code: 'DASHBOARD_PL_MISMATCH',
      message: `Dashboard All-Time P&L diverges from Profit & Loss report.`,
    });
  }

  // Accounting identity check across all 5 date presets
  [
    { name: 'Today', m: plToday },
    { name: 'This Week', m: plWeek },
    { name: 'This Month', m: plMonth },
    { name: 'This Year', m: plYear },
    { name: 'All Time', m: plAll },
  ].forEach(({ name, m }) => {
    const expectedNetSales = roundMoney(Math.max(0, m.grossSalesRevenue - m.salesReturns));
    const expectedGross = roundMoney(m.netSalesRevenue - m.costOfGoodsSold);
    const expectedNet = roundMoney(m.grossProfit - m.totalOperatingExpenses);
    if (
      Math.abs(m.netSalesRevenue - expectedNetSales) > 0.02 ||
      Math.abs(m.grossProfit - expectedGross) > 0.02 ||
      Math.abs(m.netProfit - expectedNet) > 0.02
    ) {
      plIssues.push({
        severity: 'error',
        code: 'ACCOUNTING_IDENTITY_MISMATCH',
        message: `${name} P&L accounting identity failed (Gross=${formatNaira(m.grossProfit)}, Net=${formatNaira(m.netProfit)}).`,
      });
    }
  });

  // Daily breakdown rows sum parity against Weekly & Monthly P&L summaries
  const weekDaily = generateDailyReport(movements, expenses, debtPayments, weekRange, products);
  const monthDaily = generateDailyReport(movements, expenses, debtPayments, monthRange, products);

  const sumDaily = (rows: ReturnType<typeof generateDailyReport>) => ({
    sales: roundMoney(rows.reduce((s, r) => s + r.salesRevenue, 0)),
    cogs: roundMoney(rows.reduce((s, r) => s + r.cogs, 0)),
    expenses: roundMoney(rows.reduce((s, r) => s + r.expenses, 0)),
    net: roundMoney(rows.reduce((s, r) => s + r.netProfit, 0)),
  });

  const weekDailySum = sumDaily(weekDaily);
  const monthDailySum = sumDaily(monthDaily);

  if (
    Math.abs(weekDailySum.sales - plWeek.netSalesRevenue) > 0.05 ||
    Math.abs(weekDailySum.cogs - plWeek.costOfGoodsSold) > 0.05 ||
    Math.abs(weekDailySum.expenses - plWeek.totalOperatingExpenses) > 0.05 ||
    Math.abs(weekDailySum.net - plWeek.netProfit) > 0.05
  ) {
    plIssues.push({
      severity: 'error',
      code: 'WEEKLY_DAILY_SUM_MISMATCH',
      message: `This Week daily breakdown sum (Net ${formatNaira(weekDailySum.net)}) differs from Weekly summary (Net ${formatNaira(plWeek.netProfit)}).`,
    });
  }

  if (
    Math.abs(monthDailySum.sales - plMonth.netSalesRevenue) > 0.05 ||
    Math.abs(monthDailySum.cogs - plMonth.costOfGoodsSold) > 0.05 ||
    Math.abs(monthDailySum.expenses - plMonth.totalOperatingExpenses) > 0.05 ||
    Math.abs(monthDailySum.net - plMonth.netProfit) > 0.05
  ) {
    plIssues.push({
      severity: 'error',
      code: 'MONTHLY_DAILY_SUM_MISMATCH',
      message: `This Month daily breakdown sum (Net ${formatNaira(monthDailySum.net)}) differs from Monthly summary (Net ${formatNaira(plMonth.netProfit)}).`,
    });
  }

  // Flag missing COGS if sales exist without product cost
  if (plAll.netSalesRevenue > 0 && plAll.costOfGoodsSold === 0) {
    plIssues.push({
      severity: 'warning',
      code: 'ZERO_COGS_WITH_SALES',
      message: `All-Time Net Sales is ${formatNaira(plAll.netSalesRevenue)} while COGS is ₦0.00. Verify catalog product costPrice values.`,
    });
  }

  // Check unit-conversion COGS sanity on sales using catalog conversionSettings
  let zeroCostSoldMovements = 0;
  salesMovs.forEach((s) => {
    const prod = productMap.get(s.productId);
    const hasCatalogCost = prod && prod.costPrice > 0;
    const hasMovCost = (s.purchaseCost || 0) > 0;
    if (!hasCatalogCost && !hasMovCost && !s.productId.startsWith('manual-')) {
      zeroCostSoldMovements++;
    }
    if (prod && s.unit && prod.unit && s.unit !== prod.unit) {
      const scaled = toBaseStockQuantity(s.quantityChanged, s.unit, prod.unit, prod.conversionSettings);
      if (scaled === s.quantityChanged && (!prod.conversionSettings || !prod.conversionSettings.enabled)) {
        plIssues.push({
          severity: 'info',
          code: 'UNIT_MISMATCH_NO_CONVERSION',
          recordId: s.id,
          message: `Sale "${s.productName}" sold in "${s.unit}" while catalog unit is "${prod.unit}" without active conversionSettings.`,
        });
      }
    }
  });

  if (zeroCostSoldMovements > 0) {
    plIssues.push({
      severity: 'warning',
      code: 'SALES_MISSING_UNIT_COST',
      message: `${zeroCostSoldMovements} catalog sale movement(s) have ₦0 costPrice on both the movement and catalog product.`,
    });
  }

  const plStatus: DiagnosticStatus = plIssues.some((i) => i.severity === 'error')
    ? 'FAIL'
    : plIssues.some((i) => i.severity === 'warning')
    ? 'NEEDS REVIEW'
    : 'PASS';

  const sectionPL: DiagnosticSectionResult = {
    id: 'pl_dashboard',
    title: '7. Dashboard & Profit & Loss Reconciliation',
    subtitle: 'Reconciles Today, Weekly, Monthly, Yearly, and All-Time P&L figures against Dashboard KPIs and daily breakdowns (Africa/Lagos WAT).',
    status: plStatus,
    collectionsInspected: ['stock_movements', 'products', 'expenses', 'debt_payments', 'customers'],
    recordCount: movements.length + expenses.length + debtPayments.length,
    stats: [
      { label: 'All-Time Net Sales', value: formatNaira(plAll.netSalesRevenue) },
      { label: 'All-Time COGS', value: formatNaira(plAll.costOfGoodsSold) },
      { label: 'All-Time Gross Profit', value: formatNaira(plAll.grossProfit) },
      { label: 'All-Time Expenses', value: formatNaira(plAll.totalOperatingExpenses) },
      { label: 'All-Time Net Profit', value: formatNaira(plAll.netProfit) },
      { label: 'Today / Month Net', value: `${formatNaira(plToday.netProfit)} / ${formatNaira(plMonth.netProfit)}` },
    ],
    discrepancies: plIssues,
    samples: [
      {
        id: 'today',
        title: `Today (${todayRange.startDate} WAT)`,
        subtitle: `${plToday.salesCount} sales · ${plToday.expensesCount} expenses`,
        amountOrQty: `Rev ${formatNaira(plToday.netSalesRevenue)} · Net ${formatNaira(plToday.netProfit)}`,
      },
      {
        id: 'week',
        title: `This Week (${weekRange.startDate} to ${weekRange.endDate})`,
        subtitle: `${plWeek.salesCount} sales · COGS ${formatNaira(plWeek.costOfGoodsSold)}`,
        amountOrQty: `Rev ${formatNaira(plWeek.netSalesRevenue)} · Net ${formatNaira(plWeek.netProfit)}`,
      },
      {
        id: 'month',
        title: `This Month (${monthRange.startDate} to ${monthRange.endDate})`,
        subtitle: `${plMonth.salesCount} sales · OpEx ${formatNaira(plMonth.totalOperatingExpenses)}`,
        amountOrQty: `Rev ${formatNaira(plMonth.netSalesRevenue)} · Net ${formatNaira(plMonth.netProfit)}`,
      },
      {
        id: 'all',
        title: 'All Time (Dashboard Parity)',
        subtitle: `${plAll.salesCount} sales · ${plAll.returnsCount} returns · Restocks ${formatNaira(plAll.totalStockPurchasesPaid)} excluded`,
        amountOrQty: `Rev ${formatNaira(plAll.netSalesRevenue)} · Net ${formatNaira(plAll.netProfit)}`,
      },
    ],
    summaryText: `Reconciled Dashboard & P&L across Today, Week, Month, Year, and All-Time. All-Time Net Sales: ${formatNaira(plAll.netSalesRevenue)}, COGS: ${formatNaira(plAll.costOfGoodsSold)}, Gross Profit: ${formatNaira(plAll.grossProfit)}, OpEx: ${formatNaira(plAll.totalOperatingExpenses)}, Net Profit: ${formatNaira(plAll.netProfit)}.`,
  };

  const sections: DiagnosticSectionResult[] = [
    sectionInventory,
    sectionStockHistory,
    sectionSalesRestock,
    sectionAdjReturns,
    sectionCustomerDebt,
    sectionExpenses,
    sectionPL,
  ];

  const counts = {
    pass: sections.filter((s) => s.status === 'PASS').length,
    fail: sections.filter((s) => s.status === 'FAIL').length,
    needsReview: sections.filter((s) => s.status === 'NEEDS REVIEW').length,
  };

  return {
    generatedAtIso: new Date().toISOString(),
    nigerianDate: getNigerianTodayDate(),
    merchantId,
    ownerEmail,
    liveServerConnected,
    overallStatus: deriveOverallStatus(sections),
    counts,
    sections,
    plSnapshots: {
      today: plToday,
      thisWeek: plWeek,
      thisMonth: plMonth,
      thisYear: plYear,
      allTime: plAll,
    },
    collectionErrors,
  };
}
