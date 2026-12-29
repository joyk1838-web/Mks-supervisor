import { getMessaging, getToken, onMessage, isSupported, MessagePayload } from 'firebase/messaging';
import { User } from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { addDays, endOfWeek, format, parseISO, startOfWeek } from 'date-fns';
import app, { db, auth } from '../lib/firebase';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  ReminderCategory,
  ReminderRecord,
  PushDeviceRecord,
  NotificationDeliveryLog,
  NotificationSettingsConfig,
  AdHocTask,
  CustomerComplaint,
  OperationalRequest,
  Machine,
  GroomingCheckRecord,
  CleaningActivityRecord,
  ToolboxBriefingRecord,
  WeeklyPptRecord,
  IsoDocumentRecord,
  InternalIssue,
  InventoryItemRecord,
  StockRequisitionRecord,
  MonthlyInventoryReportRecord,
  DocumentRenewalRecord,
  UserRole
} from '../types';
import { TaskOccurrence } from '../types/taskMaster';
import { getSystemToday, getSystemTime } from '../utils/timezone';
import { getDeviceType } from '../utils/device';
import { cleanFirestoreData, saveDocumentVerified, addDocumentVerified } from './db';

export const REMINDER_CATEGORIES: Array<{ id: ReminderCategory; label: string; route: string }> = [
  { id: 'DAILY_TASK', label: 'Task Due', route: '/tasks' },
  { id: 'TASK_OVERDUE', label: 'Task Overdue', route: '/tasks' },
  { id: 'AD_HOC_TASK', label: 'AD-HOC Task Pending', route: '/ad-hoq' },
  { id: 'CUSTOMER_COMPLAINT', label: 'Customer Complaint Follow-up', route: '/complaints' },
  { id: 'REQUEST_MANAGEMENT', label: 'Management Request Follow-up', route: '/request-management' },
  { id: 'TRAINING', label: 'Employee Training Due', route: '/training' },
  { id: 'INSPECTION', label: 'Machine Inspection Due', route: '/visual-machine-inspection' },
  { id: 'INVENTORY_LOW_STOCK', label: 'Inventory Low Stock', route: '/request-management' },
  { id: 'ATTENDANCE', label: 'Attendance Issue', route: '/attendance' },
  { id: 'MONTHLY_TASK', label: 'Monthly Work Plan Due', route: '/tasks' },
  { id: 'AUDIT_REVIEW', label: 'Weekly Client Report Due', route: '/client-report-center' },
  { id: 'CORRECTIVE_ACTION', label: 'Corrective Action Follow-up', route: '/system-improvement' },
  { id: 'WEEKLY_PERIODIC_TASK', label: 'Weekly / Periodic Task', route: '/tasks' },
  { id: 'FOLLOW_UP', label: 'General Follow-Up Reminder', route: '/reminders' },
  { id: 'CUSTOM_SUPERVISOR', label: 'Custom Supervisor Reminder', route: '/reminders' }
];

export const DEFAULT_ENABLED_CATEGORIES: Record<ReminderCategory, boolean> = {
  DAILY_TASK: true,
  TASK_OVERDUE: true,
  AD_HOC_TASK: true,
  CUSTOMER_COMPLAINT: true,
  REQUEST_MANAGEMENT: true,
  TRAINING: true,
  INSPECTION: true,
  INVENTORY_LOW_STOCK: true,
  ATTENDANCE: true,
  MONTHLY_TASK: true,
  AUDIT_REVIEW: true,
  CORRECTIVE_ACTION: true,
  WEEKLY_PERIODIC_TASK: true,
  FOLLOW_UP: true,
  CUSTOM_SUPERVISOR: true
};

export interface PushSupportStatus {
  supported: boolean;
  permission: NotificationPermission | 'unsupported';
  isIos: boolean;
  isStandalonePwa: boolean;
  needsIosHomeScreenInstall: boolean;
  vapidConfigured: boolean;
  reason?: string;
}

export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
    Boolean((window.navigator as any).standalone);
}

export async function getVapidKey(): Promise<string> {
  const envVapid = (import.meta as any).env?.VITE_FIREBASE_VAPID_KEY || '';
  if (envVapid && envVapid.trim().length > 10) {
    return envVapid.trim();
  }
  try {
    const snap = await getDoc(doc(db, 'configs', 'pushConfig'));
    if (snap.exists() && snap.data()?.vapidKey) {
      return String(snap.data().vapidKey).trim();
    }
  } catch {
    // Non-blocking fallback
  }
  return '';
}

