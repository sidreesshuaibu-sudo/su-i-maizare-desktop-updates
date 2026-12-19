import {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  runTransaction,
  Unsubscribe,
  query,
  orderBy,
  limit,
  getDocs,
  getDoc
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  Product,
  PublicProduct,
  ProductInput,
  StockMovement,
  RecordSaleInput,
  RecordRestockInput,
  RecordAdjustmentInput,
  RecordReturnInput,
  ReceiptData,
  ReceiptLineItem
} from '../types';
import { handleFirestoreError, OperationType } from '../firebaseErrors';
import { sanitizeForFirestore } from '../utils/firestoreSanitizer';
import { getUnitMultiplier, toBaseStockQuantity } from '../utils/unitConverter';
import { roundMoney } from '../utils/saleReceiptBuilder';
import { normalizeCustomerPhone } from '../utils/debtReceiptSync';
import { extractDateString, formatNigerianTime, getNigerianTodayDate } from '../utils/profitLossCalculator';

/**
 * Firestore path structures:
 * - users/{userId}/products/{productId}
 * - users/{userId}/stock_movements/{movementId}
 */

/**
 * Generates an automatic, clean SKU (e.g. MZ-TEX-VOI-4821)
 */
export function generateSKU(category: string, name: string): string {
  const catPrefix = (category || 'GEN')
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 3)
    .toUpperCase() || 'GEN';
  const namePrefix = (name || 'PRD')
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 3)
    .toUpperCase() || 'PRD';
  const randomNum = Math.floor(1000 + Math.random() * 9000);
  return `MZ-${catPrefix}-${namePrefix}-${randomNum}`;
}

/**
 * Validates if an SKU already exists across the user's products
 */
export function isSkuDuplicate(sku: string, existingProducts: Product[], excludeProductId?: string): boolean {
  if (!sku || !sku.trim()) return false;
  const normalized = sku.trim().toUpperCase();
  return existingProducts.some(
    (p) => p.sku && p.sku.trim().toUpperCase() === normalized && p.id !== excludeProductId
  );
}

export function sanitizeProductInput(input: ProductInput): ProductInput {
  return {
    name: input.name.trim().slice(0, 150),
    category: input.category.trim().slice(0, 60),
    colour: (input.colour || '').trim().slice(0, 50),
    sku: (input.sku || '').trim().toUpperCase().slice(0, 60),
    imageUrl: (input.imageUrl || '').trim().slice(0, 500000),
    quantity: Number.isFinite(input.quantity) && input.quantity >= 0 ? Number(input.quantity) : 0,
    unit: (input.unit || 'pcs').trim().slice(0, 30),
    costPrice: Number.isFinite(input.costPrice) && input.costPrice >= 0 ? Number(input.costPrice) : 0,
    sellingPrice: Number.isFinite(input.sellingPrice) && input.sellingPrice >= 0 ? Number(input.sellingPrice) : 0,
    lowStockThreshold: Number.isFinite(input.lowStockThreshold) && (input.lowStockThreshold ?? 0) >= 0
      ? Number(input.lowStockThreshold)
      : 5,
    conversionSettings: input.conversionSettings,
  };
}

function normalizeExtractedImageUrl(raw: unknown): string {
  if (!raw) return '';
  let value = '';
  if (typeof raw === 'string') {
    value = raw;
  } else if (typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    const nested = obj.url ?? obj.downloadURL ?? obj.downloadUrl ?? obj.src ?? obj.uri;
    if (typeof nested === 'string') value = nested;
  }
  const trimmed = value.trim();
  if (!trimmed) return '';
  // Strip accidental line breaks inside embedded base64 data URIs
  if (trimmed.startsWith('data:image')) {
    return trimmed.replace(/[\r\n\s]+/g, '');
  }
  // Recover bare base64 signatures if prefix was omitted
  if (trimmed.startsWith('/9j/')) {
    return `data:image/jpeg;base64,${trimmed.replace(/[\r\n\s]+/g, '')}`;
  }
  if (trimmed.startsWith('iVBORw0KGgo')) {
    return `data:image/png;base64,${trimmed.replace(/[\r\n\s]+/g, '')}`;
  }
  if (trimmed.startsWith('UklGR')) {
    return `data:image/webp;base64,${trimmed.replace(/[\r\n\s]+/g, '')}`;
  }
  return trimmed;
}

function extractImageUrl(data: Record<string, any>): string {
  const candidates: unknown[] = [
    data.imageUrl,
    data.image_url,
    data.image,
    data.photoUrl,
    data.photo_url,
    data.photo,
    data.imgUrl,
    data.thumbnail,
    data.picture,
    Array.isArray(data.images) && data.images.length > 0 ? data.images[0] : '',
  ];
  for (const candidate of candidates) {
    const normalized = normalizeExtractedImageUrl(candidate);
    if (normalized) return normalized;
  }
  return '';
}

