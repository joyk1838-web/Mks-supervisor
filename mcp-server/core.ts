import fs from 'node:fs';
import path from 'node:path';
import {
  getApps as getClientApps,
  getApp as getClientApp,
  initializeApp as initializeClientApp,
  type FirebaseApp,
  type FirebaseOptions,
} from 'firebase/app';
import {
  getFirestore as getClientFirestore,
  collection as clientCollection,
  doc as clientDoc,
  getDocs as clientGetDocs,
  addDoc as clientAddDoc,
  setDoc as clientSetDoc,
  updateDoc as clientUpdateDoc,
  type Firestore as ClientFirestore,
} from 'firebase/firestore';
import {
  getApps as getAdminApps,
  getApp as getAdminApp,
  initializeApp as initializeAdminApp,
  cert,
  type App as AdminApp,
} from 'firebase-admin/app';
import {
  getFirestore as getAdminFirestore,
  type Firestore as AdminFirestore,
} from 'firebase-admin/firestore';

export const MCP_PROTOCOL_VERSION = '2025-03-26';
export const MCP_SERVER_INFO = {
  name: 'mks-cleaning-ops-mcp',
  version: '1.0.0',
};

const FALLBACK_FIRESTORE_DATABASE_ID = 'ai-studio-23d41264-d2a4-4f0c-bc0f-cf26b21121bc';

const OPEN_RULES_COLLECTIONS = new Set([
  'tasks',
  'taskTemplates',
  'taskOccurrences',
  'taskShareHistory',
  'taskAuditLogs',
  'operationalAreas',
  'taskCategories',
  'operationalTeams',
  'monthlyWorkPlans',
  'taskLogs',
  'machines',
  'machineChecks',
  'machineInspections',
  'visualMachineInspections',
  'machineMaintenance',
  'machineMaintenanceLogs',
  'clientIssueReports',
  'operationalRequests',
]);

interface FirebaseAppletConfig extends FirebaseOptions {
  firestoreDatabaseId?: string;
}

function loadFirebaseConfig(): FirebaseAppletConfig {
  try {
    const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as FirebaseAppletConfig;
      if (parsed && parsed.projectId) {
        return parsed;
      }
    }
  } catch (err) {
    console.error('[MCP] Failed to read firebase-applet-config.json:', err);
  }

  return {
    apiKey: process.env.VITE_FIREBASE_API_KEY || process.env.FIREBASE_API_KEY || '',
    authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN || process.env.FIREBASE_AUTH_DOMAIN || '',
    projectId: process.env.VITE_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID || 'gen-lang-client-0181657191',
    storageBucket: process.env.VITE_FIREBASE_STORAGE_BUCKET || process.env.FIREBASE_STORAGE_BUCKET || '',
    messagingSenderId: process.env.VITE_FIREBASE_MESSAGING_SENDER_ID || process.env.FIREBASE_MESSAGING_SENDER_ID || '',
    appId: process.env.VITE_FIREBASE_APP_ID || process.env.FIREBASE_APP_ID || '',
    firestoreDatabaseId: process.env.FIREBASE_DATABASE_ID || FALLBACK_FIRESTORE_DATABASE_ID,
  };
}

const firebaseConfig = loadFirebaseConfig();
const rawDbId = firebaseConfig.firestoreDatabaseId;
const firestoreDatabaseId =
  rawDbId && rawDbId.trim() && rawDbId.trim() !== '(default)'
    ? rawDbId.trim()
    : FALLBACK_FIRESTORE_DATABASE_ID;

let adminApp: AdminApp | null = null;
let adminDb: AdminFirestore | null = null;
let adminInitChecked = false;
let clientApp: FirebaseApp | null = null;
let clientDb: ClientFirestore | null = null;

function getAdminDb(): AdminFirestore | null {
  if (adminDb) return adminDb;
  if (getAdminApps().length > 0) {
    adminApp = getAdminApp();
    adminDb = getAdminFirestore(adminApp, firestoreDatabaseId);
    return adminDb;
  }
  if (adminInitChecked) return null;
  adminInitChecked = true;

  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!rawJson || !rawJson.trim()) {
    return null;
  }
  try {
    const parsed = JSON.parse(rawJson);
    adminApp = initializeAdminApp({
      credential: cert(parsed),
      projectId: parsed.project_id || firebaseConfig.projectId || 'gen-lang-client-0181657191',
    });
    adminDb = getAdminFirestore(adminApp, firestoreDatabaseId);
    return adminDb;
  } catch (err) {
    console.error('[MCP] Invalid FIREBASE_SERVICE_ACCOUNT_JSON:', err);
    return null;
  }
}

function getClientDb(): ClientFirestore {
  if (clientDb) return clientDb;
  clientApp = getClientApps().length > 0 ? getClientApp() : initializeClientApp(firebaseConfig);
  clientDb = getClientFirestore(clientApp, firestoreDatabaseId);
  return clientDb;
}

export function getMcpDbMode(): 'admin_sdk' | 'public_client_sdk' {
  return getAdminDb() ? 'admin_sdk' : 'public_client_sdk';
}

function ensureCollectionAccessible(colName: string): void {
  if (getAdminDb()) return;
  if (!OPEN_RULES_COLLECTIONS.has(colName)) {
    throw new Error(
      `Collection "${colName}" requires authenticated access. Set FIREBASE_SERVICE_ACCOUNT_JSON in the MCP server environment to enable full access.`,
    );
  }
}

async function listDocs(colName: string): Promise<Array<Record<string, any> & { id: string }>> {
  ensureCollectionAccessible(colName);
  const aDb = getAdminDb();
  if (aDb) {
    const snap = await aDb.collection(colName).get();
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, any>) }));
  }
  const cDb = getClientDb();
  const snap = await clientGetDocs(clientCollection(cDb, colName));
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, any>) }));
}

