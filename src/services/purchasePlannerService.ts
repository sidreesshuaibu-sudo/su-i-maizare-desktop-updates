import {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  deleteField,
  onSnapshot,
  query,
  orderBy,
  getDocs,
  writeBatch,
  runTransaction,
  Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  PurchasePlan,
  PurchasePlanInput,
  PurchasePlanItem,
  PurchasePlanItemInput,
  PurchasePlanStatus,
  Product,
  Supplier,
} from '../types';
import { handleFirestoreError, OperationType } from '../firebaseErrors';
import { sanitizeForFirestore } from '../utils/firestoreSanitizer';
import { buildPublicProductPayload, generateSKU } from './inventoryService';
import { getUnitMultiplier, toBaseStockQuantity } from '../utils/unitConverter';
import { roundMoney } from '../utils/saleReceiptBuilder';
import { getNigerianTodayDate } from '../utils/profitLossCalculator';

function normalizeStatus(status: unknown): PurchasePlanStatus {
  if (status === 'shopping' || status === 'completed') return status;
  return 'draft';
}

export function sanitizePurchasePlanInput(input: PurchasePlanInput): PurchasePlanInput {
  return {
    title: input.title.trim().slice(0, 150),
    tripDate: (input.tripDate || new Date().toISOString().split('T')[0]).trim().slice(0, 40),
    marketLocation: (input.marketLocation || '').trim().slice(0, 150),
    status: normalizeStatus(input.status),
    notes: (input.notes || '').trim().slice(0, 500),
  };
}

export function sanitizePurchasePlanItemInput(input: PurchasePlanItemInput): PurchasePlanItemInput {
  const plannedQuantity = Number(input.plannedQuantity);
  const expectedBuyingPrice = Number(input.expectedBuyingPrice);
  const actualQuantity =
    input.actualQuantity !== undefined && input.actualQuantity !== null && !Number.isNaN(Number(input.actualQuantity))
      ? Math.max(0, Number(input.actualQuantity))
      : undefined;
  const actualBuyingPrice =
    input.actualBuyingPrice !== undefined &&
    input.actualBuyingPrice !== null &&
    !Number.isNaN(Number(input.actualBuyingPrice))
      ? Math.max(0, Number(input.actualBuyingPrice))
      : undefined;

  return {
    productName: input.productName.trim().slice(0, 150),
    unit: (input.unit || 'pcs').trim().slice(0, 30) || 'pcs',
    plannedQuantity: Number.isFinite(plannedQuantity) && plannedQuantity > 0 ? plannedQuantity : 1,
    expectedBuyingPrice: Number.isFinite(expectedBuyingPrice) && expectedBuyingPrice >= 0 ? expectedBuyingPrice : 0,
    supplierName: (input.supplierName || '').trim().slice(0, 150),
    notes: (input.notes || '').trim().slice(0, 500),
    isPurchased: Boolean(input.isPurchased),
    actualQuantity,
    actualBuyingPrice,
  };
}

export function computePlanSummary(items: PurchasePlanItem[]): {
  itemCount: number;
  purchasedCount: number;
  estimatedTotal: number;
  actualTotal: number;
} {
  let itemCount = 0;
  let purchasedCount = 0;
  let estimatedTotal = 0;
  let actualTotal = 0;

  for (const item of items) {
    itemCount += 1;
    estimatedTotal += (item.plannedQuantity || 0) * (item.expectedBuyingPrice || 0);
    if (item.isPurchased) {
      purchasedCount += 1;
      const qty = typeof item.actualQuantity === 'number' ? item.actualQuantity : item.plannedQuantity;
      const price =
        typeof item.actualBuyingPrice === 'number' ? item.actualBuyingPrice : item.expectedBuyingPrice;
      actualTotal += qty * price;
    }
  }

  return {
    itemCount,
    purchasedCount,
    estimatedTotal: Math.round(estimatedTotal * 100) / 100,
    actualTotal: Math.round(actualTotal * 100) / 100,
  };
}

