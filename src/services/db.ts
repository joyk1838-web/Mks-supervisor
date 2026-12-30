import { 
  collection, 
  doc, 
  getDocs, 
  getDoc, 
  addDoc, 
  setDoc, 
  updateDoc, 
  deleteDoc, 
  query, 
  where, 
  orderBy, 
  onSnapshot,
  Timestamp,
  serverTimestamp as firestoreServerTimestamp,
  getDocFromServer,
  getDocsFromServer
} from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { logAuditEvent } from './auditService';
import { BRAND } from '../constants/brand';
import { getBusinessDate } from '../utils/timezone';
import { getDeviceType } from '../utils/device';

export const serverTimestamp = firestoreServerTimestamp;

/**
 * Safely converts a Firestore timestamp or ISO string to a Date object.
 * Returns current Date if value is null or undefined.
 */
export const toDate = (value: any): Date => {
  if (!value) return new Date();
  if (typeof value.toDate === 'function') return value.toDate();
  const date = new Date(value);
  return isNaN(date.getTime()) ? new Date() : date;
};

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
  };
}

export function isFirestoreAssertionError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return msg.includes('INTERNAL ASSERTION FAILED') || msg.includes('ID: ca9') || msg.includes('ID: b815');
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
    },
    operationType,
    path
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

/**
 * Custom error raised when a concurrent modification from another device is detected.
 */
export class ConcurrencyConflictError extends Error {
  public remoteData: any;
  public remoteUpdatedAt: any;
  public remoteUpdatedBy: string;
  public remoteDevice: string;

  constructor(remoteData: any, remoteUpdatedAt: any, remoteUpdatedBy: string, remoteDevice: string) {
    super('This record was updated from another device.');
    this.name = 'ConcurrencyConflictError';
    this.remoteData = remoteData;
    this.remoteUpdatedAt = remoteUpdatedAt;
    this.remoteUpdatedBy = remoteUpdatedBy;
    this.remoteDevice = remoteDevice;
  }
}

export const cleanFirestoreData = (obj: any): any => {
  if (obj === null || obj === undefined) {
    return null;
  }
  if (Array.isArray(obj)) {
    return obj.map(cleanFirestoreData);
  }
  if (typeof obj === 'object' && !(obj instanceof Date)) {
    const isPlain = Object.prototype.toString.call(obj) === '[object Object]';
    if (!isPlain) {
      return obj;
    }
    const cleanObj: Record<string, any> = {};
    for (const [key, value] of Object.entries(obj)) {
      if (value !== undefined) {
        cleanObj[key] = cleanFirestoreData(value);
      }
    }
    return cleanObj;
  }
  return obj;
};

/* =========================================================================
   CENTRAL REAL-TIME & AUTO REFRESH EVENT BUS
   ========================================================================= */

export const APP_SYNC_EVENT = 'NETTOYAGE_APP_SYNC_REFRESH';

/**
 * Triggers an immediate re-sync signal across all active modules in the app.
 */
export const triggerGlobalSyncRefresh = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(APP_SYNC_EVENT, { detail: { timestamp: Date.now() } }));
  }
};

/**
 * Subscribes to window focus, document foreground visibility, online state,
 * and manual sync triggers. Automatically invokes callback to revalidate data.
 */
export const onAppForegroundOrSync = (callback: () => void): (() => void) => {
  if (typeof window === 'undefined') return () => {};

  const handleVisibility = () => {
    if (document.visibilityState === 'visible') {
      callback();
    }
  };

  const handleFocus = () => {
    callback();
  };

  const handleOnline = () => {
    callback();
  };

  const handleCustomSync = () => {
    callback();
  };

  window.addEventListener('focus', handleFocus);
  window.addEventListener('online', handleOnline);
  document.addEventListener('visibilitychange', handleVisibility);
  window.addEventListener(APP_SYNC_EVENT, handleCustomSync);

  return () => {
    window.removeEventListener('focus', handleFocus);
    window.removeEventListener('online', handleOnline);
    document.removeEventListener('visibilitychange', handleVisibility);
    window.removeEventListener(APP_SYNC_EVENT, handleCustomSync);
  };
};

/* =========================================================================
   SERVER-FORCED READS (BYPASS STALE LOCAL CACHE)
   ========================================================================= */

export const fetchDocFromServer = async (path: string, id: string) => {
  try {
    const docRef = doc(db, path, id);
    const snap = await getDocFromServer(docRef);
    return snap.exists() ? { id: snap.id, ...snap.data() } : null;
  } catch (error) {
    // If offline, fallback to normal getDoc
    try {
      const snap = await getDoc(doc(db, path, id));
      return snap.exists() ? { id: snap.id, ...snap.data() } : null;
    } catch {
      handleFirestoreError(error, OperationType.GET, `${path}/${id}`);
    }
  }
};

