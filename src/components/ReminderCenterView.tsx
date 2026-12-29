import React, { useState, useEffect, useMemo } from 'react';
import {
  Bell,
  Plus,
  CheckCircle2,
  Clock,
  Smartphone,
  Laptop,
  Send,
  Settings,
  History,
  AlertTriangle,
  ShieldCheck,
  Volume2,
  Moon,
  Trash2,
  X,
  Loader2,
  Check,
  RefreshCw,
  ArrowRight,
  Info,
  Edit3,
  Download
} from 'lucide-react';
import { User } from 'firebase/auth';
import {
  ReminderRecord,
  ReminderCategory,
  ReminderTimingOption,
  ReminderRepeatOption,
  ReminderChannel,
  PushDeviceRecord,
  NotificationDeliveryLog,
  NotificationSettingsConfig,
  AdHocTask,
  CustomerComplaint,
  OperationalRequest,
  Machine,
  Attendance,
  SupervisorCheck,
  SupervisorCheckStatus,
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
import { AreaItem, TaskOccurrence, TaskTemplate } from '../types/taskMaster';
import { subscribeToCollection, updateDocument, serverTimestamp } from '../services/db';
import { mergeTemplatesWithOfficial, generateOccurrencesForRange } from '../services/taskMasterService';
import { buildFacilityAreaCatalog, getCheckBusinessDate } from '../services/areaInspectionService';
import {
  REMINDER_CATEGORIES,
  DEFAULT_ENABLED_CATEGORIES,
  getPushSupportStatus,
  requestPushPermissionAndRegisterToken,
  deactivateDeviceToken,
  getOrCreateNotificationSettings,
  saveNotificationSettings,
  saveReminderVerified,
  getPushServerStatus,
  sendTestPushNotification,
  computeLiveOperationalAlerts,
  PushSupportStatus
} from '../services/NotificationService';
import { getSystemToday, parseBusinessDateToDate } from '../utils/timezone';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { subDays, addDays } from 'date-fns';

interface ReminderCenterViewProps {
  user: User;
  onNavigate: (tab: string, extraData?: any) => void;
  effectiveRole?: UserRole;
}

export default function ReminderCenterView({ user, onNavigate, effectiveRole = 'SITE_SUPERVISOR' }: ReminderCenterViewProps) {
  const [activeTab, setActiveTab] = useState<'INBOX' | 'SCHEDULED' | 'DEVICES' | 'SETTINGS' | 'HISTORY'>('INBOX');
  const [reminders, setReminders] = useState<ReminderRecord[]>([]);
  const [devices, setDevices] = useState<PushDeviceRecord[]>([]);
  const [history, setHistory] = useState<NotificationDeliveryLog[]>([]);
  const [settings, setSettings] = useState<NotificationSettingsConfig | null>(null);

  // Live operational feeds for Inbox
  const [templates, setTemplates] = useState<TaskTemplate[]>([]);
  const [occurrencesMap, setOccurrencesMap] = useState<Record<string, Partial<TaskOccurrence>>>({});
  const [adHocTasks, setAdHocTasks] = useState<AdHocTask[]>([]);
  const [complaints, setComplaints] = useState<CustomerComplaint[]>([]);
  const [requests, setRequests] = useState<OperationalRequest[]>([]);
  const [machines, setMachines] = useState<Machine[]>([]);
  const [hasTodayAttendance, setHasTodayAttendance] = useState<boolean>(true);
  const [supervisorChecks, setSupervisorChecks] = useState<SupervisorCheck[]>([]);
  const [operationalAreas, setOperationalAreas] = useState<AreaItem[]>([]);
  const [groomingChecks, setGroomingChecks] = useState<GroomingCheckRecord[]>([]);
  const [cleaningActivities, setCleaningActivities] = useState<CleaningActivityRecord[]>([]);
  const [toolboxBriefings, setToolboxBriefings] = useState<ToolboxBriefingRecord[]>([]);
  const [weeklyPptRecords, setWeeklyPptRecords] = useState<WeeklyPptRecord[]>([]);
  const [isoDocuments, setIsoDocuments] = useState<IsoDocumentRecord[]>([]);
  const [internalIssues, setInternalIssues] = useState<InternalIssue[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItemRecord[]>([]);
  const [stockRequisitions, setStockRequisitions] = useState<StockRequisitionRecord[]>([]);
  const [monthlyInventoryReports, setMonthlyInventoryReports] = useState<MonthlyInventoryReportRecord[]>([]);
  const [documentRenewals, setDocumentRenewals] = useState<DocumentRenewalRecord[]>([]);

  const [pushStatus, setPushStatus] = useState<PushSupportStatus | null>(null);
  const [serverStatus, setServerStatus] = useState<{ adminConfigured: boolean; schedulerActive: boolean; missing: string[]; reason?: string } | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error' | 'warning'; text: string } | null>(null);
  const [registeringPush, setRegisteringPush] = useState(false);
  const [testingPush, setTestingPush] = useState(false);

  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  // Create/Edit Modal
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<ReminderRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    title: '',
    message: '',
    category: 'CUSTOM_SUPERVISOR' as ReminderCategory,
    priority: 'medium' as 'low' | 'medium' | 'high' | 'urgent',
    dueDate: getSystemToday(),
    dueTime: '09:00',
    timingOption: '15_MIN_BEFORE' as ReminderTimingOption,
    customOffsetMinutes: 10,
    repeatOption: 'ONCE' as ReminderRepeatOption,
    channel: 'BOTH' as ReminderChannel,
    relatedRoute: '/reminders',
    relatedRecordId: '',
    assignedTo: user.displayName || 'Supervisor',
    isActive: true
  });

  useEffect(() => {
    getPushSupportStatus().then(setPushStatus);
    getPushServerStatus().then(setServerStatus);
    getOrCreateNotificationSettings(user.uid).then(setSettings);

    const today = getSystemToday();
    const unsubRem = subscribeToCollection('reminders', (data) => {
      setReminders((data as ReminderRecord[]).sort((a, b) => `${a.dueDate} ${a.dueTime}`.localeCompare(`${b.dueDate} ${b.dueTime}`)));
    });
    const unsubDev = subscribeToCollection('pushDevices', (data) => {
      setDevices(data as PushDeviceRecord[]);
    });
    const unsubHist = subscribeToCollection('notificationHistory', (data) => {
      setHistory((data as NotificationDeliveryLog[]).sort((a, b) => `${b.createdDate || ''} ${b.createdTime || ''}`.localeCompare(`${a.createdDate || ''} ${a.createdTime || ''}`)));
    });
    const unsubTpl = subscribeToCollection('taskTemplates', d => setTemplates(d as TaskTemplate[]));
    const unsubOcc = subscribeToCollection('taskOccurrences', d => {
      const m: Record<string, Partial<TaskOccurrence>> = {};
      (d as TaskOccurrence[]).forEach(o => { m[o.id] = o; });
      setOccurrencesMap(m);
    });
    const unsubAdHoc = subscribeToCollection('adHocTasks', d => setAdHocTasks(d as AdHocTask[]));
    const unsubCmp = subscribeToCollection('customerComplaints', d => setComplaints(d as CustomerComplaint[]));
    const unsubReq = subscribeToCollection('operationalRequests', d => setRequests(d as OperationalRequest[]));
    const unsubMach = subscribeToCollection('machines', d => setMachines(d as Machine[]));
    const unsubAtt = subscribeToCollection('attendance', d => {
      const found = (d as Attendance[]).some(a => (a.businessDate || a.attendanceDate || a.date) === today || a.id === today);
      setHasTodayAttendance(found);
    });
    const unsubChecks = subscribeToCollection('supervisorChecks', d => setSupervisorChecks(d as SupervisorCheck[]));
    const unsubAreas = subscribeToCollection('operationalAreas', d => setOperationalAreas(d as AreaItem[]));
    const unsubGroom = subscribeToCollection('groomingChecks', d => setGroomingChecks(d as GroomingCheckRecord[]));
    const unsubAct = subscribeToCollection('cleaningActivities', d => setCleaningActivities(d as CleaningActivityRecord[]));
    const unsubTbx = subscribeToCollection('toolboxBriefings', d => setToolboxBriefings(d as ToolboxBriefingRecord[]));
    const unsubPpt = subscribeToCollection('weeklyPptRecords', d => setWeeklyPptRecords(d as WeeklyPptRecord[]));
    const unsubIso = subscribeToCollection('isoDocuments', d => setIsoDocuments(d as IsoDocumentRecord[]));
    const unsubIssues = subscribeToCollection('internalIssues', d => setInternalIssues(d as InternalIssue[]));
    const unsubInv = subscribeToCollection('inventoryItems', d => setInventoryItems(d as InventoryItemRecord[]));
    const unsubSr = subscribeToCollection('stockRequisitions', d => setStockRequisitions(d as StockRequisitionRecord[]));
    const unsubMInv = subscribeToCollection('monthlyInventoryReports', d => setMonthlyInventoryReports(d as MonthlyInventoryReportRecord[]));
    const unsubRen = subscribeToCollection('documentRenewals', d => setDocumentRenewals(d as DocumentRenewalRecord[]));

    return () => {
      unsubRem();
      unsubDev();
      unsubHist();
      unsubTpl();
      unsubOcc();
      unsubAdHoc();
      unsubCmp();
      unsubReq();
      unsubMach();
      unsubAtt();
      unsubChecks();
      unsubAreas();
      unsubGroom();
      unsubAct();
      unsubTbx();
      unsubPpt();
      unsubIso();
      unsubIssues();
      unsubInv();
      unsubSr();
      unsubMInv();
      unsubRen();
    };
  }, [user.uid]);

  const liveAlerts = useMemo(() => {
    const todayStr = getSystemToday();
    const activeTpl = mergeTemplatesWithOfficial(templates).filter(t => t.isActive !== false && !t.isArchived);
    const todayDate = parseBusinessDateToDate(todayStr);
    const occurrences = generateOccurrencesForRange(activeTpl, subDays(todayDate, 14), addDays(todayDate, 1), occurrencesMap, true);

    const catalog = buildFacilityAreaCatalog(operationalAreas);
    const checkedLocations = new Set<string>();
    const issueLocations = new Set<string>();
    supervisorChecks.forEach(c => {
      if (getCheckBusinessDate(c) !== todayStr) return;
      const loc = (c.location || '').trim().toLowerCase();
      if (!loc) return;
      checkedLocations.add(loc);
      if (
        c.status === SupervisorCheckStatus.NOT_CLEAN ||
        c.status === SupervisorCheckStatus.NEEDS_ATTENTION
      ) {
        issueLocations.add(loc);
      }
    });
    const uncheckedAreasToday = catalog.filter(a => !checkedLocations.has(a.name.trim().toLowerCase())).length;
    const areaIssuesToday = issueLocations.size;

    return computeLiveOperationalAlerts({
      effectiveRole,
      occurrences,
      adHocTasks,
      complaints,
      requests,
      machines,
      hasTodayAttendance,
      uncheckedAreasToday,
      areaIssuesToday,
      groomingChecks,
      cleaningActivities,
      toolboxBriefings,
      weeklyPptRecords,
      isoDocuments,
      internalIssues,
      inventoryItems,
      stockRequisitions,
      monthlyInventoryReports,
      documentRenewals
    });
  }, [
    effectiveRole,
    templates,
    occurrencesMap,
    adHocTasks,
    complaints,
    requests,
    machines,
    hasTodayAttendance,
    supervisorChecks,
    operationalAreas,
    groomingChecks,
    cleaningActivities,
    toolboxBriefings,
    weeklyPptRecords,
    isoDocuments,
    internalIssues,
    inventoryItems,
    stockRequisitions,
    monthlyInventoryReports,
    documentRenewals
  ]);

  const handleEnablePush = async () => {
    setRegisteringPush(true);
    setStatusMessage(null);
    const res = await requestPushPermissionAndRegisterToken(user, { promptIfDefault: true });
    const nextStatus = await getPushSupportStatus();
    setPushStatus(nextStatus);

    if (res.ok) {
      setStatusMessage({ type: 'success', text: `Device registered for FCM push alerts (ID: ${res.deviceId}).` });
    } else {
      setStatusMessage({
        type: res.missingCredential ? 'warning' : 'error',
        text: res.error || 'Could not enable push notifications.'
      });
    }
    setRegisteringPush(false);
  };

  const handleTestPush = async () => {
    setTestingPush(true);
    setStatusMessage(null);
    const res = await sendTestPushNotification(user.uid);
    const nextSrv = await getPushServerStatus();
    setServerStatus(nextSrv);
    if (res.ok) {
      setStatusMessage({ type: 'success', text: `Test push delivered to ${res.sentCount} active device(s).` });
    } else {
      setStatusMessage({
        type: res.status === 'CONFIG_MISSING' ? 'warning' : 'error',
        text: res.error || `Test push failed (${res.status}).`
      });
    }
    setTestingPush(false);
  };

  const openEditReminder = (rem: ReminderRecord) => {
    setEditing(rem);
    setForm({
      title: rem.title || '',
      message: rem.message || '',
      category: rem.category || 'CUSTOM_SUPERVISOR',
      priority: rem.priority || 'medium',
      dueDate: rem.dueDate || getSystemToday(),
      dueTime: rem.dueTime || '09:00',
      timingOption: rem.timingOption || '15_MIN_BEFORE',
      customOffsetMinutes: rem.customOffsetMinutes || 10,
      repeatOption: rem.repeatOption || 'ONCE',
      channel: rem.channel || 'BOTH',
      relatedRoute: rem.relatedRoute || '/reminders',
      relatedRecordId: rem.relatedRecordId || '',
      assignedTo: rem.assignedTo || user.displayName || 'Supervisor',
      isActive: rem.isActive !== false
    });
    setShowModal(true);
  };

  const handleSaveReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const catMeta = REMINDER_CATEGORIES.find(c => c.id === form.category);
      await saveReminderVerified(
        {
          ...editing,
          ...form,
          relatedRoute: form.relatedRoute || catMeta?.route || '/reminders',
          createdByUid: editing?.createdByUid || user.uid
        },
        !editing,
        user.displayName || 'Supervisor'
      );
      setStatusMessage({
        type: 'success',
        text: editing ? `Updated reminder "${form.title}".` : `Scheduled reminder "${form.title}".`
      });
      setShowModal(false);
      setEditing(null);
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err?.message || 'Failed to save reminder.' });
    } finally {
      setSaving(false);
    }
  };

  const handleCompleteReminder = async (r: ReminderRecord) => {
    await updateDocument('reminders', r.id, {
      isCompleted: !r.isCompleted,
      completedAt: !r.isCompleted ? new Date().toISOString() : '',
      updatedAt: serverTimestamp()
    });
  };

  const handleSnooze1Hr = async (r: ReminderRecord) => {
    const next = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    await updateDocument('reminders', r.id, {
      snoozedUntil: next,
      updatedAt: serverTimestamp()
    });
    setStatusMessage({ type: 'success', text: `Reminder "${r.title}" snoozed for 1 hour.` });
  };

  return (
    <div className="space-y-6 pb-20">
      <header className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-blue-600 mb-1">
            <Bell className="w-4 h-4" />
            <span>REAL-TIME PUSH & OPERATIONS REMINDER CENTER</span>
          </div>
          <h1 className="text-2xl md:text-3xl font-black text-slate-900 tracking-tight">
            REMINDERS & PUSH ALERTS
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Phone & Desktop FCM push notifications, live overdue action inbox, quiet hours, and device token management.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isInstallable && !isInstalled && (
            <button
              onClick={() => install()}
              className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm"
            >
              <Download className="w-4 h-4" />
              <span>Install App</span>
            </button>
          )}
          <button
            onClick={handleEnablePush}
            disabled={registeringPush}
            className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm disabled:opacity-50"
          >
            {registeringPush ? <Loader2 className="w-4 h-4 animate-spin" /> : <Bell className="w-4 h-4" />}
            <span>{pushStatus?.permission === 'granted' && pushStatus?.vapidConfigured ? 'Refresh Device Token' : 'Enable Push Alerts'}</span>
          </button>
          <button
            onClick={handleTestPush}
            disabled={testingPush}
            className="px-4 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            {testingPush ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4 text-emerald-600" />}
            <span>Test Push</span>
          </button>
          <button
            onClick={() => {
              setEditing(null);
              setForm({
                title: '',
                message: '',
                category: 'CUSTOM_SUPERVISOR',
                priority: 'medium',
                dueDate: getSystemToday(),
                dueTime: '09:00',
                timingOption: '15_MIN_BEFORE',
                customOffsetMinutes: 10,
                repeatOption: 'ONCE',
                channel: 'BOTH',
                relatedRoute: '/reminders',
                relatedRecordId: '',
                assignedTo: user.displayName || 'Supervisor',
                isActive: true
              });
              setShowModal(true);
            }}
            className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>New Reminder</span>
          </button>
        </div>
      </header>

      {/* Honest Push & iOS Status Banner */}
      {(pushStatus?.needsIosHomeScreenInstall || (isIOS && !isInstalled) || !pushStatus?.vapidConfigured || (serverStatus && !serverStatus.adminConfigured)) && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-xs text-amber-950 space-y-2">
          <div className="flex items-center gap-2 font-black uppercase tracking-wider text-amber-800">
            <Info className="w-4 h-4" />
            <span>Push Notification Configuration Notice</span>
          </div>
          {(pushStatus?.needsIosHomeScreenInstall || (isIOS && !isInstalled)) && (
            <p>
              <strong>iPhone / iPad PWA Required:</strong> To receive Web Push on iOS, open this HTTPS URL in Safari, tap <strong>Share → Add to Home Screen</strong>, and launch the app from the Home Screen icon before tapping Enable Push Alerts.
            </p>
          )}
          {!pushStatus?.vapidConfigured && (
            <p>
              <strong>Client Credential Missing:</strong> <code>VITE_FIREBASE_VAPID_KEY</code> is not set in environment variables (Firebase Console → Project Settings → Cloud Messaging → Web Push certificates).
            </p>
          )}
          {serverStatus && !serverStatus.adminConfigured && (
            <p>
              <strong>Server Credential Missing:</strong> <code>FIREBASE_SERVICE_ACCOUNT_JSON</code> is not set on the server (`server.ts`), so background/test server push dispatch cannot send via FCM until configured.
            </p>
          )}
        </div>
      )}

      {statusMessage && (
        <div className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between ${
          statusMessage.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' :
          statusMessage.type === 'warning' ? 'bg-amber-50 border-amber-200 text-amber-900' :
          'bg-rose-50 border-rose-200 text-rose-800'
        }`}>
          <span>{statusMessage.text}</span>
          <button onClick={() => setStatusMessage(null)}>✕</button>
        </div>
      )}

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'INBOX', label: `Live Alerts Inbox (${liveAlerts.length})` },
          { id: 'SCHEDULED', label: `Scheduled Reminders (${reminders.filter(r => !r.isCompleted).length})` },
          { id: 'DEVICES', label: `Registered Devices (${devices.filter(d => d.isActive).length})` },
          { id: 'SETTINGS', label: 'Preferences & Quiet Hours' },
          { id: 'HISTORY', label: `Delivery Logs (${history.length})` }
        ].map(t => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id as any)}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              activeTab === t.id ? 'bg-slate-900 text-white shadow-xs' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* INBOX TAB */}
      {activeTab === 'INBOX' && (
        <div className="space-y-3">
          {liveAlerts.length === 0 ? (
            <div className="bg-white rounded-3xl p-12 text-center border border-slate-200">
              <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
              <p className="text-sm font-bold text-slate-800">All clear — no pending operational alerts right now</p>
            </div>
          ) : (
            liveAlerts.map(alert => (
              <div key={alert.id} className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className={`text-[10px] font-black px-2 py-0.5 rounded-md ${
                      alert.severity === 'urgent' ? 'bg-rose-600 text-white' :
                      alert.severity === 'high' ? 'bg-amber-100 text-amber-800' :
                      'bg-blue-100 text-blue-800'
                    }`}>
                      {alert.badge}
                    </span>
                    <span className="text-[11px] font-mono text-slate-500">{alert.dueDate}</span>
                  </div>
                  <h4 className="text-sm font-bold text-slate-900">{alert.title}</h4>
                  <p className="text-xs text-slate-600">{alert.description}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
                  <button
                    onClick={() => {
                      setEditing(null);
                      setForm({
                        title: alert.title,
                        message: alert.description,
                        category: alert.category,
                        priority: alert.severity === 'urgent' ? 'urgent' : alert.severity === 'high' ? 'high' : 'medium',
                        dueDate: alert.dueDate || getSystemToday(),
                        dueTime: '09:00',
                        timingOption: 'AT_TIME',
                        customOffsetMinutes: 10,
                        repeatOption: 'ONCE',
                        channel: 'BOTH',
                        relatedRoute: alert.route,
                        relatedRecordId: alert.relatedRecordId || '',
                        assignedTo: user.displayName || 'Supervisor',
                        isActive: true
                      });
                      setShowModal(true);
                    }}
                    className="px-3.5 py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-xl text-xs font-bold flex items-center gap-1.5"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>Schedule Push</span>
                  </button>
                  <button
                    onClick={() => onNavigate(alert.route)}
                    className="px-4 py-2 bg-slate-900 hover:bg-blue-600 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
                  >
                    <span>Open Module</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* SCHEDULED REMINDERS TAB */}
      {activeTab === 'SCHEDULED' && (
        <div className="space-y-3">
          {reminders.length === 0 ? (
            <div className="bg-white rounded-3xl p-12 text-center border border-dashed border-slate-200">
              <Clock className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-bold text-slate-700">No custom scheduled reminders yet</p>
            </div>
          ) : (
            reminders.map(rem => (
              <div key={rem.id} className={`bg-white p-4 rounded-2xl border shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${rem.isCompleted || !rem.isActive ? 'opacity-65 border-slate-200' : 'border-slate-200'}`}>
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 bg-slate-100 rounded text-slate-700">{rem.reminderId}</span>
                    <span className="text-[10px] font-bold px-2 py-0.5 bg-blue-50 text-blue-700 rounded">{rem.category.replace(/_/g, ' ')}</span>
                    <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded ${
                      rem.priority === 'urgent' ? 'bg-rose-600 text-white' :
                      rem.priority === 'high' ? 'bg-amber-100 text-amber-800' :
                      'bg-slate-100 text-slate-600'
                    }`}>{rem.priority || 'medium'}</span>
                    {!rem.isActive && (
                      <span className="text-[10px] font-black uppercase px-2 py-0.5 bg-slate-200 text-slate-700 rounded">INACTIVE</span>
                    )}
                    {rem.relatedRecordId && (
                      <span className="text-[10px] font-mono px-2 py-0.5 bg-indigo-50 text-indigo-700 rounded">Ref: {rem.relatedRecordId}</span>
                    )}
                    <span className="text-[10px] font-mono text-slate-500">{rem.dueDate} @ {rem.dueTime} MYT ({rem.repeatOption})</span>
                  </div>
                  <h4 className={`text-sm font-bold ${rem.isCompleted ? 'line-through text-slate-500' : 'text-slate-900'}`}>{rem.title}</h4>
                  <p className="text-xs text-slate-600">{rem.message}</p>
                  {rem.assignedTo && (
                    <p className="text-[11px] text-slate-500">Assigned: <span className="font-semibold text-slate-700">{rem.assignedTo}</span> · Channel: {rem.channel}</p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => openEditReminder(rem)}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-[11px] font-bold flex items-center gap-1"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>Edit</span>
                  </button>
                  {!rem.isCompleted && (
                    <button onClick={() => handleSnooze1Hr(rem)} className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 rounded-xl text-[11px] font-bold">
                      Snooze 1h
                    </button>
                  )}
                  <button onClick={() => handleCompleteReminder(rem)} className={`px-3 py-1.5 rounded-xl text-[11px] font-bold ${rem.isCompleted ? 'bg-slate-100 text-slate-700' : 'bg-emerald-600 text-white'}`}>
                    {rem.isCompleted ? 'Reopen' : 'Done'}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* REGISTERED DEVICES TAB */}
      {activeTab === 'DEVICES' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {devices.length === 0 ? (
            <div className="col-span-full bg-white rounded-3xl p-10 text-center border border-dashed border-slate-200 text-xs text-slate-500">
              No devices registered yet. Tap "Enable Push Alerts" above to register this phone or laptop.
            </div>
          ) : (
            devices.map(dev => (
              <div key={dev.id} className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="p-2.5 bg-slate-100 rounded-xl text-slate-700">
                    {dev.deviceType === 'Mobile' ? <Smartphone className="w-5 h-5 text-blue-600" /> : <Laptop className="w-5 h-5 text-slate-700" />}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-black text-slate-900 truncate">{dev.deviceName}</p>
                    <p className="text-[11px] text-slate-500 truncate">{dev.email || dev.displayName} · {dev.isStandalonePwa ? 'Installed PWA' : 'Browser'}</p>
                    <span className={`inline-block mt-1 text-[10px] font-black px-2 py-0.5 rounded ${dev.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>
                      {dev.isActive ? 'ACTIVE TOKEN' : 'INACTIVE'}
                    </span>
                  </div>
                </div>
                {dev.isActive && (
                  <button
                    onClick={() => deactivateDeviceToken(dev.id)}
                    className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl text-[11px] font-bold"
                  >
                    Disable
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* SETTINGS TAB */}
      {activeTab === 'SETTINGS' && settings && (
        <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-5 text-xs">
          <div className="flex items-center justify-between pb-3 border-b">
            <div>
              <h3 className="text-sm font-black text-slate-900">Push & Quiet Hours Preferences</h3>
              <p className="text-slate-500">Controls server push dispatch & duplicate/quiet-hour filtering for your account.</p>
            </div>
            <button
              onClick={async () => {
                await saveNotificationSettings(settings);
                setStatusMessage({ type: 'success', text: 'Notification preferences saved to central database.' });
              }}
              className="px-4 py-2 bg-blue-600 text-white rounded-xl font-bold"
            >
              Save Settings
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-200 font-bold">
              <span>Enable Push Notifications</span>
              <input
                type="checkbox"
                checked={settings.pushEnabled}
                onChange={e => setSettings({ ...settings, pushEnabled: e.target.checked })}
              />
            </label>
            <label className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-200 font-bold">
              <span>Enable In-App Alert Sound</span>
              <input
                type="checkbox"
                checked={settings.inAppSoundEnabled !== false}
                onChange={e => setSettings({ ...settings, inAppSoundEnabled: e.target.checked })}
              />
            </label>
            <label className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-200 font-bold">
              <span>Enable Quiet Hours (No Push)</span>
              <input
                type="checkbox"
                checked={settings.quietHoursEnabled}
                onChange={e => setSettings({ ...settings, quietHoursEnabled: e.target.checked })}
              />
            </label>
            <label className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-200 font-bold">
              <span>Daily Shift Reminder Summary Push</span>
              <input
                type="checkbox"
                checked={settings.dailySummaryEnabled !== false}
                onChange={e => setSettings({ ...settings, dailySummaryEnabled: e.target.checked })}
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {settings.quietHoursEnabled && (
              <>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Quiet Hours Start (MYT)</label>
                  <input type="time" value={settings.quietHoursStart} onChange={e => setSettings({ ...settings, quietHoursStart: e.target.value })} className="w-full p-2.5 bg-slate-50 border rounded-xl font-mono" />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Quiet Hours End (MYT)</label>
                  <input type="time" value={settings.quietHoursEnd} onChange={e => setSettings({ ...settings, quietHoursEnd: e.target.value })} className="w-full p-2.5 bg-slate-50 border rounded-xl font-mono" />
                </div>
              </>
            )}
            {settings.dailySummaryEnabled !== false && (
              <div>
                <label className="font-bold text-slate-600 block mb-1">Daily Summary Time (MYT)</label>
                <input type="time" value={settings.dailySummaryTime || '08:00'} onChange={e => setSettings({ ...settings, dailySummaryTime: e.target.value })} className="w-full p-2.5 bg-slate-50 border rounded-xl font-mono" />
              </div>
            )}
          </div>

          <div>
            <p className="font-black text-slate-800 uppercase tracking-wider mb-2">
              Enabled Reminder Categories ({REMINDER_CATEGORIES.length})
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {REMINDER_CATEGORIES.map(cat => (
                <label key={cat.id} className="flex items-center justify-between p-2.5 bg-slate-50 rounded-xl border border-slate-200 font-semibold">
                  <span>{cat.label}</span>
                  <input
                    type="checkbox"
                    checked={settings.enabledCategories?.[cat.id] !== false}
                    onChange={e =>
                      setSettings({
                        ...settings,
                        enabledCategories: {
                          ...(settings.enabledCategories || DEFAULT_ENABLED_CATEGORIES),
                          [cat.id]: e.target.checked
                        }
                      })
                    }
                  />
                </label>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* HISTORY TAB */}
      {activeTab === 'HISTORY' && (
        <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b text-[10px] font-black uppercase text-slate-500">
                <tr>
                  <th className="p-3">Date / Time</th>
                  <th className="p-3">Title</th>
                  <th className="p-3">Category</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Sent / Failed</th>
                  <th className="p-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.slice(0, 40).map(h => (
                  <tr key={h.id}>
                    <td className="p-3 font-mono text-[11px]">{h.createdDate} {h.createdTime}</td>
                    <td className="p-3 font-bold text-slate-800">{h.title}</td>
                    <td className="p-3 text-slate-600">{h.category}</td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-black ${
                        h.status === 'SENT' ? 'bg-emerald-100 text-emerald-800' :
                        h.status === 'CONFIG_MISSING' ? 'bg-amber-100 text-amber-800' :
                        'bg-rose-100 text-rose-800'
                      }`}>{h.status}</span>
                    </td>
                    <td className="p-3 font-mono">{h.sentCount} / {h.failedCount}</td>
                    <td className="p-3 text-slate-500 max-w-xs truncate">{h.errorMessage || h.body}</td>
                  </tr>
                ))}
                {history.length === 0 && (
                  <tr><td colSpan={6} className="p-8 text-center text-slate-400">No notification delivery logs recorded yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CREATE / EDIT REMINDER MODAL */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="p-5 bg-slate-900 text-white flex items-center justify-between sticky top-0">
              <h3 className="text-base font-black">{editing ? `Edit Reminder (${editing.reminderId})` : 'Schedule Custom Reminder'}</h3>
              <button onClick={() => setShowModal(false)}><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSaveReminder} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Category</label>
                  <select value={form.category} onChange={e => setForm({ ...form, category: e.target.value as ReminderCategory })} className="w-full p-2.5 bg-slate-50 border rounded-xl font-bold">
                    {REMINDER_CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Priority</label>
                  <select value={form.priority} onChange={e => setForm({ ...form, priority: e.target.value as any })} className="w-full p-2.5 bg-slate-50 border rounded-xl font-bold">
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="font-bold text-slate-600 block mb-1">Title</label>
                <input type="text" required value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="e.g. Inspect Cleanroom Scrubber Battery" className="w-full p-2.5 bg-slate-50 border rounded-xl" />
              </div>
              <div>
                <label className="font-bold text-slate-600 block mb-1">Description / Instructions</label>
                <textarea required rows={2} value={form.message} onChange={e => setForm({ ...form, message: e.target.value })} className="w-full p-2.5 bg-slate-50 border rounded-xl" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Related Record ID (Optional)</label>
                  <input type="text" value={form.relatedRecordId} onChange={e => setForm({ ...form, relatedRecordId: e.target.value })} placeholder="e.g. CMP-2026-0012 / REQ-2026-00125" className="w-full p-2.5 bg-slate-50 border rounded-xl font-mono" />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Assigned User</label>
                  <input type="text" value={form.assignedTo} onChange={e => setForm({ ...form, assignedTo: e.target.value })} placeholder="Supervisor / Staff Name" className="w-full p-2.5 bg-slate-50 border rounded-xl" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Date</label>
                  <input type="date" required value={form.dueDate} onChange={e => setForm({ ...form, dueDate: e.target.value })} className="w-full p-2.5 bg-slate-50 border rounded-xl font-mono" />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Time (MYT)</label>
                  <input type="time" required value={form.dueTime} onChange={e => setForm({ ...form, dueTime: e.target.value })} className="w-full p-2.5 bg-slate-50 border rounded-xl font-mono" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Notify Timing</label>
                  <select value={form.timingOption} onChange={e => setForm({ ...form, timingOption: e.target.value as ReminderTimingOption })} className="w-full p-2.5 bg-slate-50 border rounded-xl font-bold">
                    <option value="AT_TIME">At exact time</option>
                    <option value="15_MIN_BEFORE">15 min before</option>
                    <option value="30_MIN_BEFORE">30 min before</option>
                    <option value="1_HOUR_BEFORE">1 hour before</option>
                    <option value="1_DAY_BEFORE">1 day before</option>
                    <option value="CUSTOM">Custom offset</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Repeat</label>
                  <select value={form.repeatOption} onChange={e => setForm({ ...form, repeatOption: e.target.value as ReminderRepeatOption })} className="w-full p-2.5 bg-slate-50 border rounded-xl font-bold">
                    <option value="ONCE">Once</option>
                    <option value="DAILY">Daily</option>
                    <option value="WEEKLY">Weekly</option>
                    <option value="MONTHLY">Monthly</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Channel</label>
                  <select value={form.channel} onChange={e => setForm({ ...form, channel: e.target.value as ReminderChannel })} className="w-full p-2.5 bg-slate-50 border rounded-xl font-bold">
                    <option value="BOTH">Push + In-App</option>
                    <option value="PUSH">Push Only</option>
                    <option value="IN_APP">In-App Only</option>
                  </select>
                </div>
              </div>
              {form.timingOption === 'CUSTOM' && (
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Custom Minutes Before</label>
                  <input type="number" min={1} max={1440} value={form.customOffsetMinutes} onChange={e => setForm({ ...form, customOffsetMinutes: Number(e.target.value) })} className="w-full p-2.5 bg-slate-50 border rounded-xl font-mono" />
                </div>
              )}
              <label className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-200 font-bold">
                <span>Reminder Active (Dispatch Push When Due)</span>
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={e => setForm({ ...form, isActive: e.target.checked })}
                />
              </label>
              <div className="flex justify-end gap-2 pt-3 border-t">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 border rounded-xl font-bold">Cancel</button>
                <button type="submit" disabled={saving} className="px-5 py-2 bg-slate-900 text-white rounded-xl font-bold flex items-center gap-2">
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  <span>{saving ? 'Saving...' : editing ? 'Update Reminder' : 'Save Reminder'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