async function createDoc(
  colName: string,
  data: Record<string, any>,
  customId?: string,
): Promise<string> {
  ensureCollectionAccessible(colName);
  const aDb = getAdminDb();
  if (aDb) {
    if (customId) {
      await aDb.collection(colName).doc(customId).set(data);
      return customId;
    }
    const ref = await aDb.collection(colName).add(data);
    return ref.id;
  }
  const cDb = getClientDb();
  if (customId) {
    await clientSetDoc(clientDoc(cDb, colName, customId), data);
    return customId;
  }
  const ref = await clientAddDoc(clientCollection(cDb, colName), data);
  return ref.id;
}

async function updateDocById(
  colName: string,
  id: string,
  data: Record<string, any>,
  merge = false,
): Promise<void> {
  ensureCollectionAccessible(colName);
  const aDb = getAdminDb();
  if (aDb) {
    if (merge) {
      await aDb.collection(colName).doc(id).set(data, { merge: true });
    } else {
      await aDb.collection(colName).doc(id).update(data);
    }
    return;
  }
  const cDb = getClientDb();
  if (merge) {
    await clientSetDoc(clientDoc(cDb, colName, id), data, { merge: true });
  } else {
    await clientUpdateDoc(clientDoc(cDb, colName, id), data);
  }
}

function getKlDateTime(): { dateStr: string; timeStr: string; iso: string; year: number } {
  const now = new Date();
  const dateStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kuala_Lumpur',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const timeStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kuala_Lumpur',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now);
  return {
    dateStr,
    timeStr,
    iso: now.toISOString(),
    year: Number(dateStr.slice(0, 4)),
  };
}

function isSafeString(value: unknown, maxLen = 2000): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function isSafeId(value: unknown): string {
  const s = isSafeString(value, 160);
  if (!s || s.includes('/') || s.includes('..')) {
    throw new Error('Invalid document ID.');
  }
  return s;
}

function isIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function sanitizeForJson(value: any): any {
  if (value === null || value === undefined) return value;
  if (typeof value?.toDate === 'function') {
    return value.toDate().toISOString();
  }
  if (Array.isArray(value)) {
    return value.slice(0, 200).map(sanitizeForJson);
  }
  if (typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value)) {
      if (k === 'base64' || k === 'supervisorSignature') continue;
      out[k] = sanitizeForJson(v);
    }
    return out;
  }
  return value;
}

function clampLimit(val: unknown, defaultLimit = 50, maxLimit = 200): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return defaultLimit;
  return Math.min(Math.floor(n), maxLimit);
}

async function writeTaskAudit(entry: {
  templateId: string;
  taskName: string;
  area?: string;
  action: 'CREATE' | 'UPDATE' | 'COMPLETE' | 'RESCHEDULE' | 'ARCHIVE';
  changedBy: string;
  fieldName?: string;
  previousValue?: string;
  newValue?: string;
  details: string;
}): Promise<void> {
  const { dateStr, timeStr, iso } = getKlDateTime();
  await createDoc('taskAuditLogs', {
    ...entry,
    userRole: 'MCP_CLAUDE',
    source: 'MCP_CLAUDE',
    timestamp: iso,
    formattedDate: dateStr,
    formattedTime: timeStr,
  }).catch(() => {});
}

async function writeGeneralAudit(entry: {
  module: string;
  action: string;
  user: string;
  details: string;
  recordId?: string;
}): Promise<void> {
  if (!getAdminDb()) return;
  const { dateStr, timeStr, iso } = getKlDateTime();
  await createDoc('auditLogs', {
    ...entry,
    source: 'MCP_CLAUDE',
    date: dateStr,
    time: timeStr,
    timestamp: iso,
  }).catch(() => {});
}

function computeNextSequentialId(
  docs: Array<Record<string, any>>,
  field: string,
  prefix: string,
  year: number,
): string {
  const pattern = new RegExp(`^${prefix}-${year}-(\\d+)$`, 'i');
  let maxSeq = 0;
  for (const d of docs) {
    const val = String(d[field] || d.id || '');
    const m = val.match(pattern);
    if (m) {
      const seq = Number(m[1]);
      if (seq > maxSeq) maxSeq = seq;
    }
  }
  return `${prefix}-${year}-${String(maxSeq + 1).padStart(4, '0')}`;
}

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, any>;
}