export const fetchCollectionFromServer = async (path: string) => {
  try {
    const colRef = collection(db, path);
    const snap = await getDocsFromServer(colRef);
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
  } catch (error) {
    // Fallback if offline
    try {
      const snap = await getDocs(collection(db, path));
      return snap.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch {
      handleFirestoreError(error, OperationType.GET, path);
    }
  }
};

export const getCollection = async (path: string) => {
  try {
    const colRef = collection(db, path);
    const snapshot = await getDocs(colRef);
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
};

export const queryCollection = async (path: string, field: string, value: any) => {
  try {
    const q = query(collection(db, path), where(field, '==', value));
    const snapshot = await getDocs(q);
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
};

/**
 * Resilient subscription to a collection.
 * Automatically recovers if authentication is still establishing,
 * and revalidates when the app comes back to foreground.
 */
export const subscribeToCollection = (
  path: string, 
  callback: (data: any[]) => void, 
  onError?: (error: any) => void
) => {
  let unsubscribeSnapshot: (() => void) | null = null;
  let isDisposed = false;
  let needsReattach = false;
  let lastUid = auth.currentUser?.uid ?? null;

  const attachListener = () => {
    if (isDisposed) return;
    if (unsubscribeSnapshot) {
      unsubscribeSnapshot();
      unsubscribeSnapshot = null;
    }
    needsReattach = false;

    const colRef = collection(db, path);
    unsubscribeSnapshot = onSnapshot(
      colRef, 
      (snapshot) => {
        if (isDisposed) return;
        callback(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
      }, 
      (error) => {
        if (isDisposed) return;
        needsReattach = true;
        console.warn(`Firestore snapshot notice on ${path}:`, error?.message || error);
        if (onError) {
          onError(error);
        }
      }
    );
  };

  attachListener();

  // Only re-attach when auth identity actually changes (login/logout/switch user)
  const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
    const nextUid = user?.uid ?? null;
    if (!isDisposed && (nextUid !== lastUid || needsReattach)) {
      lastUid = nextUid;
      attachListener();
    }
  });

  // Only re-attach on foreground/sync if the previous listener actually errored/dropped.
  // Tearing down healthy listeners on every write triggers Firestore 12.x Watch assertion (ca9/b815).
  const unsubscribeForeground = onAppForegroundOrSync(() => {
    if (!isDisposed && needsReattach) {
      attachListener();
    }
  });

  return () => {
    isDisposed = true;
    if (unsubscribeSnapshot) unsubscribeSnapshot();
    unsubscribeAuth();
    unsubscribeForeground();
  };
};

/**
 * Resilient subscription to a document.
 */
export const subscribeToDocument = (
  path: string, 
  id: string, 
  callback: (data: any) => void, 
  onError?: (error: any) => void
) => {
  let unsubscribeSnapshot: (() => void) | null = null;
  let isDisposed = false;
  let needsReattach = false;
  let lastUid = auth.currentUser?.uid ?? null;

  const attachListener = () => {
    if (isDisposed || !id) return;
    if (unsubscribeSnapshot) {
      unsubscribeSnapshot();
      unsubscribeSnapshot = null;
    }
    needsReattach = false;

    const docRef = doc(db, path, id);
    unsubscribeSnapshot = onSnapshot(
      docRef, 
      (snapshot) => {
        if (isDisposed) return;
        callback(snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null);
      }, 
      (error) => {
        if (isDisposed) return;
        needsReattach = true;
        console.warn(`Firestore document snapshot notice on ${path}/${id}:`, error?.message || error);
        if (onError) onError(error);
      }
    );
  };

  attachListener();

  const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
    const nextUid = user?.uid ?? null;
    if (!isDisposed && (nextUid !== lastUid || needsReattach)) {
      lastUid = nextUid;
      attachListener();
    }
  });

  const unsubscribeForeground = onAppForegroundOrSync(() => {
    if (!isDisposed && needsReattach) attachListener();
  });

  return () => {
    isDisposed = true;
    if (unsubscribeSnapshot) unsubscribeSnapshot();
    unsubscribeAuth();
    unsubscribeForeground();
  };
};

export const getDocument = async (path: string, id: string) => {
  try {
    const docRef = doc(db, path, id);
    const snapshot = await getDoc(docRef);
    return snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${path}/${id}`);
  }
};

export const addDocument = async (path: string, data: any) => {
  try {
    const colRef = collection(db, path);
    const sanitizedData = cleanFirestoreData(data);
    const device = getDeviceType();
    const bDate = sanitizedData.businessDate || sanitizedData.attendanceDate || sanitizedData.date || getBusinessDate();

    const docRef = await addDoc(colRef, {
      ...sanitizedData,
      businessDate: bDate,
      createdDevice: device,
      updatedDevice: device,
      updatedBy: BRAND.supervisorName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
};

export const updateDocument = async (path: string, id: string, data: any) => {
  try {
    const docRef = doc(db, path, id);
    const sanitizedData = cleanFirestoreData(data);
    const device = getDeviceType();

    await updateDoc(docRef, {
      ...sanitizedData,
      updatedDevice: device,
      updatedBy: BRAND.supervisorName,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${path}/${id}`);
  }
};

