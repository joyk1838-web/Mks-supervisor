import { addDays, format, startOfWeek } from 'date-fns';
import {
  CalendarCategory,
  CalendarRecurrence,
  MasterCalendarEvent,
  PortalKey,
  AdHocTask,
  CustomerComplaint,
  OperationalRequest,
  InternalIssue,
  IsoDocumentRecord,
  ToolboxBriefingRecord,
  WeeklyPptRecord,
  MeetingRecord,
  TrainingRecord,
  StockRequisitionRecord
} from '../types';
import { TaskOccurrence } from '../types/taskMaster';
import {
  subscribeToCollection,
  saveDocumentVerified,
  getDocument,
  setDocument,
  serverTimestamp
} from './db';
import {
  getInMemoryCalendarToken,
  clearInMemoryCalendarToken
} from './googleAuthService';
import { getSystemToday, APP_TIMEZONE } from '../utils/timezone';
import { auth } from '../lib/firebase';
import { BRAND } from '../constants/brand';

export const MASTER_CALENDAR_NAME = 'NETTOYAGE STATION — OPERATION MASTER CALENDAR';
const SYNC_CONFIG_DOC_ID = 'google_calendar_sync';

export interface GoogleCalendarSyncConfig {
  id?: string;
  calendarName: string;
  googleCalendarId: string;
  connectedEmail?: string;
  lastTwoWaySyncAt?: string;
  lastSyncResult?: 'SYNCED' | 'FAILED';
  lastSyncError?: string;
}

export function subscribeToMasterCalendarEvents(callback: (events: MasterCalendarEvent[]) => void) {
  return subscribeToCollection('calendarEvents', (data) => {
    callback(
      (data as MasterCalendarEvent[])
        .filter(e => !e.isArchived)
        .sort((a, b) => `${a.startDate} ${a.startTime}`.localeCompare(`${b.startDate} ${b.startTime}`))
    );
  });
}

export async function getGoogleCalendarConfig(): Promise<GoogleCalendarSyncConfig> {
  const existing = (await getDocument('configs', SYNC_CONFIG_DOC_ID)) as GoogleCalendarSyncConfig | null;
  return (
    existing || {
      calendarName: MASTER_CALENDAR_NAME,
      googleCalendarId: ''
    }
  );
}

async function googleCalendarFetch(url: string, token: string, init: RequestInit = {}) {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init.headers || {})
    }
  });

  if (res.status === 401 || res.status === 403) {
    clearInMemoryCalendarToken();
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Google Calendar authorization required or expired (${res.status}). Click "Connect Google Calendar" to authorize. ${errText.slice(0, 120)}`
    );
  }

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`Google Calendar API error (${res.status}): ${errBody.slice(0, 180)}`);
  }

  if (res.status === 204) return null;
  return res.json();
}

/**
 * Ensures the dedicated secondary calendar "NETTOYAGE STATION — OPERATION MASTER CALENDAR"
 * exists inside the user's Google Calendar account and stores its ID centrally in Firestore.
 */
export async function ensureMasterGoogleCalendar(token: string): Promise<string> {
  const cfg = await getGoogleCalendarConfig();
  if (cfg.googleCalendarId) {
    try {
      const check = await googleCalendarFetch(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(cfg.googleCalendarId)}`,
        token
      );
      if (check?.id) return check.id;
    } catch {
      // Calendar missing or inaccessible; re-discover or recreate
    }
  }

  const listData = await googleCalendarFetch(
    'https://www.googleapis.com/calendar/v3/users/me/calendarList',
    token
  );
  const existingMatch = (listData?.items || []).find(
    (c: any) => (c.summary || '').trim().toUpperCase() === MASTER_CALENDAR_NAME.toUpperCase()
  );

  let calendarId = existingMatch?.id || '';
  if (!calendarId) {
    const created = await googleCalendarFetch(
      'https://www.googleapis.com/calendar/v3/calendars',
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          summary: MASTER_CALENDAR_NAME,
          description:
            'Centralized Operations Master Calendar for NETTOYAGE STATION (MKS Instruments, Batu Kawan). Managed across Client, Internal & Supervisor Portals.',
          timeZone: APP_TIMEZONE
        })
      }
    );
    calendarId = created?.id || '';
  }

  if (!calendarId) {
    throw new Error('Could not locate or create NETTOYAGE STATION — OPERATION MASTER CALENDAR.');
  }

  await setDocument('configs', SYNC_CONFIG_DOC_ID, {
    calendarName: MASTER_CALENDAR_NAME,
    googleCalendarId: calendarId,
    connectedEmail: auth.currentUser?.email || '',
    updatedAt: serverTimestamp()
  });

  return calendarId;
}