export async function getPushSupportStatus(): Promise<PushSupportStatus> {
  const isIos = isIosDevice();
  const standalone = isStandalonePwa();
  const hasNotificationApi = typeof window !== 'undefined' && 'Notification' in window;
  const permission: NotificationPermission | 'unsupported' = hasNotificationApi
    ? Notification.permission
    : 'unsupported';

  let fcmSupported = false;
  try {
    fcmSupported = await isSupported();
  } catch {
    fcmSupported = false;
  }

  const vapidKey = await getVapidKey();
  const needsIosHomeScreenInstall = isIos && !standalone;

  let reason: string | undefined;
  if (!hasNotificationApi) {
    reason = 'Browser does not support the Web Notification API.';
  } else if (needsIosHomeScreenInstall) {
    reason = 'On iPhone/iPad, Web Push requires installing this site via Safari "Share -> Add to Home Screen" and opening it from the Home Screen icon over HTTPS.';
  } else if (!fcmSupported) {
    reason = 'Firebase Cloud Messaging is not supported in this browser context (requires HTTPS and Service Worker support).';
  } else if (!vapidKey) {
    reason = 'VITE_FIREBASE_VAPID_KEY is not configured yet.';
  }

  return {
    supported: hasNotificationApi && fcmSupported && !needsIosHomeScreenInstall,
    permission,
    isIos,
    isStandalonePwa: standalone,
    needsIosHomeScreenInstall,
    vapidConfigured: Boolean(vapidKey),
    reason
  };
}

function detectDeviceName(): string {
  if (typeof navigator === 'undefined') return 'Unknown Browser';
  const ua = navigator.userAgent;
  const isIos = isIosDevice();
  const standalone = isStandalonePwa();
  if (isIos) return standalone ? 'iPhone / iPad PWA' : 'iOS Safari Browser';
  if (/Android/i.test(ua)) return 'Android Mobile Chrome';
  if (/Edg\//i.test(ua)) return 'Microsoft Edge Desktop';
  if (/Chrome/i.test(ua)) return 'Google Chrome Desktop';
  if (/Safari/i.test(ua)) return 'Safari Desktop';
  return `${getDeviceType()} Browser`;
}

function sanitizeDocKey(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
}

/**
 * Registers the Firebase Messaging Service Worker with runtime config from firebase-applet-config.json
 */
export async function registerMessagingServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  const params = new URLSearchParams({
    apiKey: firebaseConfig.apiKey || '',
    authDomain: firebaseConfig.authDomain || '',
    projectId: firebaseConfig.projectId || '',
    storageBucket: firebaseConfig.storageBucket || '',
    messagingSenderId: firebaseConfig.messagingSenderId || '',
    appId: firebaseConfig.appId || ''
  });
  const swUrl = `/firebase-messaging-sw.js?${params.toString()}`;
  const registration = await navigator.serviceWorker.register(swUrl, { scope: '/' });
  await navigator.serviceWorker.ready;
  return registration;
}

/**
 * Requests browser notification permission, retrieves the FCM registration token,
 * and saves/updates the device record in Firestore `pushDevices`.
 */