export const setDocument = async (path: string, id: string, data: any) => {
  try {
    const docRef = doc(db, path, id);
    const sanitizedData = cleanFirestoreData(data);
    const device = getDeviceType();
    const bDate = sanitizedData.businessDate || sanitizedData.attendanceDate || sanitizedData.date || getBusinessDate();

    await setDoc(docRef, {
      ...sanitizedData,
      businessDate: bDate,
      updatedDevice: device,
      updatedBy: BRAND.supervisorName,
      updatedAt: serverTimestamp(),
    }, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${path}/${id}`);
  }
};

export const deleteDocument = async (path: string, id: string) => {
  try {
    const docRef = doc(db, path, id);
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${path}/${id}`);
  }
};

/* =========================================================================
   TRANSACTION & DATABASE WRITE VERIFICATION ENGINE WITH CONFLICT DETECTION
   ========================================================================= */

export interface TransactionOptions {
  module?: string;
  action?: 'CREATE' | 'UPDATE' | 'DELETE' | 'RESTORE' | 'VERIFY' | 'COMPLETE' | 'STATUS_CHANGE' | 'CHECK' | 'UPDATE_STATUS' | 'SCHEDULE_MAINTENANCE' | 'ARCHIVE' | string;
  user?: string;
  details?: string;
  oldValue?: any;
  /**
   * Remote updatedAt timestamp recorded when the user opened/loaded the record.
   * If provided and forceOverwrite is not true, saveDocumentVerified will verify
   * that the document has not been updated by another device in the interim.
   */
  loadedUpdatedAt?: any;
  forceOverwrite?: boolean;
}

export interface VerifiedWriteResult<T = any> {
  success: boolean;
  id: string;
  data: T;
  verifiedAt: Date;
  device: string;
  businessDate: string;
}

/**
 * Performs a verified database write (setDoc with merge) with:
 * 1. Concurrency conflict detection (Phone vs Laptop)
 * 2. Dedicated businessDate normalization
 * 3. Server timestamping and device attribution
 * 4. Read-back verification to guarantee central database persistence
 * 5. Automated audit logging
 */
export const saveDocumentVerified = async <T = any>(
  path: string,
  id: string,
  data: any,
  options?: TransactionOptions
): Promise<VerifiedWriteResult<T>> => {
  const docRef = doc(db, path, id);
  const sanitized = cleanFirestoreData(data);
  const device = getDeviceType();
  const userName = options?.user || BRAND.supervisorName;
  const bDate = sanitized.businessDate || sanitized.attendanceDate || sanitized.date || getBusinessDate();

  try {
    // Conflict Protection Check
    if (options?.loadedUpdatedAt && !options?.forceOverwrite) {
      try {
        const remoteSnap = await getDoc(docRef);
        if (remoteSnap.exists()) {
          const remoteData = remoteSnap.data();
          if (remoteData?.updatedAt) {
            const remoteTime = toDate(remoteData.updatedAt).getTime();
            const clientLoadedTime = toDate(options.loadedUpdatedAt).getTime();
            // Allow 2000ms drift for clock skew, otherwise detect conflict
            if (remoteTime - clientLoadedTime > 2000) {
              const remoteDevice = remoteData.updatedDevice || (device === 'Mobile' ? 'Laptop' : 'Mobile');
              const remoteUser = remoteData.updatedBy || userName;
              throw new ConcurrencyConflictError(remoteData, remoteData.updatedAt, remoteUser, remoteDevice);
            }
          }
        }
      } catch (checkErr) {
        if (checkErr instanceof ConcurrencyConflictError) {
          throw checkErr;
        }
      }
    }

    // Write to central database
    await setDoc(docRef, {
      ...sanitized,
      businessDate: bDate,
      updatedDevice: device,
      updatedBy: userName,
      updatedAt: serverTimestamp()
    }, { merge: true });

    // Read back to confirm server persistence
    const verifySnap = await getDoc(docRef);
    if (!verifySnap.exists()) {
      throw new Error(`Database verification failed: Document ${path}/${id} was not confirmed on the database.`);
    }

    const verifiedData = { id: verifySnap.id, ...verifySnap.data() } as T;

    // Audit Log
    await logAuditEvent({
      recordId: id,
      module: options?.module || path,
      action: options?.action || 'UPDATE',
      user: userName,
      status: 'SUCCESS',
      details: options?.details || `Saved record in ${path}/${id} via ${device} (Date: ${bDate})`,
      oldValue: options?.oldValue,
      newValue: sanitized
    });

    // Notify any local listeners
    triggerGlobalSyncRefresh();

    return {
      success: true,
      id,
      data: verifiedData,
      verifiedAt: new Date(),
      device,
      businessDate: bDate
    };
  } catch (err: any) {
    if (err instanceof ConcurrencyConflictError) {
      // Re-throw conflict error without masking it as generic failure
      throw err;
    }

    if (!isFirestoreAssertionError(err)) {
      await logAuditEvent({
        recordId: id,
        module: options?.module || path,
        action: options?.action || 'UPDATE',
        user: userName,
        status: 'FAILED',
        details: `Failed write on ${path}/${id}: ${err?.message || err}`,
        errorMessage: err?.message || String(err)
      });
    }
    handleFirestoreError(err, OperationType.WRITE, `${path}/${id}`);
  }
};

