import { format } from 'date-fns';
import { OFFICIAL_MKS_SOW_TASKS, AVAILABLE_FUTURE_AREAS } from '../constants/mksSowTasks';
import { BRAND } from '../constants/brand';
import {
  SupervisorCheck,
  SupervisorCheckStatus,
  SystemConfig
} from '../types';
import { AreaItem } from '../types/taskMaster';
import {
  saveDocumentVerified,
  addDocumentVerified,
  deleteDocumentVerified,
  serverTimestamp,
  toDate
} from './db';
import { getSystemToday } from '../utils/timezone';
import { auth } from '../lib/firebase';

export interface FacilityAreaItem {
  key: string;
  name: string;
  zone: string;
  source: 'sow' | 'future' | 'custom';
}

const ZONE_ORDER = [
  'MAIN LOBBY',
  'EMPLOYEE LOBBY',
  'OFFICE AREA',
  'CONFERENCE & TRAINING',
  'CANTEEN AREA',
  'PRODUCTION AREA',
  'CORRIDORS',
  'TOILETS',
  'GYM & SUPPORT',
  'SECURITY & EXTERNAL',
  'CUSTOM AREAS'
];

export function normalizeAreaZone(rawSection: string, areaName: string): string {
  const s = (rawSection || '').trim().toUpperCase();
  const a = (areaName || '').trim().toUpperCase();

  if (s === 'TOILETS' || a.includes('TOILET')) return 'TOILETS';
  if (s === 'PRODUCTION AREA') return 'PRODUCTION AREA';
  if (s === 'CORRIDORS') return 'CORRIDORS';
  if (s === 'CANTEEN AREA') return 'CANTEEN AREA';
  if (s === 'MAIN LOBBY' || s === 'EMPLOYEE LOBBY') {
    if (a.includes('CONFERENCE')) return 'CONFERENCE & TRAINING';
    return s;
  }
  if (
    s.startsWith('CONFERENCE ROOM') ||
    s.startsWith('WH CONFERENCE') ||
    s.startsWith('TRAINING ROOM') ||
    a.includes('CONFERENCE') ||
    a.includes('BOARD ROOM') ||
    a.includes('VISITOR ROOM') ||
    a.includes('TRAINING ROOM')
  ) {
    return 'CONFERENCE & TRAINING';
  }
  if (
    s.includes('SECURITY') ||
    s === 'EXTERNAL AREA' ||
    s === 'EXTERNAL & PARKING' ||
    a.includes('PARKING') ||
    a.includes('SPORTS')
  ) {
    return 'SECURITY & EXTERNAL';
  }
  if (
    s === 'GYM ROOM' ||
    s.startsWith('PASSENGER LIFT') ||
    s === 'WH OFFICE' ||
    s === 'METROLOGY QC' ||
    s === 'MAINTENANCE ROOM' ||
    s === 'FACILITIES ROOM'
  ) {
    return 'GYM & SUPPORT';
  }
  if (s === 'OFFICE AREA') return 'OFFICE AREA';
  return s || 'CUSTOM AREAS';
}

export function buildFacilityAreaCatalog(
  operationalAreas: AreaItem[] = [],
  config?: SystemConfig | null
): FacilityAreaItem[] {
  const seen = new Set<string>();
  const items: FacilityAreaItem[] = [];

  const pushArea = (name: string, rawSection: string, source: FacilityAreaItem['source']) => {
    const cleanName = (name || '').trim();
    if (!cleanName) return;
    const norm = cleanName.toLowerCase();
    if (seen.has(norm)) return;
    seen.add(norm);
    items.push({
      key: norm.replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 64),
      name: cleanName,
      zone: normalizeAreaZone(rawSection, cleanName),
      source
    });
  };

  // 1. All official MKS SOW areas (preserve exact naming)
  for (const task of OFFICIAL_MKS_SOW_TASKS) {
    pushArea(task.area, task.section, 'sow');
  }

  // 2. Additional facility zones from Master SOW catalog
  for (const futureArea of AVAILABLE_FUTURE_AREAS) {
    pushArea(futureArea, 'EXTERNAL & PARKING', 'future');
  }

  // 3. Dynamic custom operational areas saved in Firestore
  for (const oa of operationalAreas) {
    if (oa && !oa.isArchived && oa.name) {
      pushArea(oa.name, oa.zone || oa.building || 'CUSTOM AREAS', 'custom');
    }
  }

  // 4. Config custom areas if not already represented
  for (const cfgArea of config?.areas || []) {
    if (cfgArea) {
      pushArea(cfgArea, 'CUSTOM AREAS', 'custom');
    }
  }

  return items.sort((a, b) => {
    const zA = ZONE_ORDER.indexOf(a.zone);
    const zB = ZONE_ORDER.indexOf(b.zone);
    const rankA = zA === -1 ? 99 : zA;
    const rankB = zB === -1 ? 99 : zB;
    if (rankA !== rankB) return rankA - rankB;
    return a.name.localeCompare(b.name);
  });
}