function mapDocToPlan(docId: string, data: Record<string, any>, fallbackUserId: string): PurchasePlan {
  return {
    id: docId,
    userId: data.userId || fallbackUserId,
    title: data.title || 'Untitled Shopping List',
    tripDate: data.tripDate || new Date().toISOString().split('T')[0],
    marketLocation: data.marketLocation || '',
    status: normalizeStatus(data.status),
    notes: data.notes || '',
    itemCount: typeof data.itemCount === 'number' ? data.itemCount : 0,
    purchasedCount: typeof data.purchasedCount === 'number' ? data.purchasedCount : 0,
    estimatedTotal: typeof data.estimatedTotal === 'number' ? data.estimatedTotal : 0,
    actualTotal: typeof data.actualTotal === 'number' ? data.actualTotal : 0,
    createdAt: data.createdAt || new Date().toISOString(),
    updatedAt: data.updatedAt || new Date().toISOString(),
  };
}

function mapDocToItem(
  docId: string,
  data: Record<string, any>,
  fallbackUserId: string,
  fallbackPlanId: string
): PurchasePlanItem {
  return {
    id: docId,
    userId: data.userId || fallbackUserId,
    planId: data.planId || fallbackPlanId,
    productName: data.productName || 'Item',
    unit: data.unit || 'pcs',
    plannedQuantity: typeof data.plannedQuantity === 'number' ? data.plannedQuantity : 1,
    expectedBuyingPrice: typeof data.expectedBuyingPrice === 'number' ? data.expectedBuyingPrice : 0,
    supplierName: data.supplierName || '',
    notes: data.notes || '',
    isPurchased: Boolean(data.isPurchased),
    actualQuantity: typeof data.actualQuantity === 'number' ? data.actualQuantity : undefined,
    actualBuyingPrice: typeof data.actualBuyingPrice === 'number' ? data.actualBuyingPrice : undefined,
    purchasedAt: data.purchasedAt || undefined,
    createdAt: data.createdAt || new Date().toISOString(),
    updatedAt: data.updatedAt || new Date().toISOString(),
  };
}