export const MCP_TOOLS: McpToolDefinition[] = [
  {
    name: 'get_system_overview',
    description:
      'Get a live operational summary of MKS Cleaning Operations (tasks, overdue count, client issue reports, areas, machines, and server connection mode).',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'list_tasks',
    description:
      'List scheduled task occurrences from Task Management with optional filters by status, area, dueDate, beforeDate, or frequency.',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', description: 'e.g. pending, due_today, in_progress, completed, verified, overdue' },
        area: { type: 'string', description: 'Case-insensitive substring match on area or location' },
        dueDate: { type: 'string', description: 'Exact date YYYY-MM-DD' },
        beforeDate: { type: 'string', description: 'Tasks with dueDate strictly before YYYY-MM-DD' },
        frequency: { type: 'string', description: 'e.g. daily, weekly, monthly, quarterly' },
        limit: { type: 'number', description: 'Max items to return (default 50, max 200)' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'create_task',
    description: 'Create a new scheduled task occurrence in Task Management.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Task title / name' },
        area: { type: 'string', description: 'Area or location name' },
        category: { type: 'string', description: 'e.g. Washroom, Production, Office, Floor Care' },
        frequency: {
          type: 'string',
          enum: ['when_required', '2x_daily', 'daily', 'weekly', '2x_weekly', 'fortnightly', 'monthly', '2_monthly', 'quarterly', 'half_yearly', 'yearly', 'ad_hoc', 'custom'],
        },
        priority: { type: 'string', enum: ['low', 'medium', 'high', 'urgent'] },
        dueDate: { type: 'string', description: 'Scheduled date YYYY-MM-DD (defaults to today MYT)' },
        dueTime: { type: 'string', description: 'Optional time window, e.g. 09:00 - 11:00' },
        assignedTo: { type: 'string', description: 'Cleaner or team name' },
        instructions: { type: 'string', description: 'Work instructions or remarks' },
        actorName: { type: 'string', description: 'Who requested this action (defaults to MD JOY HOSSEN)' },
      },
      required: ['name', 'area'],
      additionalProperties: false,
    },
  },
  {
    name: 'update_task_status',
    description: 'Update the status, assignee, or remarks of a task occurrence by its ID.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string', description: 'Document ID of the taskOccurrence' },
        status: {
          type: 'string',
          enum: ['pending', 'due_today', 'in_progress', 'completed', 'verified', 'overdue', 'rescheduled', 'cancelled'],
        },
        remarks: { type: 'string', description: 'Optional supervisor remarks' },
        assignedTo: { type: 'string', description: 'Optional updated cleaner/team name' },
        rescheduledDate: { type: 'string', description: 'Optional new date YYYY-MM-DD when status is rescheduled' },
        actorName: { type: 'string', description: 'Defaults to MD JOY HOSSEN' },
      },
      required: ['taskId', 'status'],
      additionalProperties: false,
    },
  },
  {
    name: 'bulk_complete_previous_tasks',
    description:
      'Safely preview or apply one-time LEGACY BULK COMPLETION for uncompleted, non-archived tasks scheduled strictly before the business date. Defaults to confirm=false (preview only). Never invents historical completion dates.',
    inputSchema: {
      type: 'object',
      properties: {
        beforeDate: { type: 'string', description: 'Cutoff date YYYY-MM-DD (defaults to today MYT)' },
        taskIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional subset of eligible task IDs to complete',
        },
        confirm: {
          type: 'boolean',
          description: 'Set true ONLY after user confirms the previewed list. Defaults to false (dry run).',
        },
        actorName: { type: 'string', description: 'Responsible user name (defaults to MD JOY HOSSEN)' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'list_areas_and_inspections',
    description:
      'List operational areas and (when server Admin credentials are enabled) daily area inspection records.',
    inputSchema: {
      type: 'object',
      properties: {
        date: { type: 'string', description: 'Optional businessDate YYYY-MM-DD filter for inspection checks' },
        area: { type: 'string', description: 'Optional case-insensitive area name filter' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'record_area_check',
    description:
      'Record a daily area inspection check in supervisorChecks (requires FIREBASE_SERVICE_ACCOUNT_JSON on server).',
    inputSchema: {
      type: 'object',
      properties: {
        areaName: { type: 'string', description: 'Exact area name, e.g. Main Lobby' },
        zone: { type: 'string', description: 'Zone category, e.g. PRODUCTION, OFFICE, TOILETS, CUSTOM AREAS' },
        status: {
          type: 'string',
          enum: ['clean', 'needs_attention', 'not_clean', 'in_progress', 'issue_fixed'],
        },
        businessDate: { type: 'string', description: 'YYYY-MM-DD (defaults to today MYT)' },
        remarks: { type: 'string', description: 'Inspection remarks or findings' },
        complaint: { type: 'string', description: 'Issue/complaint description if not clean' },
        actionTaken: { type: 'string', description: 'Immediate corrective action taken' },
        cleanerInCharge: { type: 'string', description: 'Assigned cleaner name' },
        supervisorName: { type: 'string', description: 'Defaults to MD JOY HOSSEN' },
      },
      required: ['areaName', 'status'],
      additionalProperties: false,
    },
  },
  {
    name: 'list_client_issues',
    description: 'List Client Issue Reports (CIR-YYYY-XXXX) with optional filters by status, priority, or area.',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', description: 'e.g. Reported, In Progress, Pending Facilities, Resolved, Closed' },
        priority: { type: 'string', description: 'e.g. Low, Medium, High, Critical' },
        area: { type: 'string', description: 'Case-insensitive substring match on area' },
        limit: { type: 'number', description: 'Max items (default 50, max 200)' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'issue_client_report',
    description:
      'Create a new official Client Issue Report (CIR-YYYY-XXXX). Defaults to confirm=false (preview only) so the user can review before issuing.',
    inputSchema: {
      type: 'object',
      properties: {
        area: { type: 'string', description: 'Affected area / location' },
        category: { type: 'string', description: 'e.g. Toilet, Plumbing, Electrical, Aircon, Production, Safety' },
        priority: { type: 'string', enum: ['Low', 'Medium', 'High', 'Critical'] },
        issueTitle: { type: 'string', description: 'Short clear issue title' },
        issueDescription: { type: 'string', description: 'Detailed description of the issue' },
        reportedToPIC: { type: 'string', description: 'Client PIC name (optional)' },
        reportedToDept: { type: 'string', description: 'Client department (e.g. Facilities)' },
        reportedBy: { type: 'string', description: 'Defaults to MD JOY HOSSEN' },
        confirm: {
          type: 'boolean',
          description: 'Set true ONLY after user confirms issuing the report. Defaults to false (preview).',
        },
      },
      required: ['area', 'issueTitle', 'issueDescription'],
      additionalProperties: false,
    },
  },
  {
    name: 'update_client_issue_status',
    description: 'Update the status of an existing Client Issue Report and append a new timeline entry.',
    inputSchema: {
      type: 'object',
      properties: {
        reportId: { type: 'string', description: 'Document ID or CIR-YYYY-XXXX reportId' },
        status: { type: 'string', description: 'New status, e.g. In Progress, Pending Facilities, Resolved, Closed' },
        remarks: { type: 'string', description: 'Timeline update remarks' },
        updatedBy: { type: 'string', description: 'Defaults to MD JOY HOSSEN' },
      },
      required: ['reportId', 'status'],
      additionalProperties: false,
    },
  },
  {
    name: 'list_adhoc_tasks',
    description:
      'List AD-HOC tasks (requires FIREBASE_SERVICE_ACCOUNT_JSON on server).',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', description: 'e.g. NEW, PENDING, ASSIGNED, IN PROGRESS, COMPLETED, VERIFIED' },
        priority: { type: 'string', description: 'e.g. Low, Medium, High, Urgent' },
        limit: { type: 'number', description: 'Max items (default 50, max 200)' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'create_adhoc_task',
    description:
      'Create a new AD-HOC task (ADH-YYYY-XXXX) with initial timeline entry (requires FIREBASE_SERVICE_ACCOUNT_JSON on server).',
    inputSchema: {
      type: 'object',
      properties: {
        taskTitle: { type: 'string', description: 'Title of the AD-HOC task' },
        description: { type: 'string', description: 'Full task description' },
        area: { type: 'string', description: 'Area / location' },
        taskCategory: {
          type: 'string',
          description: 'e.g. Customer Request, Management Request, Additional Cleaning, Deep Cleaning, Emergency Cleaning',
        },
        priority: { type: 'string', enum: ['Low', 'Medium', 'High', 'Urgent'] },
        requestorName: { type: 'string', description: 'Who requested the task' },
        requestorDepartment: { type: 'string', description: 'Department of requestor' },
        assignedTeam: { type: 'string', description: 'Optional cleaner or team assigned' },
        plannedStartDate: { type: 'string', description: 'YYYY-MM-DD (defaults to today MYT)' },
        plannedStartTime: { type: 'string', description: 'HH:mm' },
        remarks: { type: 'string', description: 'Optional remarks' },
        actorName: { type: 'string', description: 'Defaults to MD JOY HOSSEN' },
      },
      required: ['taskTitle', 'area'],
      additionalProperties: false,
    },
  },
];

function toolJson(data: unknown): { content: Array<{ type: 'text'; text: string }> } {
  return {
    content: [{ type: 'text', text: JSON.stringify(sanitizeForJson(data), null, 2) }],
  };
}

export async function executeMcpTool(
  name: string,
  rawArgs: Record<string, any> | undefined,
): Promise<{ content: Array<{ type: 'text'; text: string }>; isError?: boolean }> {
  const args = rawArgs && typeof rawArgs === 'object' ? rawArgs : {};
  const { dateStr: today, timeStr: nowTime, iso: nowIso, year } = getKlDateTime();

  try {
    switch (name) {
      case 'get_system_overview': {
        const [occurrences, issues, areas, machines] = await Promise.all([
          listDocs('taskOccurrences'),
          listDocs('clientIssueReports'),
          listDocs('operationalAreas'),
          listDocs('machines'),
        ]);

        const activeTasks = occurrences.filter((t) => t.status !== 'archived' && !t.isArchived);
        const completedCount = activeTasks.filter((t) => ['completed', 'verified'].includes(String(t.status || '').toLowerCase())).length;
        const overdueCount = activeTasks.filter((t) => {
          const st = String(t.status || '').toLowerCase();
          return !['completed', 'verified', 'cancelled', 'skipped'].includes(st) && t.dueDate && String(t.dueDate) < today;
        }).length;
        const dueTodayCount = activeTasks.filter((t) => String(t.dueDate || '') === today).length;
        const openIssues = issues.filter((i) => !['resolved', 'closed'].includes(String(i.status || '').toLowerCase())).length;

        return toolJson({
          businessDateMYT: today,
          timeMYT: nowTime,
          connectionMode: getMcpDbMode(),
          databaseId: firestoreDatabaseId,
          tasks: {
            totalActive: activeTasks.length,
            dueToday: dueTodayCount,
            overdue: overdueCount,
            completedOrVerified: completedCount,
          },
          clientIssueReports: {
            total: issues.length,
            open: openIssues,
            resolvedOrClosed: issues.length - openIssues,
          },
          operationalAreas: areas.length,
          machines: machines.length,
        });
      }

      case 'list_tasks': {
        const docs = await listDocs('taskOccurrences');
        const statusFilter = isSafeString(args.status, 50).toLowerCase();
        const areaFilter = isSafeString(args.area, 120).toLowerCase();
        const dueDateFilter = isSafeString(args.dueDate, 20);
        const beforeDateFilter = isSafeString(args.beforeDate, 20);
        const freqFilter = isSafeString(args.frequency, 40).toLowerCase();
        const limit = clampLimit(args.limit, 50, 200);

        const filtered = docs
          .filter((t) => t.status !== 'archived' && !t.isArchived)
          .filter((t) => !statusFilter || String(t.status || '').toLowerCase() === statusFilter)
          .filter((t) => !areaFilter || `${t.area || ''} ${t.location || ''}`.toLowerCase().includes(areaFilter))
          .filter((t) => !dueDateFilter || String(t.dueDate || '') === dueDateFilter)
          .filter((t) => !beforeDateFilter || (t.dueDate && String(t.dueDate) < beforeDateFilter))
          .filter((t) => !freqFilter || String(t.frequency || '').toLowerCase() === freqFilter)
          .sort((a, b) => String(b.dueDate || '').localeCompare(String(a.dueDate || '')))
          .slice(0, limit);

        return toolJson({
          count: filtered.length,
          businessDateMYT: today,
          tasks: filtered.map((t) => ({
            id: t.id,
            name: t.name,
            area: t.area || t.location || '',
            category: t.category || '',
            frequency: t.frequency || '',
            priority: t.priority || 'medium',
            status: t.status || 'pending',
            dueDate: t.dueDate || '',
            dueTime: t.dueTime || '',
            assignedTo: t.assignedTo || '',
            legacyBulkCompletion: Boolean(t.legacyBulkCompletion),
            remarks: t.remarks || t.supervisorNote || '',
          })),
        });
      }

      case 'create_task': {
        const taskName = isSafeString(args.name, 200);
        const area = isSafeString(args.area, 160);
        if (!taskName || !area) {
          throw new Error('Both "name" and "area" are required.');
        }
        const dueDate = isSafeString(args.dueDate, 10) || today;
        if (!isIsoDate(dueDate)) {
          throw new Error('dueDate must be formatted as YYYY-MM-DD.');
        }
        const actorName = isSafeString(args.actorName, 120) || 'MD JOY HOSSEN';
        const frequency = isSafeString(args.frequency, 40) || 'daily';
        const priority = isSafeString(args.priority, 20) || 'medium';
        const category = isSafeString(args.category, 80) || 'General Cleaning';
        const assignedTo = isSafeString(args.assignedTo, 160) || 'MKS Cleaning Team';
        const dueTime = isSafeString(args.dueTime, 60);
        const instructions = isSafeString(args.instructions, 1000);

        const taskData = {
          templateId: 'MCP_CUSTOM',
          name: taskName,
          area,
          location: area,
          category,
          frequency,
          taskType: 'custom',
          priority,
          dueDate,
          dueTime,
          status: dueDate === today ? 'due_today' : 'pending',
          assignedTo,
          assignedBy: actorName,
          assignedDate: today,
          instructions,
          createdBy: actorName,
          createdVia: 'MCP_CLAUDE',
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        const id = await createDoc('taskOccurrences', taskData);
        await writeTaskAudit({
          templateId: 'MCP_CUSTOM',
          taskName,
          area,
          action: 'CREATE',
          changedBy: actorName,
          newValue: taskData.status,
          details: `Created task "${taskName}" in ${area} (due ${dueDate}) via Claude MCP.`,
        });

        return toolJson({ ok: true, id, task: { id, ...taskData } });
      }

      case 'update_task_status': {
        const taskId = isSafeId(args.taskId);
        const newStatus = isSafeString(args.status, 40).toLowerCase();
        const allowed = new Set([
          'pending',
          'due_today',
          'in_progress',
          'completed',
          'verified',
          'overdue',
          'rescheduled',
          'cancelled',
        ]);
        if (!allowed.has(newStatus)) {
          throw new Error(`Unsupported status "${newStatus}".`);
        }

        const existing = (await listDocs('taskOccurrences')).find((d) => d.id === taskId);
        if (!existing) {
          throw new Error(`Task occurrence "${taskId}" not found.`);
        }

        const actorName = isSafeString(args.actorName, 120) || 'MD JOY HOSSEN';
        const remarks = isSafeString(args.remarks, 1000);
        const assignedTo = isSafeString(args.assignedTo, 160);
        const rescheduledDate = isSafeString(args.rescheduledDate, 10);

        const updates: Record<string, any> = {
          status: newStatus,
          previousStatus: existing.status || 'pending',
          updatedAt: nowIso,
        };

        if (remarks) {
          updates.remarks = remarks;
          updates.supervisorNote = remarks;
        }
        if (assignedTo) {
          updates.assignedTo = assignedTo;
        }
        if (newStatus === 'rescheduled' && rescheduledDate && isIsoDate(rescheduledDate)) {
          updates.rescheduledDate = rescheduledDate;
          updates.dueDate = rescheduledDate;
        }
        if (newStatus === 'completed') {
          updates.completedDate = today;
          updates.completedTime = nowTime;
          updates.completedBy = actorName;
          updates.completedAt = nowIso;
        }
        if (newStatus === 'verified') {
          updates.verifiedDate = today;
          updates.verifiedBy = actorName;
          updates.verifiedAt = nowIso;
        }

        await updateDocById('taskOccurrences', taskId, updates, true);
        await writeTaskAudit({
          templateId: String(existing.templateId || taskId),
          taskName: String(existing.name || taskId),
          area: String(existing.area || ''),
          action: newStatus === 'completed' ? 'COMPLETE' : newStatus === 'rescheduled' ? 'RESCHEDULE' : 'UPDATE',
          changedBy: actorName,
          fieldName: 'status',
          previousValue: String(existing.status || ''),
          newValue: newStatus,
          details: `Updated status from ${existing.status || 'unknown'} to ${newStatus} via Claude MCP.${remarks ? ` Remarks: ${remarks}` : ''}`,
        });

        return toolJson({ ok: true, taskId, previousStatus: existing.status, newStatus, updates });
      }

      case 'bulk_complete_previous_tasks': {
        const beforeDate = isSafeString(args.beforeDate, 10) || today;
        if (!isIsoDate(beforeDate)) {
          throw new Error('beforeDate must be YYYY-MM-DD.');
        }
        const actorName = isSafeString(args.actorName, 120) || 'MD JOY HOSSEN';
        const confirm = args.confirm === true;
        const selectedIds = Array.isArray(args.taskIds)
          ? new Set(args.taskIds.map((x) => isSafeString(x, 160)).filter(Boolean))
          : null;

        const all = await listDocs('taskOccurrences');
        const excludedStatuses = new Set(['completed', 'verified', 'archived', 'cancelled', 'skipped']);
        const eligible = all.filter((t) => {
          if (t.isArchived) return false;
          const st = String(t.status || '').toLowerCase();
          if (excludedStatuses.has(st)) return false;
          if (!t.dueDate || String(t.dueDate) >= beforeDate) return false;
          if (selectedIds && !selectedIds.has(t.id)) return false;
          return true;
        });

        if (!confirm) {
          return toolJson({
            mode: 'PREVIEW_ONLY',
            message:
              'Preview only — no records were modified. Ask the user to confirm, then call again with confirm=true.',
            cutoffBeforeDate: beforeDate,
            eligibleCount: eligible.length,
            eligibleTasks: eligible.slice(0, 100).map((t) => ({
              id: t.id,
              name: t.name,
              area: t.area || t.location || '',
              dueDate: t.dueDate,
              status: t.status,
              assignedTo: t.assignedTo || '',
            })),
          });
        }

        const updatedIds: string[] = [];
        for (const t of eligible) {
          await updateDocById(
            'taskOccurrences',
            t.id,
            {
              status: 'completed',
              previousStatus: String(t.status || 'pending'),
              legacyBulkCompletion: true,
              completionLabel: 'LEGACY BULK COMPLETION',
              bulkUpdatedDate: `${today} ${nowTime} MYT`,
              bulkUpdatedBy: actorName,
              updatedAt: nowIso,
            },
            true,
          );
          updatedIds.push(t.id);
        }

        if (updatedIds.length > 0) {
          await writeTaskAudit({
            templateId: 'LEGACY_BULK_COMPLETION',
            taskName: `LEGACY BULK COMPLETION (${updatedIds.length} tasks)`,
            action: 'COMPLETE',
            changedBy: actorName,
            fieldName: 'status',
            previousValue: 'mixed_incomplete',
            newValue: 'completed (LEGACY BULK COMPLETION)',
            details: `Bulk completed ${updatedIds.length} previous tasks before ${beforeDate} via Claude MCP. IDs: ${updatedIds.slice(0, 50).join(', ')}`,
          });
        }

        return toolJson({
          mode: 'APPLIED',
          label: 'LEGACY BULK COMPLETION',
          cutoffBeforeDate: beforeDate,
          updatedCount: updatedIds.length,
          updatedBy: actorName,
          updatedAtMYT: `${today} ${nowTime}`,
          taskIds: updatedIds,
        });
      }

      case 'list_areas_and_inspections': {
        const dateFilter = isSafeString(args.date, 10) || today;
        const areaFilter = isSafeString(args.area, 120).toLowerCase();

        const areas = (await listDocs('operationalAreas')).filter(
          (a) => !areaFilter || String(a.name || a.area || '').toLowerCase().includes(areaFilter),
        );

        let inspections: Array<Record<string, any>> = [];
        let inspectionsNote: string | undefined;
        if (getAdminDb()) {
          const allChecks = await listDocs('supervisorChecks');
          inspections = allChecks
            .filter((c) => !dateFilter || String(c.businessDate || '') === dateFilter)
            .filter((c) => !areaFilter || String(c.location || c.areaName || '').toLowerCase().includes(areaFilter))
            .map((c) => ({
              id: c.id,
              areaName: c.location || '',
              zone: c.zone || c.areaType || '',
              businessDate: c.businessDate || '',
              status: c.status || '',
              remarks: c.remarks || '',
              actionTaken: c.actionTaken || '',
              cleanerInCharge: c.cleanerInCharge || '',
              supervisorName: c.supervisorName || '',
            }));
        } else {
          inspectionsNote =
            'Daily inspection records (supervisorChecks) require FIREBASE_SERVICE_ACCOUNT_JSON on the server. Returning operational areas only.';
        }

        return toolJson({
          date: dateFilter,
          areasCount: areas.length,
          areas: areas.map((a) => ({
            id: a.id,
            name: a.name || a.area || a.id,
            zone: a.zone || a.category || '',
          })),
          inspectionsCount: inspections.length,
          inspections,
          ...(inspectionsNote ? { note: inspectionsNote } : {}),
        });
      }

      case 'record_area_check': {
        ensureCollectionAccessible('supervisorChecks');
        const areaName = isSafeString(args.areaName, 160);
        const status = isSafeString(args.status, 40).toLowerCase();
        const allowedStatuses = new Set(['clean', 'needs_attention', 'not_clean', 'in_progress', 'issue_fixed']);
        if (!areaName || !allowedStatuses.has(status)) {
          throw new Error('Valid "areaName" and "status" are required.');
        }

        const businessDate = isSafeString(args.businessDate, 10) || today;
        if (!isIsoDate(businessDate)) {
          throw new Error('businessDate must be YYYY-MM-DD.');
        }
        const zone = isSafeString(args.zone, 80) || 'GENERAL AREAS';
        const remarks = isSafeString(args.remarks, 1000);
        const complaint = status !== 'clean' ? isSafeString(args.complaint, 1000) : '';
        const actionTaken = isSafeString(args.actionTaken, 1000);
        const cleanerInCharge = isSafeString(args.cleanerInCharge, 120);
        const supervisorName = isSafeString(args.supervisorName, 120) || 'MD JOY HOSSEN';
        const areaKey = areaName.toLowerCase().replace(/[^a-z0-9]+/g, '_');
        const docId = `${businessDate}__${areaKey}`;

        const payload = {
          areaType: zone,
          zone,
          location: areaName,
          areaKey,
          businessDate,
          status,
          complaint,
          remarks,
          notes: remarks,
          actionTaken,
          cleanerInCharge,
          supervisorName,
          supervisorId: 'MCP_CLAUDE',
          isSpotCheck: false,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        await updateDocById('supervisorChecks', docId, payload, true);
        await writeGeneralAudit({
          module: 'Area Inspection',
          action: 'CHECK',
          user: supervisorName,
          recordId: docId,
          details: `${businessDate} · ${areaName} [${zone}] -> ${status.toUpperCase()} (via Claude MCP)`,
        });

        return toolJson({ ok: true, id: docId, inspection: payload });
      }

      case 'list_client_issues': {
        const docs = await listDocs('clientIssueReports');
        const statusFilter = isSafeString(args.status, 60).toLowerCase();
        const priorityFilter = isSafeString(args.priority, 30).toLowerCase();
        const areaFilter = isSafeString(args.area, 120).toLowerCase();
        const limit = clampLimit(args.limit, 50, 200);

        const filtered = docs
          .filter((d) => !statusFilter || String(d.status || '').toLowerCase() === statusFilter)
          .filter((d) => !priorityFilter || String(d.priority || '').toLowerCase() === priorityFilter)
          .filter((d) => !areaFilter || String(d.area || '').toLowerCase().includes(areaFilter))
          .sort((a, b) => String(b.reportId || b.date || '').localeCompare(String(a.reportId || a.date || '')))
          .slice(0, limit);

        return toolJson({
          count: filtered.length,
          reports: filtered.map((d) => ({
            id: d.id,
            reportId: d.reportId || d.id,
            date: d.date || '',
            time: d.time || '',
            area: d.area || '',
            category: d.category || '',
            priority: d.priority || 'Medium',
            status: d.status || 'Reported',
            issueTitle: d.issueTitle || '',
            issueDescription: d.issueDescription || '',
            reportedBy: d.reportedBy || '',
            reportedToPIC: d.reportedToPIC || '',
            reportedToDept: d.reportedToDept || '',
            timelineCount: Array.isArray(d.timeline) ? d.timeline.length : 0,
          })),
        });
      }

      case 'issue_client_report': {
        const area = isSafeString(args.area, 160);
        const issueTitle = isSafeString(args.issueTitle, 200);
        const issueDescription = isSafeString(args.issueDescription, 2000);
        if (!area || !issueTitle || !issueDescription) {
          throw new Error('"area", "issueTitle", and "issueDescription" are required.');
        }

        const category = isSafeString(args.category, 80) || 'Facilities';
        const priority = isSafeString(args.priority, 20) || 'Medium';
        const reportedBy = isSafeString(args.reportedBy, 120) || 'MD JOY HOSSEN';
        const reportedToPIC = isSafeString(args.reportedToPIC, 120);
        const reportedToDept = isSafeString(args.reportedToDept, 120) || 'Facilities';
        const confirm = args.confirm === true;

        const existing = await listDocs('clientIssueReports');
        const reportId = computeNextSequentialId(existing, 'reportId', 'CIR', year);

        const newReportData = {
          reportId,
          date: today,
          time: nowTime,
          reportedBy,
          company: 'Nettoyage Station',
          site: 'MKS Instrument',
          area,
          category,
          priority,
          issueTitle,
          issueDescription,
          photos: [],
          driveLink: '',
          reportedToPIC,
          reportedToDept,
          status: 'Reported',
          actionsRequired: [],
          reminderFrequency: '1 Day',
          customReminderDays: 1,
          facilitiesRemarks: '',
          supervisorName: reportedBy,
          supervisorSignature: '',
          clientAckName: '',
          clientAckDept: '',
          timeline: [
            {
              id: `time_${Date.now()}`,
              date: today,
              time: nowTime,
              updatedBy: reportedBy,
              statusTo: 'Reported',
              remarks: 'Issue officially reported to Client Facilities Team (via Claude MCP).',
            },
          ],
          createdAt: nowIso,
          updatedAt: nowIso,
          createdBy: reportedBy,
          createdVia: 'MCP_CLAUDE',
        };

        if (!confirm) {
          return toolJson({
            mode: 'PREVIEW_ONLY',
            message:
              'Preview only — report has NOT been issued yet. Confirm details with the user, then call again with confirm=true.',
            draftReport: newReportData,
          });
        }

        const id = await createDoc('clientIssueReports', newReportData);
        await writeGeneralAudit({
          module: 'ClientIssue',
          action: 'CREATE',
          user: reportedBy,
          recordId: id,
          details: `Reported issue ${reportId}: ${issueTitle} (${area}) via Claude MCP`,
        });

        return toolJson({ ok: true, mode: 'ISSUED', id, reportId, report: newReportData });
      }

      case 'update_client_issue_status': {
        const targetId = isSafeId(args.reportId);
        const newStatus = isSafeString(args.status, 60);
        if (!newStatus) {
          throw new Error('"status" is required.');
        }
        const remarks = isSafeString(args.remarks, 1500) || `Status updated to ${newStatus}`;
        const updatedBy = isSafeString(args.updatedBy, 120) || 'MD JOY HOSSEN';

        const all = await listDocs('clientIssueReports');
        const match = all.find((d) => d.id === targetId || String(d.reportId || '').toUpperCase() === targetId.toUpperCase());
        if (!match) {
          throw new Error(`Client issue report "${targetId}" not found.`);
        }

        const prevTimeline = Array.isArray(match.timeline) ? match.timeline : [];
        const entry = {
          id: `time_${Date.now()}`,
          date: today,
          time: nowTime,
          updatedBy,
          statusFrom: String(match.status || 'Reported'),
          statusTo: newStatus,
          remarks,
        };

        await updateDocById(
          'clientIssueReports',
          match.id,
          {
            status: newStatus,
            timeline: [...prevTimeline, entry],
            updatedAt: nowIso,
          },
          true,
        );

        await writeGeneralAudit({
          module: 'ClientIssue',
          action: 'UPDATE',
          user: updatedBy,
          recordId: match.id,
          details: `${match.reportId || match.id}: ${match.status} -> ${newStatus} (via Claude MCP)`,
        });

        return toolJson({
          ok: true,
          id: match.id,
          reportId: match.reportId || match.id,
          previousStatus: match.status,
          newStatus,
          timelineEntry: entry,
        });
      }

      case 'list_adhoc_tasks': {
        const all = await listDocs('adHocTasks');
        const statusFilter = isSafeString(args.status, 40).toUpperCase();
        const priorityFilter = isSafeString(args.priority, 20).toLowerCase();
        const limit = clampLimit(args.limit, 50, 200);

        const filtered = all
          .filter((t) => !t.isArchived)
          .filter((t) => !statusFilter || String(t.status || '').toUpperCase() === statusFilter)
          .filter((t) => !priorityFilter || String(t.priority || '').toLowerCase() === priorityFilter)
          .sort((a, b) => String(b.requestDate || '').localeCompare(String(a.requestDate || '')))
          .slice(0, limit);

        return toolJson({ count: filtered.length, tasks: filtered });
      }

      case 'create_adhoc_task': {
        ensureCollectionAccessible('adHocTasks');
        const taskTitle = isSafeString(args.taskTitle, 200);
        const area = isSafeString(args.area, 160);
        if (!taskTitle || !area) {
          throw new Error('"taskTitle" and "area" are required.');
        }

        const actorName = isSafeString(args.actorName, 120) || 'MD JOY HOSSEN';
        const existing = await listDocs('adHocTasks');
        const adHocId = computeNextSequentialId(existing, 'adHocId', 'ADH', year);

        const taskData = {
          adHocId,
          requestDate: today,
          requestTime: nowTime,
          requestorName: isSafeString(args.requestorName, 120) || actorName,
          requestorDepartment: isSafeString(args.requestorDepartment, 120) || 'Operations',
          customerDepartment: isSafeString(args.requestorDepartment, 120) || 'MKS Instrument',
          taskTitle,
          description: isSafeString(args.description, 2000) || taskTitle,
          area,
          taskCategory: isSafeString(args.taskCategory, 80) || 'Additional Cleaning',
          priority: isSafeString(args.priority, 20) || 'Medium',
          assignedSupervisor: actorName,
          assignedTeam: isSafeString(args.assignedTeam, 160),
          plannedStartDate: isSafeString(args.plannedStartDate, 10) || today,
          plannedStartTime: isSafeString(args.plannedStartTime, 20) || nowTime,
          status: args.assignedTeam ? 'ASSIGNED' : 'NEW',
          remarks: isSafeString(args.remarks, 1500),
          timeline: [
            {
              id: `tl_${Date.now()}`,
              event: 'Task Created',
              details: `Created ${adHocId}: ${taskTitle} via Claude MCP`,
              user: actorName,
              status: args.assignedTeam ? 'ASSIGNED' : 'NEW',
              date: today,
              time: nowTime,
            },
          ],
          createdBy: actorName,
          updatedBy: actorName,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        await createDoc('adHocTasks', taskData, adHocId);
        await writeGeneralAudit({
          module: 'AdHoc',
          action: 'CREATE',
          user: actorName,
          recordId: adHocId,
          details: `Created ${adHocId}: ${taskTitle} via Claude MCP`,
        });

        return toolJson({ ok: true, id: adHocId, task: taskData });
      }

      default:
        return {
          isError: true,
          content: [{ type: 'text', text: `Unknown tool: ${name}` }],
        };
    }
  } catch (err: any) {
    return {
      isError: true,
      content: [
        {
          type: 'text',
          text: `Tool error (${name}): ${err?.message || String(err)}`,
        },
      ],
    };
  }
}

export interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, any>;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: any;
  error?: { code: number; message: string; data?: any };
}

export async function handleMcpJsonRpc(message: JsonRpcRequest): Promise<JsonRpcResponse | null> {
  if (!message || typeof message !== 'object' || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    return {
      jsonrpc: '2.0',
      id: message?.id ?? null,
      error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request.' },
    };
  }

  const isNotification = message.id === undefined;
  const id = message.id ?? null;

  switch (message.method) {
    case 'initialize': {
      const requestedVersion = typeof message.params?.protocolVersion === 'string'
        ? message.params.protocolVersion
        : MCP_PROTOCOL_VERSION;
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: requestedVersion,
          capabilities: {
            tools: {
              listChanged: false,
            },
          },
          serverInfo: MCP_SERVER_INFO,
        },
      };
    }

    case 'notifications/initialized':
    case 'notifications/cancelled':
      return null;

    case 'ping':
      return { jsonrpc: '2.0', id, result: {} };

    case 'tools/list':
      return {
        jsonrpc: '2.0',
        id,
        result: {
          tools: MCP_TOOLS,
        },
      };

    case 'tools/call': {
      const toolName = String(message.params?.name || '');
      if (!toolName) {
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: 'Missing tool name in params.name.' },
        };
      }
      const toolArgs = message.params?.arguments;
      const result = await executeMcpTool(toolName, toolArgs);
      if (isNotification) return null;
      return {
        jsonrpc: '2.0',
        id,
        result,
      };
    }

    default:
      if (isNotification) return null;
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Method not found: ${message.method}` },
      };
  }
}