export function getCheckBusinessDate(check: Partial<SupervisorCheck>): string {
  if (check.businessDate && /^\d{4}-\d{2}-\d{2}$/.test(check.businessDate)) {
    return check.businessDate;
  }
  return format(toDate(check.createdAt), 'yyyy-MM-dd');
}

export function sanitizeAreaCheckDocId(dateStr: string, areaName: string): string {
  const cleanKey = areaName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 64);
  return `${dateStr}__${cleanKey}`;
}

export interface SaveAreaCheckInput {
  areaName: string;
  zone: string;
  status: SupervisorCheckStatus;
  businessDate?: string;
  complaint?: string;
  remarks?: string;
  actionTaken?: string;
  cleanerInCharge?: string;
  supervisorName?: string;
  existingDocId?: string;
  isSpotCheck?: boolean;
  qualityChecklist?: SupervisorCheck['qualityChecklist'];
  photos?: string[];
}

export async function saveDailyAreaInspection(
  input: SaveAreaCheckInput,
  config?: SystemConfig | null
): Promise<string> {
  const businessDate = input.businessDate || getSystemToday();
  const supervisorName =
    input.supervisorName?.trim() ||
    auth.currentUser?.displayName ||
    config?.supervisorName ||
    config?.signature?.name ||
    BRAND.supervisorName;

  const docId =
    input.existingDocId ||
    (input.isSpotCheck ? undefined : sanitizeAreaCheckDocId(businessDate, input.areaName));

  const remarksText = (input.remarks || '').trim();
  const payload = {
    areaType: input.zone,
    zone: input.zone,
    location: input.areaName.trim(),
    areaKey: input.areaName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_'),
    businessDate,
    status: input.status,
    complaint: input.status !== SupervisorCheckStatus.CLEAN ? (input.complaint || '').trim() : '',
    remarks: remarksText,
    notes: remarksText, // backward compatibility for report exports
    actionTaken: (input.actionTaken || '').trim(),
    cleanerInCharge: (input.cleanerInCharge || '').trim(),
    supervisorName,
    supervisorId: auth.currentUser?.uid || 'SUPERVISOR',
    isSpotCheck: Boolean(input.isSpotCheck),
    ...(input.qualityChecklist ? { qualityChecklist: input.qualityChecklist } : {}),
    ...(input.photos ? { photos: input.photos } : {}),
    updatedAt: serverTimestamp()
  };

  if (docId) {
    const res = await saveDocumentVerified(
      'supervisorChecks',
      docId,
      {
        ...payload,
        createdAt: serverTimestamp()
      },
      {
        module: 'Area Inspection',
        action: input.existingDocId ? 'UPDATE' : 'CHECK',
        user: supervisorName,
        details: `${businessDate} · ${input.areaName} [${input.zone}] -> ${input.status.toUpperCase()}`
      }
    );
    return res.id;
  }

  const res = await addDocumentVerified(
    'supervisorChecks',
    {
      ...payload,
      createdAt: serverTimestamp()
    },
    {
      module: 'Area Inspection',
      action: 'CREATE',
      user: supervisorName,
      details: `${businessDate} · ${input.areaName} -> ${input.status.toUpperCase()}`
    }
  );
  return res.id;
}

export async function addCustomFacilityArea(
  name: string,
  zone: string = 'CUSTOM AREAS',
  actorName?: string
): Promise<string> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('Area name is required.');
  const res = await addDocumentVerified(
    'operationalAreas',
    {
      name: trimmed,
      zone: zone.trim() || 'CUSTOM AREAS',
      isArchived: false,
      createdAt: serverTimestamp()
    },
    {
      module: 'Area Inspection',
      action: 'CREATE',
      user: actorName || BRAND.supervisorName,
      details: `Added daily inspection area "${trimmed}" under ${zone}`
    }
  );
  return res.id;
}

export async function deleteAreaCheckRecord(
  docId: string,
  areaName: string,
  actorName?: string
): Promise<void> {
  await deleteDocumentVerified('supervisorChecks', docId, {
    module: 'Area Inspection',
    action: 'DELETE',
    user: actorName || BRAND.supervisorName,
    details: `Deleted check log for ${areaName} (${docId})`
  });
}
