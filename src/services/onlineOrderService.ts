import {
  collection,
  doc,
  setDoc,
  updateDoc,
  onSnapshot,
  getDocs,
  Unsubscribe,
  query,
  orderBy
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  OnlineOrder,
  CreateOnlineOrderInput,
  OnlineOrderStatus
} from '../types';
import { handleFirestoreError, OperationType } from '../firebaseErrors';
import { executeSaleTransaction, executeReturnTransaction } from './inventoryService';
import { executeSandboxSaleTransaction, executeSandboxReturnTransaction } from './sandboxService';

import { sanitizeForFirestore } from '../utils/firestoreSanitizer';

/**
 * Generates a human-friendly unique order tracking number (e.g., ORD-7392 or TEST-ORD-4821)
 */
export function generateOrderNumber(isTestMode = false): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return isTestMode ? `TEST-ORD-${num}` : `ORD-${num}`;
}

export async function createOnlineOrder(
  merchantId: string,
  input: CreateOnlineOrderInput,
  isTestMode = false
): Promise<OnlineOrder> {
  if (!merchantId || !merchantId.trim()) {
    throw new Error('Merchant account identifier missing.');
  }
  if (!input.customerName || !input.customerName.trim()) {
    throw new Error('Please enter your full name.');
  }
  if (!input.customerPhone || !input.customerPhone.trim()) {
    throw new Error('Please enter a valid contact phone number.');
  }
  if (input.fulfillmentType === 'delivery' && (!input.deliveryAddress || !input.deliveryAddress.trim())) {
    throw new Error('Please enter a delivery address for shop delivery.');
  }
  if (!input.items || input.items.length === 0) {
    throw new Error('Your cart is empty. Please add items before checking out.');
  }

  const isTest = Boolean(isTestMode || input.isTest);

  // 1. Route through trusted backend order validation gateway
  try {
    const res = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        merchantId,
        customerName: input.customerName,
        customerPhone: input.customerPhone,
        fulfillmentType: input.fulfillmentType,
        deliveryAddress: input.deliveryAddress,
        paymentPreference: input.paymentPreference,
        items: input.items,
        notes: input.notes,
        isTest,
        honeypot: (input as any).honeypot || '',
      }),
    });

    if (res.ok) {
      const data = await res.json();
      if (data.order) {
        return data.order as OnlineOrder;
      }
    } else if (res.status >= 400 && res.status < 500) {
      const errorJson = await res.json().catch(() => null);
      if (errorJson?.error) {
        throw new Error(errorJson.error);
      }
    }
  } catch (backendErr: any) {
    // Re-throw explicit validation errors from the backend; allow network/5xx errors to fall back cleanly to Firestore
    const msg = backendErr?.message || '';
    const isNetworkOrServer =
      !msg ||
      msg.includes('fetch') ||
      msg.includes('network') ||
      msg.includes('Failed to fetch') ||
      msg.includes('unexpected error');
    if (!isNetworkOrServer) {
      throw backendErr;
    }
  }

  const collectionName = isTest ? 'test_online_orders' : 'online_orders';
  const ordersCol = collection(db, 'users', merchantId, collectionName);
  const newDocRef = doc(ordersCol);
  const now = new Date().toISOString();
  const orderNumber = generateOrderNumber(isTest);

  const itemsCleaned = input.items.map((item) => {
    const qty = Math.max(1, Math.round(Number(item.quantity) || 1));
    const price = Math.max(0, Number(item.unitPrice) || 0);
    const lineItem: Record<string, any> = {
      productId: String(item.productId || '').trim(),
      productName: String(item.productName || 'Product').trim().slice(0, 150),
      quantity: qty,
      unit: String(item.unit || 'pcs').trim().slice(0, 30),
      unitPrice: price,
      totalPrice: Math.max(0, Number(item.totalPrice) || qty * price),
    };
    if (item.colour && String(item.colour).trim()) {
      lineItem.colour = String(item.colour).trim().slice(0, 50);
    }
    if (item.sku && String(item.sku).trim()) {
      lineItem.sku = String(item.sku).trim().slice(0, 80);
    }
    return lineItem;
  });

  const rawPayload: Record<string, any> = {
    id: newDocRef.id,
    userId: merchantId,
    orderNumber,
    customerName: input.customerName.trim().slice(0, 120),
    customerPhone: input.customerPhone.trim().slice(0, 30),
    fulfillmentType: input.fulfillmentType === 'delivery' ? 'delivery' : 'pickup',
    paymentPreference: input.paymentPreference || 'pay_on_delivery',
    items: itemsCleaned,
    totalAmount: Math.max(0, Number(input.totalAmount) || 0),
    status: 'Received',
    stockDeducted: false,
    isTest,
    createdAt: now,
    updatedAt: now,
  };

  if (input.fulfillmentType === 'delivery' && input.deliveryAddress && input.deliveryAddress.trim()) {
    rawPayload.deliveryAddress = input.deliveryAddress.trim().slice(0, 300);
  }
  if (input.notes && input.notes.trim()) {
    rawPayload.notes = input.notes.trim().slice(0, 500);
  }

  // Recursively sanitize all fields to guarantee zero `undefined` values exist
  const sanitizedPayload = sanitizeForFirestore(rawPayload);

  const path = `users/${merchantId}/${collectionName}/${newDocRef.id}`;
  try {
    await setDoc(newDocRef, sanitizedPayload);
    return sanitizedPayload as OnlineOrder;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
    throw err;
  }
}

