import {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  Unsubscribe
} from 'firebase/firestore';
import { db } from '../firebase';
import { Expense, ExpenseInput } from '../types';
import { handleFirestoreError, OperationType } from '../firebaseErrors';
import { getNigerianTodayDate } from '../utils/profitLossCalculator';

/**
 * Firestore path structure: users/{userId}/expenses/{expenseId}
 */

export function sanitizeExpenseInput(input: ExpenseInput): ExpenseInput {
  return {
    title: input.title.trim().slice(0, 120),
    category: input.category.trim().slice(0, 60),
    amount: Number.isFinite(input.amount) && input.amount >= 0 ? Number(input.amount) : 0,
    date: (input.date || getNigerianTodayDate()).trim().slice(0, 40),
    paymentMethod: input.paymentMethod || 'Cash',
    description: (input.description || '').trim().slice(0, 500),
  };
}

export function subscribeToUserExpenses(
  userId: string,
  onUpdate: (expenses: Expense[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const expensesPath = `users/${userId}/expenses`;
  const expensesCollection = collection(db, 'users', userId, 'expenses');
  const q = query(expensesCollection, orderBy('date', 'desc'));

  return onSnapshot(
    q,
    (snapshot) => {
      const expenses: Expense[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        expenses.push({
          id: docSnap.id,
          userId: data.userId || userId,
          title: data.title || '',
          category: data.category || 'Other Expenses',
          amount: typeof data.amount === 'number' ? data.amount : 0,
          date: data.date || getNigerianTodayDate(),
          paymentMethod: data.paymentMethod || 'Cash',
          description: data.description || '',
          createdAt: data.createdAt || new Date().toISOString(),
          updatedAt: data.updatedAt || new Date().toISOString(),
        });
      });
      // Primary sort by date desc, then createdAt desc
      expenses.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      onUpdate(expenses);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, expensesPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createExpense(userId: string, input: ExpenseInput): Promise<Expense> {
  const sanitized = sanitizeExpenseInput(input);
  if (!sanitized.title) {
    throw new Error('Expense Title is required.');
  }
  if (!sanitized.category) {
    throw new Error('Expense Category is required.');
  }
  if (sanitized.amount <= 0) {
    throw new Error('Amount must be greater than zero.');
  }

  const expensesCollection = collection(db, 'users', userId, 'expenses');
  const newDocRef = doc(expensesCollection);
  const now = new Date().toISOString();

  const newExpenseData: Expense = {
    id: newDocRef.id,
    userId,
    title: sanitized.title,
    category: sanitized.category,
    amount: sanitized.amount,
    date: sanitized.date,
    paymentMethod: sanitized.paymentMethod,
    description: sanitized.description || '',
    createdAt: now,
    updatedAt: now,
  };

  const path = `users/${userId}/expenses/${newDocRef.id}`;
  try {
    await setDoc(newDocRef, newExpenseData);
    return newExpenseData;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateExpenseRecord(
  userId: string,
  expenseId: string,
  input: ExpenseInput
): Promise<void> {
  const sanitized = sanitizeExpenseInput(input);
  if (!sanitized.title) {
    throw new Error('Expense Title is required.');
  }
  if (!sanitized.category) {
    throw new Error('Expense Category is required.');
  }
  if (sanitized.amount <= 0) {
    throw new Error('Amount must be greater than zero.');
  }

  const path = `users/${userId}/expenses/${expenseId}`;
  const docRef = doc(db, 'users', userId, 'expenses', expenseId);

  const payload = {
    title: sanitized.title,
    category: sanitized.category,
    amount: sanitized.amount,
    date: sanitized.date,
    paymentMethod: sanitized.paymentMethod,
    description: sanitized.description || '',
    updatedAt: new Date().toISOString(),
  };

  try {
    await updateDoc(docRef, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteExpenseRecord(userId: string, expenseId: string): Promise<void> {
  const path = `users/${userId}/expenses/${expenseId}`;
  const docRef = doc(db, 'users', userId, 'expenses', expenseId);

  try {
    await deleteDoc(docRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