function buildGoogleEventPayload(ev: MasterCalendarEvent) {
  const startDateTime = `${ev.startDate}T${ev.startTime || '09:00'}:00+08:00`;
  const endDateTime = `${ev.startDate}T${ev.endTime || '10:00'}:00+08:00`;

  const rruleMap: Record<CalendarRecurrence, string[] | undefined> = {
    NONE: undefined,
    DAILY: ['RRULE:FREQ=DAILY'],
    WEEKLY: ['RRULE:FREQ=WEEKLY'],
    MONTHLY: ['RRULE:FREQ=MONTHLY']
  };

  const payload: any = {
    summary: ev.status === 'COMPLETED' ? `[COMPLETED] ${ev.title}` : ev.title,
    location: ev.location || 'MKS Instruments, Batu Kawan',
    description: `${ev.description || ''}\n\nPortal: ${ev.portal}\nCategory: ${ev.category}\nResponsible: ${ev.assignedPerson || BRAND.supervisorName}\nRecord Ref: ${ev.uniqueRecordKey}`,
    start: { dateTime: startDateTime, timeZone: APP_TIMEZONE },
    end: { dateTime: endDateTime, timeZone: APP_TIMEZONE },
    status: ev.status === 'CANCELLED' ? 'cancelled' : 'confirmed',
    reminders: {
      useDefault: false,
      overrides: [{ method: 'popup', minutes: Number(ev.reminderMinutesBefore ?? 30) }]
    },
    extendedProperties: {
      private: {
        mksRecordKey: ev.uniqueRecordKey,
        sourceModule: ev.sourceModule,
        sourceRecordId: ev.sourceRecordId || ''
      }
    }
  };

  if (rruleMap[ev.recurrence]) {
    payload.recurrence = rruleMap[ev.recurrence];
  }

  return payload;
}

/**
 * Saves an event to the central Firestore `calendarEvents` collection without duplicating
 * `uniqueRecordKey`, optionally syncing straight to Google Calendar if authorized.
 */
