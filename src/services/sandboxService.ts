import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  getDocs,
  onSnapshot,
  runTransaction,
  Unsubscribe,
  writeBatch
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  Product,
  PublicProduct,
  StockMovement,
  RecordSaleInput,
  RecordRestockInput,
  RecordReturnInput
} from '../types';
import { handleFirestoreError, OperationType } from '../firebaseErrors';
import { sanitizeForFirestore } from '../utils/firestoreSanitizer';

/**
 * Hardcoded allowed sandbox collection names.
 * ARCHITECTURAL INVARIANT: Under NO circumstances can any production collection be listed here.
 */
export const ALLOWED_SANDBOX_COLLECTIONS = [
  'test_products',
  'test_public_products',
  'test_stock_movements',
  'test_online_orders',
  'test_customers',
  'test_expenses',
  'test_debt_payments'
] as const;

export type SandboxCollectionName = (typeof ALLOWED_SANDBOX_COLLECTIONS)[number];

/**
 * Runtime boundary assertion to mathematically prevent any sandbox routine from touching production records.
 */
export function assertSandboxPath(collectionName: string): void {
  if (!collectionName.startsWith('test_')) {
    throw new Error(
      `CRITICAL SECURITY FAULT: Sandbox operation attempted on production collection: "${collectionName}". Action aborted.`
    );
  }
}

/**
 * Clones the active production catalog into isolated sandbox collections (test_products & test_public_products)
 */
export async function cloneCatalogToSandbox(merchantId: string): Promise<{ count: number }> {
  if (!merchantId) throw new Error('Merchant ID is required');

  const prodCol = collection(db, 'users', merchantId, 'products');
  const prodSnap = await getDocs(prodCol);

  if (prodSnap.empty) {
    return { count: 0 };
  }

  const batch = writeBatch(db);
  const now = new Date().toISOString();
  let count = 0;

  prodSnap.forEach((docSnap) => {
    const data = docSnap.data() as Product;
    const testProdRef = doc(db, 'users', merchantId, 'test_products', docSnap.id);
    const testPublicRef = doc(db, 'users', merchantId, 'test_public_products', docSnap.id);

    // Internal sandbox product (includes costPrice for realistic sandbox COGS)
    const testProductPayload: Product = {
      id: docSnap.id,
      userId: merchantId,
      name: data.name || 'Product',
      category: data.category || 'General',
      colour: data.colour || '',
      sku: data.sku || '',
      imageUrl: data.imageUrl || '',
      quantity: typeof data.quantity === 'number' ? data.quantity : 0,
      unit: data.unit || 'pcs',
      costPrice: typeof data.costPrice === 'number' ? data.costPrice : 0,
      sellingPrice: typeof data.sellingPrice === 'number' ? data.sellingPrice : 0,
      lowStockThreshold: typeof data.lowStockThreshold === 'number' ? data.lowStockThreshold : 5,
      createdAt: now,
      updatedAt: now,
    };

    // Public sandbox product (omits costPrice to protect privacy in test mode)
    const testPublicPayload: PublicProduct = {
      id: docSnap.id,
      userId: merchantId,
      name: data.name || 'Product',
      category: data.category || 'General',
      colour: data.colour || '',
      sku: data.sku || '',
      imageUrl: data.imageUrl || '',
      quantity: typeof data.quantity === 'number' ? data.quantity : 0,
      unit: data.unit || 'pcs',
      sellingPrice: typeof data.sellingPrice === 'number' ? data.sellingPrice : 0,
      inStock: (data.quantity || 0) > 0,
      updatedAt: now,
    };

    batch.set(testProdRef, sanitizeForFirestore(testProductPayload));
    batch.set(testPublicRef, sanitizeForFirestore(testPublicPayload));
    count++;
  });

  await batch.commit();
  return { count };
}

/**
 * Subscribe to sandbox public products (safe for storefront browsing in Test Mode)
 */
