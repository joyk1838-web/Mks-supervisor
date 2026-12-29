import React, { useState, useEffect } from 'react';
import {
  ClipboardCheck,
  Calendar,
  AlertCircle,
  CheckCircle2,
  Users,
  ArrowRight,
  Plus,
  RefreshCcw,
  Monitor,
  ShieldCheck,
  CheckSquare,
  CreditCard,
  CalendarDays,
  Wrench,
  FileText,
  Share2,
  Building2,
  AlertTriangle,
  QrCode,
  MessageSquare,
  GraduationCap,
  Lightbulb,
  FileBarChart,
  Bell,
  Smartphone,
  Laptop,
  ClipboardList,
  ShieldAlert,
  Layers,
  X,
  Package,
  MapPin,
  Camera,
  FolderCheck,
  Presentation,
  UserCheck,
  Briefcase
} from 'lucide-react';
import {
  Task,
  TaskStatus,
  Attendance,
  Machine,
  MachineCondition,
  RequestStatus,
  TaskTemplate,
  TaskOccurrence,
  CustomerFeedback,
  TrainingRecord,
  TaskLog,
  CustomerComplaint,
  AdHocTask,
  OperationalRequest,
  ReminderRecord,
  ClientReportRecord,
  Staff,
  SystemConfig,
  SupervisorCheck,
  SupervisorCheckStatus,
  GroomingCheckRecord,
  CleaningActivityRecord,
  ToolboxBriefingRecord,
  WeeklyPptRecord,
  InternalIssue,
  IsoDocumentRecord,
  InventoryItemRecord,
  StockRequisitionRecord,
  InternalAuditRecord,
  DocumentRenewalRecord,
  MeetingRecord,
  UserRole
} from '../types';
import { AreaItem } from '../types/taskMaster';
import { subscribeToCollection, addDocument, serverTimestamp, triggerGlobalSyncRefresh } from '../services/db';
import { INITIAL_TASKS } from '../constants/seedData';
import { generateOccurrencesForRange, calculateTaskMetrics, mergeTemplatesWithOfficial } from '../services/taskMasterService';
import { isAdHocDone } from '../services/adHocService';
import { buildFacilityAreaCatalog, getCheckBusinessDate } from '../services/areaInspectionService';
import { buildLiveOperationalScheduleFeed } from '../services/googleCalendarService';
import { COMPANY_SITE_INFO } from '../constants/management';
import { ManagementContactStrip } from './ManagementDirectoryView';
import {
  getSystemToday,
  formatDateKL,
  getMonthRangeKL,
  parseBusinessDateToDate,
  APP_TIMEZONE
} from '../utils/timezone';
import { getDeviceType } from '../utils/device';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { BRAND } from '../constants/brand';
import { subscribeToConfig } from '../services/configService';
import { subDays, format, addMonths, startOfWeek, endOfWeek, addDays } from 'date-fns';
import TaskCompletionTrendCard from './TaskCompletionTrendCard';
import { AnimatedNumber } from './common/MotionPrimitives';

interface DashboardProps {
  onNavigate: (tab: string, extraData?: any) => void;
  effectiveRole?: UserRole;
}