export async function requestPushPermissionAndRegisterToken(
  user: User,
  options: { promptIfDefault?: boolean } = { promptIfDefault: true }
): Promise<{
  ok: boolean;
  permission: NotificationPermission | 'unsupported';
  token?: string;
  deviceId?: string;
  missingCredential?: string;
  error?: string;
}> {
  const status = await getPushSupportStatus();

  if (status.permission === 'unsupported') {
    return { ok: false, permission: 'unsupported', error: status.reason };
  }

  if (status.needsIosHomeScreenInstall) {
    return { ok: false, permission: status.permission, error: status.reason };
  }

  let permission: NotificationPermission = status.permission;
  if (permission === 'default' && options.promptIfDefault) {
    permission = await Notification.requestPermission();
  }

  if (permission !== 'granted') {
    return {
      ok: false,
      permission,
      error: permission === 'denied'
        ? 'Notification permission was blocked by browser settings. Enable notifications for this site to receive alerts.'
        : 'Notification permission has not been granted yet.'
    };
  }

  const vapidKey = await getVapidKey();
  if (!vapidKey) {
    return {
      ok: false,
      permission,
      missingCredential: 'VITE_FIREBASE_VAPID_KEY',
      error: 'Permission granted, but VITE_FIREBASE_VAPID_KEY is missing. Add your Firebase Cloud Messaging Web Push certificate key in environment variables to generate an FCM registration token.'
    };
  }

  const fcmOk = await isSupported();
  if (!fcmOk) {
    return {
      ok: false,
      permission,
      error: 'Firebase Cloud Messaging is unavailable in this browser environment (requires HTTPS & Service Worker).'
    };
  }

  try {
    const swReg = await registerMessagingServiceWorker();
    const messaging = getMessaging(app);
    const token = await getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: swReg || undefined
    });

    if (!token) {
      return {
        ok: false,
        permission,
        error: 'FCM did not return a registration token. Check VAPID key and Service Worker status.'
      };
    }

    const deviceId = `${user.uid}_${sanitizeDocKey(token.slice(0, 20))}`;
    const deviceRecord: PushDeviceRecord = {
      id: deviceId,
      uid: user.uid,
      email: user.email || '',
      displayName: user.displayName || 'Supervisor',
      token,
      deviceName: detectDeviceName(),
      deviceType: getDeviceType(),
      platform: typeof navigator !== 'undefined' ? navigator.platform : 'web',
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 180) : '',
      isStandalonePwa: isStandalonePwa(),
      isActive: true,
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdAt: serverTimestamp()
    };

    await setDoc(doc(db, 'pushDevices', deviceId), cleanFirestoreData(deviceRecord), { merge: true });

    // Persist local token reference only for quick unregister on this browser (central source remains Firestore)
    try {
      sessionStorage.setItem('mks_fcm_device_id', deviceId);
    } catch {
      // ignore storage restrictions
    }

    return { ok: true, permission, token, deviceId };
  } catch (err: any) {
    return {
      ok: false,
      permission,
      error: err?.message || 'Failed to obtain FCM registration token.'
    };
  }
}

export async function deactivateDeviceToken(deviceId: string): Promise<void> {
  await updateDoc(doc(db, 'pushDevices', deviceId), {
    isActive: false,
    updatedAt: serverTimestamp()
  });
}

export async function listenForegroundMessages(
  onPayload: (payload: MessagePayload) => void
): Promise<() => void> {
  try {
    const supported = await isSupported();
    if (!supported) return () => {};
    const messaging = getMessaging(app);
    return onMessage(messaging, (payload) => {
      onPayload(payload);
    });
  } catch {
    return () => {};
  }
}

export async function getOrCreateNotificationSettings(uid: string): Promise<NotificationSettingsConfig> {
  const ref = doc(db, 'notificationSettings', uid);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    return { id: snap.id, ...snap.data() } as NotificationSettingsConfig;
  }
  const initial: NotificationSettingsConfig = {
    id: uid,
    uid,
    pushEnabled: true,
    inAppSoundEnabled: true,
    quietHoursEnabled: false,
    quietHoursStart: '22:00',
    quietHoursEnd: '06:30',
    dailySummaryEnabled: true,
    dailySummaryTime: '08:00',
    enabledCategories: { ...DEFAULT_ENABLED_CATEGORIES },
    updatedAt: serverTimestamp()
  };
  await setDoc(ref, cleanFirestoreData(initial), { merge: true });
  return initial;
}

export async function saveNotificationSettings(settings: NotificationSettingsConfig): Promise<void> {
  await setDoc(
    doc(db, 'notificationSettings', settings.uid),
    cleanFirestoreData({ ...settings, updatedAt: serverTimestamp() }),
    { merge: true }
  );
}

export async function saveReminderVerified(
  input: Partial<ReminderRecord>,
  isNew: boolean,
  userName = 'MD JOY HOSSEN'
): Promise<ReminderRecord> {
  const year = new Date().getFullYear();
  const suffix = String(Date.now()).slice(-4);
  const id = input.id || `REM-${year}-${suffix}`;
  const reminderId = input.reminderId || id;
  const payload: Partial<ReminderRecord> = {
    ...input,
    id,
    reminderId,
    isActive: input.isActive !== false,
    isCompleted: Boolean(input.isCompleted),
    timingOption: input.timingOption || 'AT_TIME',
    repeatOption: input.repeatOption || 'ONCE',
    channel: input.channel || 'BOTH',
    priority: input.priority || 'medium',
    dueDate: input.dueDate || getSystemToday(),
    dueTime: input.dueTime || '09:00',
    createdBy: input.createdBy || userName
  };

  if (isNew) {
    const res = await addDocumentVerified<ReminderRecord>('reminders', payload, {
      customId: id,
      module: 'ReminderCenter',
      user: userName,
      details: `Scheduled reminder "${payload.title}" for ${payload.dueDate} ${payload.dueTime}`
    });
    return res.data;
  }

  const res = await saveDocumentVerified<ReminderRecord>('reminders', id, payload, {
    module: 'ReminderCenter',
    action: 'UPDATE',
    user: userName,
    details: `Updated reminder ${reminderId}: ${payload.title}`
  });
  return res.data;
}

