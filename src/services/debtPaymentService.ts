import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  runTransaction,
  Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase';
import { DebtPayment, DebtPaymentInput, DebtAdjustment, DebtAdjustmentInput, PaymentMethod, StockMovement, Customer } from '../types';
import { handleFirestoreError, OperationType } from '../firebaseErrors';
import { extractDateString, getNigerianTodayDate } from '../utils/profitLossCalculator';
import { roundCurrency } from '../utils/debtReceiptSync';

/**
 * Firestore path structure:
 * - users/{userId}/debt_payments/{paymentId}
 * - users/{userId}/debt_adjustments/{adjustmentId}
 * - users/{userId}/customers/{customerId}
 */

// In-memory idempotency guard to prevent accidental duplicate debt submissions within a short window
const activeDebtAdditionRequests = new Map<string, Promise<DebtAdjustment>>();
const recentDebtAdditionKeys = new Map<string, { timestamp: number; result: DebtAdjustment }>();
const activeDebtPaymentRequests = new Map<string, Promise<DebtPayment>>();
const recentDebtPaymentKeys = new Map<string, { timestamp: number; result: DebtPayment }>();
const DUPLICATE_DEBT_WINDOW_MS = 4000;

function getRecordTimestampMs(createdAt?: string, date?: string): number {
  const createdTime = createdAt ? new Date(createdAt).getTime() : NaN;
  if (Number.isFinite(createdTime)) return createdTime;
  const dateTime = date ? new Date(date).getTime() : NaN;
  if (Number.isFinite(dateTime)) return dateTime;
  return 0;
}

export function sanitizeDebtPaymentInput(input: DebtPaymentInput): DebtPaymentInput {
  const cleanAmount = Number.isFinite(input.amount) && input.amount > 0 ? roundCurrency(input.amount) : 0;
  return {
    customerId: input.customerId.trim().slice(0, 128),
    customerName: input.customerName.trim().slice(0, 120),
    amount: cleanAmount,
    paymentMethod: input.paymentMethod || 'Cash',
    date: (input.date || getNigerianTodayDate()).trim().slice(0, 40),
    note: (input.note || '').trim().slice(0, 500),
  };
}

export function sanitizeDebtAdjustmentInput(input: DebtAdjustmentInput): DebtAdjustmentInput {
  const localToday = getNigerianTodayDate();
  const cleanAmount = Number.isFinite(input.amount) && input.amount > 0 ? roundCurrency(input.amount) : 0;
  return {
    customerId: input.customerId.trim().slice(0, 128),
    customerName: input.customerName.trim().slice(0, 120),
    amount: cleanAmount,
    reason: input.reason.trim().slice(0, 500),
    date: (input.date || localToday).trim().slice(0, 40),
  };
}

/**
 * Subscribe to debt payments collected from customers
 */