export async function upsertMasterCalendarEvent(
  input: Omit<
    MasterCalendarEvent,
    'id' | 'timezone' | 'syncStatus' | 'createdAt' | 'updatedAt'
  > & { id?: string; googleEventId?: string; googleCalendarId?: string },
  options?: { syncNowToGoogle?: boolean; actorName?: string }
): Promise<MasterCalendarEvent> {
  const actor = options?.actorName || auth.currentUser?.displayName || BRAND.supervisorName;
  const docId =
    input.id ||
    `CAL_${input.uniqueRecordKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96)}`;

  const existing = (await getDocument('calendarEvents', docId)) as MasterCalendarEvent | null;

  const baseRecord: MasterCalendarEvent = {
    ...(existing || {}),
    ...input,
    id: docId,
    timezone: 'Asia/Kuala_Lumpur',
    googleCalendarId: input.googleCalendarId || existing?.googleCalendarId || '',
    googleEventId: input.googleEventId || existing?.googleEventId || '',
    syncStatus: existing?.syncStatus || 'PENDING',
    businessDate: input.startDate,
    isArchived: Boolean(input.isArchived),
    createdBy: existing?.createdBy || actor,
    updatedBy: actor
  };

  let finalRecord: MasterCalendarEvent = {
    ...baseRecord,
    syncStatus: 'PENDING'
  };

  if (options?.syncNowToGoogle) {
    const token = getInMemoryCalendarToken();
    if (!token) {
      finalRecord.syncStatus = 'FAILED';
      finalRecord.syncError = 'Google Calendar not connected in this browser session. Click "Connect Google Calendar" to sync.';
    } else {
      try {
        const calendarId = await ensureMasterGoogleCalendar(token);
        const gPayload = buildGoogleEventPayload(finalRecord);

        let targetEventId = finalRecord.googleEventId;
        if (!targetEventId) {
          // Duplicate prevention check in Google Calendar by privateExtendedProperty
          const search = await googleCalendarFetch(
            `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?privateExtendedProperty=${encodeURIComponent(`mksRecordKey=${finalRecord.uniqueRecordKey}`)}`,
            token
          );
          if (search?.items?.length > 0) {
            targetEventId = search.items[0].id;
          }
        }

        const gRes = targetEventId
          ? await googleCalendarFetch(
              `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(targetEventId)}`,
              token,
              { method: 'PATCH', body: JSON.stringify(gPayload) }
            )
          : await googleCalendarFetch(
              `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`,
              token,
              { method: 'POST', body: JSON.stringify(gPayload) }
            );

        finalRecord = {
          ...finalRecord,
          googleCalendarId: calendarId,
          googleEventId: gRes?.id || targetEventId || '',
          etag: gRes?.etag || '',
          syncStatus: gRes?.id ? 'SYNCED' : 'FAILED',
          syncError: gRes?.id ? '' : 'Google Calendar did not confirm event ID.',
          lastSyncedAt: new Date().toISOString()
        };
      } catch (err: any) {
        finalRecord = {
          ...finalRecord,
          syncStatus: 'FAILED',
          syncError: err?.message || 'Google Calendar API write failed.'
        };
      }
    }
  }

  await saveDocumentVerified('calendarEvents', docId, {
    ...finalRecord,
    createdAt: existing?.createdAt || serverTimestamp(),
    updatedAt: serverTimestamp()
  }, {
    module: 'Operation Master Calendar',
    action: existing ? 'UPDATE' : 'CREATE',
    user: actor,
    details: `${finalRecord.title} (${finalRecord.startDate}) [${finalRecord.syncStatus}]`
  });

  return finalRecord;
}

/**
 * Full bi-directional synchronization between Firestore `calendarEvents`
 * and Google Calendar's "NETTOYAGE STATION — OPERATION MASTER CALENDAR".
 */