/**
 * Subscribe to merchant online orders (live or test sandbox mode)
 */
export function subscribeToMerchantOnlineOrders(
  merchantId: string,
  onUpdate: (orders: OnlineOrder[]) => void,
  onError: (error: Error) => void,
  isTestMode = false
): Unsubscribe {
  const collectionName = isTestMode ? 'test_online_orders' : 'online_orders';
  const ordersPath = `users/${merchantId}/${collectionName}`;
  const ordersCol = collection(db, 'users', merchantId, collectionName);
  const q = query(ordersCol, orderBy('createdAt', 'desc'));

  return onSnapshot(
    q,
    (snapshot) => {
      const orders: OnlineOrder[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        orders.push({
          id: docSnap.id,
          userId: data.userId || merchantId,
          orderNumber: data.orderNumber || (isTestMode ? 'TEST-ORD-0000' : 'ORD-0000'),
          customerName: data.customerName || 'Customer',
          customerPhone: data.customerPhone || '',
          deliveryAddress: data.deliveryAddress,
          fulfillmentType: data.fulfillmentType || 'pickup',
          paymentPreference: data.paymentPreference || 'pay_on_delivery',
          items: Array.isArray(data.items) ? data.items : [],
          totalAmount: typeof data.totalAmount === 'number' ? data.totalAmount : 0,
          status: data.status || 'Received',
          notes: data.notes,
          stockDeducted: Boolean(data.stockDeducted),
          isTest: Boolean(data.isTest || isTestMode),
          createdAt: data.createdAt || new Date().toISOString(),
          updatedAt: data.updatedAt || new Date().toISOString(),
        });
      });
      onUpdate(orders);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, ordersPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

/**
 * Guest Order Tracking lookup by Order Number + Customer Phone
 * Checks both live orders and test sandbox collection so test orders can be tracked cleanly
 */
export async function trackOnlineOrder(
  merchantId: string,
  orderNumber: string,
  phone: string
): Promise<OnlineOrder | null> {
  const cleanOrderNum = orderNumber.trim().toUpperCase();
  const cleanPhone = phone.replace(/[^0-9]/g, '');

  if (!cleanOrderNum) {
    throw new Error('Please enter your Order Number (e.g., ORD-8842 or TEST-ORD-1234).');
  }
  if (!cleanPhone) {
    throw new Error('Please enter your phone number.');
  }

  const collectionsToSearch = cleanOrderNum.startsWith('TEST-')
    ? ['test_online_orders', 'online_orders']
    : ['online_orders', 'test_online_orders'];

  for (const collectionName of collectionsToSearch) {
    const ordersPath = `users/${merchantId}/${collectionName}`;
    try {
      const ordersCol = collection(db, 'users', merchantId, collectionName);
      const snapshot = await getDocs(ordersCol);

      let matchedOrder: OnlineOrder | null = null;
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        const num = (data.orderNumber || '').toString().trim().toUpperCase();
        const p = (data.customerPhone || '').toString().replace(/[^0-9]/g, '');
        const phoneMatch =
          p === cleanPhone ||
          (p.length >= 10 && cleanPhone.length >= 10 && p.slice(-10) === cleanPhone.slice(-10));

        if (num === cleanOrderNum && phoneMatch) {
          matchedOrder = {
            id: docSnap.id,
            userId: data.userId || merchantId,
            orderNumber: data.orderNumber || 'ORD-0000',
            customerName: data.customerName || 'Customer',
            customerPhone: data.customerPhone || '',
            deliveryAddress: data.deliveryAddress,
            fulfillmentType: data.fulfillmentType || 'pickup',
            paymentPreference: data.paymentPreference || 'pay_on_delivery',
            items: Array.isArray(data.items) ? data.items : [],
            totalAmount: typeof data.totalAmount === 'number' ? data.totalAmount : 0,
            status: data.status || 'Received',
            notes: data.notes,
            stockDeducted: Boolean(data.stockDeducted),
            isTest: Boolean(data.isTest || collectionName === 'test_online_orders'),
            createdAt: data.createdAt || new Date().toISOString(),
            updatedAt: data.updatedAt || new Date().toISOString(),
          };
        }
      });

      if (matchedOrder) {
        return matchedOrder;
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, ordersPath);
    }
  }

  return null;
}

