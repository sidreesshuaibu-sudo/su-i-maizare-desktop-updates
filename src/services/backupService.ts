import { collection, getDocs, doc, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { sanitizeForFirestore } from '../utils/firestoreSanitizer';

export interface StoreBackupData {
  version: string;
  exportedAt: string;
  userId: string;
  products: any[];
  stockMovements: any[];
  customers: any[];
  expenses: any[];
  debtPayments: any[];
  debtAdjustments: any[];
  onlineOrders: any[];
}

export async function exportStoreData(userId: string): Promise<StoreBackupData> {
  const fetchCol = async (subColName: string) => {
    try {
      const snap = await getDocs(collection(db, 'users', userId, subColName));
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch (err) {
      console.warn(`Could not export collection ${subColName}:`, err);
      return [];
    }
  };

  const [products, stockMovements, customers, expenses, debtPayments, debtAdjustments, onlineOrders] =
    await Promise.all([
      fetchCol('products'),
      fetchCol('stock_movements'),
      fetchCol('customers'),
      fetchCol('expenses'),
      fetchCol('debt_payments'),
      fetchCol('debt_adjustments'),
      fetchCol('online_orders'),
    ]);

  return {
    version: '2.0.0',
    exportedAt: new Date().toISOString(),
    userId,
    products,
    stockMovements,
    customers,
    expenses,
    debtPayments,
    debtAdjustments,
    onlineOrders,
  };
}

export function downloadBackupJSON(backupData: StoreBackupData) {
  const jsonStr = JSON.stringify(backupData, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const dateStr = new Date().toISOString().split('T')[0];
  const a = document.createElement('a');
  a.href = url;
  a.download = `SUMAIZARE_Store_Backup_${dateStr}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function restoreStoreDataFromJSON(
  userId: string,
  backupData: StoreBackupData
): Promise<{ success: boolean; restoredCount: number; message: string }> {
  if (!backupData || !Array.isArray(backupData.products)) {
    throw new Error('Invalid backup file format. Expected SU & I MAIZARE backup JSON structure.');
  }

  let count = 0;

  const restoreCollection = async (subColName: string, items: any[]) => {
    if (!Array.isArray(items)) return;
    for (const item of items) {
      if (!item.id) continue;
      const docRef = doc(db, 'users', userId, subColName, item.id);
      const sanitized = sanitizeForFirestore({ ...item, userId });
      await setDoc(docRef, sanitized, { merge: true });
      count++;
    }
  };

  await restoreCollection('products', backupData.products);
  await restoreCollection('stock_movements', backupData.stockMovements);
  await restoreCollection('customers', backupData.customers);
  await restoreCollection('expenses', backupData.expenses);
  await restoreCollection('debt_payments', backupData.debtPayments);
  await restoreCollection('debt_adjustments', backupData.debtAdjustments);
  await restoreCollection('online_orders', backupData.onlineOrders);

  return {
    success: true,
    restoredCount: count,
    message: `Successfully restored ${count} records across products, stock movements, customers, expenses, debt payments, and orders.`,
  };
}