export async function getPushServerStatus(): Promise<{
  adminConfigured: boolean;
  schedulerActive: boolean;
  missing: string[];
  reason?: string;
}> {
  try {
    const res = await fetch('/api/push/status');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (err: any) {
    return {
      adminConfigured: false,
      schedulerActive: false,
      missing: ['FIREBASE_SERVICE_ACCOUNT_JSON'],
      reason: err?.message || 'Unable to query backend push status'
    };
  }
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  try {
    const token = await auth.currentUser?.getIdToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  } catch {
    // ignore
  }
  return headers;
}

async function recordClientConfigMissingLog(params: {
  title: string;
  body: string;
  category: string;
  targetRoute?: string;
  reminderId?: string;
  dedupeKey: string;
  errorMessage?: string;
}) {
  try {
    const id = `NOTIF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    await setDoc(doc(db, 'notificationHistory', id), cleanFirestoreData({
      id,
      reminderId: params.reminderId || '',
      dedupeKey: params.dedupeKey,
      title: params.title,
      body: params.body,
      category: params.category,
      targetRoute: params.targetRoute || '/reminders',
      status: 'CONFIG_MISSING',
      sentCount: 0,
      failedCount: 0,
      missingConfig: ['FIREBASE_SERVICE_ACCOUNT_JSON'],
      errorMessage: params.errorMessage || 'FIREBASE_SERVICE_ACCOUNT_JSON is not configured on the server.',
      createdDate: getSystemToday(),
      createdTime: getSystemTime(),
      deliveredAt: serverTimestamp()
    }));
  } catch {
    // non-blocking
  }
}

export async function sendPushNotificationViaServer(params: {
  uid?: string;
  title: string;
  body: string;
  category: ReminderCategory | string;
  targetRoute?: string;
  reminderId?: string;
  dedupeKey?: string;
}): Promise<{
  ok: boolean;
  status: string;
  sentCount: number;
  failedCount: number;
  missing?: string[];
  error?: string;
}> {
  const dedupeKey =
    params.dedupeKey ||
    `${params.category}_${params.reminderId || 'MANUAL'}_${getSystemToday()}_${getSystemTime().slice(0, 4)}`;

  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/push/send', {
      method: 'POST',
      headers,
      body: JSON.stringify({ ...params, dedupeKey })
    });
    const json = await res.json();
    if (json?.status === 'CONFIG_MISSING') {
      await recordClientConfigMissingLog({
        ...params,
        dedupeKey,
        errorMessage: json.error
      });
    }
    return json;
  } catch (err: any) {
    return {
      ok: false,
      status: 'FAILED',
      sentCount: 0,
      failedCount: 0,
      error: err?.message || 'Network error calling /api/push/send'
    };
  }
}

export async function sendTestPushNotification(uid?: string): Promise<{
  ok: boolean;
  status: string;
  sentCount: number;
  failedCount: number;
  missing?: string[];
  error?: string;
}> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/push/test', {
      method: 'POST',
      headers,
      body: JSON.stringify({ uid })
    });
    const json = await res.json();
    if (json?.status === 'CONFIG_MISSING') {
      await recordClientConfigMissingLog({
        title: 'MKS Ops — Test Notification',
        body: 'Test FCM push dispatch check.',
        category: 'CUSTOM_SUPERVISOR',
        targetRoute: '/reminders',
        dedupeKey: `TEST_CFG_${Date.now()}`,
        errorMessage: json.error
      });
    }
    return json;
  } catch (err: any) {
    return {
      ok: false,
      status: 'FAILED',
      sentCount: 0,
      failedCount: 0,
      error: err?.message || 'Failed to invoke /api/push/test'
    };
  }
}

export interface LiveOperationalAlert {
  id: string;
  category: ReminderCategory;
  severity: 'urgent' | 'high' | 'medium';
  title: string;
  description: string;
  dueDate: string;
  route: string;
  badge: string;
  relatedRecordId?: string;
}

/**
 * Computes real-time actionable alerts directly from live Firestore collections
 * (zero duplicate/fake data).
 */
export function computeLiveOperationalAlerts(params: {
  effectiveRole?: UserRole;
  occurrences?: TaskOccurrence[];
  adHocTasks?: AdHocTask[];
  complaints?: CustomerComplaint[];
  requests?: OperationalRequest[];
  machines?: Machine[];
  hasTodayAttendance?: boolean;
  uncheckedAreasToday?: number;
  areaIssuesToday?: number;
  groomingChecks?: GroomingCheckRecord[];
  cleaningActivities?: CleaningActivityRecord[];
  toolboxBriefings?: ToolboxBriefingRecord[];
  weeklyPptRecords?: WeeklyPptRecord[];
  isoDocuments?: IsoDocumentRecord[];
  internalIssues?: InternalIssue[];
  inventoryItems?: InventoryItemRecord[];
  stockRequisitions?: StockRequisitionRecord[];
  monthlyInventoryReports?: MonthlyInventoryReportRecord[];
  documentRenewals?: DocumentRenewalRecord[];
}): LiveOperationalAlert[] {
  const alerts: LiveOperationalAlert[] = [];
  const today = getSystemToday();
  const isClient = params.effectiveRole === 'CLIENT';
  const isCleaner = params.effectiveRole === 'CLEANER';

  let weekStart = today;
  let weekEnd = today;
  let thursdayStr = today;
  try {
    const parsed = parseISO(today);
    const mon = startOfWeek(parsed, { weekStartsOn: 1 });
    const sun = endOfWeek(parsed, { weekStartsOn: 1 });
    weekStart = format(mon, 'yyyy-MM-dd');
    weekEnd = format(sun, 'yyyy-MM-dd');
    thursdayStr = format(addDays(mon, 3), 'yyyy-MM-dd');
  } catch {
    // fallback to today
  }

  if (typeof params.uncheckedAreasToday === 'number' && params.uncheckedAreasToday > 0 && !isCleaner) {
    alerts.push({
      id: `live-area-walk-${today}`,
      category: 'INSPECTION',
      severity: params.areaIssuesToday && params.areaIssuesToday > 0 ? 'urgent' : 'high',
      title: `Daily Area Walk-Around Pending (${params.uncheckedAreasToday} Areas Left)`,
      description: params.areaIssuesToday
        ? `${params.uncheckedAreasToday} facility areas remaining to inspect today · ${params.areaIssuesToday} issue(s) flagged.`
        : `Complete daily physical inspection across all ${params.uncheckedAreasToday} remaining facility areas.`,
      dueDate: today,
      route: '/supervisor-check',
      badge: 'AREA INSPECTION',
      relatedRecordId: today
    });
  }

  if (params.hasTodayAttendance === false && !isCleaner && !isClient) {
    alerts.push({
      id: `live-att-${today}`,
      category: 'ATTENDANCE',
      severity: 'high',
      title: 'Daily Staff Attendance Not Logged Today',
      description: `Submit attendance sheet for ${today} (Target: 9M + 2F + 1 Sup = 12) to keep site KPIs synchronized.`,
      dueDate: today,
      route: '/attendance',
      badge: 'ATTENDANCE',
      relatedRecordId: today
    });
  }

  // Supervisor Daily & Weekly Alerts (hidden from external Client & Cleaner accounts)
  if (!isClient && !isCleaner) {
    if (params.groomingChecks) {
      const todayGrooming = params.groomingChecks.filter((g) => !g.isArchived && g.businessDate === today);
      if (todayGrooming.length === 0) {
        alerts.push({
          id: `live-grooming-pending-${today}`,
          category: 'ATTENDANCE',
          severity: 'high',
          title: 'Daily Grooming Check Pending Today',
          description: 'Complete cleaner uniform, ID badge, PPE & hygiene inspection for today.',
          dueDate: today,
          route: '/grooming-check',
          badge: 'GROOMING CHECK'
        });
      } else {
        const flagged = todayGrooming.filter((g) => g.status === 'FAIL' || g.status === 'NEEDS_IMPROVEMENT');
        if (flagged.length > 0) {
          alerts.push({
            id: `live-grooming-improve-${today}`,
            category: 'ATTENDANCE',
            severity: 'medium',
            title: `Grooming Follow-Up Needed (${flagged.length} Staff)`,
            description: `Staff needing grooming improvement: ${flagged.map((f) => f.employeeName).slice(0, 4).join(', ')}.`,
            dueDate: today,
            route: '/grooming-check',
            badge: 'GROOMING'
          });
        }
      }
    }

    if (params.cleaningActivities) {
      const todayActivities = params.cleaningActivities.filter((a) => !a.isArchived && a.businessDate === today);
      if (todayActivities.length === 0) {
        alerts.push({
          id: `live-activity-pending-${today}`,
          category: 'DAILY_TASK',
          severity: 'medium',
          title: 'Daily Cleaning Activity & Photo Log Pending',
          description: 'Log today’s completed cleaning activities with photo evidence for site verification.',
          dueDate: today,
          route: '/daily-cleaning-activity',
          badge: 'CLEANING ACTIVITY'
        });
      }
    }

    if (params.toolboxBriefings) {
      const briefedThisWeek = params.toolboxBriefings.some(
        (b) => !b.isArchived && b.status === 'COMPLETED' && b.briefingDate >= weekStart && b.briefingDate <= weekEnd
      );
      if (!briefedThisWeek) {
        alerts.push({
          id: `live-toolbox-week-${weekStart}`,
          category: 'WEEKLY_PERIODIC_TASK',
          severity: 'high',
          title: 'Weekly Toolbox Briefing Due This Week',
          description: `Record this week’s safety & SOW toolbox briefing with participant sign-offs (${weekStart} to ${weekEnd}).`,
          dueDate: weekEnd,
          route: '/toolbox-briefing',
          badge: 'TOOLBOX BRIEFING'
        });
      }
    }

    if (params.weeklyPptRecords) {
      const pptDone = params.weeklyPptRecords.some(
        (p) =>
          !p.isArchived &&
          (p.status === 'SUBMITTED' || p.status === 'READY') &&
          p.thursdayDeadline >= weekStart &&
          p.thursdayDeadline <= weekEnd
      );
      if (!pptDone) {
        alerts.push({
          id: `live-weekly-ppt-${weekStart}`,
          category: 'AUDIT_REVIEW',
          severity: today >= thursdayStr ? 'urgent' : 'high',
          title: `Weekly Meeting PPT Due Before Thursday (${thursdayStr})`,
          description: 'Prepare and upload the weekly client & management presentation deck before Thursday deadline.',
          dueDate: thursdayStr,
          route: '/weekly-ppt',
          badge: 'WEEKLY PPT'
        });
      }
    }

    // Internal Portal Issues & OE Follow-up
    (params.internalIssues || [])
      .filter((i) => !i.isArchived && !['RESOLVED', 'CLOSED'].includes(i.status))
      .slice(0, 8)
      .forEach((issue) => {
        const isOverdue = Boolean(issue.nextFollowUpDate && issue.nextFollowUpDate < today);
        const waitingOe = issue.status === 'SUBMITTED' || issue.status === 'WAITING';
        if (isOverdue || waitingOe || issue.priority === 'Urgent') {
          alerts.push({
            id: `live-int-issue-${issue.id}`,
            category: 'FOLLOW_UP',
            severity: isOverdue || issue.priority === 'Urgent' ? 'urgent' : 'high',
            title: `${isOverdue ? 'OVERDUE OE Follow-Up' : 'Internal Issue'}: [${issue.issueId}] ${issue.issueCategory}`,
            description: `${issue.employeeName ? `${issue.employeeName} · ` : ''}${issue.issueDescription.slice(0, 90)}`,
            dueDate: issue.nextFollowUpDate || issue.dateReported,
            route: '/internal-issues',
            badge: isOverdue ? 'OVERDUE ISSUE' : issue.status,
            relatedRecordId: issue.issueId
          });
        }
      });

    // ISO Document Control
    (params.isoDocuments || [])
      .filter((d) => !d.isArchived && d.completionStatus !== 'COMPLETED')
      .slice(0, 8)
      .forEach((docRec) => {
        const isOverdue =
          docRec.completionStatus === 'OVERDUE' ||
          Boolean(docRec.submissionDeadline && docRec.submissionDeadline < today);
        alerts.push({
          id: `live-iso-${docRec.id}`,
          category: 'AUDIT_REVIEW',
          severity: isOverdue ? 'urgent' : 'medium',
          title: `${isOverdue ? 'OVERDUE ISO Document' : 'ISO Document Pending'}: ${docRec.documentCode || docRec.documentName}`,
          description: `${docRec.documentName} · Owner: ${docRec.responsiblePerson} · Deadline: ${docRec.submissionDeadline || docRec.requiredDate}`,
          dueDate: docRec.submissionDeadline || docRec.requiredDate || today,
          route: '/iso-documents',
          badge: isOverdue ? 'ISO OVERDUE' : docRec.completionStatus,
          relatedRecordId: docRec.documentCode || docRec.id
        });
      });

    // Low Stock / Discrepancies / Pending SR / Monthly Inventory Report
    (params.inventoryItems || [])
      .filter((item) => !item.isArchived && (item.closingBalance <= item.minStockLevel || Math.abs(item.discrepancyQty || 0) > 0))
      .slice(0, 6)
      .forEach((item) => {
        const hasDisc = Math.abs(item.discrepancyQty || 0) > 0;
        alerts.push({
          id: `live-inv-${item.id}`,
          category: 'INVENTORY_LOW_STOCK',
          severity: item.closingBalance <= 0 ? 'urgent' : 'high',
          title: `${hasDisc ? 'Stock Discrepancy' : 'Low Stock Alert'}: ${item.itemName}`,
          description: `Balance: ${item.closingBalance} ${item.unit} (Min: ${item.minStockLevel})${hasDisc ? ` · Discrepancy: ${item.discrepancyQty}` : ''}`,
          dueDate: item.lastUpdatedDate || today,
          route: '/internal-inventory',
          badge: hasDisc ? 'DISCREPANCY' : 'LOW STOCK',
          relatedRecordId: item.itemCode
        });
      });

    (params.stockRequisitions || [])
      .filter((sr) => !sr.isArchived && !['RECEIVED', 'CANCELLED'].includes(sr.status))
      .slice(0, 5)
      .forEach((sr) => {
        alerts.push({
          id: `live-sr-${sr.id}`,
          category: 'INVENTORY_LOW_STOCK',
          severity: sr.requiredDate && sr.requiredDate < today ? 'high' : 'medium',
          title: `SR Update Pending [${sr.srNumber}]: ${sr.itemsSummary.slice(0, 50)}`,
          description: `Status: ${sr.status} · Requested by ${sr.requestedBy}`,
          dueDate: sr.requiredDate || sr.requestDate,
          route: '/internal-inventory',
          badge: `SR ${sr.status}`,
          relatedRecordId: sr.srNumber
        });
      });

    if (params.monthlyInventoryReports) {
      const currentMonth = today.slice(0, 7);
      const hasCurrentInvReport = params.monthlyInventoryReports.some(
        (r) => !r.isArchived && r.reportMonth === currentMonth
      );
      const dayOfMonth = Number(today.slice(8, 10));
      if (!hasCurrentInvReport && dayOfMonth >= 25) {
        alerts.push({
          id: `live-monthly-inv-${currentMonth}`,
          category: 'MONTHLY_TASK',
          severity: 'high',
          title: `Monthly Inventory Report Due (${currentMonth})`,
          description: 'Generate and archive the end-of-month inventory balance & SR snapshot.',
          dueDate: today,
          route: '/internal-inventory',
          badge: 'MONTHLY INVENTORY'
        });
      }
    }

    // Expiring / Expired Document Renewals
    (params.documentRenewals || [])
      .filter((docRec) => !docRec.isArchived && docRec.status !== 'RENEWED')
      .slice(0, 5)
      .forEach((docRec) => {
        if (docRec.status === 'EXPIRED' || docRec.status === 'EXPIRING SOON' || (docRec.expiryDate && docRec.expiryDate <= format(addDays(parseISO(today), 30), 'yyyy-MM-dd'))) {
          alerts.push({
            id: `live-renewal-${docRec.id}`,
            category: 'AUDIT_REVIEW',
            severity: docRec.expiryDate < today || docRec.status === 'EXPIRED' ? 'urgent' : 'high',
            title: `Document Renewal Alert: ${docRec.documentName}`,
            description: `Owner: ${docRec.ownerName} · Expiry: ${docRec.expiryDate}`,
            dueDate: docRec.expiryDate,
            route: '/internal-governance',
            badge: docRec.expiryDate < today ? 'EXPIRED' : 'RENEWAL DUE',
            relatedRecordId: docRec.referenceNumber || docRec.id
          });
        }
      });
  }

  (params.occurrences || [])
    .filter(o => o.dueDate < today && !['completed', 'verified', 'archived', 'skipped', 'cancelled'].includes(o.status))
    .slice(0, 10)
    .forEach(o => {
      alerts.push({
        id: `live-occ-${o.id}`,
        category: 'TASK_OVERDUE',
        severity: 'high',
        title: `TASK OVERDUE: ${o.name}`,
        description: `Area: ${o.area} · Scheduled: ${o.dueDate} · Assigned: ${o.assignedTo || 'Cleaning Team'}`,
        dueDate: o.dueDate,
        route: '/tasks',
        badge: 'OVERDUE TASK',
        relatedRecordId: o.id
      });
    });

  (params.adHocTasks || [])
    .filter(a => !['COMPLETED', 'VERIFIED', 'CANCELLED', 'completed', 'cancelled'].includes(String(a.status)))
    .slice(0, 8)
    .forEach(a => {
      const due = a.plannedStartDate || (typeof a.dateRequested === 'string' ? a.dateRequested.slice(0, 10) : today);
      alerts.push({
        id: `live-adhoc-${a.id}`,
        category: 'AD_HOC_TASK',
        severity: a.priority === 'URGENT' || a.priority === 'HIGH' ? 'urgent' : 'medium',
        title: `Ad-Hoc Pending: ${a.taskTitle || a.description.slice(0, 48)}`,
        description: `Area: ${a.area} · Requestor: ${a.requestorName} (${a.requestorDepartment})`,
        dueDate: due,
        route: '/ad-hoq',
        badge: String(a.status).toUpperCase(),
        relatedRecordId: a.adHocId || a.id
      });
    });

  (params.complaints || [])
    .filter(c => !c.isArchived && !['RESOLVED', 'CLOSED'].includes(c.status))
    .slice(0, 8)
    .forEach(c => {
      alerts.push({
        id: `live-cmp-${c.id}`,
        category: 'CUSTOMER_COMPLAINT',
        severity: c.severity === 'CRITICAL' || c.severity === 'HIGH' ? 'urgent' : 'high',
        title: `Complaint [${c.complaintId}]: ${c.title}`,
        description: `Area: ${c.areaLocation} · Dept: ${c.customerDepartment} · Priority: ${c.severity}`,
        dueDate: c.dueDate || c.date,
        route: '/complaints',
        badge: c.severity,
        relatedRecordId: c.complaintId || c.id
      });
    });

  (params.requests || [])
    .filter(r => !['COMPLETED', 'CANCELLED'].includes(r.status))
    .slice(0, 8)
    .forEach(r => {
      const isInv = r.requestType === 'PRODUCT / CONSUMABLE' || r.requestType === 'PURCHASE / ORDER' || r.requestType === 'PPE';
      alerts.push({
        id: `live-req-${r.id}`,
        category: isInv ? 'INVENTORY_LOW_STOCK' : 'REQUEST_MANAGEMENT',
        severity: r.priority === 'URGENT' || r.priority === 'HIGH' ? 'high' : 'medium',
        title: `${isInv ? 'Inventory / Supply' : 'Management Request'} [${r.requestId}]: ${r.title}`,
        description: `Dept: ${r.assignedDepartment} · Location: ${r.location}`,
        dueDate: r.nextFollowUpDate || r.requiredByDate || r.requestDate,
        route: '/request-management',
        badge: r.status,
        relatedRecordId: r.requestId || r.id
      });
    });

  (params.machines || [])
    .filter(m => m.isActive !== false && m.lastCondition && m.lastCondition !== 'good')
    .slice(0, 5)
    .forEach(m => {
      alerts.push({
        id: `live-mach-${m.id}`,
        category: 'INSPECTION',
        severity: m.lastCondition === 'unsafe' ? 'urgent' : 'high',
        title: `Machine Attention: ${m.name}`,
        description: `Condition reported as ${String(m.lastCondition).replace('_', ' ').toUpperCase()}.`,
        dueDate: today,
        route: '/machines',
        badge: 'EQUIPMENT',
        relatedRecordId: m.id
      });
    });

  return alerts;
}