export function subscribeToUserDebtPayments(
  userId: string,
  onUpdate: (payments: DebtPayment[]) => void,
  onError: (error: Error) => void,
  limitCount = 500
): Unsubscribe {
  const paymentsPath = `users/${userId}/debt_payments`;
  const paymentsCollection = collection(db, 'users', userId, 'debt_payments');

  return onSnapshot(
    paymentsCollection,
    (snapshot) => {
      const payments: DebtPayment[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        const extractedSaleId =
          data.saleId ||
          data.sale_id ||
          data.saleID ||
          undefined;

        payments.push({
          ...data,
          id: docSnap.id,
          userId: data.userId || userId,
          customerId: data.customerId || '',
          customerName: data.customerName || '',
          amount: typeof data.amount === 'number' ? data.amount : Number(data.amount) || 0,
          paymentMethod: (data.paymentMethod as PaymentMethod) || 'Cash',
          date:
            data.date ||
            (typeof data.createdAt === 'string' && data.createdAt
              ? extractDateString(data.createdAt) || getNigerianTodayDate()
              : getNigerianTodayDate()),
          note: data.note || '',
          createdAt: data.createdAt || (data.date ? `${data.date}T00:00:00.000Z` : new Date().toISOString()),
          saleId: extractedSaleId,
          isInitialSalePayment: data.isInitialSalePayment || data.is_initial_sale_payment || (docSnap.id.startsWith('init-pay-') ? true : undefined),
        });
      });

      payments.sort(
        (a, b) => getRecordTimestampMs(b.createdAt, b.date) - getRecordTimestampMs(a.createdAt, a.date)
      );
      onUpdate(limitCount > 0 ? payments.slice(0, limitCount) : payments);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, paymentsPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

/**
 * Subscribe to debt adjustments (permanent audit log of added debt)
 */
export function subscribeToUserDebtAdjustments(
  userId: string,
  onUpdate: (adjustments: DebtAdjustment[]) => void,
  onError: (error: Error) => void,
  limitCount = 500
): Unsubscribe {
  const adjustmentsPath = `users/${userId}/debt_adjustments`;
  const adjustmentsCollection = collection(db, 'users', userId, 'debt_adjustments');

  return onSnapshot(
    adjustmentsCollection,
    (snapshot) => {
      const adjustments: DebtAdjustment[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        const fallbackDate = typeof data.date === 'string' && data.date
          ? data.date
          : typeof data.createdAt === 'string' && data.createdAt
          ? extractDateString(data.createdAt) || getNigerianTodayDate()
          : getNigerianTodayDate();

        adjustments.push({
          id: docSnap.id,
          userId: data.userId || userId,
          customerId: data.customerId || '',
          customerName: data.customerName || '',
          amount: typeof data.amount === 'number' ? data.amount : Number(data.amount) || 0,
          date: fallbackDate,
          reason: data.reason || '',
          createdAt: data.createdAt || `${fallbackDate}T00:00:00.000Z`,
        });
      });

      adjustments.sort(
        (a, b) => getRecordTimestampMs(b.createdAt, b.date) - getRecordTimestampMs(a.createdAt, a.date)
      );
      onUpdate(limitCount > 0 ? adjustments.slice(0, limitCount) : adjustments);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, adjustmentsPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

/**
 * Record a customer debt payment with safe atomic transaction:
 * - OVERPAYMENT PROTECTION: Rejects payment if amount > current customer outstanding debt
 * - Decreases customer outstanding debt balance
 * - Creates an immutable debt settlement receipt
 * - Note: This is Cash Inflow / Debt Recovery, NOT counted as new sales revenue.
 */
export async function recordCustomerDebtPayment(
  userId: string,
  input: DebtPaymentInput
): Promise<DebtPayment> {
  const sanitized = sanitizeDebtPaymentInput(input);
  if (!sanitized.customerId) {
    throw new Error('Customer ID is required.');
  }
  if (sanitized.amount <= 0) {
    throw new Error('Payment amount must be greater than zero.');
  }

  const dedupKey = `${userId}:${sanitized.customerId}:${sanitized.amount}:${sanitized.paymentMethod}:${sanitized.date}:${(sanitized.note || '').toLowerCase()}`;
  const existingInFlight = activeDebtPaymentRequests.get(dedupKey);
  if (existingInFlight) {
    return existingInFlight;
  }

  const recent = recentDebtPaymentKeys.get(dedupKey);
  if (recent && Date.now() - recent.timestamp < DUPLICATE_DEBT_WINDOW_MS) {
    return recent.result;
  }

  const customerRef = doc(db, 'users', userId, 'customers', sanitized.customerId);
  const paymentRef = doc(collection(db, 'users', userId, 'debt_payments'));
  const now = new Date().toISOString();

  const newPayment: DebtPayment = {
    id: paymentRef.id,
    userId,
    customerId: sanitized.customerId,
    customerName: sanitized.customerName,
    amount: sanitized.amount,
    paymentMethod: sanitized.paymentMethod,
    date: sanitized.date,
    note: sanitized.note || undefined,
    createdAt: now,
  };

  const executionPromise = (async () => {
    try {
      await runTransaction(db, async (transaction) => {
        const customerSnap = await transaction.get(customerRef);
        if (!customerSnap.exists()) {
          throw new Error('Customer does not exist.');
        }

        const custData = customerSnap.data();
        const currentDebt = roundCurrency(
          typeof custData.outstandingDebt === 'number' ? custData.outstandingDebt : 0
        );

        // Overpayment protection: Reject payments exceeding outstanding debt
        if (roundCurrency(sanitized.amount) > currentDebt) {
          throw new Error(
            `Payment amount (₦${sanitized.amount.toLocaleString()}) cannot exceed the customer's current outstanding debt of ₦${currentDebt.toLocaleString()}. Overpayments are not permitted.`
          );
        }

        const newDebt = Math.max(0, roundCurrency(currentDebt - sanitized.amount));

        // 1. Update customer debt
        transaction.update(customerRef, {
          outstandingDebt: newDebt,
          updatedAt: now,
        });

        // 2. Create debt payment record
        const payload: Record<string, any> = {
          id: newPayment.id,
          userId: newPayment.userId,
          customerId: newPayment.customerId,
          customerName: newPayment.customerName,
          amount: newPayment.amount,
          paymentMethod: newPayment.paymentMethod,
          date: newPayment.date,
          createdAt: newPayment.createdAt,
        };
        if (newPayment.note) payload.note = newPayment.note;

        transaction.set(paymentRef, payload);
      });

      recentDebtPaymentKeys.set(dedupKey, {
        timestamp: Date.now(),
        result: newPayment,
      });

      return newPayment;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${userId}/debt_payments/${paymentRef.id}`);
    } finally {
      activeDebtPaymentRequests.delete(dedupKey);
    }
  })();

  activeDebtPaymentRequests.set(dedupKey, executionPromise);
  return executionPromise;
}

/**
 * Record a customer debt addition with atomic transaction and permanent audit record:
 * - Atomically increments customer outstandingDebt and totalPurchase
 * - Creates an immutable audit record in debt_adjustments collection
 * - Deduplicates accidental double-clicks within a short window
 */
export async function recordCustomerDebtAddition(
  userId: string,
  input: DebtAdjustmentInput
): Promise<DebtAdjustment> {
  const sanitized = sanitizeDebtAdjustmentInput(input);
  if (!sanitized.customerId) {
    throw new Error('Customer ID is required.');
  }
  if (sanitized.amount <= 0) {
    throw new Error('Debt amount must be greater than zero.');
  }
  if (!sanitized.reason) {
    throw new Error('A reason or justification is required for adding customer debt.');
  }

  const dedupKey = `${userId}:${sanitized.customerId}:${sanitized.amount}:${sanitized.date}:${sanitized.reason.toLowerCase()}`;

  const existingInFlight = activeDebtAdditionRequests.get(dedupKey);
  if (existingInFlight) {
    return existingInFlight;
  }

  const recent = recentDebtAdditionKeys.get(dedupKey);
  if (recent && Date.now() - recent.timestamp < DUPLICATE_DEBT_WINDOW_MS) {
    return recent.result;
  }

  const customerRef = doc(db, 'users', userId, 'customers', sanitized.customerId);
  const adjustmentRef = doc(collection(db, 'users', userId, 'debt_adjustments'));
  const now = new Date().toISOString();

  const newAdjustment: DebtAdjustment = {
    id: adjustmentRef.id,
    userId,
    customerId: sanitized.customerId,
    customerName: sanitized.customerName,
    amount: sanitized.amount,
    date: sanitized.date || extractDateString(now),
    reason: sanitized.reason,
    createdAt: now,
  };

  const executionPromise = (async () => {
    try {
      await runTransaction(db, async (transaction) => {
        const customerSnap = await transaction.get(customerRef);
        if (!customerSnap.exists()) {
          throw new Error('Customer does not exist.');
        }

        const custData = customerSnap.data();
        const authoritativeCustomerName =
          (typeof custData.customerName === 'string' && custData.customerName.trim()) ||
          sanitized.customerName;
        const currentDebt = roundCurrency(
          typeof custData.outstandingDebt === 'number' ? custData.outstandingDebt : 0
        );
        const currentPurchase = roundCurrency(
          typeof custData.totalPurchase === 'number' ? custData.totalPurchase : 0
        );

        const newDebt = roundCurrency(currentDebt + sanitized.amount);
        const newPurchase = roundCurrency(currentPurchase + sanitized.amount);

        newAdjustment.customerName = authoritativeCustomerName;

        // 1. Atomically update customer balances
        transaction.update(customerRef, {
          outstandingDebt: newDebt,
          totalPurchase: newPurchase,
          updatedAt: now,
        });

        // 2. Write permanent audit log
        const payload: Record<string, any> = {
          id: newAdjustment.id,
          userId: newAdjustment.userId,
          customerId: newAdjustment.customerId,
          customerName: authoritativeCustomerName,
          amount: newAdjustment.amount,
          date: newAdjustment.date,
          reason: newAdjustment.reason,
          createdAt: newAdjustment.createdAt,
        };

        transaction.set(adjustmentRef, payload);
      });

      recentDebtAdditionKeys.set(dedupKey, {
        timestamp: Date.now(),
        result: newAdjustment,
      });

      return newAdjustment;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${userId}/debt_adjustments/${adjustmentRef.id}`);
    } finally {
      activeDebtAdditionRequests.delete(dedupKey);
    }
  })();

  activeDebtAdditionRequests.set(dedupKey, executionPromise);
  return executionPromise;
}

/**
 * Safely synchronizes and creates initial payment records for customers who made upfront payments during original sales,
 * ensuring they appear in Payment History without duplicating or altering outstanding debt balances.
 */
export async function syncCustomerInitialSalePayments(
  userId: string,
  customers: Customer[],
  stockMovements: StockMovement[],
  existingPayments: DebtPayment[]
): Promise<void> {
  try {
    for (const cust of customers) {
      try {
        const totalPurchase = cust.totalPurchase || 0;
        const outstandingDebt = cust.outstandingDebt || 0;
        const netPaid = Math.max(0, totalPurchase - outstandingDebt);

        if (netPaid <= 0) continue;

        // Find all itemized sales for this customer
        const customerSales = stockMovements.filter(
          (m) => (m.customerId === cust.id || (m.customerName && cust.customerName && m.customerName.trim().toLowerCase() === cust.customerName.trim().toLowerCase())) && m.type === 'sale'
        );

        let accountedPaid = 0;

        for (const sale of customerSales) {
          const saleTotal = sale.totalAmount || (sale.quantityChanged * (sale.unitPrice || 0));
          const saleDebt = sale.creditDebtAmount ?? (sale.isCreditSale ? saleTotal : 0);
          const salePaid = roundCurrency(Math.max(0, saleTotal - saleDebt));

          if (salePaid <= 0) continue;
          accountedPaid = roundCurrency(accountedPaid + salePaid);

          const paymentId = `init-pay-${sale.id}`;
          const existing = existingPayments.find((p) => p.id === paymentId);
          if (existing && roundCurrency(existing.amount) === salePaid && existing.customerId === cust.id) {
            // Payment record already exists and is up to date — skip write to avoid snapshot loops
            continue;
          }

          const paymentRef = doc(db, 'users', userId, 'debt_payments', paymentId);
          const saleDate = sale.createdAt || cust.createdAt || new Date().toISOString();
          const paymentMethod = sale.paymentMethod || 'Cash';

          const payload = {
            id: paymentId,
            userId,
            customerId: cust.id,
            customerName: cust.customerName,
            amount: salePaid,
            paymentMethod: paymentMethod === 'Credit' ? 'Cash' : paymentMethod,
            date: extractDateString(saleDate) || getNigerianTodayDate(),
            note: `Initial upfront payment for sale of ${sale.productName} (${sale.quantityChanged} ${sale.unit})`,
            createdAt: saleDate,
            isInitialSalePayment: true,
            saleId: sale.id,
          };

          // firestore.rules enforces `allow update: if false;` on debt_payments;
          // delete stale record first before creating so setDoc executes as a rule-compliant create.
          if (existing) {
            await deleteDoc(paymentRef).catch(() => {});
          }
          await setDoc(paymentRef, payload);
        }

        // Subtract genuine non-initial debt recovery payments already recorded in debt_payments
        // so repaying an itemless debt does NOT trigger creation of a phantom historical upfront payment.
        const recordedDebtPaymentsTotal = existingPayments
          .filter(
            (p) =>
              !p.isInitialSalePayment &&
              !p.id.startsWith('init-pay-') &&
              (p.customerId === cust.id ||
                (!p.customerId && p.customerName && cust.customerName && p.customerName.trim().toLowerCase() === cust.customerName.trim().toLowerCase()))
          )
          .reduce((sum, p) => sum + (p.amount || 0), 0);

        // If there is any remaining netPaid not accounted for by itemized sales OR recorded debt repayments,
        // sync it separately as the historical opening upfront payment.
        const remainingHistoricalPaid = roundCurrency(Math.max(0, netPaid - accountedPaid - recordedDebtPaymentsTotal));
        if (remainingHistoricalPaid > 0) {
          const histPaymentId = `init-pay-historical-${cust.id}`;
          const existingHist = existingPayments.find((p) => p.id === histPaymentId);
          if (!existingHist || roundCurrency(existingHist.amount) !== remainingHistoricalPaid) {
            const histPaymentRef = doc(db, 'users', userId, 'debt_payments', histPaymentId);
            const custDate = cust.createdAt || new Date().toISOString();

            const histPayload = {
              id: histPaymentId,
              userId,
              customerId: cust.id,
              customerName: cust.customerName,
              amount: remainingHistoricalPaid,
              paymentMethod: 'Cash',
              date: extractDateString(custDate) || getNigerianTodayDate(),
              note: 'Initial upfront payment recorded for historical opening balance',
              createdAt: custDate,
              isInitialSalePayment: true,
              saleId: 'historical',
            };

            if (existingHist) {
              await deleteDoc(histPaymentRef).catch(() => {});
            }
            await setDoc(histPaymentRef, histPayload);
          }
        }

        // Clean up legacy monolithic init-pay-{custId} record if present
        const legacyId = `init-pay-${cust.id}`;
        if (existingPayments.some((p) => p.id === legacyId)) {
          await deleteDoc(doc(db, 'users', userId, 'debt_payments', legacyId)).catch(() => {});
        }

      } catch (innerErr) {
        console.debug('Skipped sync for customer:', innerErr);
      }
    }
  } catch (err) {
    console.debug('Error syncing initial sale payments:', err);
  }
}

