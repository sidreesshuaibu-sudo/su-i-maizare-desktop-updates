import { doc, getDoc, getDocs, collection, updateDoc, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import { StaffMember } from '../types';

export const getStaffPermissions = async (userId: string, email?: string | null): Promise<StaffMember | null> => {
  try {
    const staffDoc = await getDoc(doc(db, 'staff', userId));
    if (staffDoc.exists()) {
      return staffDoc.data() as StaffMember;
    }
    if (email && email.trim()) {
      const q = query(collection(db, 'staff'), where('email', '==', email.trim().toLowerCase()));
      const snap = await getDocs(q);
      if (!snap.empty) {
        return snap.docs[0].data() as StaffMember;
      }
    }
    return null;
  } catch (err: any) {
    const msg = err?.message || String(err);
    if (!msg.includes('offline') && !msg.includes('unavailable')) {
      console.warn('Error fetching staff permissions:', msg);
    }
    return null;
  }
};

export const getAllStaffMembers = async (): Promise<StaffMember[]> => {
  try {
    const querySnapshot = await getDocs(collection(db, 'staff'));
    return querySnapshot.docs.map(doc => ({ ...doc.data() as StaffMember, id: doc.id }));
  } catch (err) {
    console.error('Error fetching all staff:', err);
    return [];
  }
};

export const updateStaffMember = async (userId: string, data: Partial<StaffMember>): Promise<void> => {
  try {
    await updateDoc(doc(db, 'staff', userId), data);
  } catch (err) {
    console.error('Error updating staff member:', err);
    throw err;
  }
};
