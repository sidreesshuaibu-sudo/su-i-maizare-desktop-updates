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
import { SupportTicket, SupportTicketInput, CustomerFeedback, CustomerFeedbackInput } from '../types';
import { handleFirestoreError, OperationType } from '../firebaseErrors';

/**
 * Firestore paths:
 * users/{userId}/support_tickets/{ticketId}
 * users/{userId}/customer_feedback/{feedbackId}
 */

export function sanitizeSupportTicketInput(input: SupportTicketInput): SupportTicketInput {
  return {
    customerName: (input.customerName || '').trim().slice(0, 120),
    phoneNumber: (input.phoneNumber || '').trim().slice(0, 30),
    customerId: input.customerId ? String(input.customerId).trim() : undefined,
    category: input.category || 'General Inquiry',
    message: (input.message || '').trim().slice(0, 1000),
    priority: input.priority || 'Medium',
    status: input.status || 'Open',
    assignedStaff: (input.assignedStaff || 'Store Manager').trim().slice(0, 80),
    resolutionNotes: input.resolutionNotes ? String(input.resolutionNotes).trim().slice(0, 1000) : undefined,
    satisfactionRating: typeof input.satisfactionRating === 'number' ? Math.max(1, Math.min(5, input.satisfactionRating)) : undefined,
    feedbackNote: input.feedbackNote ? String(input.feedbackNote).trim().slice(0, 500) : undefined,
  };
}

export function subscribeToSupportTickets(
  userId: string,
  onUpdate: (tickets: SupportTicket[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const path = `users/${userId}/support_tickets`;
  const colRef = collection(db, 'users', userId, 'support_tickets');

  return onSnapshot(
    colRef,
    (snapshot) => {
      const tickets: SupportTicket[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        tickets.push({
          id: docSnap.id,
          userId: data.userId || userId,
          customerName: data.customerName || '',
          phoneNumber: data.phoneNumber || '',
          customerId: data.customerId || '',
          category: data.category || 'General Inquiry',
          message: data.message || '',
          priority: data.priority || 'Medium',
          status: data.status || 'Open',
          assignedStaff: data.assignedStaff || 'Store Manager',
          resolutionNotes: data.resolutionNotes || '',
          satisfactionRating: typeof data.satisfactionRating === 'number' ? data.satisfactionRating : undefined,
          feedbackNote: data.feedbackNote || '',
          createdAt: data.createdAt || new Date().toISOString(),
          updatedAt: data.updatedAt || new Date().toISOString(),
        });
      });
      // Sort newest first
      tickets.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onUpdate(tickets);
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

export async function createSupportTicket(userId: string, input: SupportTicketInput): Promise<SupportTicket> {
  const sanitized = sanitizeSupportTicketInput(input);
  if (!sanitized.customerName) throw new Error('Customer name is required.');
  if (!sanitized.phoneNumber) throw new Error('Phone number is required.');
  if (!sanitized.message) throw new Error('Support message/issue is required.');

  const colRef = collection(db, 'users', userId, 'support_tickets');
  const newDocRef = doc(colRef);
  const now = new Date().toISOString();

  const newTicket: SupportTicket = {
    id: newDocRef.id,
    userId,
    customerName: sanitized.customerName,
    phoneNumber: sanitized.phoneNumber,
    customerId: sanitized.customerId || '',
    category: sanitized.category,
    message: sanitized.message,
    priority: sanitized.priority,
    status: sanitized.status,
    assignedStaff: sanitized.assignedStaff,
    resolutionNotes: sanitized.resolutionNotes || '',
    ...(typeof sanitized.satisfactionRating === 'number'
      ? { satisfactionRating: sanitized.satisfactionRating }
      : {}),
    feedbackNote: sanitized.feedbackNote || '',
    createdAt: now,
    updatedAt: now,
  };

  const path = `users/${userId}/support_tickets/${newDocRef.id}`;
  try {
    await setDoc(newDocRef, newTicket);
    return newTicket;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateSupportTicket(
  userId: string,
  ticketId: string,
  input: Partial<SupportTicketInput>
): Promise<void> {
  const path = `users/${userId}/support_tickets/${ticketId}`;
  const docRef = doc(db, 'users', userId, 'support_tickets', ticketId);

  const payload: Record<string, any> = {
    updatedAt: new Date().toISOString(),
  };

  if (input.customerName !== undefined) payload.customerName = input.customerName.trim().slice(0, 120);
  if (input.phoneNumber !== undefined) payload.phoneNumber = input.phoneNumber.trim().slice(0, 30);
  if (input.category !== undefined) payload.category = input.category;
  if (input.message !== undefined) payload.message = input.message.trim().slice(0, 1000);
  if (input.priority !== undefined) payload.priority = input.priority;
  if (input.status !== undefined) payload.status = input.status;
  if (input.assignedStaff !== undefined) payload.assignedStaff = input.assignedStaff.trim().slice(0, 80);
  if (input.resolutionNotes !== undefined) payload.resolutionNotes = input.resolutionNotes.trim().slice(0, 1000);
  if (input.satisfactionRating !== undefined) payload.satisfactionRating = input.satisfactionRating;
  if (input.feedbackNote !== undefined) payload.feedbackNote = input.feedbackNote.trim().slice(0, 500);

  try {
    await updateDoc(docRef, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteSupportTicket(userId: string, ticketId: string): Promise<void> {
  const path = `users/${userId}/support_tickets/${ticketId}`;
  const docRef = doc(db, 'users', userId, 'support_tickets', ticketId);

  try {
    await deleteDoc(docRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeToCustomerFeedback(
  userId: string,
  onUpdate: (feedbackList: CustomerFeedback[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const path = `users/${userId}/customer_feedback`;
  const colRef = collection(db, 'users', userId, 'customer_feedback');

  return onSnapshot(
    colRef,
    (snapshot) => {
      const list: CustomerFeedback[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        list.push({
          id: docSnap.id,
          userId: data.userId || userId,
          customerId: data.customerId || '',
          customerName: data.customerName || '',
          phoneNumber: data.phoneNumber || '',
          rating: typeof data.rating === 'number' ? data.rating : 5,
          comments: data.comments || '',
          createdAt: data.createdAt || new Date().toISOString(),
        });
      });
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onUpdate(list);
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

export async function createCustomerFeedback(userId: string, input: CustomerFeedbackInput): Promise<CustomerFeedback> {
  const colRef = collection(db, 'users', userId, 'customer_feedback');
  const newDocRef = doc(colRef);
  const now = new Date().toISOString();

  const feedback: CustomerFeedback = {
    id: newDocRef.id,
    userId,
    customerId: input.customerId || '',
    customerName: (input.customerName || '').trim().slice(0, 120),
    phoneNumber: (input.phoneNumber || '').trim().slice(0, 30),
    rating: Math.max(1, Math.min(5, Number(input.rating) || 5)),
    comments: (input.comments || '').trim().slice(0, 500),
    createdAt: now,
  };

  const path = `users/${userId}/customer_feedback/${newDocRef.id}`;
  try {
    await setDoc(newDocRef, feedback);
    return feedback;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}