/**
 * Fetch order history for registered or returning customers from existing online_orders collection.
 * Matches by customer phone number and/or customer name without altering existing collections.
 */
export async function getCustomerOrderHistory(
  merchantId: string,
  criteria: { phone?: string; name?: string; includeAllIfEmpty?: boolean }
): Promise<OnlineOrder[]> {
  const ordersPath = `users/${merchantId}/online_orders`;
  try {
    const ordersCol = collection(db, 'users', merchantId, 'online_orders');
    const q = query(ordersCol, orderBy('createdAt', 'desc'));
    const snapshot = await getDocs(q);

    const cleanPhone = (criteria.phone || '').replace(/[^0-9]/g, '');
    const cleanName = (criteria.name || '').trim().toLowerCase();

    const matched: OnlineOrder[] = [];
    snapshot.forEach((docSnap) => {
      const data = docSnap.data();
      const docPhone = (data.customerPhone || '').toString().replace(/[^0-9]/g, '');
      const docName = (data.customerName || '').toString().trim().toLowerCase();

      const phoneMatches = cleanPhone.length >= 5 && (docPhone === cleanPhone || docPhone.endsWith(cleanPhone.slice(-8)));
      const nameMatches = cleanName.length >= 2 && docName.includes(cleanName);

      if (criteria.includeAllIfEmpty || phoneMatches || nameMatches) {
        matched.push({
          id: docSnap.id,
          userId: data.userId || merchantId,
          orderNumber: data.orderNumber || 'ORD-0000',
          customerName: data.customerName || 'Customer',
          customerPhone: data.customerPhone || '',
          deliveryAddress: data.deliveryAddress,
          fulfillmentType: data.fulfillmentType || 'pickup',
          paymentPreference: data.paymentPreference || 'pay_on_delivery',
          items: Array.isArray(data.items) ? data.items : [],
          totalAmount: typeof data.totalAmount === 'number' ? data.totalAmount : 0,
          status: data.status || 'Received',
          notes: data.notes,
          stockDeducted: Boolean(data.stockDeducted),
          isTest: Boolean(data.isTest),
          createdAt: data.createdAt || new Date().toISOString(),
          updatedAt: data.updatedAt || new Date().toISOString(),
        });
      }
    });

    return matched;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, ordersPath);
    return [];
  }
}