export async function syncMasterCalendarNow(
  localEvents: MasterCalendarEvent[],
  actorName?: string
): Promise<{
  pushed: number;
  pulled: number;
  failed: number;
  calendarId: string;
  error?: string;
}> {
  const token = getInMemoryCalendarToken();
  if (!token) {
    return {
      pushed: 0,
      pulled: 0,
      failed: 0,
      calendarId: '',
      error: 'Connect Google Calendar first to authorize synchronization.'
    };
  }

  const actor = actorName || auth.currentUser?.displayName || BRAND.supervisorName;
  const calendarId = await ensureMasterGoogleCalendar(token);

  let pushed = 0;
  let pulled = 0;
  let failed = 0;

  // 1. Push any PENDING or FAILED local events to Google Calendar
  const toPush = localEvents.filter(e => !e.isArchived && (e.syncStatus !== 'SYNCED' || !e.googleEventId));
  for (const ev of toPush) {
    try {
      const updated = await upsertMasterCalendarEvent(ev, {
        syncNowToGoogle: true,
        actorName: actor
      });
      if (updated.syncStatus === 'SYNCED') pushed++;
      else failed++;
    } catch {
      failed++;
    }
  }

  // 2. Pull updates / external additions from Google Calendar into Firestore (two-way sync)
  const minDate = format(addDays(new Date(), -30), "yyyy-MM-dd'T'00:00:00+08:00");
  const maxDate = format(addDays(new Date(), 60), "yyyy-MM-dd'T'23:59:59+08:00");
  const remoteList = await googleCalendarFetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?singleEvents=true&timeMin=${encodeURIComponent(minDate)}&timeMax=${encodeURIComponent(maxDate)}&maxResults=250`,
    token
  );

  const localByGoogleId = new Map<string, MasterCalendarEvent>();
  const localByKey = new Map<string, MasterCalendarEvent>();
  localEvents.forEach(e => {
    if (e.googleEventId) localByGoogleId.set(e.googleEventId, e);
    if (e.uniqueRecordKey) localByKey.set(e.uniqueRecordKey, e);
  });

  for (const gEv of remoteList?.items || []) {
    const gId = gEv.id;
    const privKey = gEv.extendedProperties?.private?.mksRecordKey;
    const matched = localByGoogleId.get(gId) || (privKey ? localByKey.get(privKey) : undefined);

    const gStart = gEv.start?.dateTime ? gEv.start.dateTime.slice(0, 10) : gEv.start?.date || getSystemToday();
    const gStartTime = gEv.start?.dateTime ? gEv.start.dateTime.slice(11, 16) : '09:00';
    const gEndTime = gEv.end?.dateTime ? gEv.end.dateTime.slice(11, 16) : '10:00';
    const cleanSummary = String(gEv.summary || 'Operational Event').replace(/^\[COMPLETED\]\s*/i, '');

    if (matched) {
      // Update local record only if Google Calendar side changed etag/date/time/cancel
      const changed =
        (gEv.etag && matched.etag !== gEv.etag) ||
        matched.startDate !== gStart ||
        matched.startTime !== gStartTime ||
        (gEv.status === 'cancelled' && matched.status !== 'CANCELLED');

      if (changed) {
        await saveDocumentVerified('calendarEvents', matched.id, {
          ...matched,
          title: cleanSummary,
          startDate: gStart,
          startTime: gStartTime,
          endTime: gEndTime,
          location: gEv.location || matched.location || '',
          status: gEv.status === 'cancelled' ? 'CANCELLED' : matched.status,
          googleCalendarId: calendarId,
          googleEventId: gId,
          etag: gEv.etag || '',
          syncStatus: 'SYNCED',
          syncError: '',
          lastSyncedAt: new Date().toISOString(),
          updatedBy: actor,
          updatedAt: serverTimestamp()
        }, {
          module: 'Operation Master Calendar',
          action: 'UPDATE',
          user: actor,
          details: `Two-way synced update from Google Calendar: ${cleanSummary}`
        });
        pulled++;
      }
    } else if (gEv.status !== 'cancelled') {
      // New event created directly in Google Calendar -> import to central DB
      const key = `GCAL::${gId}`;
      const docId = `CAL_GCAL_${gId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80)}`;
      await saveDocumentVerified('calendarEvents', docId, {
        id: docId,
        uniqueRecordKey: key,
        title: cleanSummary,
        description: gEv.description || 'Imported from Google Calendar',
        category: 'Other Operational Activity' as CalendarCategory,
        portal: 'SUPERVISOR' as PortalKey,
        sourceModule: 'Google Calendar',
        sourceRecordId: gId,
        sourceRoute: '/master-calendar',
        location: gEv.location || 'MKS Instruments, Batu Kawan',
        assignedPerson: BRAND.supervisorName,
        startDate: gStart,
        startTime: gStartTime,
        endTime: gEndTime,
        timezone: 'Asia/Kuala_Lumpur',
        recurrence: 'NONE',
        reminderMinutesBefore: 30,
        status: 'SCHEDULED',
        googleCalendarId: calendarId,
        googleEventId: gId,
        etag: gEv.etag || '',
        syncStatus: 'SYNCED',
        syncError: '',
        lastSyncedAt: new Date().toISOString(),
        isArchived: false,
        createdBy: actor,
        updatedBy: actor,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      }, {
        module: 'Operation Master Calendar',
        action: 'CREATE',
        user: actor,
        details: `Imported Google Calendar event: ${cleanSummary}`
      });
      pulled++;
    }
  }

  await setDocument('configs', SYNC_CONFIG_DOC_ID, {
    calendarName: MASTER_CALENDAR_NAME,
    googleCalendarId: calendarId,
    connectedEmail: auth.currentUser?.email || '',
    lastTwoWaySyncAt: new Date().toISOString(),
    lastSyncResult: failed > 0 ? 'FAILED' : 'SYNCED',
    lastSyncError: failed > 0 ? `${failed} event(s) failed sync.` : '',
    updatedAt: serverTimestamp()
  });

  return { pushed, pulled, failed, calendarId };
}

/**
 * Generates live system schedule items across all 3 portals so the Operation Master Calendar
 * reflects every operational deadline without creating duplicate records.
 */
export function buildLiveOperationalScheduleFeed(params: {
  todayStr: string;
  occurrences: TaskOccurrence[];
  adHocTasks: AdHocTask[];
  complaints: CustomerComplaint[];
  requests: OperationalRequest[];
  internalIssues: InternalIssue[];
  isoDocuments: IsoDocumentRecord[];
  toolboxBriefings: ToolboxBriefingRecord[];
  weeklyPpts: WeeklyPptRecord[];
  meetings: MeetingRecord[];
  trainings: TrainingRecord[];
  stockRequisitions: StockRequisitionRecord[];
}): Array<Omit<MasterCalendarEvent, 'id' | 'syncStatus' | 'timezone'>> {
  const feed: Array<Omit<MasterCalendarEvent, 'id' | 'syncStatus' | 'timezone'>> = [];
  const todayStr = params.todayStr;
  const weekMon = startOfWeek(new Date(), { weekStartsOn: 1 });
  const thursdayDateStr = format(addDays(weekMon, 3), 'yyyy-MM-dd'); // Weekly Thursday PPT Deadline

  // Daily Core Supervisor Responsibilities
  const dailyCore: Array<{
    key: string;
    title: string;
    category: CalendarCategory;
    time: string;
    route: string;
  }> = [
    { key: `DAILY_GROOMING::${todayStr}`, title: 'Daily Cleaner Grooming Check & Photo Log', category: 'Daily Grooming Check', time: '07:30', route: '/grooming-check' },
    { key: `DAILY_ATT::${todayStr}`, title: 'Daily Attendance Report (9M + 2F + 1 Sup = 12 Pax)', category: 'Daily Attendance', time: '08:15', route: '/attendance' },
    { key: `DAILY_AREA::${todayStr}`, title: 'Daily Facility Walk-Around Area Inspection', category: 'Daily Area Inspection', time: '10:30', route: '/supervisor-check' },
    { key: `DAILY_ACTIVITY::${todayStr}`, title: 'Daily Cleaning Activity & Photo Evidence Upload', category: 'Daily Cleaning Activity', time: '16:30', route: '/daily-cleaning-activity' }
  ];

  dailyCore.forEach(dc => {
    feed.push({
      uniqueRecordKey: dc.key,
      title: dc.title,
      description: 'Supervisor daily mandatory responsibility at MKS Instruments, Batu Kawan.',
      category: dc.category,
      portal: 'SUPERVISOR',
      sourceModule: dc.category,
      sourceRoute: dc.route,
      location: 'MKS Instruments, Batu Kawan',
      assignedPerson: BRAND.supervisorName,
      startDate: todayStr,
      startTime: dc.time,
      endTime: dc.time,
      recurrence: 'DAILY',
      reminderMinutesBefore: 15,
      status: 'SCHEDULED'
    });
  });

  // Weekly Thursday PPT Deadline
  const currentWeekPpt = params.weeklyPpts.find(p => p.thursdayDeadline === thursdayDateStr);
  feed.push({
    uniqueRecordKey: `WEEKLY_PPT::${thursdayDateStr}`,
    title: 'Weekly Meeting PPT Deadline (Before Thursday)',
    description: 'Prepare and upload weekly site performance presentation before Thursday meeting.',
    category: 'Thursday PPT Deadline',
    portal: 'SUPERVISOR',
    sourceModule: 'Weekly PPT Tracker',
    sourceRecordId: currentWeekPpt?.id,
    sourceRoute: '/weekly-ppt',
    location: 'MKS Meeting Room / Management',
    assignedPerson: BRAND.supervisorName,
    startDate: thursdayDateStr,
    startTime: '09:00',
    endTime: '10:00',
    recurrence: 'WEEKLY',
    reminderMinutesBefore: 1440,
    status: currentWeekPpt?.status === 'SUBMITTED' || currentWeekPpt?.status === 'READY'
      ? 'COMPLETED'
      : thursdayDateStr < todayStr
      ? 'OVERDUE'
      : 'SCHEDULED'
  });

  // Periodic & Overdue Tasks
  params.occurrences
    .filter(o => o.dueDate >= todayStr && o.frequency !== 'daily' && o.status !== 'completed')
    .slice(0, 15)
    .forEach(o => {
      feed.push({
        uniqueRecordKey: `TASK_OCC::${o.id}`,
        title: `Periodic Task: ${o.name}`,
        description: `Area: ${o.area} · Frequency: ${o.frequency}`,
        category: 'Periodic Cleaning Task',
        portal: 'CLIENT',
        sourceModule: 'Task Manager',
        sourceRecordId: o.id,
        sourceRoute: '/tasks',
        location: o.area,
        assignedPerson: o.assignedTo || BRAND.supervisorName,
        startDate: o.dueDate,
        startTime: '09:00',
        endTime: '10:00',
        recurrence: 'NONE',
        reminderMinutesBefore: 30,
        status: o.dueDate < todayStr ? 'OVERDUE' : 'SCHEDULED'
      });
    });

  // Ad-Hoc Tasks
  params.adHocTasks
    .filter(a => !a.isArchived && !['COMPLETED', 'VERIFIED', 'CANCELLED'].includes(String(a.status)))
    .slice(0, 15)
    .forEach(a => {
      const startDate = a.plannedStartDate || todayStr;
      feed.push({
        uniqueRecordKey: `ADHOC::${a.id}`,
        title: `Ad-Hoc: ${a.taskTitle || a.description.slice(0, 45)}`,
        description: `Requestor: ${a.requestorName} (${a.requestorDepartment}) · Area: ${a.area}`,
        category: 'AD-HOC Task',
        portal: 'CLIENT',
        sourceModule: 'Ad-Hoc Task Manager',
        sourceRecordId: a.id,
        sourceRoute: '/ad-hoq',
        location: a.area,
        assignedPerson: a.assignedSupervisor || BRAND.supervisorName,
        startDate,
        startTime: a.plannedStartTime || '10:00',
        endTime: a.plannedStartTime || '11:00',
        recurrence: 'NONE',
        reminderMinutesBefore: 30,
        status: startDate < todayStr ? 'OVERDUE' : 'SCHEDULED'
      });
    });

  // Internal Operation Issues & OE Follow-Ups
  params.internalIssues
    .filter(i => !i.isArchived && !['RESOLVED', 'CLOSED'].includes(i.status))
    .forEach(i => {
      const followDate = i.nextFollowUpDate || i.dateReported || todayStr;
      feed.push({
        uniqueRecordKey: `INT_ISSUE::${i.id}`,
        title: `OE Follow-Up [${i.issueId}]: ${i.issueCategory}${i.employeeName ? ` (${i.employeeName})` : ''}`,
        description: i.actionRequired || i.issueDescription,
        category: 'Operation Executive Follow-up',
        portal: 'INTERNAL',
        sourceModule: 'Internal Operation Issues',
        sourceRecordId: i.id,
        sourceRoute: '/internal-issues',
        location: 'MKS Operations / Internal',
        assignedPerson: i.assignedTo || 'MUHD SUFYAN',
        startDate: followDate,
        startTime: '11:00',
        endTime: '11:30',
        recurrence: 'NONE',
        reminderMinutesBefore: 60,
        status: followDate < todayStr ? 'OVERDUE' : 'SCHEDULED'
      });
    });

  // ISO Document Deadlines
  params.isoDocuments
    .filter(d => !d.isArchived && d.completionStatus !== 'COMPLETED')
    .forEach(d => {
      feed.push({
        uniqueRecordKey: `ISO::${d.id}`,
        title: `ISO Deadline [${d.documentCode}]: ${d.documentName}`,
        description: `Category: ${d.documentCategory} · Version: ${d.documentVersion}`,
        category: 'ISO Document Deadline',
        portal: 'INTERNAL',
        sourceModule: 'ISO Document Control',
        sourceRecordId: d.id,
        sourceRoute: '/iso-documents',
        location: 'MKS Site Office',
        assignedPerson: d.responsiblePerson || BRAND.supervisorName,
        startDate: d.submissionDeadline || d.requiredDate || todayStr,
        startTime: '14:00',
        endTime: '15:00',
        recurrence: 'MONTHLY',
        reminderMinutesBefore: 1440,
        status: (d.submissionDeadline || '') < todayStr ? 'OVERDUE' : 'SCHEDULED'
      });
    });

  // Customer Complaints Corrective Action Deadlines
  params.complaints
    .filter(c => !c.isArchived && !['RESOLVED', 'CLOSED'].includes(c.status))
    .forEach(c => {
      const due = c.dueDate || c.date || todayStr;
      feed.push({
        uniqueRecordKey: `COMPLAINT::${c.id}`,
        title: `Complaint CAPA [${c.complaintId}]: ${c.title}`,
        description: `Dept: ${c.customerDepartment} · Area: ${c.areaLocation}`,
        category: 'Corrective Action Deadline',
        portal: 'CLIENT',
        sourceModule: 'Complaint Tracker',
        sourceRecordId: c.id,
        sourceRoute: '/complaints',
        location: c.areaLocation,
        assignedPerson: c.assignedSupervisor || BRAND.supervisorName,
        startDate: due,
        startTime: '09:30',
        endTime: '10:30',
        recurrence: 'NONE',
        reminderMinutesBefore: 60,
        status: due < todayStr ? 'OVERDUE' : 'SCHEDULED'
      });
    });

  // Client & Internal Meetings
  params.meetings
    .filter(m => !m.isArchived && m.status !== 'CANCELLED')
    .forEach(m => {
      feed.push({
        uniqueRecordKey: `MEETING::${m.id}`,
        title: `${m.meetingScope === 'CLIENT' ? 'Customer Meeting' : 'Internal Meeting'}: ${m.title}`,
        description: m.agenda || m.minutesSummary,
        category: m.meetingScope === 'CLIENT' ? 'Customer Meeting' : 'Weekly Meeting',
        portal: m.meetingScope === 'CLIENT' ? 'CLIENT' : 'INTERNAL',
        sourceModule: 'Meeting Records',
        sourceRecordId: m.id,
        sourceRoute: m.meetingScope === 'CLIENT' ? '/client-meetings' : '/internal-meetings',
        location: m.location || 'MKS Meeting Room',
        assignedPerson: m.chairperson || BRAND.supervisorName,
        startDate: m.meetingDate,
        startTime: m.meetingTime || '10:00',
        endTime: m.meetingTime || '11:00',
        recurrence: 'NONE',
        reminderMinutesBefore: 30,
        status: m.status === 'COMPLETED' ? 'COMPLETED' : m.meetingDate < todayStr ? 'OVERDUE' : 'SCHEDULED'
      });
    });

  // Toolbox Briefings & Trainings
  params.toolboxBriefings
    .filter(t => !t.isArchived)
    .forEach(t => {
      feed.push({
        uniqueRecordKey: `TOOLBOX::${t.id}`,
        title: `Toolbox Briefing: ${t.topic}`,
        description: `Trainer: ${t.trainer} · Attendees: ${t.participants?.filter(p => p.present).length || 0}`,
        category: 'Toolbox Briefing',
        portal: 'SUPERVISOR',
        sourceModule: 'Toolbox Briefing',
        sourceRecordId: t.id,
        sourceRoute: '/toolbox-briefing',
        location: t.location || 'MKS Site',
        assignedPerson: t.trainer || BRAND.supervisorName,
        startDate: t.briefingDate,
        startTime: t.briefingTime || '08:00',
        endTime: t.briefingTime || '08:30',
        recurrence: 'WEEKLY',
        reminderMinutesBefore: 30,
        status: t.status === 'COMPLETED' ? 'COMPLETED' : t.briefingDate < todayStr ? 'OVERDUE' : 'SCHEDULED'
      });
    });

  params.trainings
    .filter(t => !t.isArchived && t.status !== 'Cancelled')
    .forEach(t => {
      feed.push({
        uniqueRecordKey: `TRAINING::${t.id}`,
        title: `Training: ${t.trainingTopic}`,
        description: `Type: ${t.trainingType} · Trainer: ${t.trainer}`,
        category: 'Training Session',
        portal: 'INTERNAL',
        sourceModule: 'Training Management',
        sourceRecordId: t.id,
        sourceRoute: '/training',
        location: t.location,
        assignedPerson: t.trainer,
        startDate: t.trainingDate,
        startTime: t.trainingTime || '10:00',
        endTime: t.trainingTime || '11:00',
        recurrence: 'NONE',
        reminderMinutesBefore: 30,
        status: t.status === 'Completed' ? 'COMPLETED' : t.trainingDate < todayStr ? 'OVERDUE' : 'SCHEDULED'
      });
    });

  // Stock Requisitions (SR) Pending Updates
  params.stockRequisitions
    .filter(sr => !sr.isArchived && !['RECEIVED', 'CANCELLED'].includes(sr.status))
    .forEach(sr => {
      const targetDate = sr.requiredDate || sr.requestDate || todayStr;
      feed.push({
        uniqueRecordKey: `SR::${sr.id}`,
        title: `SR Stock Update [${sr.srNumber}]: ${sr.itemsSummary}`,
        description: `Status: ${sr.status} · Requested by ${sr.requestedBy}`,
        category: 'SR Update',
        portal: 'INTERNAL',
        sourceModule: 'Inventory & SR',
        sourceRecordId: sr.id,
        sourceRoute: '/internal-inventory',
        location: 'Nettoyage Store Room / MKS',
        assignedPerson: sr.requestedBy || BRAND.supervisorName,
        startDate: targetDate,
        startTime: '15:00',
        endTime: '15:30',
        recurrence: 'NONE',
        reminderMinutesBefore: 60,
        status: targetDate < todayStr ? 'OVERDUE' : 'SCHEDULED'
      });
    });

  // Client / Operational Requests
  params.requests
    .filter(r => !['COMPLETED', 'CANCELLED'].includes(r.status))
    .slice(0, 12)
    .forEach(r => {
      const due = r.nextFollowUpDate || r.requiredByDate || r.requestDate || todayStr;
      feed.push({
        uniqueRecordKey: `REQ::${r.id}`,
        title: `Request [${r.requestId}]: ${r.title}`,
        description: `Dept: ${r.assignedDepartment} · Location: ${r.location}`,
        category: 'Customer Request',
        portal: 'CLIENT',
        sourceModule: 'Request Management',
        sourceRecordId: r.id,
        sourceRoute: '/request-management',
        location: r.location,
        assignedPerson: r.assignedPerson || BRAND.supervisorName,
        startDate: due,
        startTime: '10:00',
        endTime: '10:30',
        recurrence: 'NONE',
        reminderMinutesBefore: 30,
        status: due < todayStr ? 'OVERDUE' : 'SCHEDULED'
      });
    });

  return feed;
}