/**
 * Performs a verified document creation (addDoc or custom ID).
 */
export const addDocumentVerified = async <T = any>(
  path: string,
  data: any,
  options?: TransactionOptions & { customId?: string }
): Promise<VerifiedWriteResult<T>> => {
  const sanitized = cleanFirestoreData(data);
  const device = getDeviceType();
  const userName = options?.user || BRAND.supervisorName;
  const bDate = sanitized.businessDate || sanitized.attendanceDate || sanitized.date || getBusinessDate();
  const targetId = options?.customId || `${path.slice(0, 3).toUpperCase()}-${Date.now()}`;
  const docRef = doc(db, path, targetId);

  try {
    await setDoc(docRef, {
      ...sanitized,
      id: targetId,
      businessDate: bDate,
      createdDevice: device,
      createdBy: userName,
      updatedDevice: device,
      updatedBy: userName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    }, { merge: true });

    // Verify
    const verifySnap = await getDoc(docRef);
    if (!verifySnap.exists()) {
      throw new Error(`Database verification failed: Document ${path}/${targetId} was not created.`);
    }

    const verifiedData = { id: verifySnap.id, ...verifySnap.data() } as T;

    await logAuditEvent({
      recordId: targetId,
      module: options?.module || path,
      action: 'CREATE',
      user: userName,
      status: 'SUCCESS',
      details: options?.details || `Created new record in ${path}/${targetId} via ${device} (Date: ${bDate})`,
      newValue: sanitized
    });

    triggerGlobalSyncRefresh();

    return {
      success: true,
      id: targetId,
      data: verifiedData,
      verifiedAt: new Date(),
      device,
      businessDate: bDate
    };
  } catch (err: any) {
    if (!isFirestoreAssertionError(err)) {
      await logAuditEvent({
        recordId: targetId,
        module: options?.module || path,
        action: 'CREATE',
        user: userName,
        status: 'FAILED',
        details: `Failed create on ${path}: ${err?.message || err}`,
        errorMessage: err?.message || String(err)
      });
    }
    handleFirestoreError(err, OperationType.WRITE, path);
  }
};

/**
 * Performs a verified document deletion.
 * Confirms that the document no longer exists after deletion.
 */
export const deleteDocumentVerified = async (
  path: string,
  id: string,
  options?: TransactionOptions
): Promise<{ success: boolean }> => {
  const docRef = doc(db, path, id);
  const userName = options?.user || BRAND.supervisorName;

  try {
    // Check if doc exists first for audit
    const beforeSnap = await getDoc(docRef);
    const previousData = beforeSnap.exists() ? beforeSnap.data() : null;

    await deleteDoc(docRef);

    // Verify removal
    const verifySnap = await getDoc(docRef);
    if (verifySnap.exists()) {
      throw new Error(`Database verification failed: Document ${path}/${id} still exists after delete operation.`);
    }

    await logAuditEvent({
      recordId: id,
      module: options?.module || path,
      action: 'DELETE',
      user: userName,
      status: 'SUCCESS',
      details: options?.details || `Deleted record from ${path}/${id}`,
      oldValue: previousData
    });

    triggerGlobalSyncRefresh();

    return { success: true };
  } catch (err: any) {
    if (!isFirestoreAssertionError(err)) {
      await logAuditEvent({
        recordId: id,
        module: options?.module || path,
        action: 'DELETE',
        user: userName,
        status: 'FAILED',
        details: `Failed delete on ${path}/${id}: ${err?.message || err}`,
        errorMessage: err?.message || String(err)
      });
    }
    handleFirestoreError(err, OperationType.DELETE, `${path}/${id}`);
  }
};