export function subscribeToUserProducts(
  userId: string,
  onUpdate: (products: Product[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const productsPath = `users/${userId}/products`;
  const productsCollection = collection(db, 'users', userId, 'products');

  return onSnapshot(
    productsCollection,
    (snapshot) => {
      const products: Product[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        products.push({
          id: docSnap.id,
          userId: data.userId || userId,
          name: data.name || '',
          category: data.category || 'General',
          colour: data.colour || '',
          sku: data.sku || '',
          imageUrl: extractImageUrl(data),
          quantity: typeof data.quantity === 'number' ? data.quantity : 0,
          unit: data.unit || 'pcs',
          costPrice: typeof data.costPrice === 'number' ? data.costPrice : 0,
          sellingPrice: typeof data.sellingPrice === 'number' ? data.sellingPrice : 0,
          lowStockThreshold: typeof data.lowStockThreshold === 'number' ? data.lowStockThreshold : 5,
          conversionSettings: data.conversionSettings,
          createdAt: data.createdAt || new Date().toISOString(),
          updatedAt: data.updatedAt || new Date().toISOString(),
        });
      });
      // Sort alphabetically by product name
      products.sort((a, b) => a.name.localeCompare(b.name));
      onUpdate(products);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, productsPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

/**
 * Real-time listener for sanitized public products (Zero costPrice, safe for guest storefront)
 */
export function subscribeToPublicProducts(
  userId: string,
  onUpdate: (products: PublicProduct[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const publicPath = `users/${userId}/public_products`;
  const publicCollection = collection(db, 'users', userId, 'public_products');

  return onSnapshot(
    publicCollection,
    (snapshot) => {
      const publicProducts: PublicProduct[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        publicProducts.push({
          id: docSnap.id,
          userId: data.userId || userId,
          name: data.name || '',
          category: data.category || 'General',
          colour: data.colour || '',
          sku: data.sku || '',
          imageUrl: extractImageUrl(data),
          quantity: typeof data.quantity === 'number' ? data.quantity : 0,
          unit: data.unit || 'pcs',
          sellingPrice: typeof data.sellingPrice === 'number' ? data.sellingPrice : 0,
          inStock: Boolean(data.inStock),
          updatedAt: data.updatedAt || new Date().toISOString(),
        });
      });
      publicProducts.sort((a, b) => a.name.localeCompare(b.name));
      onUpdate(publicProducts);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, publicPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function buildPublicProductPayload(
  userId: string,
  productId: string,
  productData: Record<string, any>,
  newQuantity: number,
  now: string
): PublicProduct {
  return sanitizeForFirestore({
    id: productId,
    userId,
    name: String(productData.name || 'Product').slice(0, 150),
    category: String(productData.category || 'General').slice(0, 60),
    colour: productData.colour ? String(productData.colour).slice(0, 50) : '',
    sku: productData.sku ? String(productData.sku).slice(0, 80) : '',
    imageUrl: extractImageUrl(productData).slice(0, 500000),
    quantity: Math.max(0, newQuantity),
    unit: String(productData.unit || 'pcs').slice(0, 30),
    sellingPrice:
      typeof productData.sellingPrice === 'number' && productData.sellingPrice >= 0
        ? productData.sellingPrice
        : 0,
    inStock: newQuantity > 0,
    updatedAt: now,
  }) as PublicProduct;
}

/**
 * Projects a sanitized public product document without costPrice
 */
export async function syncPublicProductDoc(
  userId: string,
  productId: string,
  product: {
    name: string;
    category: string;
    colour?: string;
    sku?: string;
    imageUrl?: string;
    quantity: number;
    unit: string;
    sellingPrice: number;
  }
): Promise<void> {
  const publicRef = doc(db, 'users', userId, 'public_products', productId);
  const publicPayload: PublicProduct = {
    id: productId,
    userId,
    name: product.name,
    category: product.category,
    colour: product.colour || '',
    sku: product.sku || '',
    imageUrl: product.imageUrl || '',
    quantity: Math.max(0, product.quantity),
    unit: product.unit || 'pcs',
    sellingPrice: Math.max(0, product.sellingPrice),
    inStock: product.quantity > 0,
    updatedAt: new Date().toISOString(),
  };
  await setDoc(publicRef, sanitizeForFirestore(publicPayload));
}

/**
 * Auto-syncs all internal products to public_products if missing
 */
export async function syncAllProductsToPublic(userId: string): Promise<number> {
  try {
    const internalCol = collection(db, 'users', userId, 'products');
    const snap = await getDocs(internalCol);
    let count = 0;
    for (const docSnap of snap.docs) {
      const data = docSnap.data();
      await syncPublicProductDoc(userId, docSnap.id, {
        name: data.name || 'Product',
        category: data.category || 'General',
        colour: data.colour,
        sku: data.sku,
        imageUrl: extractImageUrl(data),
        quantity: typeof data.quantity === 'number' ? data.quantity : 0,
        unit: data.unit || 'pcs',
        sellingPrice: typeof data.sellingPrice === 'number' ? data.sellingPrice : 0,
      });
      count++;
    }
    return count;
  } catch {
    return 0;
  }
}

export async function createProduct(userId: string, input: ProductInput): Promise<Product> {
  const sanitized = sanitizeProductInput(input);
  if (!sanitized.name) {
    throw new Error('Product Name is required.');
  }
  if (!sanitized.category) {
    throw new Error('Category is required.');
  }

  const productsCollection = collection(db, 'users', userId, 'products');
  const newDocRef = doc(productsCollection);
  const now = new Date().toISOString();

  // If SKU is not provided, generate a distinctive unique SKU
  const finalSku = sanitized.sku || generateSKU(sanitized.category, sanitized.name);

  const newProduct: Product = {
    id: newDocRef.id,
    userId,
    name: sanitized.name,
    category: sanitized.category,
    colour: sanitized.colour || '',
    sku: finalSku,
    imageUrl: sanitized.imageUrl || '',
    quantity: sanitized.quantity,
    unit: sanitized.unit,
    costPrice: sanitized.costPrice,
    sellingPrice: sanitized.sellingPrice,
    lowStockThreshold: sanitized.lowStockThreshold,
    conversionSettings: sanitized.conversionSettings,
    createdAt: now,
    updatedAt: now,
  };

  const path = `users/${userId}/products/${newDocRef.id}`;
  try {
    await setDoc(newDocRef, sanitizeForFirestore(newProduct));

    // Also project to sanitized public catalog (zero costPrice)
    await syncPublicProductDoc(userId, newDocRef.id, newProduct);

    // If initial quantity > 0, log initial stock movement
    if (sanitized.quantity > 0) {
      const movementRef = doc(collection(db, 'users', userId, 'stock_movements'));
      const autoInvoice = `INV-${getNigerianTodayDate().replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`;
      const initialMovement: StockMovement = {
        id: movementRef.id,
        userId,
        productId: newDocRef.id,
        productName: sanitized.name,
        colour: sanitized.colour || '',
        sku: finalSku,
        imageUrl: sanitized.imageUrl || '',
        type: 'restock',
        quantityChanged: sanitized.quantity,
        quantityBefore: 0,
        quantityAfter: sanitized.quantity,
        unit: sanitized.unit,
        unitPrice: sanitized.costPrice,
        purchaseCost: sanitized.costPrice,
        totalAmount: sanitized.quantity * sanitized.costPrice,
        supplierName: 'Initial Procurement',
        invoiceNumber: autoInvoice,
        note: 'Initial inventory intake',
        createdAt: now,
      };
      await setDoc(movementRef, sanitizeForFirestore(initialMovement));
    }

    return newProduct;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateProductRecord(
  userId: string,
  productId: string,
  input: ProductInput
): Promise<void> {
  const sanitized = sanitizeProductInput(input);
  if (!sanitized.name) {
    throw new Error('Product Name is required.');
  }
  if (!sanitized.category) {
    throw new Error('Category is required.');
  }

  const path = `users/${userId}/products/${productId}`;
  const docRef = doc(db, 'users', userId, 'products', productId);

  const payload: Record<string, any> = {
    name: sanitized.name,
    category: sanitized.category,
    colour: sanitized.colour || '',
    sku: sanitized.sku || '',
    imageUrl: sanitized.imageUrl || '',
    quantity: sanitized.quantity,
    unit: sanitized.unit,
    costPrice: sanitized.costPrice,
    sellingPrice: sanitized.sellingPrice,
    lowStockThreshold: sanitized.lowStockThreshold,
    ...(sanitized.conversionSettings !== undefined ? { conversionSettings: sanitized.conversionSettings } : {}),
    updatedAt: new Date().toISOString(),
  };

  try {
    await updateDoc(docRef, sanitizeForFirestore(payload));
    // Synchronize to public catalog
    await syncPublicProductDoc(userId, productId, {
      name: sanitized.name,
      category: sanitized.category,
      colour: sanitized.colour,
      sku: sanitized.sku,
      imageUrl: sanitized.imageUrl,
      quantity: sanitized.quantity,
      unit: sanitized.unit,
      sellingPrice: sanitized.sellingPrice,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteProductRecord(userId: string, productId: string): Promise<void> {
  const path = `users/${userId}/products/${productId}`;
  const docRef = doc(db, 'users', userId, 'products', productId);
  const publicRef = doc(db, 'users', userId, 'public_products', productId);

  try {
    await deleteDoc(docRef);
    try {
      await deleteDoc(publicRef);
    } catch {
      // ignore public cleanup error if non-existent
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

/**
 * Safely updates ONLY the imageUrl field on a product that currently has a missing image.
 * Runs in a Firestore transaction to preserve all existing prices, stock, and fields,
 * and strictly refuses to overwrite any product that already has an image.
 */
export async function updateProductImageOnly(
  userId: string,
  productId: string,
  imageUrl: string
): Promise<void> {
  const cleanUrl = (imageUrl || '').trim().slice(0, 500000);
  if (!cleanUrl) {
    throw new Error('Image URL is empty.');
  }

  const path = `users/${userId}/products/${productId}`;
  const productRef = doc(db, 'users', userId, 'products', productId);
  const publicRef = doc(db, 'users', userId, 'public_products', productId);
  const now = new Date().toISOString();

  try {
    await runTransaction(db, async (transaction) => {
      const productSnap = await transaction.get(productRef);
      if (!productSnap.exists()) {
        throw new Error('Product record no longer exists.');
      }

      const data = productSnap.data();
      const existingImg = extractImageUrl(data);
      if (existingImg) {
        throw new Error(`"${data.name || 'Product'}" already has an image and cannot be overwritten.`);
      }

      const publicSnap = await transaction.get(publicRef);

      // Update strictly imageUrl (plus updatedAt) on internal product doc
      transaction.update(productRef, {
        imageUrl: cleanUrl,
        updatedAt: now,
      });

      // Keep public storefront catalog image in sync without touching prices/stock
      if (publicSnap.exists()) {
        transaction.update(publicRef, {
          imageUrl: cleanUrl,
          updatedAt: now,
        });
      } else {
        const publicPayload: PublicProduct = {
          id: productId,
          userId,
          name: data.name || 'Product',
          category: data.category || 'General',
          colour: data.colour || '',
          sku: data.sku || '',
          imageUrl: cleanUrl,
          quantity: typeof data.quantity === 'number' ? Math.max(0, data.quantity) : 0,
          unit: data.unit || 'pcs',
          sellingPrice: typeof data.sellingPrice === 'number' ? Math.max(0, data.sellingPrice) : 0,
          inStock: typeof data.quantity === 'number' ? data.quantity > 0 : false,
          updatedAt: now,
        };
        transaction.set(publicRef, sanitizeForFirestore(publicPayload));
      }
    });
  } catch (err: any) {
    if (err instanceof Error && err.message.includes('cannot be overwritten')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

/**
 * Execute Sale using safe Firestore Transaction
 */
export async function executeSaleTransaction(userId: string, sale: RecordSaleInput): Promise<ReceiptData> {
  const productRef = doc(db, 'users', userId, 'products', sale.productId);
  const movementRef = doc(collection(db, 'users', userId, 'stock_movements'));
  const customerRef = sale.customerId ? doc(db, 'users', userId, 'customers', sale.customerId) : null;
  const now = new Date().toISOString();
  const dateStr = extractDateString(now);
  const timeStr = formatNigerianTime(now);
  const invoiceId = `INV-MZ-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

  let generatedReceiptData: ReceiptData | null = null;

  try {
    await runTransaction(db, async (transaction) => {
      // 1. Read product
      const productSnap = await transaction.get(productRef);
      if (!productSnap.exists()) {
        throw new Error('Selected product does not exist in inventory.');
      }

      const productData = productSnap.data();
      const catalogUnit = productData.unit || 'pcs';
      const effectiveUnit = (sale.unit || '').trim() || catalogUnit;
      const currentQty = typeof productData.quantity === 'number' ? productData.quantity : 0;
      const baseQtyToDeduct = toBaseStockQuantity(
        sale.quantityToSell,
        effectiveUnit,
        catalogUnit,
        productData.conversionSettings
      );

      // 2. Validate sufficient stock
      if (currentQty < baseQtyToDeduct) {
        throw new Error(
          `Insufficient stock! Available stock is only ${currentQty} ${catalogUnit}, but selling ${sale.quantityToSell} ${effectiveUnit} requires ${baseQtyToDeduct} ${catalogUnit}.`
        );
      }

      // Read customer if present
      let customerSnap = null;
      if (customerRef) {
        customerSnap = await transaction.get(customerRef);
        if (!customerSnap.exists()) {
          throw new Error('Selected customer could not be found.');
        }
      }

      const newQty = Math.round((currentQty - baseQtyToDeduct) * 10000) / 10000;
      // Guarantee that the product's saved selling price (scaled for unit) is used if sale.unitPrice is not provided or <= 0
      const unitMultiplier = getUnitMultiplier(effectiveUnit, catalogUnit, productData.conversionSettings);
      const savedScaledPrice =
        typeof productData.sellingPrice === 'number' && productData.sellingPrice > 0
          ? roundMoney(productData.sellingPrice * unitMultiplier)
          : 0;
      const effectiveUnitPrice =
        typeof sale.unitPrice === 'number' && sale.unitPrice > 0
          ? roundMoney(sale.unitPrice)
          : savedScaledPrice;
      const totalSaleAmount = roundMoney(sale.quantityToSell * effectiveUnitPrice);

      // 3. Atomically update product quantity & keep public storefront catalog synchronized
      transaction.update(productRef, {
        quantity: newQty,
        updatedAt: now,
      });
      const publicRef = doc(db, 'users', userId, 'public_products', sale.productId);
      transaction.set(
        publicRef,
        buildPublicProductPayload(userId, sale.productId, productData, newQty, now)
      );

      // 4. Compute payment split accurately
      const status: 'Paid' | 'Part Payment' | 'Credit' =
        sale.paymentStatus ||
        (sale.isCreditSale
          ? Number(sale.creditDebtAmount || 0) < totalSaleAmount && Number(sale.creditDebtAmount || 0) > 0
            ? 'Part Payment'
            : 'Credit'
          : 'Paid');

      let creditDebt = 0;
      let paid = totalSaleAmount;

      if (status === 'Credit') {
        creditDebt = totalSaleAmount;
        paid = 0;
      } else if (status === 'Part Payment') {
        const rawInputPaid =
          typeof sale.paidAmount === 'number'
            ? sale.paidAmount
            : totalSaleAmount - (sale.creditDebtAmount || 0);
        paid = roundMoney(Math.min(totalSaleAmount, Math.max(0, rawInputPaid)));
        creditDebt = roundMoney(Math.max(0, totalSaleAmount - paid));
      } else {
        paid = totalSaleAmount;
        creditDebt = 0;
      }

      const isCredit = creditDebt > 0 || status === 'Credit' || status === 'Part Payment';
      const channel = status === 'Credit' ? 'Credit' : (sale.paymentMethod || 'Cash');

      // 5. Atomically create stock movement log
      const movementPayload: Record<string, any> = {
        id: movementRef.id,
        userId,
        productId: sale.productId,
        productName: productData.name,
        type: 'sale',
        quantityChanged: sale.quantityToSell,
        quantityBefore: currentQty,
        quantityAfter: newQty,
        unit: effectiveUnit,
        unitPrice: effectiveUnitPrice,
        purchaseCost: typeof productData.costPrice === 'number' ? productData.costPrice : 0,
        totalAmount: totalSaleAmount,
        invoiceNumber: invoiceId,
        paymentMethod: channel,
        paymentStatus: status,
        isCreditSale: isCredit,
        creditDebtAmount: creditDebt,
        paidAmount: paid,
        createdAt: now,
      };

      if (productData.colour) movementPayload.colour = productData.colour;
      if (productData.sku) movementPayload.sku = productData.sku;
      if (productData.imageUrl) movementPayload.imageUrl = productData.imageUrl;
      if (sale.customerId) movementPayload.customerId = sale.customerId;
      if (sale.customerName) movementPayload.customerName = sale.customerName;
      if (sale.note) movementPayload.note = sale.note;

      transaction.set(movementRef, sanitizeForFirestore(movementPayload));

      // 6. If customer exists, update customer purchase & debt records atomically
      let previousCustomerDebtBalance = 0;
      let updatedCustomerDebtBalance = 0;
      let resolvedCustomerName = sale.customerName || 'Walk-in Customer';
      let resolvedCustomerPhone: string | undefined;
      let resolvedCustomerAddress: string | undefined;

      if (customerRef && customerSnap) {
        const custData = customerSnap.data();
        const currentTotalPurchase = typeof custData.totalPurchase === 'number' ? custData.totalPurchase : 0;
        previousCustomerDebtBalance = typeof custData.outstandingDebt === 'number' ? roundMoney(custData.outstandingDebt) : 0;
        resolvedCustomerName = custData.customerName || resolvedCustomerName;
        resolvedCustomerPhone = normalizeCustomerPhone(custData.phoneNumber);
        resolvedCustomerAddress = custData.address || undefined;

        const newTotalPurchase = roundMoney(currentTotalPurchase + totalSaleAmount);
        updatedCustomerDebtBalance = roundMoney(previousCustomerDebtBalance + creditDebt);

        transaction.update(customerRef, {
          totalPurchase: newTotalPurchase,
          outstandingDebt: updatedCustomerDebtBalance,
          updatedAt: now,
        });
      }

      const displayName = productData.colour ? `${productData.name} (${productData.colour})` : productData.name;
      const lineItems: ReceiptLineItem[] = [
        {
          name: displayName,
          quantity: sale.quantityToSell,
          unit: effectiveUnit,
          unitPrice: effectiveUnitPrice,
          subtotal: totalSaleAmount,
        },
      ];

      const displayPaymentMethod =
        status === 'Credit'
          ? 'Credit (Unpaid)'
          : status === 'Part Payment'
          ? `${sale.paymentMethod || 'Cash'} (Part Payment)`
          : sale.paymentMethod || 'Cash';

      generatedReceiptData = {
        id: invoiceId,
        date: dateStr,
        time: timeStr,
        amount: paid,
        paymentMethod: displayPaymentMethod,
        description: `Sales Invoice #${invoiceId} (1 item) [${status}]`,
        source: 'POS Sales Counter',
        customerName: resolvedCustomerName,
        customerId: sale.customerId || 'walk-in',
        customerPhone: resolvedCustomerPhone,
        customerAddress: resolvedCustomerAddress,
        productDetails: `${sale.quantityToSell} ${effectiveUnit} - ${displayName} @ ₦${effectiveUnitPrice.toLocaleString()} = ₦${totalSaleAmount.toLocaleString()}`,
        items: lineItems,
        subtotalAmount: totalSaleAmount,
        discountAmount: 0,
        totalPurchaseAmount: totalSaleAmount,
        balanceDue: creditDebt,
        previousBalance: previousCustomerDebtBalance,
        remainingBalance: updatedCustomerDebtBalance,
        note: sale.note,
        receiptType: 'sale',
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${userId}/products/${sale.productId}`);
  }

  return generatedReceiptData!;
}

export interface SaleItemInput {
  productId?: string;
  productName?: string;
  unit?: string;
  colour?: string;
  quantityToSell: number;
  unitPrice?: number;
}

export interface RecordMultiItemSaleInput {
  items: SaleItemInput[];
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  customerAddress?: string;
  paymentMethod: 'Cash' | 'Transfer' | 'POS' | 'Credit';
  paymentStatus?: 'Paid' | 'Part Payment' | 'Credit';
  paidAmount?: number;
  isCreditSale?: boolean;
  creditDebtAmount?: number;
  discountAmount?: number;
  note?: string;
}

/**
 * Execute Multi-Item Sale Invoice using atomic Firestore Transaction
 */
export async function executeMultiItemSaleTransaction(
  userId: string,
  input: RecordMultiItemSaleInput
): Promise<ReceiptData> {
  if (!input.items || input.items.length === 0) {
    throw new Error('Please select at least one product for the sale invoice.');
  }

  const now = new Date().toISOString();
  const dateStr = extractDateString(now);
  const timeStr = formatNigerianTime(now);
  const invoiceId = `INV-MZ-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

  let generatedReceiptData: ReceiptData | null = null;

  try {
    await runTransaction(db, async (transaction) => {
      // 1. Separate catalog items from manual items and read unique catalog product documents
      const uniqueProductRefs = new Map<string, any>();
      const itemProductIds: (string | null)[] = [];

      for (let i = 0; i < input.items.length; i++) {
        const item = input.items[i];
        const cleanId = item.productId && item.productId !== 'manual' ? item.productId.trim() : '';
        if (cleanId) {
          itemProductIds.push(cleanId);
          if (!uniqueProductRefs.has(cleanId)) {
            uniqueProductRefs.set(cleanId, doc(db, 'users', userId, 'products', cleanId));
          }
        } else {
          itemProductIds.push(null);
        }
      }

      const catalogSnapMap = new Map<string, any>();
      if (uniqueProductRefs.size > 0) {
        const entries = Array.from(uniqueProductRefs.entries());
        const snaps = await Promise.all(entries.map(([, ref]) => transaction.get(ref)));
        for (let k = 0; k < entries.length; k++) {
          catalogSnapMap.set(entries[k][0], snaps[k]);
        }
      }

      const roundQty = (val: number) => Math.max(0, Math.round((val + Number.EPSILON) * 10000) / 10000);

      const productUpdatesMap = new Map<
        string,
        {
          ref: any;
          productId: string;
          rawData: Record<string, any>;
          newQty: number;
          name: string;
          unit: string;
          costPrice: number;
          sellingPrice: number;
        }
      >();
      const itemDetailsTextLines: string[] = [];
      const receiptLineItems: ReceiptLineItem[] = [];
      const itemMovementData: {
        productId: string;
        name: string;
        colour: string;
        sku: string;
        imageUrl: string;
        unit: string;
        quantity: number;
        unitPrice: number;
        costPrice: number;
        lineTotal: number;
        qtyBefore: number;
        qtyAfter: number;
      }[] = [];

      let grossSubtotal = 0;

      for (let i = 0; i < input.items.length; i++) {
        const item = input.items[i];
        if (!Number.isFinite(item.quantityToSell) || item.quantityToSell <= 0) {
          throw new Error('All line items must have a quantity greater than zero.');
        }

        const catalogId = itemProductIds[i];
        const isCatalog = catalogId !== null;
        let effectiveName = (item.productName || '').trim();
        let effectiveUnit = (item.unit || '').trim();
        let effectiveCostPrice = 0;
        let effectiveUnitPrice = typeof item.unitPrice === 'number' && Number.isFinite(item.unitPrice) && item.unitPrice >= 0 ? roundMoney(item.unitPrice) : 0;
        let currentQty = 0;
        let newQty = 0;
        let colour = (item.colour || '').trim();
        let sku = '';
        let imageUrl = '';

        if (isCatalog && catalogId) {
          const snap = catalogSnapMap.get(catalogId);
          if (!snap || !snap.exists()) {
            throw new Error(`Catalog product (ID: ${catalogId}) could not be found.`);
          }

          const pData = snap.data();
          const catalogUnit = pData.unit || 'Pcs';
          if (!effectiveUnit) {
            effectiveUnit = catalogUnit;
          }
          const existingUpdate = productUpdatesMap.get(catalogId);
          currentQty = existingUpdate
            ? existingUpdate.newQty
            : typeof pData.quantity === 'number'
            ? Math.max(0, pData.quantity)
            : 0;

          const baseQtyToDeduct = toBaseStockQuantity(
            item.quantityToSell,
            effectiveUnit,
            catalogUnit,
            pData.conversionSettings
          );

          if (baseQtyToDeduct > currentQty + 1e-6) {
            throw new Error(
              `Insufficient stock for "${pData.name}"! Available in inventory: ${currentQty} ${catalogUnit}, requested: ${item.quantityToSell} ${effectiveUnit} (${roundQty(baseQtyToDeduct)} ${catalogUnit}).`
            );
          }

          newQty = Math.max(0, roundQty(currentQty - baseQtyToDeduct));
          if (!effectiveName) {
            effectiveName = pData.name;
          }
          if (pData.colour && !colour) {
            colour = pData.colour;
          }
          sku = typeof pData.sku === 'string' ? pData.sku.slice(0, 80) : '';
          imageUrl = extractImageUrl(pData).slice(0, 500000);
          effectiveCostPrice = typeof pData.costPrice === 'number' ? pData.costPrice : 0;
          if (effectiveUnitPrice <= 0 && typeof pData.sellingPrice === 'number' && pData.sellingPrice > 0) {
            const mult = getUnitMultiplier(effectiveUnit, catalogUnit, pData.conversionSettings);
            effectiveUnitPrice = roundMoney(pData.sellingPrice * mult);
          }

          productUpdatesMap.set(catalogId, {
            ref: uniqueProductRefs.get(catalogId),
            productId: catalogId,
            rawData: pData,
            newQty,
            name: effectiveName.slice(0, 150),
            unit: catalogUnit,
            costPrice: effectiveCostPrice,
            sellingPrice: effectiveUnitPrice,
          });
        } else {
          // Manual / Custom Product Entry
          if (!effectiveUnit) {
            effectiveUnit = 'yards';
          }
          if (!effectiveName) {
            effectiveName = `Custom Fabric Item #${i + 1}`;
          }
        }

        const safeName = effectiveName.slice(0, 150);
        const safeColour = colour.slice(0, 50);
        const safeUnit = effectiveUnit.slice(0, 30);

        const lineTotal = roundMoney(item.quantityToSell * effectiveUnitPrice);
        grossSubtotal = roundMoney(grossSubtotal + lineTotal);

        const displayLineName =
          safeColour && !safeName.toLowerCase().includes(`(${safeColour.toLowerCase()})`)
            ? `${safeName} (${safeColour})`
            : safeName;

        itemDetailsTextLines.push(
          `${item.quantityToSell} ${safeUnit} - ${displayLineName} @ ₦${effectiveUnitPrice.toLocaleString()} = ₦${lineTotal.toLocaleString()}`
        );

        receiptLineItems.push({
          name: displayLineName,
          quantity: item.quantityToSell,
          unit: safeUnit,
          unitPrice: effectiveUnitPrice,
          subtotal: lineTotal,
        });

        itemMovementData.push({
          productId: isCatalog && catalogId ? catalogId : `manual-${Date.now().toString().slice(-6)}-${i + 1}`,
          name: safeName,
          colour: safeColour,
          sku,
          imageUrl,
          unit: safeUnit,
          quantity: item.quantityToSell,
          unitPrice: effectiveUnitPrice,
          costPrice: effectiveCostPrice,
          lineTotal,
          qtyBefore: isCatalog ? currentQty : 0,
          qtyAfter: isCatalog ? newQty : 0,
        });
      }

      // 2. Read customer document if provided
      let customerSnap = null;
      let customerRef = null;
      if (input.customerId) {
        customerRef = doc(db, 'users', userId, 'customers', input.customerId);
        customerSnap = await transaction.get(customerRef);
      }

      // 3. Calculate final amounts after discount & payment status calculations
      const discount = Math.min(grossSubtotal, Math.max(0, roundMoney(input.discountAmount || 0)));
      const netTotalAmount = Math.max(0, roundMoney(grossSubtotal - discount));

      const status: 'Paid' | 'Part Payment' | 'Credit' = input.paymentStatus || (input.isCreditSale ? 'Credit' : 'Paid');

      let creditDebt = 0;
      let paid = netTotalAmount;

      if (status === 'Credit') {
        creditDebt = netTotalAmount;
        paid = 0;
      } else if (status === 'Part Payment') {
        const inputPaid = typeof input.paidAmount === 'number' ? input.paidAmount : (netTotalAmount - (input.creditDebtAmount || 0));
        paid = roundMoney(Math.min(netTotalAmount, Math.max(0, inputPaid)));
        creditDebt = roundMoney(Math.max(0, netTotalAmount - paid));
      } else {
        // Paid
        paid = netTotalAmount;
        creditDebt = 0;
      }

      const isCredit = creditDebt > 0 || status === 'Credit' || status === 'Part Payment';

      // 4. Update product stock levels & sync public_products for catalog products
      for (const pUpd of productUpdatesMap.values()) {
        transaction.update(pUpd.ref, {
          quantity: pUpd.newQty,
          updatedAt: now,
        });
        const publicRef = doc(db, 'users', userId, 'public_products', pUpd.productId);
        transaction.set(
          publicRef,
          buildPublicProductPayload(userId, pUpd.productId, pUpd.rawData, pUpd.newQty, now)
        );
      }

      // 5. Create Stock Movement audit records with proportional netTotal, paidAmount & creditDebtAmount
      //    so summing movements across Invoice History, P&L, and Debt Metrics matches invoice totals cleanly.
      let allocatedTotalSum = 0;
      let allocatedPaidSum = 0;
      const itemCount = itemMovementData.length;

      for (let i = 0; i < itemCount; i++) {
        const itemLog = itemMovementData[i];
        const movementRef = doc(collection(db, 'users', userId, 'stock_movements'));
        const isLast = i === itemCount - 1;

        let itemNetTotal = 0;
        let itemPaid = 0;
        let itemDebt = 0;

        if (isLast) {
          itemNetTotal = Math.max(0, roundMoney(netTotalAmount - allocatedTotalSum));
          itemPaid = Math.min(itemNetTotal, Math.max(0, roundMoney(paid - allocatedPaidSum)));
          itemDebt = Math.max(0, roundMoney(itemNetTotal - itemPaid));
        } else {
          const share = grossSubtotal > 0 ? itemLog.lineTotal / grossSubtotal : 1 / itemCount;
          itemNetTotal = Math.min(
            Math.max(0, roundMoney(netTotalAmount - allocatedTotalSum)),
            Math.max(0, roundMoney(netTotalAmount * share))
          );
          itemPaid = Math.min(
            itemNetTotal,
            Math.min(
              Math.max(0, roundMoney(paid - allocatedPaidSum)),
              Math.max(0, roundMoney(paid * share))
            )
          );
          itemDebt = Math.max(0, roundMoney(itemNetTotal - itemPaid));
          allocatedTotalSum = roundMoney(allocatedTotalSum + itemNetTotal);
          allocatedPaidSum = roundMoney(allocatedPaidSum + itemPaid);
        }

        const movementPayload: Record<string, any> = {
          id: movementRef.id,
          userId,
          productId: itemLog.productId,
          productName: itemLog.name,
          type: 'sale',
          quantityChanged: itemLog.quantity,
          quantityBefore: itemLog.qtyBefore,
          quantityAfter: itemLog.qtyAfter,
          unit: itemLog.unit,
          unitPrice: itemLog.unitPrice,
          purchaseCost: itemLog.costPrice,
          totalAmount: itemNetTotal,
          invoiceNumber: invoiceId,
          paymentMethod: status === 'Credit' ? 'Credit' : input.paymentMethod,
          paymentStatus: status,
          isCreditSale: isCredit,
          creditDebtAmount: itemDebt,
          paidAmount: itemPaid,
          createdAt: now,
        };

        if (itemLog.colour) movementPayload.colour = itemLog.colour;
        if (itemLog.sku) movementPayload.sku = itemLog.sku;
        if (itemLog.imageUrl) movementPayload.imageUrl = itemLog.imageUrl;
        if (input.customerId) movementPayload.customerId = input.customerId.slice(0, 128);
        if (input.customerName) movementPayload.customerName = input.customerName.trim().slice(0, 120);
        if (input.note) movementPayload.note = input.note.trim().slice(0, 500);

        transaction.set(movementRef, sanitizeForFirestore(movementPayload));
      }

      // 6. Update Customer Purchases & Outstanding Debt if customer selected
      let previousCustomerDebtBalance = 0;
      let updatedCustomerDebtBalance = 0;
      let resolvedCustPhone = input.customerPhone;
      let resolvedCustAddress = input.customerAddress;
      if (customerRef && customerSnap && customerSnap.exists()) {
        const cData = customerSnap.data();
        const currentPurchases = typeof cData.totalPurchase === 'number' ? cData.totalPurchase : 0;
        previousCustomerDebtBalance = typeof cData.outstandingDebt === 'number' ? roundMoney(cData.outstandingDebt) : 0;
        if (!resolvedCustPhone && cData.phoneNumber) resolvedCustPhone = normalizeCustomerPhone(cData.phoneNumber);
        if (!resolvedCustAddress && cData.address) resolvedCustAddress = cData.address;

        const newTotalPurchases = roundMoney(currentPurchases + netTotalAmount);
        updatedCustomerDebtBalance = roundMoney(previousCustomerDebtBalance + (isCredit ? creditDebt : 0));

        transaction.update(customerRef, {
          totalPurchase: newTotalPurchases,
          outstandingDebt: updatedCustomerDebtBalance,
          updatedAt: now,
        });
      }

      // Construct receipt response with exact structured line items & totals
      const displayPaymentMethod = status === 'Credit'
        ? 'Credit (Unpaid)'
        : status === 'Part Payment'
        ? `${input.paymentMethod} (Part Payment)`
        : input.paymentMethod || 'Cash';

      generatedReceiptData = {
        id: invoiceId,
        date: dateStr,
        time: timeStr,
        amount: paid,
        paymentMethod: displayPaymentMethod,
        description: `Sales Invoice #${invoiceId} (${input.items.length} item${input.items.length > 1 ? 's' : ''}) [${status}]`,
        source: 'POS Sales Counter',
        customerName: input.customerName || 'Walk-in Customer',
        customerId: input.customerId || 'walk-in',
        customerPhone: resolvedCustPhone,
        customerAddress: resolvedCustAddress,
        productDetails: itemDetailsTextLines.join('\n'),
        items: receiptLineItems,
        subtotalAmount: grossSubtotal,
        totalPurchaseAmount: netTotalAmount,
        discountAmount: discount,
        balanceDue: creditDebt,
        previousBalance: previousCustomerDebtBalance,
        remainingBalance: updatedCustomerDebtBalance,
        note: input.note,
        receiptType: 'sale',
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${userId}/stock_movements`);
  }

  return generatedReceiptData!;
}

export interface OriginalSaleInvoiceRef {
  invoiceNumber: string;
  createdAt?: string;
  movements: StockMovement[];
}

/**
 * Atomically edit an existing Sale Invoice:
 * - Reads authoritative movement docs, catalog products, customers, and any init-pay-* records
 * - Reconciles catalog product inventory deltas (restores old quantities, deducts new quantities)
 * - Reconciles customer totalPurchase & outstandingDebt deltas (including customer changes)
 * - Deletes old movement rows (plus stale init-pay-* docs) and creates updated movement rows
 *   preserving the original invoiceNumber and createdAt timestamp
 */
export async function executeEditSaleInvoiceTransaction(
  userId: string,
  originalInvoice: OriginalSaleInvoiceRef,
  input: RecordMultiItemSaleInput
): Promise<ReceiptData> {
  if (!input.items || input.items.length === 0) {
    throw new Error('Please keep at least one product item on the invoice.');
  }
  if (!originalInvoice.movements || originalInvoice.movements.length === 0) {
    throw new Error('Original invoice movement records were not found.');
  }

  const now = new Date().toISOString();
  const invoiceId = originalInvoice.invoiceNumber;

  let updatedReceiptData: ReceiptData | null = null;

  try {
    await runTransaction(db, async (transaction) => {
      // 1. Read authoritative old movement documents & any associated init-pay-* docs
      const oldMovementRefs = originalInvoice.movements.map((m) =>
        doc(db, 'users', userId, 'stock_movements', m.id)
      );
      const oldInitPayRefs = originalInvoice.movements.map((m) =>
        doc(db, 'users', userId, 'debt_payments', `init-pay-${m.id}`)
      );

      const oldMovementSnaps = await Promise.all(oldMovementRefs.map((ref) => transaction.get(ref)));
      const oldInitPaySnaps = await Promise.all(oldInitPayRefs.map((ref) => transaction.get(ref)));

      const existingOldMovements: { ref: any; data: StockMovement }[] = [];
      for (let i = 0; i < oldMovementSnaps.length; i++) {
        const snap = oldMovementSnaps[i];
        if (snap.exists()) {
          const data = snap.data() as StockMovement;
          if (data.type !== 'sale') {
            throw new Error('Only customer sale invoices can be edited here.');
          }
          existingOldMovements.push({ ref: oldMovementRefs[i], data: { ...data, id: snap.id } });
        }
      }

      if (existingOldMovements.length === 0) {
        throw new Error('This invoice no longer exists in Firestore. Please refresh and try again.');
      }

      const preservedCreatedAt =
        existingOldMovements[0].data.createdAt || originalInvoice.createdAt || now;
      const dateStr = extractDateString(preservedCreatedAt);
      const timeStr = formatNigerianTime(preservedCreatedAt);

      // Compute old invoice financial totals accurately
      const oldMovs = existingOldMovements.map((entry) => entry.data);
      const oldMovementTotalSum = roundMoney(oldMovs.reduce((s, m) => s + (m.totalAmount || 0), 0));
      const oldRowPaid = oldMovs.map((m) =>
        m.paidAmount !== undefined ? roundMoney(m.paidAmount) : (m.isCreditSale ? 0 : roundMoney(m.totalAmount || 0))
      );
      const oldRowDebt = oldMovs.map((m) => roundMoney(m.creditDebtAmount || 0));
      const oldPaidRawSum = roundMoney(oldRowPaid.reduce((s, v) => s + v, 0));
      const oldDebtRawSum = roundMoney(oldRowDebt.reduce((s, v) => s + v, 0));

      let oldNetTotal = oldMovementTotalSum;
      let oldCreditDebt = 0;
      if (oldMovs.length > 1) {
        const allSamePaid = oldRowPaid.every((v) => Math.abs(v - oldRowPaid[0]) <= 0.01);
        const allSameDebt = oldRowDebt.every((v) => Math.abs(v - oldRowDebt[0]) <= 0.01);
        const isLegacyDup =
          oldPaidRawSum + oldDebtRawSum > oldMovementTotalSum + 0.05 && allSamePaid && allSameDebt;
        if (isLegacyDup) {
          const comb = roundMoney(oldRowPaid[0] + oldRowDebt[0]);
          oldNetTotal = comb > 0 && comb <= oldMovementTotalSum + 0.05 ? comb : oldMovementTotalSum;
          oldCreditDebt = Math.min(oldNetTotal, Math.max(0, oldRowDebt[0]));
        } else if (oldMovs.every((m) => m.paidAmount !== undefined)) {
          const oldPaid = Math.min(oldNetTotal, Math.max(0, oldPaidRawSum));
          oldCreditDebt = Math.max(0, roundMoney(oldNetTotal - oldPaid));
        } else {
          oldCreditDebt = Math.min(oldNetTotal, Math.max(0, oldDebtRawSum));
        }
      } else {
        const firstOld = oldMovs[0];
        if (firstOld.paidAmount !== undefined) {
          const oldPaid = Math.min(oldNetTotal, Math.max(0, roundMoney(firstOld.paidAmount)));
          oldCreditDebt = Math.max(0, roundMoney(oldNetTotal - oldPaid));
        } else if (firstOld.paymentStatus === 'Credit' || firstOld.isCreditSale) {
          oldCreditDebt = oldNetTotal;
        } else if (firstOld.creditDebtAmount !== undefined && firstOld.creditDebtAmount > 0) {
          oldCreditDebt = Math.min(oldNetTotal, roundMoney(firstOld.creditDebtAmount));
        }
      }

      const oldCustomerId = oldMovs.find((m) => m.customerId)?.customerId || '';
      const newCustomerId = (input.customerId || '').trim();

      // 2. Collect ALL unique catalog product IDs across old & new items
      const productIdSet = new Set<string>();
      for (const m of oldMovs) {
        if (m.productId && !m.productId.startsWith('manual-') && m.productId !== 'manual') {
          productIdSet.add(m.productId.trim());
        }
      }
      for (const item of input.items) {
        if (item.productId && item.productId !== 'manual' && item.productId.trim() !== '') {
          productIdSet.add(item.productId.trim());
        }
      }

      const uniqueProductIds = Array.from(productIdSet);
      const productRefs = uniqueProductIds.map((pid) => doc(db, 'users', userId, 'products', pid));
      const productSnaps = await Promise.all(productRefs.map((ref) => transaction.get(ref)));

      const productStateMap = new Map<
        string,
        {
          ref: any;
          exists: boolean;
          rawData: Record<string, any>;
          currentQty: number;
          restoredQty: number;
          runningQty: number;
          catalogUnit: string;
        }
      >();

      for (let idx = 0; idx < uniqueProductIds.length; idx++) {
        const pid = uniqueProductIds[idx];
        const snap = productSnaps[idx];
        if (snap.exists()) {
          const pData = snap.data();
          const currentQty = typeof pData.quantity === 'number' ? pData.quantity : 0;
          productStateMap.set(pid, {
            ref: productRefs[idx],
            exists: true,
            rawData: pData,
            currentQty,
            restoredQty: currentQty,
            runningQty: currentQty,
            catalogUnit: pData.unit || 'pcs',
          });
        } else {
          productStateMap.set(pid, {
            ref: productRefs[idx],
            exists: false,
            rawData: {},
            currentQty: 0,
            restoredQty: 0,
            runningQty: 0,
            catalogUnit: 'pcs',
          });
        }
      }

      // Restore old sold quantities onto existing catalog products
      for (const oldM of oldMovs) {
        if (!oldM.productId || oldM.productId.startsWith('manual-') || oldM.productId === 'manual') {
          continue;
        }
        const st = productStateMap.get(oldM.productId.trim());
        if (st && st.exists) {
          const baseRestored = toBaseStockQuantity(
            oldM.quantityChanged || 0,
            oldM.unit || st.catalogUnit,
            st.catalogUnit,
            st.rawData.conversionSettings
          );
          st.restoredQty = Math.round((st.restoredQty + baseRestored) * 10000) / 10000;
          st.runningQty = st.restoredQty;
        }
      }

      // 3. Read customer docs (old and/or new) before any writes
      const oldCustomerRef = oldCustomerId ? doc(db, 'users', userId, 'customers', oldCustomerId) : null;
      const newCustomerRef =
        newCustomerId && newCustomerId !== oldCustomerId
          ? doc(db, 'users', userId, 'customers', newCustomerId)
          : oldCustomerId && newCustomerId === oldCustomerId
          ? oldCustomerRef
          : null;

      const oldCustomerSnap = oldCustomerRef ? await transaction.get(oldCustomerRef) : null;
      const newCustomerSnap =
        newCustomerRef && newCustomerRef !== oldCustomerRef
          ? await transaction.get(newCustomerRef)
          : oldCustomerSnap;

      // 4. Validate and compute line items & running catalog stock deductions
      const itemDetailsTextLines: string[] = [];
      const receiptLineItems: ReceiptLineItem[] = [];
      const itemMovementData: {
        productId: string;
        name: string;
        colour: string;
        sku: string;
        imageUrl: string;
        unit: string;
        quantity: number;
        unitPrice: number;
        costPrice: number;
        lineTotal: number;
        qtyBefore: number;
        qtyAfter: number;
      }[] = [];

      let grossSubtotal = 0;

      for (let i = 0; i < input.items.length; i++) {
        const item = input.items[i];
        if (item.quantityToSell <= 0) {
          throw new Error('All line items must have a quantity greater than zero.');
        }

        const pid = item.productId && item.productId !== 'manual' ? item.productId.trim() : '';
        const isCatalog = Boolean(pid);
        let effectiveName = (item.productName || '').trim();
        let effectiveUnit = (item.unit || '').trim();
        let effectiveCostPrice = 0;
        let effectiveUnitPrice =
          typeof item.unitPrice === 'number' && item.unitPrice >= 0 ? roundMoney(item.unitPrice) : 0;
        let qtyBefore = 0;
        let qtyAfter = 0;
        let colour = (item.colour || '').trim();
        let sku = '';
        let imageUrl = '';

        if (isCatalog) {
          const st = productStateMap.get(pid);
          if (!st || !st.exists) {
            throw new Error(`Catalog product (ID: ${pid}) could not be found.`);
          }

          const pData = st.rawData;
          if (!effectiveUnit) effectiveUnit = st.catalogUnit;
          const baseDeduct = toBaseStockQuantity(
            item.quantityToSell,
            effectiveUnit,
            st.catalogUnit,
            pData.conversionSettings
          );

          if (st.runningQty + 0.0001 < baseDeduct) {
            throw new Error(
              `Insufficient stock for "${pData.name}"! Available after reversing original invoice: ${st.runningQty} ${st.catalogUnit}, requested: ${item.quantityToSell} ${effectiveUnit} (${baseDeduct} ${st.catalogUnit}).`
            );
          }

          qtyBefore = st.runningQty;
          qtyAfter = Math.max(0, Math.round((st.runningQty - baseDeduct) * 10000) / 10000);
          st.runningQty = qtyAfter;

          if (!effectiveName) effectiveName = pData.name;
          if (pData.colour && !colour) colour = pData.colour;
          if (pData.sku) sku = pData.sku;
          if (pData.imageUrl) imageUrl = pData.imageUrl;
          effectiveCostPrice = typeof pData.costPrice === 'number' ? pData.costPrice : 0;
          if (effectiveUnitPrice <= 0 && typeof pData.sellingPrice === 'number' && pData.sellingPrice > 0) {
            const mult = getUnitMultiplier(effectiveUnit, st.catalogUnit, pData.conversionSettings);
            effectiveUnitPrice = roundMoney(pData.sellingPrice * mult);
          }
        } else {
          if (!effectiveUnit) effectiveUnit = 'yards';
          if (!effectiveName) effectiveName = `Custom Fabric Item #${i + 1}`;
        }

        const lineTotal = roundMoney(item.quantityToSell * effectiveUnitPrice);
        grossSubtotal = roundMoney(grossSubtotal + lineTotal);

        const displayLineName =
          colour && !effectiveName.toLowerCase().includes(`(${colour.toLowerCase()})`)
            ? `${effectiveName} (${colour})`
            : effectiveName;

        itemDetailsTextLines.push(
          `${item.quantityToSell} ${effectiveUnit} - ${displayLineName} @ ₦${effectiveUnitPrice.toLocaleString()} = ₦${lineTotal.toLocaleString()}`
        );

        receiptLineItems.push({
          name: displayLineName,
          quantity: item.quantityToSell,
          unit: effectiveUnit,
          unitPrice: effectiveUnitPrice,
          subtotal: lineTotal,
        });

        itemMovementData.push({
          productId: isCatalog ? pid : `manual-${Date.now().toString().slice(-6)}-${i + 1}`,
          name: effectiveName,
          colour,
          sku,
          imageUrl,
          unit: effectiveUnit,
          quantity: item.quantityToSell,
          unitPrice: effectiveUnitPrice,
          costPrice: effectiveCostPrice,
          lineTotal,
          qtyBefore,
          qtyAfter,
        });
      }

      // 5. Compute new invoice financials
      const discount = Math.min(grossSubtotal, Math.max(0, roundMoney(input.discountAmount || 0)));
      const netTotalAmount = Math.max(0, roundMoney(grossSubtotal - discount));
      const status: 'Paid' | 'Part Payment' | 'Credit' =
        input.paymentStatus || (input.isCreditSale ? 'Credit' : 'Paid');

      let creditDebt = 0;
      let paid = netTotalAmount;
      if (status === 'Credit') {
        creditDebt = netTotalAmount;
        paid = 0;
      } else if (status === 'Part Payment') {
        const inputPaid =
          typeof input.paidAmount === 'number'
            ? input.paidAmount
            : netTotalAmount - (input.creditDebtAmount || 0);
        paid = roundMoney(Math.min(netTotalAmount, Math.max(0, inputPaid)));
        creditDebt = roundMoney(Math.max(0, netTotalAmount - paid));
      } else {
        paid = netTotalAmount;
        creditDebt = 0;
      }

      const isCredit = creditDebt > 0 || status === 'Credit' || status === 'Part Payment';

      // ================= ALL WRITES BEGIN HERE =================

      // A. Update modified catalog products & public_products
      for (const [pid, st] of productStateMap.entries()) {
        if (!st.exists) continue;
        if (Math.abs(st.runningQty - st.currentQty) > 0.0001) {
          transaction.update(st.ref, {
            quantity: st.runningQty,
            updatedAt: now,
          });
          const publicRef = doc(db, 'users', userId, 'public_products', pid);
          transaction.set(
            publicRef,
            buildPublicProductPayload(userId, pid, st.rawData, st.runningQty, now)
          );
        }
      }

      // B. Delete old movement rows & any stale init-pay-* docs
      for (const oldEntry of existingOldMovements) {
        transaction.delete(oldEntry.ref);
      }
      for (let i = 0; i < oldInitPaySnaps.length; i++) {
        if (oldInitPaySnaps[i].exists()) {
          transaction.delete(oldInitPayRefs[i]);
        }
      }

      // C. Write updated movement rows preserving invoiceNumber and createdAt
      let allocatedTotalSum = 0;
      let allocatedPaidSum = 0;
      const itemCount = itemMovementData.length;

      for (let i = 0; i < itemCount; i++) {
        const itemLog = itemMovementData[i];
        const movementRef = doc(collection(db, 'users', userId, 'stock_movements'));
        const isLast = i === itemCount - 1;

        let itemNetTotal = 0;
        let itemPaid = 0;
        let itemDebt = 0;

        if (isLast) {
          itemNetTotal = Math.max(0, roundMoney(netTotalAmount - allocatedTotalSum));
          itemPaid = Math.min(itemNetTotal, Math.max(0, roundMoney(paid - allocatedPaidSum)));
          itemDebt = Math.max(0, roundMoney(itemNetTotal - itemPaid));
        } else {
          const share = grossSubtotal > 0 ? itemLog.lineTotal / grossSubtotal : 1 / itemCount;
          itemNetTotal = Math.min(
            Math.max(0, roundMoney(netTotalAmount - allocatedTotalSum)),
            Math.max(0, roundMoney(netTotalAmount * share))
          );
          itemPaid = Math.min(
            itemNetTotal,
            Math.min(
              Math.max(0, roundMoney(paid - allocatedPaidSum)),
              Math.max(0, roundMoney(paid * share))
            )
          );
          itemDebt = Math.max(0, roundMoney(itemNetTotal - itemPaid));
          allocatedTotalSum = roundMoney(allocatedTotalSum + itemNetTotal);
          allocatedPaidSum = roundMoney(allocatedPaidSum + itemPaid);
        }

        const movementPayload: Record<string, any> = {
          id: movementRef.id,
          userId,
          productId: itemLog.productId,
          productName: itemLog.name,
          type: 'sale',
          quantityChanged: itemLog.quantity,
          quantityBefore: itemLog.qtyBefore,
          quantityAfter: itemLog.qtyAfter,
          unit: itemLog.unit,
          unitPrice: itemLog.unitPrice,
          purchaseCost: itemLog.costPrice,
          totalAmount: itemNetTotal,
          invoiceNumber: invoiceId,
          paymentMethod: status === 'Credit' ? 'Credit' : input.paymentMethod,
          paymentStatus: status,
          isCreditSale: isCredit,
          creditDebtAmount: itemDebt,
          paidAmount: itemPaid,
          createdAt: preservedCreatedAt,
        };

        if (itemLog.colour) movementPayload.colour = itemLog.colour;
        if (itemLog.sku) movementPayload.sku = itemLog.sku;
        if (itemLog.imageUrl) movementPayload.imageUrl = itemLog.imageUrl;
        if (newCustomerId) movementPayload.customerId = newCustomerId;
        if (input.customerName) movementPayload.customerName = input.customerName;
        if (input.note) movementPayload.note = input.note;

        transaction.set(movementRef, sanitizeForFirestore(movementPayload));
      }

      // D. Update Customer ledger balances atomically
      let previousCustomerDebtBalance = 0;
      let updatedCustomerDebtBalance = 0;
      let resolvedCustPhone = input.customerPhone;
      let resolvedCustAddress = input.customerAddress;

      if (oldCustomerRef && oldCustomerSnap && oldCustomerSnap.exists()) {
        const oldCData = oldCustomerSnap.data();
        const oldCustPurchases = typeof oldCData.totalPurchase === 'number' ? oldCData.totalPurchase : 0;
        const oldCustDebt = typeof oldCData.outstandingDebt === 'number' ? oldCData.outstandingDebt : 0;

        if (oldCustomerId === newCustomerId) {
          const newTotalPurchases = Math.max(
            0,
            roundMoney(oldCustPurchases - oldNetTotal + netTotalAmount)
          );
          const newOutstandingDebt = Math.max(
            0,
            roundMoney(oldCustDebt - oldCreditDebt + (isCredit ? creditDebt : 0))
          );
          previousCustomerDebtBalance = Math.max(0, roundMoney(oldCustDebt - oldCreditDebt));
          updatedCustomerDebtBalance = newOutstandingDebt;
          if (!resolvedCustPhone && oldCData.phoneNumber) {
            resolvedCustPhone = normalizeCustomerPhone(oldCData.phoneNumber);
          }
          if (!resolvedCustAddress && oldCData.address) {
            resolvedCustAddress = oldCData.address;
          }

          transaction.update(oldCustomerRef, {
            totalPurchase: newTotalPurchases,
            outstandingDebt: newOutstandingDebt,
            updatedAt: now,
          });
        } else {
          // Reverse from old customer
          transaction.update(oldCustomerRef, {
            totalPurchase: Math.max(0, roundMoney(oldCustPurchases - oldNetTotal)),
            outstandingDebt: Math.max(0, roundMoney(oldCustDebt - oldCreditDebt)),
            updatedAt: now,
          });
        }
      }

      if (
        newCustomerRef &&
        newCustomerId !== oldCustomerId &&
        newCustomerSnap &&
        newCustomerSnap.exists()
      ) {
        const newCData = newCustomerSnap.data();
        const currPurchases = typeof newCData.totalPurchase === 'number' ? newCData.totalPurchase : 0;
        previousCustomerDebtBalance =
          typeof newCData.outstandingDebt === 'number' ? roundMoney(newCData.outstandingDebt) : 0;
        if (!resolvedCustPhone && newCData.phoneNumber) {
          resolvedCustPhone = normalizeCustomerPhone(newCData.phoneNumber);
        }
        if (!resolvedCustAddress && newCData.address) {
          resolvedCustAddress = newCData.address;
        }
        updatedCustomerDebtBalance = roundMoney(
          previousCustomerDebtBalance + (isCredit ? creditDebt : 0)
        );

        transaction.update(newCustomerRef, {
          totalPurchase: roundMoney(currPurchases + netTotalAmount),
          outstandingDebt: updatedCustomerDebtBalance,
          updatedAt: now,
        });
      }

      const displayPaymentMethod =
        status === 'Credit'
          ? 'Credit (Unpaid)'
          : status === 'Part Payment'
          ? `${input.paymentMethod} (Part Payment)`
          : input.paymentMethod || 'Cash';

      updatedReceiptData = {
        id: invoiceId,
        date: dateStr,
        time: timeStr,
        amount: paid,
        paymentMethod: displayPaymentMethod,
        description: `Sales Invoice #${invoiceId} (${input.items.length} item${input.items.length > 1 ? 's' : ''}) [${status}]`,
        source: 'POS Sales Counter',
        customerName: input.customerName || 'Walk-in Customer',
        customerId: newCustomerId || 'walk-in',
        customerPhone: resolvedCustPhone,
        customerAddress: resolvedCustAddress,
        productDetails: itemDetailsTextLines.join('\n'),
        items: receiptLineItems,
        subtotalAmount: grossSubtotal,
        totalPurchaseAmount: netTotalAmount,
        discountAmount: discount,
        balanceDue: creditDebt,
        previousBalance: previousCustomerDebtBalance,
        remainingBalance: updatedCustomerDebtBalance,
        note: input.note,
        receiptType: 'sale',
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${userId}/stock_movements`);
  }

  return updatedReceiptData!;
}

/**
 * Execute Restock using safe Firestore Transaction
 */
export async function executeRestockTransaction(userId: string, restock: RecordRestockInput): Promise<void> {
  const productRef = doc(db, 'users', userId, 'products', restock.productId);
  const movementRef = doc(collection(db, 'users', userId, 'stock_movements'));
  const supplierRef = restock.supplierId ? doc(db, 'users', userId, 'suppliers', restock.supplierId) : null;
  const now = new Date().toISOString();

  try {
    await runTransaction(db, async (transaction) => {
      const productSnap = await transaction.get(productRef);
      if (!productSnap.exists()) {
        throw new Error('Product not found.');
      }

      let supplierSnap = null;
      if (supplierRef) {
        supplierSnap = await transaction.get(supplierRef);
      }

      const productData = productSnap.data();
      const catalogUnit = productData.unit || 'pcs';
      const currentQty = typeof productData.quantity === 'number' ? productData.quantity : 0;
      const effectiveRestockUnit = (restock.unit || '').trim() || catalogUnit;
      const baseQtyToAdd = toBaseStockQuantity(
        restock.quantityToAdd,
        effectiveRestockUnit,
        catalogUnit,
        productData.conversionSettings
      );
      const newQty = Math.round((currentQty + baseQtyToAdd) * 10000) / 10000;
      const totalCost = roundMoney(restock.quantityToAdd * restock.unitCostPrice);

      // Update product quantity and convert restock unitCostPrice back to catalog base unit costPrice
      const unitMultiplier = getUnitMultiplier(
        effectiveRestockUnit,
        catalogUnit,
        productData.conversionSettings
      );
      const baseUnitCostPrice =
        restock.unitCostPrice > 0
          ? roundMoney(unitMultiplier > 0 ? restock.unitCostPrice / unitMultiplier : restock.unitCostPrice)
          : 0;

      const updateData: Record<string, any> = {
        quantity: newQty,
        updatedAt: now,
      };
      if (baseUnitCostPrice > 0) {
        updateData.costPrice = baseUnitCostPrice;
      }

      transaction.update(productRef, updateData);
      const publicRef = doc(db, 'users', userId, 'public_products', restock.productId);
      transaction.set(
        publicRef,
        buildPublicProductPayload(userId, restock.productId, productData, newQty, now)
      );

      // Create stock movement record
      const movementPayload: Record<string, any> = {
        id: movementRef.id,
        userId,
        productId: restock.productId,
        productName: productData.name,
        type: 'restock',
        quantityChanged: restock.quantityToAdd,
        quantityBefore: currentQty,
        quantityAfter: newQty,
        unit: restock.unit || catalogUnit,
        unitPrice: restock.unitCostPrice,
        purchaseCost: restock.unitCostPrice,
        totalAmount: totalCost,
        createdAt: now,
      };

      if (productData.colour) movementPayload.colour = productData.colour;
      if (productData.sku) movementPayload.sku = productData.sku;
      if (productData.imageUrl) movementPayload.imageUrl = productData.imageUrl;
      if (restock.supplierId) movementPayload.supplierId = restock.supplierId;
      movementPayload.supplierName = restock.supplierName?.trim() || (supplierSnap?.exists() ? supplierSnap.data().supplierName : 'General Supplier');
      movementPayload.invoiceNumber = restock.invoiceNumber?.trim() || `INV-${getNigerianTodayDate().replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`;
      if (restock.note) movementPayload.note = restock.note;

      transaction.set(movementRef, movementPayload);

      // Update supplier purchase stats atomically
      if (supplierRef && supplierSnap && supplierSnap.exists()) {
        const supData = supplierSnap.data();
        const currentCount = typeof supData.totalPurchasesCount === 'number' ? supData.totalPurchasesCount : 0;
        const currentTotal = typeof supData.totalAmountPurchased === 'number' ? supData.totalAmountPurchased : 0;
        transaction.update(supplierRef, {
          totalPurchasesCount: currentCount + 1,
          totalAmountPurchased: roundMoney(currentTotal + totalCost),
          lastPurchaseDate: now,
          updatedAt: now,
        });
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${userId}/products/${restock.productId}`);
  }
}

/**
 * Execute Stock Adjustment (Audit / Correction)
 */
export async function executeAdjustmentTransaction(userId: string, adj: RecordAdjustmentInput): Promise<void> {
  if (!Number.isFinite(adj.newQuantity) || adj.newQuantity < 0) {
    throw new Error('Stock quantity cannot be negative.');
  }
  const productRef = doc(db, 'users', userId, 'products', adj.productId);
  const movementRef = doc(collection(db, 'users', userId, 'stock_movements'));
  const now = new Date().toISOString();

  try {
    await runTransaction(db, async (transaction) => {
      const productSnap = await transaction.get(productRef);
      if (!productSnap.exists()) {
        throw new Error('Product not found.');
      }

      const productData = productSnap.data();
      const currentQty = typeof productData.quantity === 'number' ? productData.quantity : 0;
      const diff = adj.newQuantity - currentQty;
      const quantityChanged = Math.abs(diff);

      if (quantityChanged === 0) {
        throw new Error('New quantity matches current stock. No adjustment needed.');
      }

      transaction.update(productRef, {
        quantity: adj.newQuantity,
        updatedAt: now,
      });
      const publicRef = doc(db, 'users', userId, 'public_products', adj.productId);
      transaction.set(
        publicRef,
        buildPublicProductPayload(userId, adj.productId, productData, adj.newQuantity, now)
      );

      const movementPayload: Record<string, any> = {
        id: movementRef.id,
        userId,
        productId: adj.productId,
        productName: productData.name,
        type: 'adjustment',
        quantityChanged: quantityChanged,
        quantityBefore: currentQty,
        quantityAfter: adj.newQuantity,
        unit: productData.unit || 'pcs',
        unitPrice: productData.sellingPrice || 0,
        purchaseCost: productData.costPrice || 0,
        totalAmount: quantityChanged * (productData.costPrice || 0),
        note: adj.reason || (diff > 0 ? `Physical inventory count increased by +${quantityChanged}` : `Physical inventory reduced by -${quantityChanged}`),
        createdAt: now,
      };

      if (productData.colour) movementPayload.colour = productData.colour;
      if (productData.sku) movementPayload.sku = productData.sku;
      if (productData.imageUrl) movementPayload.imageUrl = productData.imageUrl;

      transaction.set(movementRef, movementPayload);
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${userId}/products/${adj.productId}`);
  }
}

/**
 * Execute Stock Return (Customer return / restocking returned item)
 */
export async function executeReturnTransaction(userId: string, ret: RecordReturnInput): Promise<void> {
  const productRef = doc(db, 'users', userId, 'products', ret.productId);
  const movementRef = doc(collection(db, 'users', userId, 'stock_movements'));
  const customerRef = ret.customerId ? doc(db, 'users', userId, 'customers', ret.customerId) : null;
  const now = new Date().toISOString();

  try {
    await runTransaction(db, async (transaction) => {
      const productSnap = await transaction.get(productRef);
      if (!productSnap.exists()) {
        throw new Error('Product not found.');
      }

      const productData = productSnap.data();
      const catalogUnit = productData.unit || 'pcs';
      const currentQty = typeof productData.quantity === 'number' ? productData.quantity : 0;
      const baseQtyToAdd = toBaseStockQuantity(
        ret.quantityReturned,
        ret.unit,
        catalogUnit,
        productData.conversionSettings
      );
      const newQty = Math.round((currentQty + baseQtyToAdd) * 10000) / 10000;
      const effectiveReturnPrice = typeof ret.unitPrice === 'number' ? roundMoney(ret.unitPrice) : 0;
      const totalReturnAmount = roundMoney(ret.quantityReturned * effectiveReturnPrice);

      // Increase product stock back & sync public_products
      transaction.update(productRef, {
        quantity: newQty,
        updatedAt: now,
      });
      const publicRef = doc(db, 'users', userId, 'public_products', ret.productId);
      transaction.set(
        publicRef,
        buildPublicProductPayload(userId, ret.productId, productData, newQty, now)
      );

      // Read customer if specified
      let customerSnap = null;
      if (customerRef) {
        customerSnap = await transaction.get(customerRef);
      }

      const movementPayload: Record<string, any> = {
        id: movementRef.id,
        userId,
        productId: ret.productId,
        productName: productData.name,
        type: 'return',
        quantityChanged: ret.quantityReturned,
        quantityBefore: currentQty,
        quantityAfter: newQty,
        unit: ret.unit || catalogUnit,
        unitPrice: effectiveReturnPrice,
        purchaseCost: productData.costPrice || 0,
        totalAmount: totalReturnAmount,
        createdAt: now,
      };

      if (productData.colour) movementPayload.colour = productData.colour;
      if (productData.sku) movementPayload.sku = productData.sku;
      if (productData.imageUrl) movementPayload.imageUrl = productData.imageUrl;
      if (ret.customerId) movementPayload.customerId = ret.customerId;
      if (ret.customerName) movementPayload.customerName = ret.customerName;
      if (ret.note) movementPayload.note = ret.note;

      transaction.set(movementRef, movementPayload);

      // Adjust customer balance if requested
      if (customerRef && customerSnap && customerSnap.exists() && ret.reduceDebt && ret.debtRefundAmount) {
        const custData = customerSnap.data();
        const currentDebt = typeof custData.outstandingDebt === 'number' ? custData.outstandingDebt : 0;
        const newDebt = Math.max(0, roundMoney(currentDebt - ret.debtRefundAmount));

        transaction.update(customerRef, {
          outstandingDebt: newDebt,
          updatedAt: now,
        });
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${userId}/products/${ret.productId}`);
  }
}

/**
 * Subscribe to stock movement history logs permanently stored in Firestore
 */
export function subscribeToStockMovements(
  userId: string,
  onUpdate: (movements: StockMovement[]) => void,
  onError: (error: Error) => void,
  limitCount = 500
): Unsubscribe {
  const movementsPath = `users/${userId}/stock_movements`;
  const movementsCollection = collection(db, 'users', userId, 'stock_movements');
  const q =
    limitCount > 0
      ? query(movementsCollection, orderBy('createdAt', 'desc'), limit(limitCount))
      : query(movementsCollection, orderBy('createdAt', 'desc'));

  return onSnapshot(
    q,
    (snapshot) => {
      const movements: StockMovement[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        movements.push({
          id: docSnap.id,
          userId: data.userId || userId,
          productId: data.productId || '',
          productName: data.productName || 'Product',
          colour: data.colour || '',
          sku: data.sku || '',
          imageUrl: data.imageUrl || '',
          type: data.type || 'adjustment',
          quantityChanged: typeof data.quantityChanged === 'number' ? data.quantityChanged : 0,
          quantityBefore: typeof data.quantityBefore === 'number' ? data.quantityBefore : 0,
          quantityAfter: typeof data.quantityAfter === 'number' ? data.quantityAfter : 0,
          unit: data.unit || 'pcs',
          unitPrice: typeof data.unitPrice === 'number' ? data.unitPrice : 0,
          purchaseCost: typeof data.purchaseCost === 'number' ? data.purchaseCost : 0,
          totalAmount: typeof data.totalAmount === 'number' ? data.totalAmount : 0,
          customerId: data.customerId,
          customerName: data.customerName,
          supplierId: data.supplierId || undefined,
          supplierName: data.supplierName || data.supplier_name || data.supplier || (data.type === 'restock' ? 'General Supplier' : undefined),
          invoiceNumber: data.invoiceNumber || data.invoice_number || data.invoiceNo || data.referenceNumber || data.refNo || (data.type === 'restock' ? 'INV-GEN-LOG' : undefined),
          note: data.note,
          paymentMethod: data.paymentMethod,
          paymentStatus: data.paymentStatus,
          isCreditSale: typeof data.isCreditSale === 'boolean' ? data.isCreditSale : undefined,
          creditDebtAmount: typeof data.creditDebtAmount === 'number' ? data.creditDebtAmount : undefined,
          paidAmount: typeof data.paidAmount === 'number' ? data.paidAmount : undefined,
          createdAt: data.createdAt || new Date().toISOString(),
        });
      });
      onUpdate(movements);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, movementsPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

/**
/**
 * Synchronizes test product selling price in catalog to ₦1,500 while strictly keeping cost price at ₦100.
 * In accordance with Requirement 6 & 7, historical sales records are NOT mutated or deleted,
 * preserving audit integrity and preventing any accidental changes to past transactions.
 */
export async function correctTestProductAndSales(userId: string): Promise<{
  productUpdated: boolean;
  movementUpdated: boolean;
  message: string;
}> {
  let productUpdated = false;
  let updatedProductName = '';

  try {
    // 1. Scan user's products
    const productsCol = collection(db, 'users', userId, 'products');
    const prodsSnap = await getDocs(productsCol);

    for (const docSnap of prodsSnap.docs) {
      const data = docSnap.data();
      const cp = Number(data.costPrice);
      const sp = Number(data.sellingPrice);
      const name = String(data.name || '').toLowerCase();

      // Check for test product or any product with cost 100 and selling price 150
      const isMatch = (cp === 100 && sp === 150) || (cp === 100 && name.includes('test') && sp !== 1500);

      if (isMatch) {
        updatedProductName = data.name;
        // Update product selling price to 1,500 while strictly keeping cost price at 100
        await updateDoc(doc(db, 'users', userId, 'products', docSnap.id), {
          sellingPrice: 1500,
          costPrice: 100,
          updatedAt: new Date().toISOString(),
        });
        productUpdated = true;
        break;
      }
    }

    let message = '';
    if (productUpdated) {
      message = `Updated "${updatedProductName || 'Test Product'}" catalog selling price to ₦1,500 (cost kept at ₦100). All future sales will use ₦1,500. Historical sales records preserved.`;
    } else {
      message = 'Catalog selling price is already synchronized at ₦1,500 with cost price at ₦100.';
    }

    return { productUpdated, movementUpdated: false, message };
  } catch (err: any) {
    handleFirestoreError(err, OperationType.WRITE, `users/${userId}/products`);
    return { productUpdated: false, movementUpdated: false, message: 'Failed to update catalog.' };
  }
}