export default function DashboardView({ onNavigate, effectiveRole = 'SITE_SUPERVISOR' }: DashboardProps) {
  const prefersReducedMotion = useReducedMotion();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [taskTemplates, setTaskTemplates] = useState<TaskTemplate[]>([]);
  const [taskOccurrencesMap, setTaskOccurrencesMap] = useState<Record<string, Partial<TaskOccurrence>>>({});
  const [taskLogs, setTaskLogs] = useState<TaskLog[]>([]);
  const [attendance, setAttendance] = useState<Attendance | null>(null);
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [machines, setMachines] = useState<Machine[]>([]);
  const [clientIssues, setClientIssues] = useState<any[]>([]);
  const [feedbacks, setFeedbacks] = useState<CustomerFeedback[]>([]);
  const [complaints, setComplaints] = useState<CustomerComplaint[]>([]);
  const [adHocTasks, setAdHocTasks] = useState<AdHocTask[]>([]);
  const [opRequests, setOpRequests] = useState<OperationalRequest[]>([]);
  const [reminders, setReminders] = useState<ReminderRecord[]>([]);
  const [clientReportRecords, setClientReportRecords] = useState<ClientReportRecord[]>([]);
  const [trainings, setTrainings] = useState<TrainingRecord[]>([]);
  const [supervisorChecks, setSupervisorChecks] = useState<SupervisorCheck[]>([]);
  const [operationalAreas, setOperationalAreas] = useState<AreaItem[]>([]);
  const [groomingChecks, setGroomingChecks] = useState<GroomingCheckRecord[]>([]);
  const [cleaningActivities, setCleaningActivities] = useState<CleaningActivityRecord[]>([]);
  const [toolboxBriefings, setToolboxBriefings] = useState<ToolboxBriefingRecord[]>([]);
  const [weeklyPptRecords, setWeeklyPptRecords] = useState<WeeklyPptRecord[]>([]);
  const [internalIssues, setInternalIssues] = useState<InternalIssue[]>([]);
  const [isoDocuments, setIsoDocuments] = useState<IsoDocumentRecord[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItemRecord[]>([]);
  const [stockRequisitions, setStockRequisitions] = useState<StockRequisitionRecord[]>([]);
  const [internalAudits, setInternalAudits] = useState<InternalAuditRecord[]>([]);
  const [documentRenewals, setDocumentRenewals] = useState<DocumentRenewalRecord[]>([]);
  const [meetingRecords, setMeetingRecords] = useState<MeetingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [requestDescription, setRequestDescription] = useState('');
  const [requestLoading, setRequestLoading] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [config, setConfig] = useState<SystemConfig | null>(null);

  useEffect(() => {
    const todayStr = getSystemToday();
    const unsubs = [
      subscribeToConfig(setConfig),
      subscribeToCollection('tasks', (data) => setTasks(data as Task[])),
      subscribeToCollection('taskTemplates', (data) => setTaskTemplates(data as TaskTemplate[])),
      subscribeToCollection('taskOccurrences', (data) => {
        const map: Record<string, Partial<TaskOccurrence>> = {};
        (data as TaskOccurrence[]).forEach(o => { map[o.id] = o; });
        setTaskOccurrencesMap(map);
      }),
      subscribeToCollection('taskLogs', (data) => setTaskLogs(data as TaskLog[])),
      subscribeToCollection('staff', (data) => setStaffList(data as Staff[])),
      subscribeToCollection('attendance', (data) => {
        const today = (data as Attendance[]).find(a =>
          (a.businessDate || a.attendanceDate || a.date) === todayStr || a.id === todayStr
        );
        if (today) setAttendance(today);
      }),
      subscribeToCollection('machines', (data) => setMachines(data as Machine[])),
      subscribeToCollection('clientIssueReports', (data) => setClientIssues(data as any[])),
      subscribeToCollection('customerFeedback', (data) => setFeedbacks(data as CustomerFeedback[])),
      subscribeToCollection('customerComplaints', (data) => setComplaints(data as CustomerComplaint[])),
      subscribeToCollection('adHocTasks', (data) => setAdHocTasks(data as AdHocTask[])),
      subscribeToCollection('operationalRequests', (data) => setOpRequests(data as OperationalRequest[])),
      subscribeToCollection('reminders', (data) => setReminders(data as ReminderRecord[])),
      subscribeToCollection('clientReports', (data) => setClientReportRecords(data as ClientReportRecord[])),
      subscribeToCollection('trainingSessions', (data) => setTrainings(data as TrainingRecord[])),
      subscribeToCollection('supervisorChecks', (data) => setSupervisorChecks(data as SupervisorCheck[])),
      subscribeToCollection('operationalAreas', (data) => setOperationalAreas(data as AreaItem[])),
      subscribeToCollection('groomingChecks', (data) => setGroomingChecks(data as GroomingCheckRecord[])),
      subscribeToCollection('cleaningActivities', (data) => setCleaningActivities(data as CleaningActivityRecord[])),
      subscribeToCollection('toolboxBriefings', (data) => setToolboxBriefings(data as ToolboxBriefingRecord[])),
      subscribeToCollection('weeklyPptRecords', (data) => setWeeklyPptRecords(data as WeeklyPptRecord[])),
      subscribeToCollection('internalIssues', (data) => setInternalIssues(data as InternalIssue[])),
      subscribeToCollection('isoDocuments', (data) => setIsoDocuments(data as IsoDocumentRecord[])),
      subscribeToCollection('inventoryItems', (data) => setInventoryItems(data as InventoryItemRecord[])),
      subscribeToCollection('stockRequisitions', (data) => setStockRequisitions(data as StockRequisitionRecord[])),
      subscribeToCollection('internalAudits', (data) => setInternalAudits(data as InternalAuditRecord[])),
      subscribeToCollection('documentRenewals', (data) => setDocumentRenewals(data as DocumentRenewalRecord[])),
      subscribeToCollection('meetingRecords', (data) => setMeetingRecords(data as MeetingRecord[]))
    ];

    const timer = setTimeout(() => setLoading(false), 600);
    return () => {
      clearTimeout(timer);
      unsubs.forEach(u => u());
    };
  }, []);

  const activeTemplates = mergeTemplatesWithOfficial(taskTemplates).filter(t => t.isActive !== false && !t.isArchived);
  const todayStr = getSystemToday();
  const todayDate = parseBusinessDateToDate(todayStr);
  const rangeStart = subDays(todayDate, 32);
  const monthRange = getMonthRangeKL();
  const endM = parseBusinessDateToDate(monthRange.end);
  const occurrences = generateOccurrencesForRange(activeTemplates, rangeStart, endM, taskOccurrencesMap);
  const taskEngineMetrics = calculateTaskMetrics(occurrences);
  const todayTasks = occurrences.filter(t => t.dueDate === todayStr);

  const stats = {
    today: todayTasks.length || tasks.length,
    pending: occurrences.filter(t => t.status === 'pending' || t.status === 'not_started').length,
    overdue: taskEngineMetrics.overdue,
    completed: occurrences.filter(t => t.status === 'completed' || t.status === 'verified').length,
  };

  const alertMachines = machines.filter(m => m.isActive !== false && m.lastCondition !== MachineCondition.GOOD);
  const targetManpower = config?.targetPax || COMPANY_SITE_INFO.teamTarget.totalManpower;
  const onsitePax = (attendance?.present || 0) + (attendance?.supportIn || 0) + (attendance?.emergency || 0);
  const manpowerStatus = onsitePax < targetManpower ? 'shortage' : onsitePax > targetManpower ? 'overstaff' : 'perfect';

  const activeEmployeesCount = staffList.filter(s => s.status !== 'RESIGNED' && s.status !== 'TRANSFERRED' && s.isActive !== false).length;
  const openClientIssues = clientIssues.filter(r => r.status !== 'Completed').length;

  const activeComplaints = complaints.filter(c => !c.isArchived);
  const openComplaintsCount = activeComplaints.filter(c => !['RESOLVED', 'CLOSED'].includes(c.status)).length;
  const openFeedbackCount = feedbacks.filter(f => !f.isArchived && ['NEW', 'OPEN', 'IN PROGRESS'].includes(f.status)).length;

  const activeAdHoc = adHocTasks.filter(a => !a.isArchived);
  const openAdHocCount = activeAdHoc.filter(a => !isAdHocDone(a.status)).length;

  const openRequestsCount = opRequests.filter(r => !['COMPLETED', 'CANCELLED'].includes(r.status)).length;
  const activeRemindersCount = reminders.filter(r => r.isActive && !r.isCompleted).length;

  const overdueAdHocCount = activeAdHoc.filter(
    a => !isAdHocDone(a.status) && a.plannedStartDate && a.plannedStartDate < todayStr
  ).length;
  const overdueComplaintsCount = activeComplaints.filter(
    c => !['RESOLVED', 'CLOSED'].includes(c.status) && c.dueDate && c.dueDate < todayStr
  ).length;
  const overdueRequestsCount = opRequests.filter(r => {
    const reqDue = r.nextFollowUpDate || r.requiredByDate;
    return !['COMPLETED', 'CANCELLED'].includes(r.status) && reqDue && reqDue < todayStr;
  }).length;
  const overdueActionsCount = stats.overdue + overdueAdHocCount + overdueComplaintsCount + overdueRequestsCount;

  const inventoryAlertsCount = opRequests.filter(
    r =>
      !['COMPLETED', 'CANCELLED'].includes(r.status) &&
      ['PRODUCT / CONSUMABLE', 'PURCHASE / ORDER', 'PPE'].includes(r.requestType)
  ).length;

  const latestClientReport = [...clientReportRecords].sort((a, b) =>
    `${b.endDate || ''}`.localeCompare(`${a.endDate || ''}`)
  )[0];

  const plannedTrainings = trainings.filter(t => !t.isArchived && t.status === 'Scheduled').length;
  const completedTrainings = trainings.filter(t => !t.isArchived && t.status === 'Completed').length;

  const facilityAreas = buildFacilityAreaCatalog(operationalAreas, config);
  const todayAreaChecks = supervisorChecks.filter(c => getCheckBusinessDate(c) === todayStr);
  const checkedAreaKeysToday = new Set(todayAreaChecks.map(c => (c.location || '').trim().toLowerCase()));
  const areasCheckedTodayCount = facilityAreas.filter(a => checkedAreaKeysToday.has(a.name.toLowerCase())).length;
  const uncheckedAreasTodayCount = Math.max(0, facilityAreas.length - areasCheckedTodayCount);
  const areaIssuesTodayCount = todayAreaChecks.filter(
    c => c.status === SupervisorCheckStatus.NEEDS_ATTENTION || c.status === SupervisorCheckStatus.NOT_CLEAN
  ).length;

  const isClientOrCleaner = effectiveRole === 'CLIENT' || effectiveRole === 'CLEANER';

  // Three-Portal Enterprise Metrics
  const weekStartStr = format(startOfWeek(todayDate, { weekStartsOn: 1 }), 'yyyy-MM-dd');
  const weekEndStr = format(endOfWeek(todayDate, { weekStartsOn: 1 }), 'yyyy-MM-dd');
  const thursdayDeadlineStr = format(addDays(startOfWeek(todayDate, { weekStartsOn: 1 }), 3), 'yyyy-MM-dd');

  const todayGrooming = groomingChecks.filter((g) => !g.isArchived && g.businessDate === todayStr);
  const groomingPassRate = todayGrooming.length > 0
    ? Math.round((todayGrooming.filter((g) => g.status === 'PASS').length / todayGrooming.length) * 100)
    : 0;
  const todayActivities = cleaningActivities.filter((a) => !a.isArchived && a.businessDate === todayStr);
  const toolboxCompletedThisWeek = toolboxBriefings.filter(
    (b) => !b.isArchived && b.status === 'COMPLETED' && b.briefingDate >= weekStartStr && b.briefingDate <= weekEndStr
  ).length;
  const latestWeekPpt = weeklyPptRecords
    .filter((p) => !p.isArchived && p.thursdayDeadline >= weekStartStr && p.thursdayDeadline <= weekEndStr)[0];

  const openInternalIssues = internalIssues.filter((i) => !i.isArchived && !['RESOLVED', 'CLOSED'].includes(i.status));
  const overdueInternalIssues = openInternalIssues.filter((i) => i.nextFollowUpDate && i.nextFollowUpDate < todayStr);
  const pendingIsoDocs = isoDocuments.filter((d) => !d.isArchived && d.completionStatus !== 'COMPLETED');
  const overdueIsoDocs = pendingIsoDocs.filter((d) => d.completionStatus === 'OVERDUE' || (d.submissionDeadline && d.submissionDeadline < todayStr));
  const lowStockCount = inventoryItems.filter((i) => !i.isArchived && (i.closingBalance <= i.minStockLevel || Math.abs(i.discrepancyQty || 0) > 0)).length;
  const pendingSrCount = stockRequisitions.filter((sr) => !sr.isArchived && !['RECEIVED', 'CANCELLED'].includes(sr.status)).length;
  const actionAuditsCount = internalAudits.filter((a) => !a.isArchived && a.status !== 'CLOSED' && a.status !== 'PASSED').length;
  const expiringRenewalsCount = documentRenewals.filter((r) => !r.isArchived && r.status !== 'RENEWED').length;
  const clientMeetingsCount = meetingRecords.filter((m) => !m.isArchived && m.meetingScope === 'CLIENT').length;

  const calendarSchedulePreview = buildLiveOperationalScheduleFeed({
    todayStr,
    occurrences,
    adHocTasks,
    complaints,
    requests: opRequests,
    internalIssues: isClientOrCleaner ? [] : internalIssues,
    isoDocuments: isClientOrCleaner ? [] : isoDocuments,
    toolboxBriefings: isClientOrCleaner ? [] : toolboxBriefings,
    weeklyPpts: isClientOrCleaner ? [] : weeklyPptRecords,
    meetings: meetingRecords,
    trainings,
    stockRequisitions: isClientOrCleaner ? [] : stockRequisitions
  }).filter((ev) => ev.startDate >= todayStr && ev.status !== 'COMPLETED').slice(0, 5);

  const handleSeedData = async () => {
    setSeeding(true);
    try {
      for (const task of INITIAL_TASKS) {
        await addDocument('tasks', {
          ...task,
          status: TaskStatus.PENDING,
          lastCompletedAt: null,
          nextDueDate: new Date().toISOString(),
          createdAt: new Date().toISOString(),
        });
      }
      setBannerMessage({ type: 'success', text: 'Master cleaning tasks initialized successfully.' });
    } catch {
      setBannerMessage({ type: 'error', text: 'Failed to add tasks. Please verify database connection.' });
    } finally {
      setSeeding(false);
    }
  };

  const handlePostRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestDescription) return;
    setRequestLoading(true);
    try {
      await addDocument('requestedTasks', {
        description: requestDescription,
        status: RequestStatus.PENDING,
        createdAt: serverTimestamp(),
      });
      setShowRequestModal(false);
      setRequestDescription('');
      setBannerMessage({ type: 'success', text: 'Special client request logged successfully.' });
    } catch {
      setBannerMessage({ type: 'error', text: 'Error posting request. Please try again.' });
    } finally {
      setRequestLoading(false);
    }
  };

  const handleSendShiftBriefing = () => {
    const dateFormatted = formatDateKL(todayStr, 'full');
    const supName = config?.supervisorName || BRAND.supervisorName;
    const site = config?.siteName || 'MKS Instruments Facility';

    const message = `*${config?.companyName || 'NETTOYAGE STATION'} - DAILY SHIFT BRIEFING*\n` +
      `*Site:* ${site}\n*Date:* ${dateFormatted}\n*Supervisor:* ${supName}\n` +
      `*Onsite Manpower:* ${onsitePax} / ${targetManpower} Pax\n` +
      `*Open Complaints:* ${openComplaintsCount} | *Open Ad-Hoc:* ${openAdHocCount}\n` +
      `All supervisors & cleaners maintain 100% cleanroom and SOW compliance today.`;

    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
  };

  const kpiCards: Array<{
    label: string;
    primaryNum: number;
    secondaryNum?: number;
    sub: string;
    route: string;
    icon: React.ComponentType<{ className?: string }>;
    tone: string;
    highlight: boolean;
  }> = [
    {
      label: "Today's Attendance",
      primaryNum: onsitePax,
      secondaryNum: targetManpower,
      sub: manpowerStatus === 'shortage' ? 'Shortage Managed' : 'Full Deployment',
      route: '/attendance',
      icon: Users,
      tone: manpowerStatus === 'shortage' ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-600',
      highlight: manpowerStatus === 'shortage'
    },
    {
      label: 'Active Employees',
      primaryNum: activeEmployeesCount,
      sub: `${staffList.length} Total Profiles`,
      route: '/employees',
      icon: Users,
      tone: 'bg-blue-50 text-blue-700',
      highlight: false
    },
    {
      label: "Today's Task Progress",
      primaryNum: stats.completed,
      secondaryNum: stats.today,
      sub: stats.overdue > 0 ? `${stats.overdue} Overdue` : 'On Schedule',
      route: '/tasks',
      icon: ClipboardCheck,
      tone: 'bg-blue-50 text-blue-600',
      highlight: stats.overdue > 0
    },
    {
      label: 'Pending AD-HOC',
      primaryNum: openAdHocCount,
      sub: `${activeAdHoc.length} Total Requests`,
      route: '/ad-hoq',
      icon: ClipboardList,
      tone: 'bg-amber-50 text-amber-600',
      highlight: openAdHocCount > 0
    },
    {
      label: 'Open Complaints',
      primaryNum: openComplaintsCount,
      sub: `${activeComplaints.length} Tracked CAPA`,
      route: '/complaints',
      icon: ShieldAlert,
      tone: openComplaintsCount > 0 ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-600',
      highlight: openComplaintsCount > 0
    },
    {
      label: 'Pending Requests',
      primaryNum: openRequestsCount,
      sub: `${opRequests.length} Follow-Up Items`,
      route: '/request-management',
      icon: FileText,
      tone: 'bg-cyan-50 text-cyan-600',
      highlight: openRequestsCount > 0
    },
    {
      label: 'Upcoming Reminders',
      primaryNum: activeRemindersCount,
      sub: 'Push & Alert Schedules',
      route: '/reminders',
      icon: Bell,
      tone: 'bg-purple-50 text-purple-600',
      highlight: activeRemindersCount > 0
    },
    {
      label: 'Overdue Actions',
      primaryNum: overdueActionsCount,
      sub: overdueActionsCount > 0 ? 'Immediate Attention' : 'Zero Overdue',
      route: '/reminders',
      icon: AlertTriangle,
      tone: overdueActionsCount > 0 ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-600',
      highlight: overdueActionsCount > 0
    },
    {
      label: 'Inventory Alerts',
      primaryNum: inventoryAlertsCount,
      sub: inventoryAlertsCount > 0 ? 'Pending Consumable/PPE' : 'Stock Normal',
      route: '/request-management',
      icon: Package,
      tone: inventoryAlertsCount > 0 ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-600',
      highlight: inventoryAlertsCount > 0
    },
    {
      label: 'Machine Inspection',
      primaryNum: Math.max(0, machines.length - alertMachines.length),
      secondaryNum: machines.length || 8,
      sub: alertMachines.length > 0 ? `${alertMachines.length} Need Service` : 'All Operational',
      route: '/visual-machine-inspection',
      icon: Wrench,
      tone: alertMachines.length > 0 ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-600',
      highlight: alertMachines.length > 0
    },
    {
      label: 'Weekly Client Report',
      primaryNum: clientReportRecords.length,
      sub: latestClientReport ? `${latestClientReport.status} (${latestClientReport.endDate})` : '10-Section Unified PDF',
      route: '/client-report-center',
      icon: Layers,
      tone: 'bg-slate-100 text-[#0B4068]',
      highlight: false
    },
    {
      label: 'Area Inspection',
      primaryNum: areasCheckedTodayCount,
      secondaryNum: facilityAreas.length,
      sub: areaIssuesTodayCount > 0
        ? `${areaIssuesTodayCount} Issues · ${uncheckedAreasTodayCount} Left`
        : uncheckedAreasTodayCount > 0
        ? `${uncheckedAreasTodayCount} Areas Remaining`
        : 'All Areas Checked',
      route: '/supervisor-check',
      icon: MapPin,
      tone: areaIssuesTodayCount > 0 ? 'bg-rose-50 text-rose-600' : uncheckedAreasTodayCount === 0 ? 'bg-emerald-50 text-emerald-600' : 'bg-blue-50 text-blue-600',
      highlight: areaIssuesTodayCount > 0 || uncheckedAreasTodayCount > 0
    },
    {
      label: 'Training & Issues',
      primaryNum: completedTrainings,
      secondaryNum: plannedTrainings,
      sub: `${openClientIssues} Open Facility Issues`,
      route: '/training',
      icon: GraduationCap,
      tone: 'bg-indigo-50 text-indigo-600',
      highlight: openClientIssues > 0
    }
  ];

  return (
    <div className="space-y-6">
      {bannerMessage && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between ${
            bannerMessage.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span>{bannerMessage.text}</span>
          <button onClick={() => setBannerMessage(null)}><X className="w-4 h-4" /></button>
        </div>
      )}

      {tasks.length === 0 && !loading && (
        <div className="bg-slate-900 rounded-3xl p-6 text-white flex flex-col md:flex-row items-center justify-between gap-4 border border-slate-800 shadow-xl">
          <div>
            <h3 className="text-xl font-bold">Welcome to {config?.companyName || BRAND.name}</h3>
            <p className="text-slate-400 text-xs mt-1">Initialize your master cleaning tasks and schedule.</p>
          </div>
          <button
            onClick={handleSeedData}
            disabled={seeding}
            className="bg-blue-600 hover:bg-blue-500 text-white px-6 py-3 rounded-2xl font-bold text-xs shadow-lg shadow-blue-600/30 transition-all flex items-center gap-2 shrink-0 disabled:opacity-50"
          >
            {seeding ? <RefreshCcw className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            {seeding ? 'Initializing...' : 'Add Master Tasks'}
          </button>
        </div>
      )}

      {/* Central Database & Timezone Synchronizer Bar */}
      <div className="bg-gradient-to-r from-blue-950 via-slate-900 to-indigo-950 rounded-2xl p-3.5 text-white border border-blue-800/50 shadow-md flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 px-2.5 py-1 bg-blue-500/20 rounded-xl border border-blue-400/30 text-blue-300 font-bold">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            <span className="text-[11px]">Central DB: Single Source of Truth</span>
          </div>

          <div className="flex items-center gap-1.5 text-slate-300 font-medium">
            <Calendar className="w-3.5 h-3.5 text-blue-400" />
            <span>Business Date:</span>
            <span className="font-bold text-white tabular-nums">{formatDateKL(todayStr, 'display')}</span>
          </div>

          <div className="hidden sm:flex items-center gap-1.5 text-slate-400">
            <span>• Timezone:</span>
            <span className="font-mono text-slate-200 font-semibold">{APP_TIMEZONE} (MYT)</span>
          </div>

          <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-300 font-semibold text-[11px]">
            {getDeviceType() === 'Mobile' ? (
              <Smartphone className="w-3 h-3 text-emerald-400" />
            ) : (
              <Laptop className="w-3 h-3 text-cyan-400" />
            )}
            <span>Device: {getDeviceType()}</span>
          </div>
        </div>

        <button
          onClick={() => triggerGlobalSyncRefresh()}
          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-[11px] font-black uppercase tracking-wider transition-all flex items-center gap-1.5 shadow-sm active:scale-95"
        >
          <RefreshCcw className="w-3 h-3" />
          <span>Sync Now</span>
        </button>
      </div>

      {/* Command Center Hero Header */}
      <div className="bg-slate-900 rounded-3xl p-6 md:p-8 text-white shadow-xl relative overflow-hidden border border-slate-800">
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-400">
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              <span>FACILITY OPERATIONS COMMAND CENTER • MKS GLOBAL SUPERVISOR SYSTEM</span>
            </div>
            <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-white uppercase">
              GOOD DAY, {config?.supervisorName || BRAND.supervisorName}
            </h2>
            <p className="text-xs text-blue-300 font-bold uppercase tracking-wider">
              CLEANER SUPERVISOR • {config?.siteName || 'MKS INSTRUMENTS'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={() => onNavigate('/master-calendar')}
              className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition-all shadow-md flex items-center gap-1.5"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Master Calendar</span>
            </button>
            <button
              onClick={handleSendShiftBriefing}
              className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition-all shadow-md flex items-center gap-1.5"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Shift Briefing (WhatsApp)</span>
            </button>
            <button
              onClick={() => onNavigate('/complaints')}
              className="px-4 py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold transition-all shadow-md flex items-center gap-1.5 tabular-nums"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Complaints ({openComplaintsCount})</span>
            </button>
            <button
              onClick={() => onNavigate('/reminders')}
              className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition-all shadow-md flex items-center gap-1.5 tabular-nums"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>Reminders ({activeRemindersCount})</span>
            </button>
            <button
              onClick={() => setShowRequestModal(true)}
              className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Special Request</span>
            </button>
          </div>
        </div>
      </div>

      {/* 12 Interactive Global Command KPI Cards */}
      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
          {Array.from({ length: 12 }).map((_, idx) => (
            <div key={idx} className="bg-white p-4 rounded-3xl border border-slate-200/80 h-28 flex flex-col justify-between animate-pulse">
              <div className="h-3 w-20 bg-slate-100 rounded" />
              <div className="h-6 w-14 bg-slate-200 rounded" />
              <div className="h-3 w-24 bg-slate-100 rounded" />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
          {kpiCards.map((card, idx) => (
            <motion.button
              key={card.label}
              initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16, delay: prefersReducedMotion ? 0 : Math.min(idx * 0.02, 0.2) }}
              whileHover={prefersReducedMotion ? undefined : { y: -2 }}
              onClick={() => onNavigate(card.route)}
              className={`p-4 rounded-3xl border shadow-xs hover:border-blue-500 transition-colors text-left group ${
                card.highlight ? 'bg-amber-50/40 border-amber-200' : 'bg-white border-slate-200/80'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider truncate">
                  {card.label}
                </span>
                <div className={`p-1.5 rounded-xl shrink-0 ${card.tone}`}>
                  <card.icon className="w-3.5 h-3.5" />
                </div>
              </div>
              <p className="text-xl font-black text-slate-900 mt-2 font-mono tabular-nums">
                <AnimatedNumber value={card.primaryNum} />
                {card.secondaryNum !== undefined && (
                  <span className="text-slate-400 font-bold"> / <AnimatedNumber value={card.secondaryNum} /></span>
                )}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5 truncate">{card.sub}</p>
            </motion.button>
          ))}
        </div>
      )}

      {/* Three-Portal Executive Breakdown */}
      <div className="space-y-4">
        {/* Pillar 1: Client Operations */}
        <section className="bg-white rounded-3xl border border-slate-200/80 p-5 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-black uppercase tracking-wider text-blue-700">Portal 1 · Client Management</p>
              <h3 className="text-sm font-black text-slate-900">Client Operations ({COMPANY_SITE_INFO.clientSite})</h3>
            </div>
            <button
              onClick={() => onNavigate('/client-dashboard')}
              className="text-xs font-bold text-blue-700 hover:underline flex items-center gap-1"
            >
              <span>Open Client Portal</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <button onClick={() => onNavigate('/supervisor-check')} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 text-left hover:border-blue-500">
              <p className="text-[11px] font-bold text-slate-500">Area Inspection Today</p>
              <p className="text-lg font-black text-slate-900 font-mono tabular-nums mt-0.5">{areasCheckedTodayCount} / {facilityAreas.length}</p>
              <p className="text-[11px] text-slate-500">{areaIssuesTodayCount} Issues Flagged</p>
            </button>
            <button onClick={() => onNavigate('/daily-cleaning-activity')} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 text-left hover:border-blue-500">
              <p className="text-[11px] font-bold text-slate-500">Cleaning Activity Logs</p>
              <p className="text-lg font-black text-slate-900 font-mono tabular-nums mt-0.5">{todayActivities.length}</p>
              <p className="text-[11px] text-slate-500">Logged Today</p>
            </button>
            <button onClick={() => onNavigate('/ad-hoq')} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 text-left hover:border-blue-500">
              <p className="text-[11px] font-bold text-slate-500">Client Requests & AD-HOC</p>
              <p className="text-lg font-black text-amber-700 font-mono tabular-nums mt-0.5">{openAdHocCount + openRequestsCount}</p>
              <p className="text-[11px] text-slate-500">Active Client Tickets</p>
            </button>
            <button onClick={() => onNavigate('/client-meetings')} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 text-left hover:border-blue-500">
              <p className="text-[11px] font-bold text-slate-500">Client Meetings & Reports</p>
              <p className="text-lg font-black text-blue-700 font-mono tabular-nums mt-0.5">{clientMeetingsCount} / {clientReportRecords.length}</p>
              <p className="text-[11px] text-slate-500">Meetings / Published Reports</p>
            </button>
          </div>
        </section>

        {/* Pillar 2: Internal Nettoyage Station Operations + Management Directory (Hidden for Client/Cleaner) */}
        {!isClientOrCleaner && (
          <section className="bg-white rounded-3xl border border-slate-200/80 p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[10px] font-black uppercase tracking-wider text-indigo-700">Portal 2 · Internal Nettoyage Station</p>
                <h3 className="text-sm font-black text-slate-900">Internal Operations, OE Follow-up, ISO & Inventory</h3>
              </div>
              <button
                onClick={() => onNavigate('/internal-issues')}
                className="text-xs font-bold text-indigo-700 hover:underline flex items-center gap-1"
              >
                <span>Open Internal Issues</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <button onClick={() => onNavigate('/internal-issues')} className={`p-3.5 rounded-2xl border text-left hover:border-blue-500 ${overdueInternalIssues.length > 0 ? 'bg-rose-50/70 border-rose-200' : 'bg-slate-50 border-slate-200/70'}`}>
                <p className="text-[11px] font-bold text-slate-600">Internal Issues & OE</p>
                <p className="text-lg font-black text-slate-900 font-mono tabular-nums mt-0.5">{openInternalIssues.length}</p>
                <p className={`text-[11px] font-semibold ${overdueInternalIssues.length > 0 ? 'text-rose-700' : 'text-slate-500'}`}>
                  {overdueInternalIssues.length} Overdue Follow-ups
                </p>
              </button>
              <button onClick={() => onNavigate('/iso-documents')} className={`p-3.5 rounded-2xl border text-left hover:border-blue-500 ${overdueIsoDocs.length > 0 ? 'bg-amber-50/70 border-amber-200' : 'bg-slate-50 border-slate-200/70'}`}>
                <p className="text-[11px] font-bold text-slate-600">ISO Document Control</p>
                <p className="text-lg font-black text-slate-900 font-mono tabular-nums mt-0.5">{pendingIsoDocs.length}</p>
                <p className="text-[11px] text-slate-500">{overdueIsoDocs.length} Overdue / Pending</p>
              </button>
              <button onClick={() => onNavigate('/internal-inventory')} className={`p-3.5 rounded-2xl border text-left hover:border-blue-500 ${lowStockCount > 0 ? 'bg-amber-50/70 border-amber-200' : 'bg-slate-50 border-slate-200/70'}`}>
                <p className="text-[11px] font-bold text-slate-600">Inventory & SR Tracking</p>
                <p className="text-lg font-black text-slate-900 font-mono tabular-nums mt-0.5">{lowStockCount} / {pendingSrCount}</p>
                <p className="text-[11px] text-slate-500">Low Stock / Pending SRs</p>
              </button>
              <button onClick={() => onNavigate('/internal-governance')} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 text-left hover:border-blue-500">
                <p className="text-[11px] font-bold text-slate-600">Audits & Renewals</p>
                <p className="text-lg font-black text-slate-900 font-mono tabular-nums mt-0.5">{actionAuditsCount + expiringRenewalsCount}</p>
                <p className="text-[11px] text-slate-500">{actionAuditsCount} Audits · {expiringRenewalsCount} Renewals</p>
              </button>
            </div>
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-black uppercase tracking-wider text-slate-500">Management Directory (Call / WhatsApp)</p>
                <button onClick={() => onNavigate('/management-directory')} className="text-[11px] font-bold text-blue-700 hover:underline">
                  Full Directory →
                </button>
              </div>
              <ManagementContactStrip compact />
            </div>
          </section>
        )}

        {/* Pillar 3: Supervisor Management & Master Calendar Preview */}
        {!isClientOrCleaner && (
          <section className="bg-white rounded-3xl border border-slate-200/80 p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[10px] font-black uppercase tracking-wider text-emerald-700">Portal 3 · Supervisor Management ({COMPANY_SITE_INFO.siteSupervisor})</p>
                <h3 className="text-sm font-black text-slate-900">Daily, Weekly & Monthly Supervisor Performance</h3>
              </div>
              <button
                onClick={() => onNavigate('/master-calendar')}
                className="text-xs font-bold text-emerald-700 hover:underline flex items-center gap-1"
              >
                <span>Open Operation Master Calendar</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
              <button onClick={() => onNavigate('/grooming-check')} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 text-left hover:border-blue-500">
                <div className="flex items-center justify-between"><span className="text-[11px] font-bold text-slate-500">Grooming Today</span><UserCheck className="w-3.5 h-3.5 text-emerald-600" /></div>
                <p className="text-lg font-black text-slate-900 font-mono tabular-nums mt-0.5">{todayGrooming.length > 0 ? `${groomingPassRate}%` : 'Pending'}</p>
                <p className="text-[11px] text-slate-500">{todayGrooming.length} Staff Checked</p>
              </button>

              <button onClick={() => onNavigate('/attendance')} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 text-left hover:border-blue-500">
                <div className="flex items-center justify-between"><span className="text-[11px] font-bold text-slate-500">Manpower (9M+2F+1S)</span><Users className="w-3.5 h-3.5 text-blue-600" /></div>
                <p className="text-lg font-black text-slate-900 font-mono tabular-nums mt-0.5">{onsitePax} / {targetManpower}</p>
                <p className="text-[11px] text-slate-500">Target 12 Total</p>
              </button>

              <button onClick={() => onNavigate('/supervisor-check')} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 text-left hover:border-blue-500">
                <div className="flex items-center justify-between"><span className="text-[11px] font-bold text-slate-500">Area Walk-Around</span><MapPin className="w-3.5 h-3.5 text-indigo-600" /></div>
                <p className="text-lg font-black text-slate-900 font-mono tabular-nums mt-0.5">{facilityAreas.length > 0 ? Math.round((areasCheckedTodayCount / facilityAreas.length) * 100) : 0}%</p>
                <p className="text-[11px] text-slate-500">{areasCheckedTodayCount}/{facilityAreas.length} Checked</p>
              </button>

              <button onClick={() => onNavigate('/daily-cleaning-activity')} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 text-left hover:border-blue-500">
                <div className="flex items-center justify-between"><span className="text-[11px] font-bold text-slate-500">Daily Activity</span><Camera className="w-3.5 h-3.5 text-cyan-600" /></div>
                <p className="text-lg font-black text-slate-900 font-mono tabular-nums mt-0.5">{todayActivities.length}</p>
                <p className="text-[11px] text-slate-500">Photo Logs Today</p>
              </button>

              <button onClick={() => onNavigate('/toolbox-briefing')} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 text-left hover:border-blue-500">
                <div className="flex items-center justify-between"><span className="text-[11px] font-bold text-slate-500">Toolbox Briefing</span><Briefcase className="w-3.5 h-3.5 text-amber-600" /></div>
                <p className="text-lg font-black text-slate-900 font-mono tabular-nums mt-0.5">{toolboxCompletedThisWeek > 0 ? 'Done' : 'Due'}</p>
                <p className="text-[11px] text-slate-500">This Week</p>
              </button>

              <button onClick={() => onNavigate('/weekly-ppt')} className={`p-3.5 rounded-2xl border text-left hover:border-blue-500 ${latestWeekPpt?.status === 'SUBMITTED' || latestWeekPpt?.status === 'READY' ? 'bg-emerald-50/50 border-emerald-200' : 'bg-amber-50/60 border-amber-200'}`}>
                <div className="flex items-center justify-between"><span className="text-[11px] font-bold text-slate-600">Weekly PPT (Thu)</span><Presentation className="w-3.5 h-3.5 text-purple-600" /></div>
                <p className="text-sm font-black text-slate-900 mt-1">{latestWeekPpt?.status || 'NOT STARTED'}</p>
                <p className="text-[11px] text-slate-500 font-mono tabular-nums">Due {thursdayDeadlineStr}</p>
              </button>
            </div>

            {calendarSchedulePreview.length > 0 && (
              <div className="p-3.5 rounded-2xl bg-slate-900 text-white flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <p className="text-[10px] font-black uppercase tracking-wider text-blue-300">
                    NETTOYAGE STATION — OPERATION MASTER CALENDAR (UPCOMING)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {calendarSchedulePreview.slice(0, 3).map((ev) => (
                      <span key={ev.uniqueRecordKey} className="text-xs px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 truncate max-w-xs">
                        <strong className="font-mono text-blue-300">{ev.startDate}</strong> · {ev.title}
                      </span>
                    ))}
                  </div>
                </div>
                <button
                  onClick={() => onNavigate('/master-calendar')}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold whitespace-nowrap shrink-0"
                >
                  Open Master Calendar
                </button>
              </div>
            )}
          </section>
        )}
      </div>

      {/* Next Month Work Plan Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-3xl p-4 md:p-5 text-white shadow-xl border border-indigo-900/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center shrink-0">
            <CalendarDays className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400 bg-emerald-950/60 px-2 py-0.5 rounded-full border border-emerald-500/30">
                CUSTOMER ADVANCE PLAN
              </span>
              <span className="text-[10px] text-slate-400 font-bold">
                Current: {format(new Date(), 'MMMM yyyy')} → Next: {format(addMonths(new Date(), 1), 'MMMM yyyy')}
              </span>
            </div>
            <h3 className="text-sm md:text-base font-black mt-1 text-white">
              Prepare {format(addMonths(new Date(), 1), 'MMMM yyyy')} Monthly Work Plan
            </h3>
            <p className="text-xs text-slate-300 mt-0.5">
              Auto-generate planned cleaning activities from Master SOW with 1-click customer PDF download & WhatsApp sharing.
            </p>
          </div>
        </div>
        <button
          onClick={() => onNavigate('/tasks', { viewMode: 'monthly_work_plan' })}
          className="px-4 py-2.5 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black text-xs rounded-xl transition shadow-lg flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer active:scale-95"
        >
          <CalendarDays className="w-4 h-4 stroke-[2.5]" />
          GENERATE {format(addMonths(new Date(), 1), 'MMMM yyyy').toUpperCase()} PLAN
        </button>
      </div>

      {/* Quick Actions Strip */}
      <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-xs space-y-3">
        <p className="text-xs font-extrabold text-slate-900 uppercase tracking-wider">
          Quick Actions · দ্রুত প্রয়োজনীয় মডিউল
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          <button
            onClick={() => onNavigate('/employees')}
            className="p-3 bg-blue-50 hover:bg-blue-600 hover:text-white rounded-2xl border border-blue-200/80 text-left transition-all group font-bold text-xs flex items-center gap-2.5"
          >
            <Users className="w-4 h-4 text-blue-600 group-hover:text-white shrink-0" />
            <span className="truncate">Employee Master</span>
          </button>

          <button
            onClick={() => onNavigate('/complaints')}
            className="p-3 bg-rose-50 hover:bg-rose-600 hover:text-white rounded-2xl border border-rose-200/80 text-left transition-all group font-bold text-xs flex items-center gap-2.5"
          >
            <ShieldAlert className="w-4 h-4 text-rose-600 group-hover:text-white shrink-0" />
            <span className="truncate">Complaint Tracker</span>
          </button>

          <button
            onClick={() => onNavigate('/client-report-center')}
            className="p-3 bg-slate-50 hover:bg-[#0B4068] hover:text-white rounded-2xl border border-slate-200/80 text-left transition-all group font-bold text-xs flex items-center gap-2.5"
          >
            <Layers className="w-4 h-4 text-[#0B4068] group-hover:text-white shrink-0" />
            <span className="truncate">Client Reports</span>
          </button>

          <button
            onClick={() => onNavigate('/reminders')}
            className="p-3 bg-purple-50 hover:bg-purple-600 hover:text-white rounded-2xl border border-purple-200/80 text-left transition-all group font-bold text-xs flex items-center gap-2.5"
          >
            <Bell className="w-4 h-4 text-purple-600 group-hover:text-white shrink-0" />
            <span className="truncate">Reminder Center</span>
          </button>

          <button
            onClick={() => onNavigate('/ad-hoq')}
            className="p-3 bg-amber-50 hover:bg-amber-600 hover:text-white rounded-2xl border border-amber-200/80 text-left transition-all group font-bold text-xs flex items-center gap-2.5"
          >
            <ClipboardCheck className="w-4 h-4 text-amber-600 group-hover:text-white shrink-0" />
            <span className="truncate">Ad-Hoc Tasks</span>
          </button>

          <button
            onClick={() => onNavigate('/supervisor-check')}
            className="p-3 bg-indigo-50 hover:bg-indigo-600 hover:text-white rounded-2xl border border-indigo-200/80 text-left transition-all group font-bold text-xs flex items-center gap-2.5"
          >
            <MapPin className="w-4 h-4 text-indigo-600 group-hover:text-white shrink-0" />
            <span className="truncate">Area Inspection</span>
          </button>

          <button
            onClick={() => onNavigate('/tasks')}
            className="p-3 bg-emerald-50 hover:bg-emerald-600 hover:text-white rounded-2xl border border-emerald-200/80 text-left transition-all group font-bold text-xs flex items-center gap-2.5"
          >
            <CheckSquare className="w-4 h-4 text-emerald-600 group-hover:text-white shrink-0" />
            <span className="truncate">Daily Tasks</span>
          </button>
        </div>
      </div>

      {/* Daily Task Completion Trends Recharts Analytics Card */}
      <TaskCompletionTrendCard
        occurrences={occurrences}
        taskTemplates={activeTemplates}
        taskLogs={taskLogs}
        tasks={tasks}
        onNavigate={onNavigate}
      />

      {/* Main Two-Column Layout */}
      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6 space-y-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">Enterprise Operations & Quality Suite</h3>
                <p className="text-xs text-slate-500">Fast access to employee records, complaints, client reporting, and inspections.</p>
              </div>
              <button
                onClick={() => onNavigate('/client-report-center')}
                className="text-xs font-bold text-[#0B4068] hover:underline flex items-center gap-1"
              >
                <span>Client Report Center</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-6">
              <div className="space-y-2.5">
                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  Workforce, Complaints & Client Assurance
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <button
                    onClick={() => onNavigate('/employees')}
                    className="p-4 rounded-2xl border border-slate-200/80 hover:border-blue-500 hover:bg-blue-50/30 transition-all text-left group bg-white"
                  >
                    <div className="p-2.5 bg-blue-50 text-blue-600 rounded-xl w-fit group-hover:bg-blue-600 group-hover:text-white transition-colors">
                      <Users className="w-5 h-5" />
                    </div>
                    <p className="font-bold text-xs text-slate-900 mt-3">Employee Master</p>
                    <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">{activeEmployeesCount} Active Staff</p>
                  </button>

                  <button
                    onClick={() => onNavigate('/complaints')}
                    className="p-4 rounded-2xl border border-slate-200/80 hover:border-rose-500 hover:bg-rose-50/30 transition-all text-left group bg-white"
                  >
                    <div className="p-2.5 bg-rose-50 text-rose-600 rounded-xl w-fit group-hover:bg-rose-600 group-hover:text-white transition-colors">
                      <ShieldAlert className="w-5 h-5" />
                    </div>
                    <p className="font-bold text-xs text-slate-900 mt-3">Complaint Tracker</p>
                    <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">{openComplaintsCount} Open Tickets</p>
                  </button>

                  <button
                    onClick={() => onNavigate('/client-report-center')}
                    className="p-4 rounded-2xl border border-slate-200/80 hover:border-blue-500 hover:bg-blue-50/30 transition-all text-left group bg-white"
                  >
                    <div className="p-2.5 bg-cyan-50 text-cyan-700 rounded-xl w-fit group-hover:bg-[#0B4068] group-hover:text-white transition-colors">
                      <Layers className="w-5 h-5" />
                    </div>
                    <p className="font-bold text-xs text-slate-900 mt-3">Client Report Center</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">10-Section Unified PDF</p>
                  </button>

                  <button
                    onClick={() => onNavigate('/reminders')}
                    className="p-4 rounded-2xl border border-slate-200/80 hover:border-purple-500 hover:bg-purple-50/30 transition-all text-left group bg-white"
                  >
                    <div className="p-2.5 bg-purple-50 text-purple-600 rounded-xl w-fit group-hover:bg-purple-600 group-hover:text-white transition-colors">
                      <Bell className="w-5 h-5" />
                    </div>
                    <p className="font-bold text-xs text-slate-900 mt-3">Reminder Center</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">FCM Push & Alerts</p>
                  </button>

                  <button
                    onClick={() => onNavigate('/feedback')}
                    className="p-4 rounded-2xl border border-slate-200/80 hover:border-blue-500 hover:bg-blue-50/30 transition-all text-left group bg-white"
                  >
                    <div className="p-2.5 bg-rose-50 text-rose-600 rounded-xl w-fit group-hover:bg-rose-600 group-hover:text-white transition-colors">
                      <MessageSquare className="w-5 h-5" />
                    </div>
                    <p className="font-bold text-xs text-slate-900 mt-3">Customer Feedback</p>
                    <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">{openFeedbackCount} Open Feedback</p>
                  </button>

                  <button
                    onClick={() => onNavigate('/system-improvement')}
                    className="p-4 rounded-2xl border border-slate-200/80 hover:border-blue-500 hover:bg-blue-50/30 transition-all text-left group bg-white"
                  >
                    <div className="p-2.5 bg-amber-50 text-amber-600 rounded-xl w-fit group-hover:bg-amber-600 group-hover:text-white transition-colors">
                      <Lightbulb className="w-5 h-5" />
                    </div>
                    <p className="font-bold text-xs text-slate-900 mt-3">System Improvement</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">Kaizen Tracking</p>
                  </button>
                </div>
              </div>

              <div className="space-y-2.5">
                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  Field Operations, Equipment & Access
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <button
                    onClick={() => onNavigate('/ad-hoq')}
                    className="p-4 rounded-2xl border border-slate-200/80 hover:border-blue-500 hover:bg-blue-50/30 transition-all text-left group bg-white"
                  >
                    <div className="p-2.5 bg-amber-50 text-amber-600 rounded-xl w-fit group-hover:bg-amber-600 group-hover:text-white transition-colors">
                      <ClipboardCheck className="w-5 h-5" />
                    </div>
                    <p className="font-bold text-xs text-slate-900 mt-3">Ad-Hoc Tasks</p>
                    <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">{openAdHocCount} Pending</p>
                  </button>

                  <button
                    onClick={() => onNavigate('/supervisor-check')}
                    className="p-4 rounded-2xl border border-slate-200/80 hover:border-blue-500 hover:bg-blue-50/30 transition-all text-left group bg-white"
                  >
                    <div className="p-2.5 bg-blue-50 text-blue-600 rounded-xl w-fit group-hover:bg-blue-600 group-hover:text-white transition-colors">
                      <MapPin className="w-5 h-5" />
                    </div>
                    <p className="font-bold text-xs text-slate-900 mt-3">Area Inspection</p>
                    <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                      {areasCheckedTodayCount} / {facilityAreas.length} Checked Today
                    </p>
                  </button>

                  <button
                    onClick={() => onNavigate('/toilet-inspection')}
                    className="p-4 rounded-2xl border border-slate-200/80 hover:border-blue-500 hover:bg-blue-50/30 transition-all text-left group bg-white"
                  >
                    <div className="p-2.5 bg-emerald-50 text-emerald-600 rounded-xl w-fit group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                      <CheckSquare className="w-5 h-5" />
                    </div>
                    <p className="font-bold text-xs text-slate-900 mt-3">Toilet Inspection</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">24 Restrooms Audit</p>
                  </button>

                  <button
                    onClick={() => onNavigate('/request-management')}
                    className="p-4 rounded-2xl border border-slate-200/80 hover:border-blue-500 hover:bg-blue-50/30 transition-all text-left group bg-white"
                  >
                    <div className="p-2.5 bg-blue-50 text-blue-600 rounded-xl w-fit group-hover:bg-blue-600 group-hover:text-white transition-colors">
                      <ClipboardList className="w-5 h-5" />
                    </div>
                    <p className="font-bold text-xs text-slate-900 mt-3">Request Management</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">Facilities & Supply</p>
                  </button>

                  <button
                    onClick={() => onNavigate('/visual-machine-inspection')}
                    className="p-4 rounded-2xl border border-slate-200/80 hover:border-emerald-500 hover:bg-emerald-50/30 transition-all text-left group bg-white"
                  >
                    <div className="p-2.5 bg-emerald-50 text-emerald-600 rounded-xl w-fit group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                    <p className="font-bold text-xs text-slate-900 mt-3">Visual Inspection</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">Machinery Safety</p>
                  </button>

                  <button
                    onClick={() => onNavigate('/access-cards')}
                    className="p-4 rounded-2xl border border-slate-200/80 hover:border-blue-500 hover:bg-blue-50/30 transition-all text-left group bg-white"
                  >
                    <div className="p-2.5 bg-blue-50 text-blue-600 rounded-xl w-fit group-hover:bg-blue-600 group-hover:text-white transition-colors">
                      <CreditCard className="w-5 h-5" />
                    </div>
                    <p className="font-bold text-xs text-slate-900 mt-3">Access Card Registry</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">Badge & Zone Control</p>
                  </button>

                  <button
                    onClick={() => onNavigate('/worker-logbook')}
                    className="p-4 rounded-2xl border border-slate-200/80 hover:border-blue-500 hover:bg-blue-50/30 transition-all text-left group bg-white"
                  >
                    <div className="p-2.5 bg-purple-50 text-purple-600 rounded-xl w-fit group-hover:bg-purple-600 group-hover:text-white transition-colors">
                      <QrCode className="w-5 h-5" />
                    </div>
                    <p className="font-bold text-xs text-slate-900 mt-3">Worker QR Portal</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">Machine Check-Out</p>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Col: Equipment & Facility Profile */}
        <div className="space-y-6">
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Wrench className="w-4 h-4 text-slate-700" />
                <h3 className="text-sm font-bold text-slate-900">Equipment Health</h3>
              </div>
              <span className={`text-xs font-bold tabular-nums ${alertMachines.length > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                {alertMachines.length > 0 ? `${alertMachines.length} Need Service` : 'All Operational'}
              </span>
            </div>

            <div className="space-y-3">
              {alertMachines.length > 0 ? (
                alertMachines.map((m) => (
                  <div key={m.id} className="p-3.5 bg-rose-50/60 rounded-2xl border border-rose-200 flex items-start gap-3">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-slate-900 truncate">{m.name}</p>
                      <p className="text-[11px] text-rose-600 font-semibold mt-0.5">
                        Status: {m.lastCondition?.replace('_', ' ') || 'Needs Attention'}
                      </p>
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-6">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-2">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <p className="text-xs font-bold text-slate-800">All Machinery Ready</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">Scrubbers, vacuums and polishers inspected</p>
                </div>
              )}
            </div>

            <button
              onClick={() => onNavigate('/machines')}
              className="w-full py-2.5 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
            >
              <span>Manage All Equipment</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="bg-slate-900 rounded-3xl p-6 text-white space-y-4 border border-slate-800 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-bold text-blue-400">
              <Building2 className="w-4 h-4" />
              <span>FACILITY PROFILE</span>
            </div>
            <div className="space-y-2 text-xs text-slate-300">
              <div className="flex justify-between py-1 border-b border-slate-800">
                <span className="text-slate-400">Customer Site:</span>
                <span className="font-bold text-white">{config?.siteName || 'MKS Instruments'}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-800">
                <span className="text-slate-400">Contractor:</span>
                <span className="font-bold text-white">{config?.companyName || 'Nettoyage Station'}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-800">
                <span className="text-slate-400">Lead Supervisor:</span>
                <span className="font-bold text-white">{config?.supervisorName || BRAND.supervisorName}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-400">Target Headcount:</span>
                <span className="font-bold text-white font-mono tabular-nums">{targetManpower} Cleaners</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Special Request Modal */}
      <AnimatePresence>
        {showRequestModal && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white w-full max-w-lg rounded-3xl p-6 md:p-8 shadow-2xl space-y-5"
            >
              <div className="flex justify-between items-center pb-3 border-b border-slate-100">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Post Special Client Request</h3>
                  <p className="text-xs text-slate-500">Log an immediate ad-hoc instruction or client priority ticket.</p>
                </div>
                <button onClick={() => setShowRequestModal(false)} className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handlePostRequest} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                    Instruction / Task Description
                  </label>
                  <textarea
                    required
                    rows={4}
                    className="w-full p-3.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 resize-none"
                    placeholder="e.g. VIP visitor tomorrow 10am: Please deep scrub meeting rooms 1.1 and executive dining hall..."
                    value={requestDescription}
                    onChange={(e) => setRequestDescription(e.target.value)}
                  />
                </div>

                <div className="flex justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowRequestModal(false)}
                    className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={requestLoading}
                    className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-lg shadow-blue-600/30 transition-all flex items-center gap-2 disabled:opacity-50"
                  >
                    {requestLoading ? <RefreshCcw className="w-4 h-4 animate-spin" /> : 'Log Request'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
