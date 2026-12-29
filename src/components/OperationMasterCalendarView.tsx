import React, { useEffect, useMemo, useState } from 'react';
import {
  addDays,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  parseISO,
  startOfMonth,
  startOfWeek
} from 'date-fns';
import {
  AlertTriangle,
  ArrowRight,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  X
} from 'lucide-react';
import {
  AdHocTask,
  CalendarCategory,
  CalendarRecurrence,
  CustomerComplaint,
  InternalIssue,
  IsoDocumentRecord,
  MasterCalendarEvent,
  MeetingRecord,
  OperationalRequest,
  PortalKey,
  StockRequisitionRecord,
  ToolboxBriefingRecord,
  TrainingRecord,
  UserRole,
  WeeklyPptRecord
} from '../types';
import { TaskOccurrence } from '../types/taskMaster';
import { subscribeToCollection, getDocument } from '../services/db';
import {
  buildLiveOperationalScheduleFeed,
  GoogleCalendarSyncConfig,
  MASTER_CALENDAR_NAME,
  subscribeToMasterCalendarEvents,
  syncMasterCalendarNow,
  upsertMasterCalendarEvent
} from '../services/googleCalendarService';
import {
  connectGoogleCalendarAuth,
  getInMemoryCalendarToken
} from '../services/googleAuthService';
import { BRAND } from '../constants/brand';
import { getSystemToday } from '../utils/timezone';
import { auth } from '../lib/firebase';

type CalendarViewMode = 'TODAY' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'AGENDA' | 'OVERDUE' | 'UPCOMING';

const CALENDAR_CATEGORIES: CalendarCategory[] = [
  'Daily Attendance',
  'Daily Grooming Check',
  'Daily Area Inspection',
  'Daily Cleaning Activity',
  'AD-HOC Task',
  'Customer Request',
  'Internal Operation Issue',
  'Operation Executive Follow-up',
  'Worker Follow-up',
  'Toolbox Briefing',
  'Weekly Machine Inspection',
  'Weekly Meeting',
  'Thursday PPT Deadline',
  'ISO Document Deadline',
  'SR Update',
  'Monthly Stock Balance Update',
  'Monthly Inventory Report',
  'Training Session',
  'Customer Meeting',
  'Periodic Cleaning Task',
  'Corrective Action Deadline',
  'Other Operational Activity'
];

interface PendingGoogleConfirm {
  mode: 'TWO_WAY_SYNC' | 'UPSERT_EVENT' | 'COMPLETE_EVENT' | 'CANCEL_EVENT';
  title: string;
  description: string;
  eventPayload?: Omit<MasterCalendarEvent, 'id' | 'timezone' | 'syncStatus' | 'createdAt' | 'updatedAt'> & {
    id?: string;
    googleEventId?: string;
    googleCalendarId?: string;
  };
}