export function subscribeToSandboxPublicProducts(
  merchantId: string,
  onUpdate: (products: PublicProduct[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  assertSandboxPath('test_public_products');
  const path = `users/${merchantId}/test_public_products`;
  const colRef = collection(db, 'users', merchantId, 'test_public_products');

  return onSnapshot(
    colRef,
    (snapshot) => {
      const items: PublicProduct[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data();
        items.push({
          id: docSnap.id,
          userId: d.userId || merchantId,
          name: d.name || '',
          category: d.category || 'General',
          colour: d.colour || '',
          sku: d.sku || '',
          imageUrl: d.imageUrl || '',
          quantity: typeof d.quantity === 'number' ? d.quantity : 0,
          unit: d.unit || 'pcs',
          sellingPrice: typeof d.sellingPrice === 'number' ? d.sellingPrice : 0,
          inStock: Boolean(d.inStock),
          updatedAt: d.updatedAt || new Date().toISOString(),
        });
      });
      items.sort((a, b) => a.name.localeCompare(b.name));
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

/**
 * Subscribe to internal sandbox products (for admin sandbox inventory management)
 */
export function subscribeToSandboxProducts(
  merchantId: string,
  onUpdate: (products: Product[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  assertSandboxPath('test_products');
  const path = `users/${merchantId}/test_products`;
  const colRef = collection(db, 'users', merchantId, 'test_products');

  return onSnapshot(
    colRef,
    (snapshot) => {
      const items: Product[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data();
        items.push({
          id: docSnap.id,
          userId: d.userId || merchantId,
          name: d.name || '',
          category: d.category || 'General',
          colour: d.colour || '',
          sku: d.sku || '',
          imageUrl: d.imageUrl || '',
          quantity: typeof d.quantity === 'number' ? d.quantity : 0,
          unit: d.unit || 'pcs',
          costPrice: typeof d.costPrice === 'number' ? d.costPrice : 0,
          sellingPrice: typeof d.sellingPrice === 'number' ? d.sellingPrice : 0,
          lowStockThreshold: typeof d.lowStockThreshold === 'number' ? d.lowStockThreshold : 5,
          createdAt: d.createdAt || new Date().toISOString(),
          updatedAt: d.updatedAt || new Date().toISOString(),
        });
      });
      items.sort((a, b) => a.name.localeCompare(b.name));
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

/**
 * Subscribe to sandbox stock movements (for Sandbox P&L and audit history)
 */
export function subscribeToSandboxStockMovements(
  merchantId: string,
  onUpdate: (movements: StockMovement[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  assertSandboxPath('test_stock_movements');
  const path = `users/${merchantId}/test_stock_movements`;
  const colRef = collection(db, 'users', merchantId, 'test_stock_movements');

  return onSnapshot(
    colRef,
    (snapshot) => {
      const movements: StockMovement[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data();
        movements.push({
          id: docSnap.id,
          userId: d.userId || merchantId,
          productId: d.productId || '',
          productName: d.productName || '',
          colour: d.colour,
          sku: d.sku,
          imageUrl: d.imageUrl,
          type: d.type || 'sale',
          quantityChanged: typeof d.quantityChanged === 'number' ? d.quantityChanged : 0,
          quantityBefore: typeof d.quantityBefore === 'number' ? d.quantityBefore : 0,
          quantityAfter: typeof d.quantityAfter === 'number' ? d.quantityAfter : 0,
          unit: d.unit || 'pcs',
          unitPrice: typeof d.unitPrice === 'number' ? d.unitPrice : 0,
          purchaseCost: typeof d.purchaseCost === 'number' ? d.purchaseCost : 0,
          totalAmount: typeof d.totalAmount === 'number' ? d.totalAmount : 0,
          customerId: d.customerId,
          customerName: d.customerName,
          supplierName: d.supplierName,
          note: d.note,
          paymentMethod: d.paymentMethod,
          isCreditSale: Boolean(d.isCreditSale),
          creditDebtAmount: d.creditDebtAmount,
          paidAmount: d.paidAmount,
          createdAt: d.createdAt || new Date().toISOString(),
        });
      });
      movements.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onUpdate(movements);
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

/**
 * Atomic Sandbox Sale Transaction:
 * Deducts stock from test_products & test_public_products and logs to test_stock_movements.
 * Real inventory and production sales remain 100% untouched.
 */
export async function executeSandboxSaleTransaction(
  merchantId: string,
  sale: RecordSaleInput
): Promise<void> {
  assertSandboxPath('test_products');
  assertSandboxPath('test_stock_movements');

  const testProductRef = doc(db, 'users', merchantId, 'test_products', sale.productId);
  const testPublicRef = doc(db, 'users', merchantId, 'test_public_products', sale.productId);
  const movementRef = doc(collection(db, 'users', merchantId, 'test_stock_movements'));
  const now = new Date().toISOString();

  await runTransaction(db, async (transaction) => {
    const prodSnap = await transaction.get(testProductRef);
    if (!prodSnap.exists()) {
      throw new Error(`Sandbox product ${sale.productId} not found. Please sync the sandbox catalog.`);
    }

    const prod = prodSnap.data() as Product;
    const currentQty = typeof prod.quantity === 'number' ? prod.quantity : 0;
    const qtyToSell = Math.max(1, Math.round(sale.quantityToSell));

    if (currentQty < qtyToSell) {
      throw new Error(`Insufficient sandbox stock for ${prod.name}. Available: ${currentQty}, Requested: ${qtyToSell}`);
    }

    const newQty = currentQty - qtyToSell;
    const costPrice = typeof prod.costPrice === 'number' ? prod.costPrice : 0;
    const unitPrice = typeof sale.unitPrice === 'number' ? sale.unitPrice : prod.sellingPrice;
    const totalAmount = qtyToSell * unitPrice;

    // 1. Update internal test product
    transaction.update(testProductRef, {
      quantity: newQty,
      updatedAt: now,
    });

    // 2. Update public test product projection
    transaction.set(
      testPublicRef,
      sanitizeForFirestore({
        id: sale.productId,
        userId: merchantId,
        name: prod.name,
        category: prod.category,
        colour: prod.colour || '',
        sku: prod.sku || '',
        imageUrl: prod.imageUrl || '',
        quantity: newQty,
        unit: prod.unit || 'pcs',
        sellingPrice: prod.sellingPrice,
        inStock: newQty > 0,
        updatedAt: now,
      }),
      { merge: true }
    );

    // 3. Log simulated sale audit movement
    const movementPayload: StockMovement = {
      id: movementRef.id,
      userId: merchantId,
      productId: sale.productId,
      productName: prod.name,
      colour: prod.colour || '',
      sku: prod.sku || '',
      imageUrl: prod.imageUrl || '',
      type: 'sale',
      quantityChanged: qtyToSell,
      quantityBefore: currentQty,
      quantityAfter: newQty,
      unit: prod.unit || 'pcs',
      unitPrice,
      purchaseCost: costPrice,
      totalAmount,
      customerId: sale.customerId,
      customerName: sale.customerName || 'Sandbox Customer',
      note: sale.note || 'Sandbox order completed',
      paymentMethod: sale.paymentMethod || 'Cash',
      isCreditSale: Boolean(sale.isCreditSale),
      creditDebtAmount: sale.creditDebtAmount || 0,
      paidAmount: totalAmount,
      createdAt: now,
    };

    transaction.set(movementRef, sanitizeForFirestore(movementPayload));
  });
}

/**
 * Atomic Sandbox Return / Cancellation Reversal:
 * Restores stock in test_products & test_public_products and logs a return movement in test_stock_movements.
 * Symmetrically reverses both simulated revenue and simulated COGS.
 */
export async function executeSandboxReturnTransaction(
  merchantId: string,
  ret: RecordReturnInput
): Promise<void> {
  assertSandboxPath('test_products');
  assertSandboxPath('test_stock_movements');

  const testProductRef = doc(db, 'users', merchantId, 'test_products', ret.productId);
  const testPublicRef = doc(db, 'users', merchantId, 'test_public_products', ret.productId);
  const movementRef = doc(collection(db, 'users', merchantId, 'test_stock_movements'));
  const now = new Date().toISOString();

  await runTransaction(db, async (transaction) => {
    const prodSnap = await transaction.get(testProductRef);
    if (!prodSnap.exists()) return;

    const prod = prodSnap.data() as Product;
    const currentQty = typeof prod.quantity === 'number' ? prod.quantity : 0;
    const qtyReturned = Math.max(1, Math.round(ret.quantityReturned));
    const newQty = currentQty + qtyReturned;
    const costPrice = typeof prod.costPrice === 'number' ? prod.costPrice : 0;
    const unitPrice = typeof ret.unitPrice === 'number' ? ret.unitPrice : prod.sellingPrice;
    const totalAmount = qtyReturned * unitPrice;

    // 1. Restore internal sandbox stock
    transaction.update(testProductRef, {
      quantity: newQty,
      updatedAt: now,
    });

    // 2. Restore public sandbox catalog
    transaction.set(
      testPublicRef,
      sanitizeForFirestore({
        id: ret.productId,
        userId: merchantId,
        name: prod.name,
        category: prod.category,
        colour: prod.colour || '',
        sku: prod.sku || '',
        imageUrl: prod.imageUrl || '',
        quantity: newQty,
        unit: prod.unit || 'pcs',
        sellingPrice: prod.sellingPrice,
        inStock: newQty > 0,
        updatedAt: now,
      }),
      { merge: true }
    );

    // 3. Log return movement (reverses revenue & COGS in profitLossCalculator)
    const returnMovement: StockMovement = {
      id: movementRef.id,
      userId: merchantId,
      productId: ret.productId,
      productName: prod.name,
      colour: prod.colour || '',
      sku: prod.sku || '',
      imageUrl: prod.imageUrl || '',
      type: 'return',
      quantityChanged: qtyReturned,
      quantityBefore: currentQty,
      quantityAfter: newQty,
      unit: prod.unit || 'pcs',
      unitPrice,
      purchaseCost: costPrice,
      totalAmount,
      customerId: ret.customerId,
      customerName: ret.customerName || 'Sandbox Customer',
      note: ret.note || 'Sandbox order cancelled - stock restored',
      paymentMethod: 'Cash',
      createdAt: now,
    };

    transaction.set(movementRef, sanitizeForFirestore(returnMovement));
  });
}

/**
 * Atomic Sandbox Restock:
 * Simulates restocking an item in the sandbox.
 */
export async function executeSandboxRestockTransaction(
  merchantId: string,
  restock: RecordRestockInput
): Promise<void> {
  assertSandboxPath('test_products');
  assertSandboxPath('test_stock_movements');

  const testProductRef = doc(db, 'users', merchantId, 'test_products', restock.productId);
  const testPublicRef = doc(db, 'users', merchantId, 'test_public_products', restock.productId);
  const movementRef = doc(collection(db, 'users', merchantId, 'test_stock_movements'));
  const now = new Date().toISOString();

  await runTransaction(db, async (transaction) => {
    const prodSnap = await transaction.get(testProductRef);
    if (!prodSnap.exists()) {
      throw new Error(`Sandbox product not found.`);
    }

    const prod = prodSnap.data() as Product;
    const currentQty = typeof prod.quantity === 'number' ? prod.quantity : 0;
    const qtyToAdd = Math.max(1, Math.round(restock.quantityToAdd));
    const newQty = currentQty + qtyToAdd;
    const unitCost = typeof restock.unitCostPrice === 'number' && restock.unitCostPrice > 0 ? restock.unitCostPrice : prod.costPrice;

    transaction.update(testProductRef, {
      quantity: newQty,
      costPrice: unitCost,
      updatedAt: now,
    });

    transaction.set(
      testPublicRef,
      sanitizeForFirestore({
        id: restock.productId,
        userId: merchantId,
        name: prod.name,
        category: prod.category,
        colour: prod.colour || '',
        sku: prod.sku || '',
        imageUrl: prod.imageUrl || '',
        quantity: newQty,
        unit: prod.unit || 'pcs',
        sellingPrice: prod.sellingPrice,
        inStock: newQty > 0,
        updatedAt: now,
      }),
      { merge: true }
    );

    const restockMovement: StockMovement = {
      id: movementRef.id,
      userId: merchantId,
      productId: restock.productId,
      productName: prod.name,
      colour: prod.colour || '',
      sku: prod.sku || '',
      imageUrl: prod.imageUrl || '',
      type: 'restock',
      quantityChanged: qtyToAdd,
      quantityBefore: currentQty,
      quantityAfter: newQty,
      unit: prod.unit || 'pcs',
      unitPrice: unitCost,
      purchaseCost: unitCost,
      totalAmount: qtyToAdd * unitCost,
      supplierName: restock.supplierName || 'Simulated Supplier',
      note: restock.note || 'Sandbox restock intake',
      createdAt: now,
    };

    transaction.set(movementRef, sanitizeForFirestore(restockMovement));
  });
}

/**
 * Clear All Sandbox Data:
 * Purges documents strictly across ALLOWED_SANDBOX_COLLECTIONS.
 * Guaranteed to never touch production collections.
 */
export async function clearAllSandboxData(
  merchantId: string,
  confirmationToken: string
): Promise<{ deletedCounts: Record<string, number>; totalDeleted: number }> {
  if (confirmationToken !== 'CLEAR') {
    throw new Error('Safety confirmation failed: Must type "CLEAR" to purge sandbox data.');
  }

  const deletedCounts: Record<string, number> = {};
  let totalDeleted = 0;

  for (const collectionName of ALLOWED_SANDBOX_COLLECTIONS) {
    assertSandboxPath(collectionName);
    const colRef = collection(db, 'users', merchantId, collectionName);
    const snap = await getDocs(colRef);

    if (snap.empty) {
      deletedCounts[collectionName] = 0;
      continue;
    }

    const batch = writeBatch(db);
    let count = 0;
    snap.forEach((docSnap) => {
      batch.delete(docSnap.ref);
      count++;
    });

    await batch.commit();
    deletedCounts[collectionName] = count;
    totalDeleted += count;
  }

  return { deletedCounts, totalDeleted };
}