export function subscribeToPurchasePlans(
  userId: string,
  onUpdate: (plans: PurchasePlan[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const path = `users/${userId}/purchase_plans`;
  const plansCol = collection(db, 'users', userId, 'purchase_plans');
  const q = query(plansCol, orderBy('tripDate', 'desc'));

  return onSnapshot(
    q,
    (snapshot) => {
      const plans: PurchasePlan[] = [];
      snapshot.forEach((docSnap) => {
        plans.push(mapDocToPlan(docSnap.id, docSnap.data(), userId));
      });
      plans.sort((a, b) => {
        const dateCmp = b.tripDate.localeCompare(a.tripDate);
        if (dateCmp !== 0) return dateCmp;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
      onUpdate(plans);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createPurchasePlan(userId: string, input: PurchasePlanInput): Promise<PurchasePlan> {
  const sanitized = sanitizePurchasePlanInput(input);
  if (!sanitized.title) {
    throw new Error('Shopping list title is required.');
  }

  const plansCol = collection(db, 'users', userId, 'purchase_plans');
  const newDocRef = doc(plansCol);
  const now = new Date().toISOString();

  const newPlan: PurchasePlan = {
    id: newDocRef.id,
    userId,
    title: sanitized.title,
    tripDate: sanitized.tripDate,
    marketLocation: sanitized.marketLocation || '',
    status: sanitized.status,
    notes: sanitized.notes || '',
    itemCount: 0,
    purchasedCount: 0,
    estimatedTotal: 0,
    actualTotal: 0,
    createdAt: now,
    updatedAt: now,
  };

  const path = `users/${userId}/purchase_plans/${newDocRef.id}`;
  try {
    await setDoc(newDocRef, sanitizeForFirestore(newPlan));
    return newPlan;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
    throw err;
  }
}

export async function updatePurchasePlan(
  userId: string,
  planId: string,
  input: PurchasePlanInput
): Promise<void> {
  const sanitized = sanitizePurchasePlanInput(input);
  if (!sanitized.title) {
    throw new Error('Shopping list title is required.');
  }

  const path = `users/${userId}/purchase_plans/${planId}`;
  const docRef = doc(db, 'users', userId, 'purchase_plans', planId);

  const payload = {
    title: sanitized.title,
    tripDate: sanitized.tripDate,
    marketLocation: sanitized.marketLocation || '',
    status: sanitized.status,
    notes: sanitized.notes || '',
    updatedAt: new Date().toISOString(),
  };

  try {
    await updateDoc(docRef, sanitizeForFirestore(payload));
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
    throw err;
  }
}

export async function updatePurchasePlanStatus(
  userId: string,
  planId: string,
  status: PurchasePlanStatus
): Promise<void> {
  const path = `users/${userId}/purchase_plans/${planId}`;
  const docRef = doc(db, 'users', userId, 'purchase_plans', planId);

  try {
    await updateDoc(docRef, {
      status: normalizeStatus(status),
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
    throw err;
  }
}

export async function deletePurchasePlan(userId: string, planId: string): Promise<void> {
  const path = `users/${userId}/purchase_plans/${planId}`;
  const itemsCol = collection(db, 'users', userId, 'purchase_plans', planId, 'items');
  const planRef = doc(db, 'users', userId, 'purchase_plans', planId);

  try {
    const itemsSnap = await getDocs(itemsCol);
    const docs = itemsSnap.docs;

    for (let i = 0; i < docs.length; i += 400) {
      const batch = writeBatch(db);
      const chunk = docs.slice(i, i + 400);
      chunk.forEach((d) => batch.delete(d.ref));
      if (i + 400 >= docs.length) {
        batch.delete(planRef);
      }
      await batch.commit();
    }

    if (docs.length === 0) {
      await deleteDoc(planRef);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
    throw err;
  }
}

export function subscribeToPurchasePlanItems(
  userId: string,
  planId: string,
  onUpdate: (items: PurchasePlanItem[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const path = `users/${userId}/purchase_plans/${planId}/items`;
  const itemsCol = collection(db, 'users', userId, 'purchase_plans', planId, 'items');
  const q = query(itemsCol, orderBy('createdAt', 'asc'));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: PurchasePlanItem[] = [];
      snapshot.forEach((docSnap) => {
        items.push(mapDocToItem(docSnap.id, docSnap.data(), userId, planId));
      });
      onUpdate(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function syncPlanTotals(userId: string, planId: string): Promise<void> {
  const itemsCol = collection(db, 'users', userId, 'purchase_plans', planId, 'items');
  const planRef = doc(db, 'users', userId, 'purchase_plans', planId);
  const path = `users/${userId}/purchase_plans/${planId}`;

  try {
    const itemsSnap = await getDocs(itemsCol);
    const items: PurchasePlanItem[] = [];
    itemsSnap.forEach((d) => items.push(mapDocToItem(d.id, d.data(), userId, planId)));
    const summary = computePlanSummary(items);

    await updateDoc(planRef, {
      itemCount: summary.itemCount,
      purchasedCount: summary.purchasedCount,
      estimatedTotal: summary.estimatedTotal,
      actualTotal: summary.actualTotal,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
    throw err;
  }
}

export async function addPurchasePlanItem(
  userId: string,
  planId: string,
  input: PurchasePlanItemInput
): Promise<PurchasePlanItem> {
  const sanitized = sanitizePurchasePlanItemInput(input);
  if (!sanitized.productName) {
    throw new Error('Product name is required.');
  }

  const itemsCol = collection(db, 'users', userId, 'purchase_plans', planId, 'items');
  const newItemRef = doc(itemsCol);
  const now = new Date().toISOString();

  const isPurchased = Boolean(sanitized.isPurchased);
  const newItem: PurchasePlanItem = {
    id: newItemRef.id,
    userId,
    planId,
    productName: sanitized.productName,
    unit: sanitized.unit || 'pcs',
    plannedQuantity: sanitized.plannedQuantity,
    expectedBuyingPrice: sanitized.expectedBuyingPrice,
    supplierName: sanitized.supplierName || '',
    notes: sanitized.notes || '',
    isPurchased,
    ...(isPurchased
      ? {
          actualQuantity: sanitized.actualQuantity ?? sanitized.plannedQuantity,
          actualBuyingPrice: sanitized.actualBuyingPrice ?? sanitized.expectedBuyingPrice,
          purchasedAt: now,
        }
      : {}),
    createdAt: now,
    updatedAt: now,
  };

  const path = `users/${userId}/purchase_plans/${planId}/items/${newItemRef.id}`;
  try {
    await setDoc(newItemRef, sanitizeForFirestore(newItem));
    await syncPlanTotals(userId, planId);
    return newItem;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
    throw err;
  }
}

export async function updatePurchasePlanItem(
  userId: string,
  planId: string,
  itemId: string,
  input: PurchasePlanItemInput
): Promise<void> {
  const sanitized = sanitizePurchasePlanItemInput(input);
  if (!sanitized.productName) {
    throw new Error('Product name is required.');
  }

  const path = `users/${userId}/purchase_plans/${planId}/items/${itemId}`;
  const itemRef = doc(db, 'users', userId, 'purchase_plans', planId, 'items', itemId);
  const now = new Date().toISOString();
  const isPurchased = Boolean(sanitized.isPurchased);

  const basePayload = sanitizeForFirestore({
    productName: sanitized.productName,
    unit: sanitized.unit || 'pcs',
    plannedQuantity: sanitized.plannedQuantity,
    expectedBuyingPrice: sanitized.expectedBuyingPrice,
    supplierName: sanitized.supplierName || '',
    notes: sanitized.notes || '',
    isPurchased,
    updatedAt: now,
  });

  const payload: Record<string, any> = isPurchased
    ? {
        ...basePayload,
        actualQuantity: sanitized.actualQuantity ?? sanitized.plannedQuantity,
        actualBuyingPrice: sanitized.actualBuyingPrice ?? sanitized.expectedBuyingPrice,
        purchasedAt: now,
      }
    : {
        ...basePayload,
        actualQuantity: deleteField(),
        actualBuyingPrice: deleteField(),
        purchasedAt: deleteField(),
      };

  try {
    await updateDoc(itemRef, payload);
    await syncPlanTotals(userId, planId);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
    throw err;
  }
}

export async function markPurchasePlanItemStatus(
  userId: string,
  planId: string,
  item: PurchasePlanItem,
  options: {
    isPurchased: boolean;
    actualQuantity?: number;
    actualBuyingPrice?: number;
  }
): Promise<void> {
  const path = `users/${userId}/purchase_plans/${planId}/items/${item.id}`;
  const itemRef = doc(db, 'users', userId, 'purchase_plans', planId, 'items', item.id);
  const now = new Date().toISOString();

  const payload: Record<string, any> = options.isPurchased
    ? {
        isPurchased: true,
        actualQuantity:
          options.actualQuantity !== undefined && Number.isFinite(options.actualQuantity) && options.actualQuantity >= 0
            ? options.actualQuantity
            : item.plannedQuantity,
        actualBuyingPrice:
          options.actualBuyingPrice !== undefined &&
          Number.isFinite(options.actualBuyingPrice) &&
          options.actualBuyingPrice >= 0
            ? options.actualBuyingPrice
            : item.expectedBuyingPrice,
        purchasedAt: now,
        updatedAt: now,
      }
    : {
        isPurchased: false,
        actualQuantity: deleteField(),
        actualBuyingPrice: deleteField(),
        purchasedAt: deleteField(),
        updatedAt: now,
      };

  try {
    await updateDoc(itemRef, payload);
    await syncPlanTotals(userId, planId);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
    throw err;
  }
}

export async function deletePurchasePlanItem(
  userId: string,
  planId: string,
  itemId: string
): Promise<void> {
  const path = `users/${userId}/purchase_plans/${planId}/items/${itemId}`;
  const itemRef = doc(db, 'users', userId, 'purchase_plans', planId, 'items', itemId);

  try {
    await deleteDoc(itemRef);
    await syncPlanTotals(userId, planId);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
    throw err;
  }
}

export function normalizeLookupName(value: string): string {
  return (value || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function findMatchingInventoryProduct(
  productName: string,
  products: Product[]
): Product | undefined {
  const normalized = normalizeLookupName(productName);
  if (!normalized) return undefined;
  return products.find((p) => normalizeLookupName(p.name) === normalized);
}

export function findMatchingSupplier(
  supplierName: string,
  suppliers: Supplier[]
): Supplier | undefined {
  const normalized = normalizeLookupName(supplierName);
  if (!normalized) return undefined;
  return suppliers.find((s) => normalizeLookupName(s.supplierName) === normalized);
}

export interface ConfirmPurchaseAndSyncInput {
  actualQuantity: number;
  actualBuyingPrice: number;
  productId?: string;
  createNew: boolean;
  newCategory?: string;
  newSellingPrice?: number;
  newProductName?: string;
  newProductColour?: string;
  supplierName?: string;
  supplierId?: string;
  marketLocation?: string;
  purchaseDate?: string;
}

export interface ConfirmPurchaseAndSyncResult {
  productId: string;
  productName: string;
  quantityAddedToStock: number;
  newStockQuantity: number;
  totalCost: number;
  movementId: string;
  createdNewProduct: boolean;
}

export interface TransactionSnapshotLike {
  exists: () => boolean;
  data: () => Record<string, any> | undefined;
}

export interface PurchaseSyncTransactionAdapter<TRef = any> {
  get: (ref: TRef) => Promise<TransactionSnapshotLike>;
  set: (ref: TRef, data: Record<string, any>) => void;
  update: (ref: TRef, data: Record<string, any>) => void;
}

export interface PurchaseSyncRefs<TRef = any> {
  itemRef: TRef;
  planRef: TRef;
  movementRef: TRef;
  movementId: string;
  existingProductRef: TRef | null;
  existingPublicProductRef: TRef | null;
  newProductRef: TRef;
  newPublicProductRef: TRef;
  newProductId: string;
  supplierRef: TRef | null;
}

export function buildDeterministicPurchaseMovementId(planId: string, itemId: string): string {
  const safePlanId = (planId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  const safeItemId = (itemId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  return `pp_${safePlanId}_${safeItemId}`.slice(0, 128);
}

export function buildPurchaseTimestampIso(purchaseDate?: string, nowIso?: string): {
  purchaseDateStr: string;
  purchaseIso: string;
  now: string;
} {
  const now = nowIso || new Date().toISOString();
  const todayNigeria = getNigerianTodayDate();
  const cleanDate = (purchaseDate || '').trim();
  if (!cleanDate || cleanDate === todayNigeria) {
    return {
      purchaseDateStr: todayNigeria,
      purchaseIso: now,
      now,
    };
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    return {
      purchaseDateStr: cleanDate,
      purchaseIso: `${cleanDate}T12:00:00.000Z`,
      now,
    };
  }
  return {
    purchaseDateStr: todayNigeria,
    purchaseIso: now,
    now,
  };
}

/**
 * Pure atomic transaction core for confirming a shopping list purchase and syncing inventory.
 * Performs all reads before writes and enforces idempotency against duplicate clicks / re-runs.
 */
export async function executeConfirmPurchaseAndSyncCore<TRef>(
  tx: PurchaseSyncTransactionAdapter<TRef>,
  refs: PurchaseSyncRefs<TRef>,
  params: {
    userId: string;
    plan: Pick<PurchasePlan, 'id' | 'title' | 'marketLocation' | 'tripDate'>;
    item: PurchasePlanItem;
    input: ConfirmPurchaseAndSyncInput;
    nowIso?: string;
  }
): Promise<ConfirmPurchaseAndSyncResult> {
  const { userId, plan, item, input } = params;
  const actualQty = Number(input.actualQuantity);
  const actualPrice = Number(input.actualBuyingPrice);

  if (!Number.isFinite(actualQty) || actualQty <= 0) {
    throw new Error('Actual quantity bought must be greater than 0.');
  }
  if (!Number.isFinite(actualPrice) || actualPrice < 0) {
    throw new Error('Actual buying price cannot be negative.');
  }
  if (!input.createNew && !refs.existingProductRef) {
    throw new Error('Please select an existing inventory product or choose to create a new product.');
  }

  // 1. Perform ALL reads before ANY writes (Firestore transaction requirement)
  const itemSnap = await tx.get(refs.itemRef);
  const planSnap = await tx.get(refs.planRef);
  const movementSnap = await tx.get(refs.movementRef);
  const existingProductSnap =
    !input.createNew && refs.existingProductRef ? await tx.get(refs.existingProductRef) : null;
  const supplierSnap = refs.supplierRef ? await tx.get(refs.supplierRef) : null;

  // 2. Atomic Idempotency & Integrity Checks
  if (!itemSnap.exists()) {
    throw new Error('This shopping list item no longer exists.');
  }
  const latestItemData = itemSnap.data() || {};
  if (latestItemData.isPurchased === true || movementSnap.exists()) {
    throw new Error(
      'This item has already been confirmed and synced to Inventory. Duplicate stock addition was blocked.'
    );
  }
  if (!input.createNew && (!existingProductSnap || !existingProductSnap.exists())) {
    throw new Error('Matched inventory product was not found.');
  }

  const { purchaseDateStr, purchaseIso, now } = buildPurchaseTimestampIso(
    input.purchaseDate,
    params.nowIso
  );
  const totalCost = roundMoney(actualQty * actualPrice);
  const itemUnit = (item.unit || 'pcs').trim().slice(0, 30) || 'pcs';

  let targetProductId = '';
  let targetProductName = '';
  let targetProductColour = '';
  let targetProductSku = '';
  let targetProductImageUrl = '';
  let quantityBefore = 0;
  let quantityAfter = 0;
  let baseQtyToAdd = actualQty;

  if (input.createNew) {
    const prodName = (input.newProductName || item.productName || 'Product').trim().slice(0, 150);
    const prodCategory = (input.newCategory || 'General Merchandise').trim().slice(0, 60) || 'General Merchandise';
    const prodColour = (input.newProductColour || '').trim().slice(0, 50);
    const prodSellingPrice = Math.max(0, Number(input.newSellingPrice ?? Math.round(actualPrice * 1.3)) || 0);
    const prodSku = generateSKU(prodCategory, prodName);

    targetProductId = refs.newProductId;
    targetProductName = prodName;
    targetProductColour = prodColour;
    targetProductSku = prodSku;
    targetProductImageUrl = '';
    quantityBefore = 0;
    baseQtyToAdd = Math.round(actualQty * 10000) / 10000;
    quantityAfter = baseQtyToAdd;

    const newProductPayload: Product = {
      id: targetProductId,
      userId,
      name: prodName,
      category: prodCategory,
      colour: prodColour,
      sku: prodSku,
      imageUrl: '',
      quantity: quantityAfter,
      unit: itemUnit,
      costPrice: roundMoney(actualPrice),
      sellingPrice: roundMoney(prodSellingPrice),
      lowStockThreshold: 5,
      createdAt: purchaseIso,
      updatedAt: now,
    };

    tx.set(refs.newProductRef, sanitizeForFirestore(newProductPayload));
    tx.set(
      refs.newPublicProductRef,
      buildPublicProductPayload(userId, targetProductId, newProductPayload, quantityAfter, now)
    );
  } else {
    const productData = existingProductSnap!.data()!;
    targetProductId = input.productId!;
    targetProductName = String(productData.name || item.productName).slice(0, 150);
    targetProductColour = productData.colour ? String(productData.colour).slice(0, 50) : '';
    targetProductSku = productData.sku ? String(productData.sku).slice(0, 80) : '';
    targetProductImageUrl = productData.imageUrl ? String(productData.imageUrl) : '';

    const catalogUnit = String(productData.unit || 'pcs');
    const currentQty = typeof productData.quantity === 'number' ? productData.quantity : 0;
    baseQtyToAdd =
      Math.round(
        toBaseStockQuantity(actualQty, itemUnit, catalogUnit, productData.conversionSettings) * 10000
      ) / 10000;
    quantityBefore = currentQty;
    quantityAfter = Math.round((currentQty + baseQtyToAdd) * 10000) / 10000;

    const unitMultiplier = getUnitMultiplier(itemUnit, catalogUnit, productData.conversionSettings);
    const baseUnitCostPrice =
      actualPrice > 0
        ? roundMoney(unitMultiplier > 0 ? actualPrice / unitMultiplier : actualPrice)
        : 0;

    const productUpdateData: Record<string, any> = {
      quantity: quantityAfter,
      updatedAt: now,
    };
    if (baseUnitCostPrice > 0) {
      productUpdateData.costPrice = baseUnitCostPrice;
    }

    tx.update(refs.existingProductRef!, productUpdateData);
    tx.set(
      refs.existingPublicProductRef!,
      buildPublicProductPayload(userId, targetProductId, productData, quantityAfter, now)
    );
  }

  // 3. Build & write permanent Purchase History record (stock_movements)
  const rawSupplierInput = (input.supplierName ?? item.supplierName ?? '').trim();
  const resolvedSupplierName = (
    rawSupplierInput ||
    (supplierSnap?.exists() ? String(supplierSnap.data()?.supplierName || '').trim() : '') ||
    'General Supplier'
  ).slice(0, 120);

  const resolvedMarket = (input.marketLocation ?? plan.marketLocation ?? '').trim().slice(0, 150);
  const noteParts: string[] = [];
  if (resolvedMarket) noteParts.push(`Market: ${resolvedMarket}`);
  noteParts.push(`List: ${plan.title}`);
  noteParts.push(`Purchase Date: ${purchaseDateStr}`);
  if (item.notes && item.notes.trim()) noteParts.push(item.notes.trim());
  const movementNote = noteParts.join(' | ').slice(0, 500);

  const safeItemTag = (item.id || 'ITEM').replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase() || 'ITEM';
  const invoiceNumber = `PP-${purchaseDateStr.replace(/-/g, '')}-${safeItemTag}`.slice(0, 100);

  const movementPayload: Record<string, any> = {
    id: refs.movementId,
    userId,
    productId: targetProductId,
    productName: targetProductName,
    type: 'restock',
    quantityChanged: actualQty,
    quantityBefore,
    quantityAfter,
    unit: itemUnit,
    unitPrice: roundMoney(actualPrice),
    purchaseCost: roundMoney(actualPrice),
    totalAmount: totalCost,
    supplierName: resolvedSupplierName,
    invoiceNumber,
    note: movementNote,
    createdAt: purchaseIso,
  };

  if (targetProductColour) movementPayload.colour = targetProductColour;
  if (targetProductSku) movementPayload.sku = targetProductSku;
  if (targetProductImageUrl) movementPayload.imageUrl = targetProductImageUrl;
  if (input.supplierId && supplierSnap?.exists()) {
    movementPayload.supplierId = input.supplierId;
  }

  tx.set(refs.movementRef, sanitizeForFirestore(movementPayload));

  // 4. Update registered supplier procurement statistics atomically if matched
  if (refs.supplierRef && supplierSnap && supplierSnap.exists()) {
    const supData = supplierSnap.data() || {};
    const currentCount = typeof supData.totalPurchasesCount === 'number' ? supData.totalPurchasesCount : 0;
    const currentTotal = typeof supData.totalAmountPurchased === 'number' ? supData.totalAmountPurchased : 0;
    tx.update(refs.supplierRef, {
      totalPurchasesCount: currentCount + 1,
      totalAmountPurchased: roundMoney(currentTotal + totalCost),
      lastPurchaseDate: purchaseIso.slice(0, 40),
      updatedAt: now,
    });
  }

  // 5. Mark shopping list item as Purchased atomically
  tx.update(
    refs.itemRef,
    sanitizeForFirestore({
      isPurchased: true,
      actualQuantity: actualQty,
      actualBuyingPrice: roundMoney(actualPrice),
      supplierName: rawSupplierInput.slice(0, 150),
      purchasedAt: purchaseIso.slice(0, 40),
      updatedAt: now,
    })
  );

  // 6. Update shopping list summary totals atomically
  if (planSnap.exists()) {
    const planData = planSnap.data() || {};
    const prevPurchasedCount = typeof planData.purchasedCount === 'number' ? planData.purchasedCount : 0;
    const prevActualTotal = typeof planData.actualTotal === 'number' ? planData.actualTotal : 0;
    tx.update(refs.planRef, {
      purchasedCount: prevPurchasedCount + 1,
      actualTotal: roundMoney(prevActualTotal + totalCost),
      updatedAt: now,
    });
  }

  return {
    productId: targetProductId,
    productName: targetProductName,
    quantityAddedToStock: baseQtyToAdd,
    newStockQuantity: quantityAfter,
    totalCost,
    movementId: refs.movementId,
    createdNewProduct: input.createNew,
  };
}

/**
 * Confirms a shopping list item purchase and atomically:
 * - Creates or updates the Inventory product (+ public storefront catalog)
 * - Creates a permanent Purchase History (restock) movement record
 * - Updates Supplier purchase statistics if matched
 * - Marks the shopping list item as Purchased and updates list totals
 * Protected against duplicate clicks via deterministic movement ID + atomic Firestore transaction.
 */
export async function confirmPurchaseAndSyncInventoryTransaction(
  userId: string,
  plan: Pick<PurchasePlan, 'id' | 'title' | 'marketLocation' | 'tripDate'>,
  item: PurchasePlanItem,
  input: ConfirmPurchaseAndSyncInput
): Promise<ConfirmPurchaseAndSyncResult> {
  const movementId = buildDeterministicPurchaseMovementId(plan.id, item.id);
  const itemRef = doc(db, 'users', userId, 'purchase_plans', plan.id, 'items', item.id);
  const planRef = doc(db, 'users', userId, 'purchase_plans', plan.id);
  const movementRef = doc(db, 'users', userId, 'stock_movements', movementId);

  const newProductRef = doc(collection(db, 'users', userId, 'products'));
  const newPublicProductRef = doc(db, 'users', userId, 'public_products', newProductRef.id);

  const existingProductRef =
    !input.createNew && input.productId
      ? doc(db, 'users', userId, 'products', input.productId)
      : null;
  const existingPublicProductRef =
    !input.createNew && input.productId
      ? doc(db, 'users', userId, 'public_products', input.productId)
      : null;

  const supplierRef = input.supplierId
    ? doc(db, 'users', userId, 'suppliers', input.supplierId)
    : null;

  const path = `users/${userId}/purchase_plans/${plan.id}/items/${item.id}`;

  try {
    const result = await runTransaction(db, async (transaction) => {
      return await executeConfirmPurchaseAndSyncCore(
        {
          get: (ref) => transaction.get(ref),
          set: (ref, data) => transaction.set(ref, data),
          update: (ref, data) => transaction.update(ref, data),
        },
        {
          itemRef,
          planRef,
          movementRef,
          movementId,
          existingProductRef,
          existingPublicProductRef,
          newProductRef,
          newPublicProductRef,
          newProductId: newProductRef.id,
          supplierRef,
        },
        {
          userId,
          plan,
          item,
          input,
        }
      );
    });

    // Reconcile list totals across subcollection as a non-fatal consistency check
    try {
      await syncPlanTotals(userId, plan.id);
    } catch {
      // Atomic transaction already updated plan summary
    }

    return result;
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('already been confirmed') ||
        err.message.includes('no longer exists') ||
        err.message.includes('not found') ||
        err.message.includes('Actual quantity') ||
        err.message.includes('Actual buying price') ||
        err.message.includes('Please select'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, path);
    throw err;
  }
}
