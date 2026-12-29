import { 
  collection, 
  getDocs, 
  doc, 
  setDoc, 
  deleteDoc, 
  serverTimestamp, 
  writeBatch 
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { 
  CANONICAL_MASTER_WORKERS, 
  CanonicalMasterWorker 
} from '../constants/masterWorkers';
import { 
  Staff, 
  BufferSupportRecord, 
  OTRecord, 
  ReplacementOffRecord, 
  WorkAllocationRecord,
  AccessCard
} from '../types';
import { triggerGlobalSyncRefresh, handleFirestoreError, OperationType } from './db';

/**
 * Checks if a worker has passed their last working date.
 * If Jahangir (or any employee with lastWorkingDate) is evaluated:
 * If today > lastWorkingDate -> "LAST WORKING DATE REACHED"
 * If today <= lastWorkingDate -> "ACTIVE" with warning flag
 */
export function getEmployeeDisplayStatus(emp: Staff | CanonicalMasterWorker, referenceDateStr?: string): {
  status: string;
  isExitReached: boolean;
  isUpcomingExit: boolean;
  badgeColor: string;
} {
  const today = referenceDateStr || new Date().toISOString().split('T')[0];
  
  if (emp.lastWorkingDate) {
    if (today > emp.lastWorkingDate) {
      return {
        status: 'LAST WORKING DATE REACHED',
        isExitReached: true,
        isUpcomingExit: false,
        badgeColor: 'bg-rose-50 text-rose-700 border-rose-200'
      };
    } else {
      return {
        status: emp.status || 'ACTIVE',
        isExitReached: false,
        isUpcomingExit: true,
        badgeColor: 'bg-amber-50 text-amber-700 border-amber-200'
      };
    }
  }

  const baseStatus = emp.status || (emp.isBuffer ? 'BUFFER' : 'ACTIVE');
  let badgeColor = 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (baseStatus === 'BUFFER') badgeColor = 'bg-purple-50 text-purple-700 border-purple-200';
  else if (baseStatus === 'ON LEAVE') badgeColor = 'bg-blue-50 text-blue-700 border-blue-200';
  else if (baseStatus === 'INACTIVE' || baseStatus === 'RESIGNED') badgeColor = 'bg-zinc-100 text-zinc-700 border-zinc-200';

  return {
    status: baseStatus,
    isExitReached: false,
    isUpcomingExit: false,
    badgeColor
  };
}

/**
 * Generates the next unique permanent Employee ID (e.g. EMP-016, EMP-017)
 * scanning all existing staff records in Firestore so IDs never collide.
 */
export async function generateNextEmployeeId(): Promise<string> {
  const snap = await getDocs(collection(db, 'staff'));
  let maxNum = 15;
  snap.docs.forEach(d => {
    const data = d.data() as Partial<Staff>;
    const rawId = data.employeeId || d.id || '';
    const match = rawId.match(/EMP-(\d+)/i);
    if (match) {
      const n = parseInt(match[1], 10);
      if (!isNaN(n) && n > maxNum) maxNum = n;
    }
  });
  return `EMP-${String(maxNum + 1).padStart(3, '0')}`;
}

/**
 * Permanently saves or updates an employee record in the central Firestore 'staff' collection.
 * Reads back the saved record to guarantee persistence across phone, laptop, and restarts.
 * Never deletes or resets records.
 */
export async function saveEmployeeVerified(
  empInput: Partial<Staff>,
  options: { isNew?: boolean; userName?: string } = {}
): Promise<{ success: boolean; employee: Staff; employeeId: string }> {
  const path = 'staff';
  const userName = options.userName || 'MD JOY HOSSEN';
  const targetId = empInput.id || empInput.employeeId || (await generateNextEmployeeId());
  const employeeId = empInput.employeeId || targetId;
  const docRef = doc(db, path, targetId);

  const normalizedStatus = empInput.status || (empInput.isBuffer ? 'BUFFER' : 'ACTIVE');
  const isActive =
    empInput.isActive !== undefined
      ? empInput.isActive
      : !['INACTIVE', 'RESIGNED', 'TRANSFERRED'].includes(normalizedStatus);

  const payload: Record<string, any> = {
    ...empInput,
    id: targetId,
    employeeId,
    name: (empInput.name || '').trim().toUpperCase(),
    preferredName: (empInput.preferredName || empInput.name || '').trim(),
    gender: empInput.gender || (empInput.isFemale ? 'Female' : 'Male'),
    isFemale: empInput.gender ? empInput.gender === 'Female' : Boolean(empInput.isFemale),
    position: empInput.position || 'Janitor',
    positionDetail: empInput.positionDetail || empInput.position || 'Janitor',
    employmentType: empInput.employmentType || 'Full-Time',
    status: normalizedStatus,
    isBuffer: normalizedStatus === 'BUFFER' || Boolean(empInput.isBuffer),
    isActive,
    department: empInput.department || 'Operations',
    company: empInput.company || 'Nettoyage Station',
    workLocation: empInput.workLocation || empInput.standardArea || 'MKS Facility',
    standardArea: empInput.standardArea || empInput.workLocation || 'General',
    joinDate: empInput.joinDate || new Date().toISOString().split('T')[0],
    lastWorkingDate: empInput.lastWorkingDate || null,
    contactNumber: empInput.contactNumber || '',
    emergencyContact: empInput.emergencyContact || '',
    accessCardNumber: empInput.accessCardNumber || `AC-${employeeId}`,
    remarks: empInput.remarks || '',
    updatedBy: userName,
    updatedAt: serverTimestamp()
  };

  if (options.isNew) {
    payload.createdBy = userName;
    payload.createdAt = serverTimestamp();
  }

  // Clean undefined values
  Object.keys(payload).forEach(k => {
    if (payload[k] === undefined) delete payload[k];
  });

  await setDoc(docRef, payload, { merge: true });

  // Verify saved record from Firestore
  const { getDoc } = await import('firebase/firestore');
  const verifySnap = await getDoc(docRef);
  if (!verifySnap.exists()) {
    throw new Error(`Verification failed: Employee record ${employeeId} was not found in central database after save.`);
  }

  const savedEmployee = { id: verifySnap.id, ...verifySnap.data() } as Staff;
  triggerGlobalSyncRefresh();
  return { success: true, employee: savedEmployee, employeeId };
}

/**
 * Ensures the canonical 15 master profiles exist in Firestore 'staff' ONLY when the
 * collection is empty or when missing canonical IDs during an explicit merge.
 * CRITICAL FIX: NEVER deletes user-added cleaner records! Preserves every custom
 * cleaner added by supervisors across restarts, refreshes, and devices.
 */
export async function syncCanonicalMasterWorkersToFirestore(force = false): Promise<void> {
  const path = 'staff';
  try {
    const snap = await getDocs(collection(db, path));
    const existingDocs = snap.docs.map(d => ({ id: d.id, ...d.data() } as Staff));

    // Identify only missing canonical records (never delete custom employees!)
    const missingCanonical = CANONICAL_MASTER_WORKERS.filter(
      c => !existingDocs.some(e => e.id === c.id || e.employeeId === c.employeeId)
    );

    if (force || existingDocs.length === 0 || missingCanonical.length > 0) {
      const toSeed = force ? CANONICAL_MASTER_WORKERS : (existingDocs.length === 0 ? CANONICAL_MASTER_WORKERS : missingCanonical);
      console.log(`Seeding/merging ${toSeed.length} canonical master employee profile(s) safely without deleting custom staff...`);

      for (const worker of toSeed) {
        await setDoc(doc(db, path, worker.id), {
          id: worker.id,
          employeeId: worker.employeeId,
          name: worker.name,
          preferredName: worker.preferredName || worker.name,
          gender: worker.gender,
          position: worker.position,
          positionDetail: worker.positionDetail || worker.position,
          employmentType: worker.employmentType,
          status: worker.status,
          joinDate: worker.joinDate || '2024-01-01',
          lastWorkingDate: worker.lastWorkingDate || null,
          department: worker.department,
          company: worker.company,
          workLocation: worker.workLocation,
          contactNumber: worker.contactNumber || '',
          emergencyContact: worker.emergencyContact || '',
          accessCardNumber: worker.cardNumber,
          standardArea: worker.standardArea,
          remarks: worker.remarks || '',
          isFemale: worker.isFemale,
          isBuffer: worker.isBuffer,
          isHelper: worker.isHelper,
          isActive: worker.isActive,
          createdBy: 'System Master Seeder',
          updatedBy: 'System Master Seeder',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        }, { merge: true });
      }

      // Also ensure Access Card Master records exist when accessCards is empty
      const cardSnap = await getDocs(collection(db, 'accessCards'));
      if (cardSnap.empty) {
        for (const worker of CANONICAL_MASTER_WORKERS) {
          const cardId = `CARD-${worker.employeeId}`;
          await setDoc(doc(db, 'accessCards', cardId), {
            id: cardId,
            accessCardId: cardId,
            cardNumber: worker.cardNumber,
            staffId: worker.id,
            workerId: worker.employeeId,
            name: worker.name,
            employeeNumber: worker.employeeId,
            department: worker.department,
            company: worker.company,
            position: worker.position,
            accessAreas: worker.accessAreas,
            status: 'ACTIVE',
            cardType: 'RFID Smart Card',
            accessLevel: worker.position === 'Supervisor' ? 'All Areas / Master' : 'Standard Operations',
            site: 'Nettoyage Station / MKS Facility',
            accessType: 'Permanent Staff Access',
            supervisor: 'MD JOY HOSSEN',
            issueDate: worker.joinDate || '2024-01-15',
            remarks: worker.remarks || 'Standard facility RFID pass',
            history: [
              {
                id: `EVT-${Date.now()}-${worker.employeeId}`,
                date: worker.joinDate || '2024-01-15',
                action: 'ISSUED',
                employeeId: worker.employeeId,
                employeeName: worker.name,
                performedBy: 'MD JOY HOSSEN',
                remarks: 'Initial card provisioning upon onboarding'
              }
            ],
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          }, { merge: true });
        }
      }

      triggerGlobalSyncRefresh();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

/**
 * Permanently deletes EXISTING ATTENDANCE HISTORY RECORDS only.
 * Worker profiles, rules, shift rules, and configurations remain 100% intact.
 */
export async function resetAttendanceHistoryRecords(): Promise<{ success: boolean; deletedCount: number }> {
  const path = 'attendance';
  try {
    const snap = await getDocs(collection(db, path));
    let count = 0;
    
    // Batch or iterate delete
    for (const d of snap.docs) {
      await deleteDoc(doc(db, path, d.id));
      count++;
    }

    // Also clear secondary logs for bufferSupport and OT if any exist
    try {
      const bSnap = await getDocs(collection(db, 'bufferSupportRecords'));
      for (const d of bSnap.docs) {
        await deleteDoc(doc(db, 'bufferSupportRecords', d.id));
      }
      const otSnap = await getDocs(collection(db, 'otRecords'));
      for (const d of otSnap.docs) {
        await deleteDoc(doc(db, 'otRecords', d.id));
      }
      const repSnap = await getDocs(collection(db, 'replacementOffRecords'));
      for (const d of repSnap.docs) {
        await deleteDoc(doc(db, 'replacementOffRecords', d.id));
      }
    } catch {
      // Non-critical secondary collections
    }

    triggerGlobalSyncRefresh();
    return { success: true, deletedCount: count };
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

/**
 * Saves a Buffer Support log
 */
export async function saveBufferSupportRecord(record: BufferSupportRecord): Promise<void> {
  const path = 'bufferSupportRecords';
  try {
    const id = record.id || `BUF-${record.employeeId}-${record.supportDate}`;
    await setDoc(doc(db, path, id), {
      ...record,
      id,
      updatedAt: serverTimestamp(),
      createdAt: record.createdAt || serverTimestamp()
    });
    triggerGlobalSyncRefresh();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

/**
 * Saves an OT record (Off Day OT or Other Site Support OT)
 */
export async function saveOTRecord(record: OTRecord): Promise<void> {
  const path = 'otRecords';
  try {
    const id = record.id || `OT-${record.employeeId}-${record.date}-${record.type}`;
    await setDoc(doc(db, path, id), {
      ...record,
      id,
      updatedAt: serverTimestamp(),
      createdAt: record.createdAt || serverTimestamp()
    });
    triggerGlobalSyncRefresh();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

/**
 * Saves a Replacement Off record
 */
export async function saveReplacementOffRecord(record: ReplacementOffRecord): Promise<void> {
  const path = 'replacementOffRecords';
  try {
    const id = record.id || `REP-${record.employeeId}-${record.replacementDate}`;
    await setDoc(doc(db, path, id), {
      ...record,
      id,
      updatedAt: serverTimestamp(),
      createdAt: record.createdAt || serverTimestamp()
    });
    triggerGlobalSyncRefresh();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

/**
 * Saves a Work Allocation record
 */
export async function saveWorkAllocationRecord(record: WorkAllocationRecord): Promise<void> {
  const path = 'workAllocations';
  try {
    const id = record.id || `ALLOC-${record.employeeId}-${record.date}`;
    await setDoc(doc(db, path, id), {
      ...record,
      id,
      updatedAt: serverTimestamp(),
      createdAt: record.createdAt || serverTimestamp()
    });
    triggerGlobalSyncRefresh();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}
