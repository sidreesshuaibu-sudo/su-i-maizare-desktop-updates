import {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  Unsubscribe
} from 'firebase/firestore';
import { db } from '../firebase';
import { Customer, CustomerInput } from '../types';
import { handleFirestoreError, OperationType } from '../firebaseErrors';

/**
 * Firestore path structure: users/{userId}/customers/{customerId}
 */

export function sanitizeCustomerInput(input: CustomerInput): CustomerInput {
  return {
    customerName: input.customerName.trim().slice(0, 120),
    phoneNumber: input.phoneNumber.trim().slice(0, 30),
    address: (input.address || '').trim().slice(0, 250),
    notice: (input.notice || '').trim().slice(0, 500),
    totalPurchase: Number.isFinite(input.totalPurchase) && input.totalPurchase >= 0 ? Number(input.totalPurchase) : 0,
    outstandingDebt: Number.isFinite(input.outstandingDebt) && input.outstandingDebt >= 0 ? Number(input.outstandingDebt) : 0,
  };
}

export function subscribeToUserCustomers(
  userId: string,
  onUpdate: (customers: Customer[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const customersPath = `users/${userId}/customers`;
  const customersCollection = collection(db, 'users', userId, 'customers');

  return onSnapshot(
    customersCollection,
    (snapshot) => {
      const customers: Customer[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        customers.push({
          id: docSnap.id,
          userId: data.userId || userId,
          customerName: data.customerName || '',
          phoneNumber: data.phoneNumber || '',
          address: data.address || '',
          notice: data.notice || '',
          totalPurchase: typeof data.totalPurchase === 'number' ? data.totalPurchase : 0,
          outstandingDebt: typeof data.outstandingDebt === 'number' ? data.outstandingDebt : 0,
          createdAt: data.createdAt || new Date().toISOString(),
          updatedAt: data.updatedAt || new Date().toISOString(),
        });
      });
      // Sort alphabetically by default or by debt descending
      customers.sort((a, b) => a.customerName.localeCompare(b.customerName));
      onUpdate(customers);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, customersPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createCustomer(userId: string, input: CustomerInput): Promise<Customer> {
  const sanitized = sanitizeCustomerInput(input);
  if (!sanitized.customerName) {
    throw new Error('Customer Name is required.');
  }
  if (!sanitized.phoneNumber) {
    throw new Error('Phone Number is required.');
  }

  const customersCollection = collection(db, 'users', userId, 'customers');
  const newDocRef = doc(customersCollection);
  const now = new Date().toISOString();

  const newCustomerData = {
    id: newDocRef.id,
    userId,
    customerName: sanitized.customerName,
    phoneNumber: sanitized.phoneNumber,
    address: sanitized.address || '',
    notice: sanitized.notice || '',
    totalPurchase: sanitized.totalPurchase,
    outstandingDebt: sanitized.outstandingDebt,
    createdAt: now,
    updatedAt: now,
  };

  const path = `users/${userId}/customers/${newDocRef.id}`;
  try {
    await setDoc(newDocRef, newCustomerData);
    return newCustomerData;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateCustomerRecord(
  userId: string,
  customerId: string,
  input: CustomerInput
): Promise<void> {
  const sanitized = sanitizeCustomerInput(input);
  if (!sanitized.customerName) {
    throw new Error('Customer Name is required.');
  }
  if (!sanitized.phoneNumber) {
    throw new Error('Phone Number is required.');
  }

  const path = `users/${userId}/customers/${customerId}`;
  const docRef = doc(db, 'users', userId, 'customers', customerId);

  const payload = {
    customerName: sanitized.customerName,
    phoneNumber: sanitized.phoneNumber,
    address: sanitized.address || '',
    notice: sanitized.notice || '',
    totalPurchase: sanitized.totalPurchase,
    outstandingDebt: sanitized.outstandingDebt,
    updatedAt: new Date().toISOString(),
  };

  try {
    await updateDoc(docRef, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteCustomerRecord(userId: string, customerId: string): Promise<void> {
  const path = `users/${userId}/customers/${customerId}`;
  const docRef = doc(db, 'users', userId, 'customers', customerId);

  try {
    await deleteDoc(docRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