/**
 * Merchant status update for online orders.
 * - For real orders: executes real inventory deductions on Completed, and returns on Cancelled.
 * - For test orders: executes SIMULATED deductions on Completed, and simulated reversals on Cancelled.
 * - Idempotency guaranteed via persistent stockDeducted boolean.
 */
export async function updateOnlineOrderStatus(
  merchantId: string,
  order: OnlineOrder,
  newStatus: OnlineOrderStatus,
  adminNotes?: string
): Promise<void> {
  const isTest = Boolean(order.isTest || (order.orderNumber && order.orderNumber.startsWith('TEST-')));
  const collectionName = isTest ? 'test_online_orders' : 'online_orders';
  const orderRef = doc(db, 'users', merchantId, collectionName, order.id);
  const now = new Date().toISOString();
  const path = `users/${merchantId}/${collectionName}/${order.id}`;

  const payload: Record<string, any> = {
    status: newStatus,
    updatedAt: now,
  };
  if (adminNotes !== undefined) {
    payload.notes = adminNotes.trim().slice(0, 500);
  }

  try {
    // 1. COMPLETION HANDLING (Deduction)
    if (newStatus === 'Completed' && !order.stockDeducted) {
      if (isTest) {
        // Execute simulated sandbox sale transactions
        for (const item of order.items) {
          await executeSandboxSaleTransaction(merchantId, {
            productId: item.productId,
            quantityToSell: item.quantity,
            unitPrice: item.unitPrice,
            customerName: order.customerName,
            paymentMethod: order.paymentPreference === 'cash_on_pickup' ? 'Cash' : 'Transfer',
            note: `Sandbox Order #${order.orderNumber} fulfilled (${order.customerName})`,
          });
        }
      } else {
        // Execute real live store sale transactions
        for (const item of order.items) {
          await executeSaleTransaction(merchantId, {
            productId: item.productId,
            quantityToSell: item.quantity,
            unit: item.unit,
            unitPrice: item.unitPrice,
            customerName: order.customerName,
            paymentMethod: order.paymentPreference === 'cash_on_pickup' ? 'Cash' : 'Transfer',
            note: `Online Order #${order.orderNumber} fulfilled (${order.customerName})`,
          });
        }
      }
      payload.stockDeducted = true;
    }

    // 2. CANCELLATION HANDLING (Restoration / Reversal)
    else if (newStatus === 'Cancelled' && order.stockDeducted === true) {
      if (isTest) {
        // Restore sandbox simulated stock and log return movement
        for (const item of order.items) {
          await executeSandboxReturnTransaction(merchantId, {
            productId: item.productId,
            quantityReturned: item.quantity,
            unit: item.unit,
            unitPrice: item.unitPrice,
            customerName: order.customerName,
            note: `Sandbox Order #${order.orderNumber} cancelled - stock reversed`,
          });
        }
      } else {
        // Restore real live store stock and log return movement
        for (const item of order.items) {
          await executeReturnTransaction(merchantId, {
            productId: item.productId,
            quantityReturned: item.quantity,
            unit: item.unit,
            unitPrice: item.unitPrice,
            customerName: order.customerName,
            note: `Online Order #${order.orderNumber} cancelled - stock reversed`,
          });
        }
      }
      payload.stockDeducted = false;
    }

    // Apply sanitized payload update to order
    await updateDoc(orderRef, sanitizeForFirestore(payload));
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
    throw err;
  }
}
