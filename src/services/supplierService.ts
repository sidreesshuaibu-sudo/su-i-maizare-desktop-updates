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
  getDocs
} from 'firebase/firestore';
import { db } from '../firebase';
import { Supplier, SupplierInput } from '../types';
import { handleFirestoreError, OperationType } from '../firebaseErrors';
import { sanitizeForFirestore } from '../utils/firestoreSanitizer';

/**
 * Generates an automatic, clean Supplier Code (e.g. SUP-8421)
 */
export function generateSupplierCode(): string {
  const randomNum = Math.floor(1000 + Math.random() * 9000);
  return `SUP-${randomNum}`;
}

export function sanitizeSupplierInput(input: SupplierInput): SupplierInput {
  return {
    supplierName: input.supplierName.trim().slice(0, 150),
    contactPerson: (input.contactPerson || '').trim().slice(0, 120),
    phoneNumber: (input.phoneNumber || '').trim().slice(0, 30),
    email: (input.email || '').trim().toLowerCase().slice(0, 120),
    address: (input.address || '').trim().slice(0, 250),
    notes: (input.notes || '').trim().slice(0, 500),
  };
}

export function subscribeToUserSuppliers(
  userId: string,
  onUpdate: (suppliers: Supplier[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const suppliersPath = `users/${userId}/suppliers`;
  const suppliersCollection = collection(db, 'users', userId, 'suppliers');
  const q = query(suppliersCollection, orderBy('supplierName', 'asc'));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: Supplier[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        list.push({
          id: docSnap.id,
          userId: data.userId || userId,
          supplierCode: data.supplierCode || `SUP-${docSnap.id.slice(0, 4).toUpperCase()}`,
          supplierName: data.supplierName || 'General Supplier',
          contactPerson: data.contactPerson || '',
          phoneNumber: data.phoneNumber || '',
          email: data.email || '',
          address: data.address || '',
          notes: data.notes || '',
          totalPurchasesCount: typeof data.totalPurchasesCount === 'number' ? data.totalPurchasesCount : 0,
          totalAmountPurchased: typeof data.totalAmountPurchased === 'number' ? data.totalAmountPurchased : 0,
          lastPurchaseDate: data.lastPurchaseDate || undefined,
          createdAt: data.createdAt || new Date().toISOString(),
          updatedAt: data.updatedAt || new Date().toISOString(),
        });
      });
      onUpdate(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, suppliersPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createSupplierRecord(userId: string, input: SupplierInput): Promise<Supplier> {
  const sanitized = sanitizeSupplierInput(input);
  if (!sanitized.supplierName) {
    throw new Error('Supplier Business Name is required.');
  }

  const suppliersCollection = collection(db, 'users', userId, 'suppliers');
  const newDocRef = doc(suppliersCollection);
  const now = new Date().toISOString();
  const supplierCode = generateSupplierCode();

  const newSupplier: Supplier = {
    id: newDocRef.id,
    userId,
    supplierCode,
    supplierName: sanitized.supplierName,
    contactPerson: sanitized.contactPerson || '',
    phoneNumber: sanitized.phoneNumber || '',
    email: sanitized.email || '',
    address: sanitized.address || '',
    notes: sanitized.notes || '',
    totalPurchasesCount: 0,
    totalAmountPurchased: 0,
    createdAt: now,
    updatedAt: now,
  };

  const path = `users/${userId}/suppliers/${newDocRef.id}`;
  try {
    await setDoc(newDocRef, sanitizeForFirestore(newSupplier));
    return newSupplier;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
    throw err;
  }
}

export async function updateSupplierRecord(
  userId: string,
  supplierId: string,
  input: SupplierInput
): Promise<void> {
  const sanitized = sanitizeSupplierInput(input);
  if (!sanitized.supplierName) {
    throw new Error('Supplier Business Name is required.');
  }

  const path = `users/${userId}/suppliers/${supplierId}`;
  const docRef = doc(db, 'users', userId, 'suppliers', supplierId);

  const payload: Record<string, any> = {
    supplierName: sanitized.supplierName,
    contactPerson: sanitized.contactPerson || '',
    phoneNumber: sanitized.phoneNumber || '',
    email: sanitized.email || '',
    address: sanitized.address || '',
    notes: sanitized.notes || '',
    updatedAt: new Date().toISOString(),
  };

  try {
    await updateDoc(docRef, sanitizeForFirestore(payload));
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteSupplierRecord(userId: string, supplierId: string): Promise<void> {
  const path = `users/${userId}/suppliers/${supplierId}`;
  const docRef = doc(db, 'users', userId, 'suppliers', supplierId);

  try {
    await deleteDoc(docRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