export default function OperationMasterCalendarView({
  onNavigate,
  effectiveRole = 'SITE_SUPERVISOR'
}: {
  onNavigate?: (route: string) => void;
  effectiveRole?: UserRole;
}) {
  const [viewMode, setViewMode] = useState<CalendarViewMode>('TODAY');
  const [focusDate, setFocusDate] = useState<string>(() => getSystemToday());
  const [portalFilter, setPortalFilter] = useState<'ALL' | PortalKey>('ALL');

  const [storedEvents, setStoredEvents] = useState<MasterCalendarEvent[]>([]);
  const [occurrences, setOccurrences] = useState<TaskOccurrence[]>([]);
  const [adHocTasks, setAdHocTasks] = useState<AdHocTask[]>([]);
  const [complaints, setComplaints] = useState<CustomerComplaint[]>([]);
  const [requests, setRequests] = useState<OperationalRequest[]>([]);
  const [internalIssues, setInternalIssues] = useState<InternalIssue[]>([]);
  const [isoDocs, setIsoDocs] = useState<IsoDocumentRecord[]>([]);
  const [toolboxBriefings, setToolboxBriefings] = useState<ToolboxBriefingRecord[]>([]);
  const [weeklyPpts, setWeeklyPpts] = useState<WeeklyPptRecord[]>([]);
  const [meetings, setMeetings] = useState<MeetingRecord[]>([]);
  const [trainings, setTrainings] = useState<TrainingRecord[]>([]);
  const [stockReqs, setStockReqs] = useState<StockRequisitionRecord[]>([]);
  const [syncConfig, setSyncConfig] = useState<GoogleCalendarSyncConfig | null>(null);

  const [hasCalendarToken, setHasCalendarToken] = useState(() => Boolean(getInMemoryCalendarToken()));
  const [connectingAuth, setConnectingAuth] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [banner, setBanner] = useState<{ state: 'SAVING' | 'SAVED' | 'FAILED'; text: string } | null>(null);

  // Event Create / Edit Modal
  const [showEventModal, setShowEventModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState<MasterCalendarEvent | null>(null);
  const [evTitle, setEvTitle] = useState('');
  const [evCategory, setEvCategory] = useState<CalendarCategory>('Other Operational Activity');
  const [evPortal, setEvPortal] = useState<PortalKey>('SUPERVISOR');
  const [evDate, setEvDate] = useState(() => getSystemToday());
  const [evStartTime, setEvStartTime] = useState('09:00');
  const [evEndTime, setEvEndTime] = useState('10:00');
  const [evLocation, setEvLocation] = useState('MKS Instruments, Batu Kawan');
  const [evPerson, setEvPerson] = useState<string>(BRAND.supervisorName);
  const [evRecurrence, setEvRecurrence] = useState<CalendarRecurrence>('NONE');
  const [evReminder, setEvReminder] = useState(30);
  const [evDesc, setEvDesc] = useState('');
  const [evSyncGoogleOnSave, setEvSyncGoogleOnSave] = useState(false);

  // Explicit Confirmation Modal before mutating/deleting Google Calendar
  const [pendingConfirm, setPendingConfirm] = useState<PendingGoogleConfirm | null>(null);

  const todayStr = getSystemToday();
  const isClientRole = effectiveRole === 'CLIENT';

  useEffect(() => {
    getDocument('configs', 'google_calendar_sync').then((d) => {
      if (d) setSyncConfig(d as GoogleCalendarSyncConfig);
    }).catch(() => {});

    const unsubs = [
      subscribeToMasterCalendarEvents(setStoredEvents),
      subscribeToCollection('taskOccurrences', (d) => setOccurrences(d as TaskOccurrence[])),
      subscribeToCollection('adHocTasks', (d) => setAdHocTasks(d as AdHocTask[])),
      subscribeToCollection('customerComplaints', (d) => setComplaints(d as CustomerComplaint[])),
      subscribeToCollection('operationalRequests', (d) => setRequests(d as OperationalRequest[])),
      subscribeToCollection('internalIssues', (d) => setInternalIssues(d as InternalIssue[])),
      subscribeToCollection('isoDocuments', (d) => setIsoDocs(d as IsoDocumentRecord[])),
      subscribeToCollection('toolboxBriefings', (d) => setToolboxBriefings(d as ToolboxBriefingRecord[])),
      subscribeToCollection('weeklyPptRecords', (d) => setWeeklyPpts(d as WeeklyPptRecord[])),
      subscribeToCollection('meetingRecords', (d) => setMeetings(d as MeetingRecord[])),
      subscribeToCollection('trainingSessions', (d) => setTrainings(d as TrainingRecord[])),
      subscribeToCollection('stockRequisitions', (d) => setStockReqs(d as StockRequisitionRecord[]))
    ];
    return () => unsubs.forEach(u => u());
  }, []);

  // Merge central Firestore `calendarEvents` + live operational schedule feed without duplicating `uniqueRecordKey`
  const mergedEvents = useMemo(() => {
    const byKey = new Map<string, MasterCalendarEvent>();
    for (const ev of storedEvents) {
      byKey.set(ev.uniqueRecordKey, ev);
    }

    const liveFeed = buildLiveOperationalScheduleFeed({
      todayStr,
      occurrences,
      adHocTasks,
      complaints,
      requests,
      internalIssues: isClientRole ? [] : internalIssues,
      isoDocuments: isClientRole ? [] : isoDocs,
      toolboxBriefings: isClientRole ? [] : toolboxBriefings,
      weeklyPpts: isClientRole ? [] : weeklyPpts,
      meetings: isClientRole ? meetings.filter(m => m.meetingScope === 'CLIENT') : meetings,
      trainings: isClientRole ? [] : trainings,
      stockRequisitions: isClientRole ? [] : stockReqs
    });

    for (const item of liveFeed) {
      if (!byKey.has(item.uniqueRecordKey)) {
        byKey.set(item.uniqueRecordKey, {
          ...item,
          id: `LIVE_${item.uniqueRecordKey}`,
          timezone: 'Asia/Kuala_Lumpur',
          syncStatus: 'PENDING'
        });
      }
    }

    return Array.from(byKey.values())
      .filter(ev => !isClientRole || ev.portal === 'CLIENT')
      .filter(ev => portalFilter === 'ALL' || ev.portal === portalFilter)
      .sort((a, b) => `${a.startDate} ${a.startTime}`.localeCompare(`${b.startDate} ${b.startTime}`));
  }, [
    storedEvents,
    todayStr,
    occurrences,
    adHocTasks,
    complaints,
    requests,
    internalIssues,
    isoDocs,
    toolboxBriefings,
    weeklyPpts,
    meetings,
    trainings,
    stockReqs,
    isClientRole,
    portalFilter
  ]);

  const counts = useMemo(() => {
    const overdue = mergedEvents.filter(e => e.status === 'OVERDUE' || (e.startDate < todayStr && e.status !== 'COMPLETED' && e.status !== 'CANCELLED')).length;
    const synced = storedEvents.filter(e => e.syncStatus === 'SYNCED').length;
    const failed = storedEvents.filter(e => e.syncStatus === 'FAILED').length;
    const pending = mergedEvents.length - synced;
    return { total: mergedEvents.length, overdue, synced, failed, pending: Math.max(0, pending) };
  }, [mergedEvents, storedEvents, todayStr]);

  const visibleEvents = useMemo(() => {
    const weekStart = format(startOfWeek(parseISO(focusDate), { weekStartsOn: 1 }), 'yyyy-MM-dd');
    const weekEnd = format(endOfWeek(parseISO(focusDate), { weekStartsOn: 1 }), 'yyyy-MM-dd');
    const next7 = format(addDays(parseISO(todayStr), 7), 'yyyy-MM-dd');

    switch (viewMode) {
      case 'TODAY':
        return mergedEvents.filter(e => e.startDate === todayStr);
      case 'DAILY':
        return mergedEvents.filter(e => e.startDate === focusDate);
      case 'WEEKLY':
        return mergedEvents.filter(e => e.startDate >= weekStart && e.startDate <= weekEnd);
      case 'OVERDUE':
        return mergedEvents.filter(e => e.status === 'OVERDUE' || (e.startDate < todayStr && e.status !== 'COMPLETED' && e.status !== 'CANCELLED'));
      case 'UPCOMING':
        return mergedEvents.filter(e => e.startDate >= todayStr && e.startDate <= next7 && e.status !== 'CANCELLED');
      case 'AGENDA':
      case 'MONTHLY':
      default:
        return mergedEvents;
    }
  }, [mergedEvents, viewMode, focusDate, todayStr]);

  const monthDays = useMemo(() => {
    const ref = parseISO(focusDate);
    const start = startOfWeek(startOfMonth(ref), { weekStartsOn: 1 });
    const end = endOfWeek(endOfMonth(ref), { weekStartsOn: 1 });
    return eachDayOfInterval({ start, end });
  }, [focusDate]);

  const handleConnectGoogle = async () => {
    setConnectingAuth(true);
    setBanner(null);
    try {
      await connectGoogleCalendarAuth();
      setHasCalendarToken(true);
      setBanner({
        state: 'SAVED',
        text: 'Google Calendar connected in this browser session. You can now run SYNC NOW or sync individual events.'
      });
    } catch (err: any) {
      setBanner({ state: 'FAILED', text: err?.message || 'Google Calendar authorization failed.' });
    } finally {
      setConnectingAuth(false);
    }
  };

  const openNewEventModal = (defaultDate?: string) => {
    setEditingEvent(null);
    setEvTitle('');
    setEvCategory('Other Operational Activity');
    setEvPortal(isClientRole ? 'CLIENT' : 'SUPERVISOR');
    setEvDate(defaultDate || focusDate || todayStr);
    setEvStartTime('09:00');
    setEvEndTime('10:00');
    setEvLocation('MKS Instruments, Batu Kawan');
    setEvPerson(BRAND.supervisorName);
    setEvRecurrence('NONE');
    setEvReminder(30);
    setEvDesc('');
    setEvSyncGoogleOnSave(hasCalendarToken);
    setShowEventModal(true);
  };

  const openEditEventModal = (ev: MasterCalendarEvent) => {
    setEditingEvent(ev);
    setEvTitle(ev.title);
    setEvCategory(ev.category);
    setEvPortal(ev.portal);
    setEvDate(ev.startDate);
    setEvStartTime(ev.startTime || '09:00');
    setEvEndTime(ev.endTime || '10:00');
    setEvLocation(ev.location || 'MKS Instruments, Batu Kawan');
    setEvPerson(ev.assignedPerson || BRAND.supervisorName);
    setEvRecurrence(ev.recurrence || 'NONE');
    setEvReminder(ev.reminderMinutesBefore ?? 30);
    setEvDesc(ev.description || '');
    setEvSyncGoogleOnSave(Boolean(ev.googleEventId && hasCalendarToken));
    setShowEventModal(true);
  };

  const handleEventFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evTitle.trim()) return;
    const actor = auth.currentUser?.displayName || BRAND.supervisorName;
    const uniqueKey = editingEvent?.uniqueRecordKey || `MANUAL::${Date.now()}`;
    const payload = {
      id: editingEvent && !editingEvent.id.startsWith('LIVE_') ? editingEvent.id : undefined,
      uniqueRecordKey: uniqueKey,
      title: evTitle.trim(),
      description: evDesc.trim(),
      category: evCategory,
      portal: evPortal,
      sourceModule: editingEvent?.sourceModule || 'Operation Master Calendar',
      sourceRecordId: editingEvent?.sourceRecordId || '',
      sourceRoute: editingEvent?.sourceRoute || '/master-calendar',
      location: evLocation.trim(),
      assignedPerson: evPerson.trim(),
      startDate: evDate,
      startTime: evStartTime,
      endTime: evEndTime,
      recurrence: evRecurrence,
      reminderMinutesBefore: Number(evReminder),
      status: editingEvent?.status || 'SCHEDULED',
      googleCalendarId: editingEvent?.googleCalendarId,
      googleEventId: editingEvent?.googleEventId
    };

    if (evSyncGoogleOnSave) {
      setShowEventModal(false);
      setPendingConfirm({
        mode: 'UPSERT_EVENT',
        title: 'Confirm Google Calendar Update',
        description: `Save "${payload.title}" on ${payload.startDate} (${payload.startTime}) to central Firestore and sync directly to Google Calendar (${MASTER_CALENDAR_NAME})?`,
        eventPayload: payload
      });
      return;
    }

    setBanner({ state: 'SAVING', text: `Saving "${payload.title}" to Master Calendar...` });
    try {
      await upsertMasterCalendarEvent(payload, { syncNowToGoogle: false, actorName: actor });
      setShowEventModal(false);
      setBanner({ state: 'SAVED', text: `"${payload.title}" saved in central Master Calendar.` });
    } catch (err: any) {
      setBanner({ state: 'FAILED', text: err?.message || 'Could not save event.' });
    }
  };

  const executeConfirmedGoogleAction = async () => {
    if (!pendingConfirm) return;
    const actor = auth.currentUser?.displayName || BRAND.supervisorName;
    setSyncing(true);
    setBanner({ state: 'SAVING', text: 'Synchronizing with Google Calendar...' });
    try {
      if (pendingConfirm.mode === 'TWO_WAY_SYNC') {
        const result = await syncMasterCalendarNow(mergedEvents, actor);
        setHasCalendarToken(Boolean(getInMemoryCalendarToken()));
        const updatedCfg = await getDocument('configs', 'google_calendar_sync');
        if (updatedCfg) setSyncConfig(updatedCfg as GoogleCalendarSyncConfig);

        setBanner({
          state: result.error || result.failed > 0 ? 'FAILED' : 'SAVED',
          text: result.error
            ? result.error
            : `Two-way sync complete: ${result.pushed} pushed, ${result.pulled} pulled${result.failed ? `, ${result.failed} failed` : ''}.`
        });
      } else if (pendingConfirm.eventPayload) {
        const saved = await upsertMasterCalendarEvent(pendingConfirm.eventPayload, {
          syncNowToGoogle: true,
          actorName: actor
        });
        setHasCalendarToken(Boolean(getInMemoryCalendarToken()));
        setBanner({
          state: saved.syncStatus === 'SYNCED' ? 'SAVED' : 'FAILED',
          text:
            saved.syncStatus === 'SYNCED'
              ? `"${saved.title}" synced to Google Calendar.`
              : saved.syncError || 'Sync failed.'
        });
      }
      setPendingConfirm(null);
    } catch (err: any) {
      setBanner({ state: 'FAILED', text: err?.message || 'Google Calendar operation failed.' });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-6 pb-20">
      <header className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-black uppercase tracking-wider text-blue-700">
              Centralized Google Calendar Sync · Asia/Kuala_Lumpur (MYT)
            </p>
            <h2 className="text-2xl font-black text-slate-900 tracking-tight mt-0.5">
              {MASTER_CALENDAR_NAME}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Two-way synchronization across Client Management, Internal Nettoyage Station & Supervisor Operations.
              {syncConfig?.lastTwoWaySyncAt ? ` Last sync: ${syncConfig.lastTwoWaySyncAt.slice(0, 16).replace('T', ' ')}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleConnectGoogle}
              disabled={connectingAuth}
              className={`px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-colors ${
                hasCalendarToken
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-amber-50 border-amber-200 text-amber-900 hover:bg-amber-100'
              }`}
            >
              {connectingAuth ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link2 className="w-3.5 h-3.5" />}
              <span>{hasCalendarToken ? 'Google Calendar Connected' : 'Connect Google Calendar'}</span>
            </button>

            <button
              onClick={() =>
                setPendingConfirm({
                  mode: 'TWO_WAY_SYNC',
                  title: 'Confirm Two-Way Google Calendar Sync',
                  description: `Synchronize pending local schedules to Google Calendar "${MASTER_CALENDAR_NAME}" and pull any updates made directly in Google Calendar back into the central Firestore database?`
                })
              }
              disabled={syncing}
              className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>SYNC NOW</span>
            </button>

            <button
              onClick={() => openNewEventModal()}
              className="px-4 py-2.5 bg-[#0B4068] hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Add Event</span>
            </button>
          </div>
        </div>

        {/* Metrics Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
            <p className="text-[11px] font-semibold text-slate-500">Unified Events</p>
            <p className="text-xl font-black font-mono tabular-nums text-slate-900">{counts.total}</p>
          </div>
          <div className="p-3.5 rounded-2xl bg-emerald-50/60 border border-emerald-200">
            <p className="text-[11px] font-semibold text-emerald-800">SYNCED to Google</p>
            <p className="text-xl font-black font-mono tabular-nums text-emerald-900">{counts.synced}</p>
          </div>
          <div className={`p-3.5 rounded-2xl border ${counts.overdue > 0 ? 'bg-rose-50 border-rose-200' : 'bg-white border-slate-200'}`}>
            <p className="text-[11px] font-semibold text-rose-700">Overdue Deadlines</p>
            <p className="text-xl font-black font-mono tabular-nums text-rose-800">{counts.overdue}</p>
          </div>
          <div className={`p-3.5 rounded-2xl border ${counts.failed > 0 ? 'bg-amber-50 border-amber-200' : 'bg-white border-slate-200'}`}>
            <p className="text-[11px] font-semibold text-slate-600">Pending / Failed Sync</p>
            <p className="text-xl font-black font-mono tabular-nums text-slate-900">
              {counts.pending} / {counts.failed}
            </p>
          </div>
        </div>
      </header>

      {banner && (
        <div className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between ${
          banner.state === 'SAVED' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' :
          banner.state === 'SAVING' ? 'bg-blue-50 border-blue-200 text-blue-800' : 'bg-rose-50 border-rose-200 text-rose-800'
        }`}>
          <span>{banner.state}: {banner.text}</span>
          <button onClick={() => setBanner(null)}><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* View Switcher & Portal Filter */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1">
          {(
            [
              { id: 'TODAY', label: 'Today' },
              { id: 'DAILY', label: 'Daily' },
              { id: 'WEEKLY', label: 'Weekly' },
              { id: 'MONTHLY', label: 'Monthly' },
              { id: 'AGENDA', label: 'Agenda' },
              { id: 'OVERDUE', label: `Overdue (${counts.overdue})` },
              { id: 'UPCOMING', label: 'Upcoming 7d' }
            ] as Array<{ id: CalendarViewMode; label: string }>
          ).map(v => (
            <button
              key={v.id}
              onClick={() => setViewMode(v.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                viewMode === v.id ? 'bg-[#0B4068] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              {v.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-xl px-2 py-1">
            <button
              type="button"
              onClick={() => setFocusDate(format(addDays(parseISO(focusDate), -1), 'yyyy-MM-dd'))}
              className="p-1 hover:bg-slate-200 rounded-lg"
              aria-label="Previous day"
            >
              <ChevronLeft className="w-4 h-4 text-slate-600" />
            </button>
            <input
              type="date"
              value={focusDate}
              onChange={(e) => e.target.value && setFocusDate(e.target.value)}
              className="bg-transparent text-xs font-mono font-bold text-slate-800 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setFocusDate(format(addDays(parseISO(focusDate), 1), 'yyyy-MM-dd'))}
              className="p-1 hover:bg-slate-200 rounded-lg"
              aria-label="Next day"
            >
              <ChevronRight className="w-4 h-4 text-slate-600" />
            </button>
          </div>

          {!isClientRole && (
            <select
              value={portalFilter}
              onChange={(e) => setPortalFilter(e.target.value as any)}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
            >
              <option value="ALL">All 3 Portals</option>
              <option value="CLIENT">Client Management</option>
              <option value="INTERNAL">Internal Nettoyage</option>
              <option value="SUPERVISOR">Supervisor Management</option>
            </select>
          )}
        </div>
      </div>

      {/* Monthly Grid View */}
      {viewMode === 'MONTHLY' ? (
        <div className="bg-white rounded-3xl border border-slate-200/80 p-4 shadow-xs overflow-x-auto">
          <div className="grid grid-cols-7 gap-2 min-w-[700px]">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => (
              <div key={d} className="text-center text-[11px] font-black text-slate-500 uppercase py-1">
                {d}
              </div>
            ))}
            {monthDays.map(day => {
              const dStr = format(day, 'yyyy-MM-dd');
              const dayEvents = mergedEvents.filter(e => e.startDate === dStr);
              const inMonth = isSameMonth(day, parseISO(focusDate));
              return (
                <div
                  key={dStr}
                  className={`min-h-[104px] p-2 rounded-2xl border space-y-1 ${
                    dStr === todayStr
                      ? 'bg-blue-50/60 border-blue-300'
                      : inMonth
                      ? 'bg-white border-slate-200/70'
                      : 'bg-slate-50/50 border-slate-100 opacity-60'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono font-black text-slate-800">{format(day, 'd')}</span>
                    <button
                      onClick={() => openNewEventModal(dStr)}
                      className="text-[10px] font-bold text-blue-600 hover:underline"
                    >
                      +
                    </button>
                  </div>
                  {dayEvents.slice(0, 3).map(ev => (
                    <button
                      key={ev.uniqueRecordKey}
                      onClick={() => openEditEventModal(ev)}
                      className={`w-full text-left px-1.5 py-0.5 rounded text-[10px] font-bold truncate ${
                        ev.status === 'OVERDUE'
                          ? 'bg-rose-100 text-rose-800'
                          : ev.status === 'COMPLETED'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-blue-100 text-blue-900'
                      }`}
                    >
                      {ev.startTime} {ev.title}
                    </button>
                  ))}
                  {dayEvents.length > 3 && (
                    <p className="text-[10px] font-bold text-slate-500">+{dayEvents.length - 3} more</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : visibleEvents.length === 0 ? (
        <div className="bg-white rounded-3xl p-12 text-center border border-dashed border-slate-200 space-y-2">
          <CalendarIcon className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-700">No events scheduled for this view</p>
          <button onClick={() => openNewEventModal()} className="px-4 py-2 bg-[#0B4068] text-white rounded-xl text-xs font-bold">
            Schedule Operational Event
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {visibleEvents.map(ev => {
            const overdue = ev.status === 'OVERDUE' || (ev.startDate < todayStr && ev.status !== 'COMPLETED' && ev.status !== 'CANCELLED');
            return (
              <div
                key={ev.uniqueRecordKey}
                className={`bg-white rounded-2xl p-4 border shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
                  overdue ? 'border-rose-200 bg-rose-50/20' : 'border-slate-200/80'
                }`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-black text-slate-900 tabular-nums">
                      {ev.startDate} · {ev.startTime}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-black uppercase">
                      {ev.portal}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-bold">
                      {ev.category}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                        ev.syncStatus === 'SYNCED'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : ev.syncStatus === 'FAILED'
                          ? 'bg-rose-100 text-rose-800 border border-rose-200'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      {ev.syncStatus}
                    </span>
                    {overdue && (
                      <span className="px-2 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-black">OVERDUE</span>
                    )}
                    {ev.status === 'COMPLETED' && (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-black">COMPLETED</span>
                    )}
                  </div>

                  <h4 className="text-sm font-black text-slate-900">{ev.title}</h4>
                  <p className="text-xs text-slate-600">
                    {ev.description} · Location: {ev.location || 'MKS'} · Assigned: {ev.assignedPerson || BRAND.supervisorName}
                  </p>
                  {ev.syncError && <p className="text-[11px] font-semibold text-rose-700">{ev.syncError}</p>}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {onNavigate && ev.sourceRoute && ev.sourceRoute !== '/master-calendar' && (
                    <button
                      onClick={() => onNavigate(ev.sourceRoute)}
                      className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold flex items-center gap-1"
                    >
                      <span>Open Module</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  )}

                  <button
                    onClick={() =>
                      setPendingConfirm({
                        mode: 'UPSERT_EVENT',
                        title: 'Confirm Google Calendar Sync',
                        description: `Create/update "${ev.title}" (${ev.startDate} ${ev.startTime}) inside Google Calendar "${MASTER_CALENDAR_NAME}"?`,
                        eventPayload: { ...ev, id: ev.id.startsWith('LIVE_') ? undefined : ev.id }
                      })
                    }
                    className="px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 rounded-xl text-xs font-bold"
                  >
                    {ev.syncStatus === 'FAILED' ? 'Retry Sync' : ev.syncStatus === 'SYNCED' ? 'Re-Sync' : 'Sync Google'}
                  </button>

                  {ev.status !== 'COMPLETED' && (
                    <button
                      onClick={() =>
                        setPendingConfirm({
                          mode: 'COMPLETE_EVENT',
                          title: 'Confirm Mark Completed in Calendar',
                          description: `Mark "${ev.title}" as COMPLETED in Firestore and update the Google Calendar event?`,
                          eventPayload: {
                            ...ev,
                            id: ev.id.startsWith('LIVE_') ? undefined : ev.id,
                            status: 'COMPLETED'
                          }
                        })
                      }
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold"
                    >
                      Complete
                    </button>
                  )}

                  <button
                    onClick={() => openEditEventModal(ev)}
                    className="px-3 py-1.5 bg-slate-900 text-white rounded-xl text-xs font-bold"
                  >
                    Reschedule
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {showEventModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={handleEventFormSubmit} className="bg-white rounded-3xl max-w-lg w-full p-6 border border-slate-200 shadow-2xl space-y-3 my-8">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-slate-900">{editingEvent ? 'Reschedule / Edit Event' : 'Add Master Calendar Event'}</h3>
              <button type="button" onClick={() => setShowEventModal(false)} className="p-2 hover:bg-slate-100 rounded-xl"><X className="w-5 h-5 text-slate-500" /></button>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Event Title *</label>
              <input type="text" value={evTitle} onChange={(e) => setEvTitle(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold" required />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Category</label>
                <select value={evCategory} onChange={(e) => setEvCategory(e.target.value as CalendarCategory)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold">
                  {CALENDAR_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Portal</label>
                <select value={evPortal} onChange={(e) => setEvPortal(e.target.value as PortalKey)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold">
                  <option value="SUPERVISOR">SUPERVISOR</option>
                  <option value="INTERNAL">INTERNAL</option>
                  <option value="CLIENT">CLIENT</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Date</label>
                <input type="date" value={evDate} onChange={(e) => setEvDate(e.target.value)} className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Start</label>
                <input type="time" value={evStartTime} onChange={(e) => setEvStartTime(e.target.value)} className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">End</label>
                <input type="time" value={evEndTime} onChange={(e) => setEvEndTime(e.target.value)} className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Recurrence</label>
                <select value={evRecurrence} onChange={(e) => setEvRecurrence(e.target.value as CalendarRecurrence)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold">
                  <option value="NONE">One-Time</option>
                  <option value="DAILY">Daily</option>
                  <option value="WEEKLY">Weekly</option>
                  <option value="MONTHLY">Monthly</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Reminder (Mins Before)</label>
                <input type="number" min={0} value={evReminder} onChange={(e) => setEvReminder(Number(e.target.value))} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input type="text" value={evLocation} onChange={(e) => setEvLocation(e.target.value)} placeholder="Location" className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs" />
              <input type="text" value={evPerson} onChange={(e) => setEvPerson(e.target.value)} placeholder="Assigned Person" className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs" />
            </div>
            <textarea rows={2} value={evDesc} onChange={(e) => setEvDesc(e.target.value)} placeholder="Notes & operational instructions..." className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs" />

            <label className="flex items-center gap-2 text-xs font-bold text-slate-700 pt-1">
              <input type="checkbox" checked={evSyncGoogleOnSave} onChange={(e) => setEvSyncGoogleOnSave(e.target.checked)} className="rounded" />
              <span>Sync directly to Google Calendar after confirmation</span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowEventModal(false)} className="px-4 py-2 bg-slate-100 rounded-xl text-xs font-bold">Cancel</button>
              <button type="submit" className="px-5 py-2 bg-[#0B4068] text-white rounded-xl text-xs font-bold">Save Event</button>
            </div>
          </form>
        </div>
      )}

      {/* Explicit Confirmation Dialog before ANY Google Calendar API mutation */}
      {pendingConfirm && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 border border-slate-200 shadow-2xl space-y-4">
            <h3 className="text-base font-black text-slate-900">{pendingConfirm.title}</h3>
            <p className="text-xs text-slate-600 leading-relaxed">{pendingConfirm.description}</p>
            {!hasCalendarToken && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-900">
                Google Calendar is not connected yet in this tab. Connect it first or click Confirm to verify session status.
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button onClick={() => setPendingConfirm(null)} className="px-4 py-2 bg-slate-100 rounded-xl text-xs font-bold">Cancel</button>
              <button
                disabled={syncing}
                onClick={executeConfirmedGoogleAction}
                className="px-4 py-2 bg-[#0B4068] text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
              >
                {syncing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Confirm Google Calendar Sync</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
