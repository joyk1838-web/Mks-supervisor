import { collection, doc, setDoc, serverTimestamp, getDocs, query, orderBy, limit } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { cleanFirestoreData } from './db';
import { format } from 'date-fns';
import { BRAND } from '../constants/brand';

export interface AuditLogEntry {
  id?: string;
  recordId: string;
  module: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE' | 'RESTORE' | 'VERIFY' | 'COMPLETE' | 'ARCHIVE' | 'STATUS_CHANGE' | string;
  user: string;
  userEmail?: string;
  date: string;
  time: string;
  timestamp?: any;
  status: 'SUCCESS' | 'FAILED';
  details?: string;
  oldValue?: any;
  newValue?: any;
  errorMessage?: string;
}

export async function logAuditEvent(
  entryOrAction: Omit<AuditLogEntry, 'date' | 'time' | 'timestamp'> | string,
  module?: string,
  recordId?: string,
  _itemName?: string,
  user?: string,
  details?: string,
  status: 'SUCCESS' | 'FAILED' = 'SUCCESS'
): Promise<void> {
  try {
    const now = new Date();
    const date = format(now, 'yyyy-MM-dd');
    const time = format(now, 'HH:mm:ss');
    const logId = `AUD-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const logRef = doc(db, 'auditLogs', logId);

    const currentUser = auth.currentUser;

    let entry: Omit<AuditLogEntry, 'date' | 'time' | 'timestamp'>;
    if (typeof entryOrAction === 'string') {
      entry = {
        action: entryOrAction,
        module: module || 'General',
        recordId: recordId || 'unknown',
        user: user || currentUser?.displayName || currentUser?.email || BRAND.supervisorName,
        status,
        details: details || _itemName
      };
    } else {
      entry = entryOrAction;
    }

    const userName = entry.user || currentUser?.displayName || currentUser?.email || BRAND.supervisorName;

    const fullLog: AuditLogEntry = {
      id: logId,
      ...entry,
      user: userName,
      userEmail: currentUser?.email || undefined,
      date,
      time,
      timestamp: serverTimestamp()
    };

    await setDoc(logRef, cleanFirestoreData(fullLog));
  } catch (err) {
    console.warn('Audit logging failed (non-blocking):', err);
  }
}

export const getRecentAuditLogs = async (maxCount = 50): Promise<AuditLogEntry[]> => {
  try {
    const colRef = collection(db, 'auditLogs');
    const q = query(colRef, orderBy('timestamp', 'desc'), limit(maxCount));
    const snap = await getDocs(q);
    return snap.docs.map(d => ({ id: d.id, ...d.data() } as AuditLogEntry));
  } catch (err) {
    console.warn('Could not fetch audit logs:', err);
    return [];
  }
};
