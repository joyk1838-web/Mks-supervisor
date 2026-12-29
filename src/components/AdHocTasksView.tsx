import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  ClipboardCheck,
  MapPin,
  User,
  Building2,
  Calendar as CalendarIcon,
  Clock,
  Plus,
  CheckCircle2,
  X,
  Loader2,
  FileText,
  AlertCircle,
  History,
  FileSpreadsheet,
  Users,
  ShieldCheck,
  Play,
  Pause,
  Check,
  Camera,
  Share2,
  Edit3,
  AlertTriangle
} from 'lucide-react';
import {
  AdHocTask,
  AdHocCategory,
  AdHocStatusExtended,
  AdHocAssignedCleaner,
  Staff,
  SystemConfig
} from '../types';
import { subscribeToCollection, serverTimestamp } from '../services/db';
import { subscribeToConfig } from '../services/configService';
import { OFFICIAL_SOW_AREAS } from '../constants/mksSowTasks';
import { BRAND } from '../constants/brand';
import { getSystemToday, getSystemTime } from '../utils/timezone';
import {
  AD_HOC_CATEGORIES,
  AD_HOC_STATUSES,
  AD_HOC_PRIORITIES,
  AD_HOC_TEAMS,
  AdHocReportType,
  normalizeAdHocStatus,
  isAdHocDone,
  isAdHocOverdue,
  getTaskRequestDateStr,
  generateNextAdHocId,
  saveAdHocTaskVerified,
  transitionAdHocTaskStatus,
  assignAdHocResources,
  filterTasksForReportType,
  exportAdHocReportPDF,
  exportAdHocReportExcel,
  formatAdHocWhatsAppSummary
} from '../services/adHocService';

const STATUS_BADGE_CLASSES: Record<string, string> = {
  'NEW': 'bg-blue-100 text-blue-800 border-blue-200',
  'PENDING': 'bg-amber-100 text-amber-800 border-amber-200',
  'APPROVED': 'bg-indigo-100 text-indigo-800 border-indigo-200',
  'ASSIGNED': 'bg-cyan-100 text-cyan-800 border-cyan-200',
  'IN PROGRESS': 'bg-sky-100 text-sky-800 border-sky-200',
  'ON HOLD': 'bg-orange-100 text-orange-800 border-orange-200',
  'WAITING FOR CUSTOMER': 'bg-purple-100 text-purple-800 border-purple-200',
  'COMPLETED': 'bg-emerald-100 text-emerald-800 border-emerald-200',
  'VERIFIED': 'bg-teal-100 text-teal-800 border-teal-200',
  'CANCELLED': 'bg-slate-200 text-slate-600 border-slate-300'
};

const PRIORITY_BADGE_CLASSES: Record<string, string> = {
  LOW: 'bg-slate-100 text-slate-600',
  NORMAL: 'bg-blue-50 text-blue-700',
  HIGH: 'bg-orange-100 text-orange-800',
  URGENT: 'bg-rose-100 text-rose-700'
};

export default function AdHocTasksView() {
  const [tasks, setTasks] = useState<AdHocTask[]>([]);
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [config, setConfig] = useState<SystemConfig | null>(null);
  const [loading, setLoading] = useState(true);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<string>('ALL');
  const [areaFilter, setAreaFilter] = useState<string>('ALL');
  const [overdueOnly, setOverdueOnly] = useState(false);

  // Modals
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingTask, setEditingTask] = useState<AdHocTask | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Quick Assignment Modal
  const [assignTask, setAssignTask] = useState<AdHocTask | null>(null);
  const [assignCleaners, setAssignCleaners] = useState<AdHocAssignedCleaner[]>([]);
  const [assignTeam, setAssignTeam] = useState(AD_HOC_TEAMS[0]);
  const [assignHC, setAssignHC] = useState(1);
  const [assignPlannedDate, setAssignPlannedDate] = useState(getSystemToday());
  const [assignPlannedTime, setAssignPlannedTime] = useState('09:00');
  const [assignSupportTime, setAssignSupportTime] = useState('09:00 - 11:00');
  const [assignSupervisor, setAssignSupervisor] = useState(BRAND.supervisorName);
  const [assignSaving, setAssignSaving] = useState(false);

  // Completion / Verification Modal
  const [verifyModalTask, setVerifyModalTask] = useState<AdHocTask | null>(null);
  const [verifyMode, setVerifyMode] = useState<'COMPLETE' | 'VERIFY'>('COMPLETE');
  const [verifyHours, setVerifyHours] = useState('2.0');
  const [verifyCustomerName, setVerifyCustomerName] = useState('');
  const [verifyNotes, setVerifyNotes] = useState('');
  const [verifySaving, setVerifySaving] = useState(false);

  // Timeline Modal
  const [timelineTask, setTimelineTask] = useState<AdHocTask | null>(null);

  // Reports Center Bar
  const [reportType, setReportType] = useState<AdHocReportType>('DAILY');
  const [reportCustomerFilter, setReportCustomerFilter] = useState('ALL');
  const [reportAreaFilter, setReportAreaFilter] = useState('ALL');
  const [reportCleanerFilter, setReportCleanerFilter] = useState('ALL');
  const [showReportsPanel, setShowReportsPanel] = useState(false);

  // Form State (24 Fields)
  const makeInitialForm = (nextId = '') => ({
    adHocId: nextId,
    dateRequested: getSystemToday(),
    requestTime: getSystemTime(),
    requestorName: '',
    requestorDepartment: 'Facility',
    customerDepartment: 'MKS Production',
    taskTitle: '',
    description: '',
    area: OFFICIAL_SOW_AREAS[0] || 'Main Lobby',
    category: AD_HOC_CATEGORIES[0],
    priority: 'NORMAL' as AdHocTask['priority'],
    assignedSupervisor: BRAND.supervisorName,
    assignedCleaners: [] as AdHocAssignedCleaner[],
    assignedTeam: AD_HOC_TEAMS[0],
    supportHC: 1,
    supportTime: '09:00 - 11:00',
    plannedStartDate: getSystemToday(),
    plannedStartTime: '09:00',
    actualStartTime: '',
    dateCompleted: '',
    actualCompletionTime: '',
    actualWorkingHours: '',
    status: 'NEW' as AdHocStatusExtended,
    customerVerified: false,
    customerVerifiedBy: '',
    customerVerifiedRemarks: '',
    photoEvidence: '',
    remarks: ''
  });

  const [formState, setFormState] = useState(makeInitialForm());

  useEffect(() => {
    const unsubConfig = subscribeToConfig(setConfig);
    const unsubTasks = subscribeToCollection('adHocTasks', (data) => {
      const sorted = (data as AdHocTask[])
        .filter(t => !t.isArchived)
        .sort((a, b) => getTaskRequestDateStr(b).localeCompare(getTaskRequestDateStr(a)));
      setTasks(sorted);
      setLoading(false);
    });
    const unsubStaff = subscribeToCollection('staff', (data) => {
      const list = (data as Staff[]).filter(s => s.isActive !== false && !['RESIGNED', 'INACTIVE'].includes(s.status || ''));
      setStaffList(list.sort((a, b) => (a.name || '').localeCompare(b.name || '')));
    });

    return () => {
      unsubConfig();
      unsubTasks();
      unsubStaff();
    };
  }, []);

  // 8 Dashboard KPI Cards
  const stats = useMemo(() => {
    let newCount = 0;
    let pendingCount = 0;
    let assignedCount = 0;
    let inProgressCount = 0;
    let completedCount = 0;
    let waitingVerificationCount = 0;
    let overdueCount = 0;

    tasks.forEach(t => {
      const st = normalizeAdHocStatus(t.status);
      if (st === 'NEW') newCount++;
      if (st === 'PENDING' || st === 'APPROVED' || st === 'ON HOLD') pendingCount++;
      if (st === 'ASSIGNED') assignedCount++;
      if (st === 'IN PROGRESS') inProgressCount++;
      if (st === 'COMPLETED' || st === 'VERIFIED') completedCount++;
      if (st === 'WAITING FOR CUSTOMER') waitingVerificationCount++;
      if (isAdHocOverdue(t)) overdueCount++;
    });

    return {
      total: tasks.length,
      newCount,
      pendingCount,
      assignedCount,
      inProgressCount,
      completedCount,
      waitingVerificationCount,
      overdueCount
    };
  }, [tasks]);

  const areaOptions = useMemo(() => {
    const set = new Set<string>([...OFFICIAL_SOW_AREAS, ...(config?.areas || [])]);
    tasks.forEach(t => { if (t.area) set.add(t.area); });
    return Array.from(set).sort();
  }, [tasks, config]);

  const deptOptions = useMemo(() => {
    const set = new Set<string>([
      'Production',
      'Facility',
      'Maintenance',
      'Quality',
      'Logistics',
      'HR',
      'IT',
      'Finance',
      'Management',
      ...(config?.departments || [])
    ]);
    tasks.forEach(t => {
      if (t.customerDepartment) set.add(t.customerDepartment);
      if (t.requestorDepartment) set.add(t.requestorDepartment);
    });
    return Array.from(set).sort();
  }, [tasks, config]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter(t => {
      const st = normalizeAdHocStatus(t.status);
      if (overdueOnly && !isAdHocOverdue(t)) return false;
      if (statusFilter !== 'ALL' && st !== statusFilter) return false;
      if (categoryFilter !== 'ALL' && (t.category || 'Other') !== categoryFilter) return false;
      if (priorityFilter !== 'ALL' && (t.priority || 'NORMAL') !== priorityFilter) return false;
      if (areaFilter !== 'ALL' && t.area !== areaFilter) return false;

      if (q) {
        const cleanerNames = (t.assignedCleaners || []).map(c => c.name.toLowerCase()).join(' ');
        const haystack = `${t.adHocId || ''} ${t.taskTitle || ''} ${t.description || ''} ${t.requestorName || ''} ${t.customerDepartment || ''} ${t.requestorDepartment || ''} ${t.area || ''} ${cleanerNames}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [tasks, searchQuery, statusFilter, categoryFilter, priorityFilter, areaFilter, overdueOnly]);

  const openNewModal = async () => {
    setEditingTask(null);
    setFormError(null);
    const nextId = await generateNextAdHocId(tasks);
    setFormState(makeInitialForm(nextId));
    setShowFormModal(true);
  };

  const openEditModal = (t: AdHocTask) => {
    setEditingTask(t);
    setFormError(null);
    setFormState({
      adHocId: t.adHocId || t.id,
      dateRequested: getTaskRequestDateStr(t),
      requestTime: t.requestTime || '09:00',
      requestorName: t.requestorName || '',
      requestorDepartment: t.requestorDepartment || '',
      customerDepartment: t.customerDepartment || t.requestorDepartment || '',
      taskTitle: t.taskTitle || '',
      description: t.description || '',
      area: t.area || '',
      category: (t.category as AdHocCategory) || AD_HOC_CATEGORIES[0],
      priority: t.priority || 'NORMAL',
      assignedSupervisor: t.assignedSupervisor || BRAND.supervisorName,
      assignedCleaners: Array.isArray(t.assignedCleaners) ? t.assignedCleaners : [],
      assignedTeam: t.assignedTeam || AD_HOC_TEAMS[0],
      supportHC: t.supportHC || 1,
      supportTime: t.supportTime || '',
      plannedStartDate: t.plannedStartDate || getTaskRequestDateStr(t),
      plannedStartTime: t.plannedStartTime || '',
      actualStartTime: t.actualStartTime || '',
      dateCompleted: t.dateCompleted ? String(t.dateCompleted).slice(0, 10) : '',
      actualCompletionTime: t.actualCompletionTime || '',
      actualWorkingHours: t.actualWorkingHours !== undefined ? String(t.actualWorkingHours) : '',
      status: normalizeAdHocStatus(t.status),
      customerVerified: Boolean(t.customerVerification?.verified),
      customerVerifiedBy: t.customerVerification?.verifiedBy || '',
      customerVerifiedRemarks: t.customerVerification?.remarks || '',
      photoEvidence: t.photoEvidence || '',
      remarks: t.remarks || t.arrangementDetails || ''
    });
    setShowFormModal(true);
  };

  const toggleFormCleaner = (staff: Staff) => {
    setFormState(prev => {
      const exists = prev.assignedCleaners.some(c => c.staffId === staff.id);
      const next = exists
        ? prev.assignedCleaners.filter(c => c.staffId !== staff.id)
        : [...prev.assignedCleaners, { staffId: staff.id, employeeId: staff.employeeId, name: staff.name }];
      return {
        ...prev,
        assignedCleaners: next,
        supportHC: Math.max(next.length, prev.supportHC || 1)
      };
    });
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 500 * 1024) {
      setFormError('Photo exceeds 500 KB limit. Please compress or choose a smaller photo.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setFormState(prev => ({ ...prev, photoEvidence: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formState.taskTitle.trim() && !formState.description.trim()) {
      setFormError('Please provide a Task Title and Description.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const payload: Partial<AdHocTask> = {
        adHocId: formState.adHocId,
        dateRequested: formState.dateRequested,
        requestTime: formState.requestTime,
        requestorName: formState.requestorName.trim() || 'Client Request',
        requestorDepartment: formState.requestorDepartment,
        customerDepartment: formState.customerDepartment || formState.requestorDepartment,
        taskTitle: formState.taskTitle.trim() || formState.description.trim().slice(0, 60),
        description: formState.description.trim() || formState.taskTitle.trim(),
        area: formState.area,
        category: formState.category,
        priority: formState.priority,
        assignedSupervisor: formState.assignedSupervisor || BRAND.supervisorName,
        assignedCleaners: formState.assignedCleaners,
        assignedTeam: formState.assignedTeam,
        supportHC: Number(formState.supportHC) || 1,
        supportTime: formState.supportTime,
        plannedStartDate: formState.plannedStartDate,
        plannedStartTime: formState.plannedStartTime,
        actualStartTime: formState.actualStartTime || undefined,
        dateCompleted: formState.dateCompleted || undefined,
        actualCompletionTime: formState.actualCompletionTime || undefined,
        actualWorkingHours: formState.actualWorkingHours || undefined,
        status: formState.status,
        customerVerification: {
          verified: formState.customerVerified,
          verifiedBy: formState.customerVerifiedBy || undefined,
          remarks: formState.customerVerifiedRemarks || undefined
        },
        photoEvidence: formState.photoEvidence || undefined,
        remarks: formState.remarks || undefined,
        arrangementDetails: formState.remarks || undefined
      };

      const saved = await saveAdHocTaskVerified(payload, editingTask, tasks, config?.supervisorName || BRAND.supervisorName);
      setShowFormModal(false);
      setEditingTask(null);
      setNotice(`Ad-Hoc task ${saved.adHocId || saved.id} saved and activity timeline recorded.`);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save Ad-Hoc task.');
    } finally {
      setSaving(false);
    }
  };

  const openAssignModal = (task: AdHocTask) => {
    setAssignTask(task);
    setAssignCleaners(Array.isArray(task.assignedCleaners) ? task.assignedCleaners : []);
    setAssignTeam(task.assignedTeam || AD_HOC_TEAMS[0]);
    setAssignHC(task.supportHC || 1);
    setAssignPlannedDate(task.plannedStartDate || getSystemToday());
    setAssignPlannedTime(task.plannedStartTime || '09:00');
    setAssignSupportTime(task.supportTime || '09:00 - 11:00');
    setAssignSupervisor(task.assignedSupervisor || BRAND.supervisorName);
  };

  const handleSaveAssignment = async () => {
    if (!assignTask) return;
    setAssignSaving(true);
    try {
      await assignAdHocResources(
        assignTask,
        {
          assignedCleaners: assignCleaners,
          assignedTeam: assignTeam,
          supportHC: Math.max(1, assignHC),
          plannedStartDate: assignPlannedDate,
          plannedStartTime: assignPlannedTime,
          supportTime: assignSupportTime,
          assignedSupervisor: assignSupervisor
        },
        config?.supervisorName || BRAND.supervisorName
      );
      setAssignTask(null);
      setNotice(`Assigned cleaners/team for ${assignTask.adHocId || assignTask.id}.`);
    } catch (err: any) {
      setNotice(`Assignment failed: ${err?.message}`);
    } finally {
      setAssignSaving(false);
    }
  };

  const handleQuickTransition = async (task: AdHocTask, nextStatus: AdHocStatusExtended, note?: string) => {
    try {
      await transitionAdHocTaskStatus(task, nextStatus, note, config?.supervisorName || BRAND.supervisorName);
      setNotice(`${task.adHocId || task.id} marked ${nextStatus}.`);
    } catch (err: any) {
      setNotice(`Status update error: ${err?.message}`);
    }
  };

  const openCompleteOrVerifyModal = (task: AdHocTask, mode: 'COMPLETE' | 'VERIFY') => {
    setVerifyModalTask(task);
    setVerifyMode(mode);
    setVerifyHours(String(task.actualWorkingHours || '2.0'));
    setVerifyCustomerName(task.customerVerification?.verifiedBy || task.requestorName || '');
    setVerifyNotes('');
  };

  const handleConfirmCompleteOrVerify = async () => {
    if (!verifyModalTask) return;
    setVerifySaving(true);
    try {
      if (verifyMode === 'COMPLETE') {
        await transitionAdHocTaskStatus(
          verifyModalTask,
          'COMPLETED',
          verifyNotes || `Work completed (${verifyHours} hrs recorded).`,
          config?.supervisorName || BRAND.supervisorName,
          {
            actualWorkingHours: verifyHours,
            dateCompleted: getSystemToday(),
            actualCompletionTime: getSystemTime()
          }
        );
        setNotice(`${verifyModalTask.adHocId || verifyModalTask.id} completed (${verifyHours} hrs logged).`);
      } else {
        await transitionAdHocTaskStatus(
          verifyModalTask,
          'VERIFIED',
          verifyNotes || `Customer verified by ${verifyCustomerName || 'Client PIC'}.`,
          config?.supervisorName || BRAND.supervisorName,
          {
            customerVerification: {
              verified: true,
              verifiedBy: verifyCustomerName || 'Client PIC',
              verifiedDate: getSystemToday(),
              verifiedTime: getSystemTime(),
              remarks: verifyNotes || 'Satisfactory completion confirmed.'
            }
          }
        );
        setNotice(`${verifyModalTask.adHocId || verifyModalTask.id} verified by customer.`);
      }
      setVerifyModalTask(null);
    } catch (err: any) {
      setNotice(`Action failed: ${err?.message}`);
    } finally {
      setVerifySaving(false);
    }
  };

  const reportTasksPreview = useMemo(() => {
    return filterTasksForReportType(tasks, reportType, {
      customerDept: reportCustomerFilter,
      area: reportAreaFilter,
      cleanerName: reportCleanerFilter
    });
  }, [tasks, reportType, reportCustomerFilter, reportAreaFilter, reportCleanerFilter]);

  return (
    <div className="space-y-6 pb-20">
      {/* Header */}
      <div className="bg-slate-900 text-white rounded-3xl p-5 sm:p-6 shadow-xl border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-400/30 text-[10px] font-black uppercase tracking-wider">
              Enterprise Work Orders
            </span>
            <span className="text-xs text-slate-400 font-mono">{tasks.length} Total Logs</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black tracking-tight mt-1 flex items-center gap-2.5">
            <ClipboardCheck className="w-6 h-6 text-amber-400" />
            <span>Advanced Ad-Hoc Task Manager</span>
          </h2>
          <p className="text-xs text-slate-300 mt-0.5">
            Manage customer, management &amp; department requests with multi-cleaner assignment, working hours, immutable activity timeline &amp; customer verification.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowReportsPanel(v => !v)}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition border ${
              showReportsPanel
                ? 'bg-blue-600 text-white border-blue-500'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>Ad-Hoc Reports (8 Types)</span>
          </button>

          <button
            onClick={openNewModal}
            className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl text-xs font-black flex items-center gap-1.5 shadow-lg transition active:scale-95"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>New Ad-Hoc Task</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 px-4 py-3 rounded-2xl text-xs font-semibold flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{notice}</span>
          </div>
          <button onClick={() => setNotice(null)} className="text-emerald-700 hover:text-emerald-950">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 8 KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
        {[
          { label: 'Total AD-HOC', value: stats.total, status: 'ALL', overdue: false, accent: 'border-slate-200 bg-white text-slate-900' },
          { label: 'New Requests', value: stats.newCount, status: 'NEW', overdue: false, accent: 'border-blue-200 bg-blue-50/70 text-blue-900' },
          { label: 'Pending / Hold', value: stats.pendingCount, status: 'PENDING', overdue: false, accent: 'border-amber-200 bg-amber-50/70 text-amber-900' },
          { label: 'Assigned', value: stats.assignedCount, status: 'ASSIGNED', overdue: false, accent: 'border-cyan-200 bg-cyan-50/70 text-cyan-900' },
          { label: 'In Progress', value: stats.inProgressCount, status: 'IN PROGRESS', overdue: false, accent: 'border-sky-200 bg-sky-50/70 text-sky-900' },
          { label: 'Completed', value: stats.completedCount, status: 'COMPLETED', overdue: false, accent: 'border-emerald-200 bg-emerald-50/70 text-emerald-900' },
          { label: 'Wait Verify', value: stats.waitingVerificationCount, status: 'WAITING FOR CUSTOMER', overdue: false, accent: 'border-purple-200 bg-purple-50/70 text-purple-900' },
          { label: 'Overdue', value: stats.overdueCount, status: 'ALL', overdue: true, accent: 'border-rose-200 bg-rose-50/80 text-rose-900' }
        ].map(card => (
          <button
            key={card.label}
            onClick={() => {
              setOverdueOnly(card.overdue);
              setStatusFilter(card.status);
            }}
            className={`p-3 rounded-2xl border text-left transition hover:shadow-md ${card.accent}`}
          >
            <p className="text-[10px] font-black uppercase tracking-wider opacity-70 truncate">{card.label}</p>
            <p className="text-2xl font-black font-mono tabular-nums mt-1">{card.value}</p>
          </button>
        ))}
      </div>

      {/* 8-Type Ad-Hoc Report Generator Panel */}
      {showReportsPanel && (
        <div className="bg-white rounded-3xl border border-blue-200 p-5 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-black text-slate-900">AD-HOC Reports Center</h3>
              <p className="text-xs text-slate-500">
                Select report scope below ({reportTasksPreview.length} matching records) and export PDF, Excel, or WhatsApp summary.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => exportAdHocReportPDF(reportTasksPreview, reportType, config)}
                className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Export PDF</span>
              </button>
              <button
                onClick={() => exportAdHocReportExcel(reportTasksPreview, reportType)}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Export Excel</span>
              </button>
              <button
                onClick={() => {
                  const text = formatAdHocWhatsAppSummary(reportTasksPreview, reportType);
                  window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank');
                }}
                className="px-3.5 py-2 rounded-xl bg-green-600 hover:bg-green-700 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>WhatsApp</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
            {(
              [
                { id: 'DAILY', label: 'Daily Report' },
                { id: 'WEEKLY', label: 'Weekly Report' },
                { id: 'MONTHLY', label: 'Monthly Report' },
                { id: 'CUSTOMER', label: 'Customer-wise' },
                { id: 'AREA', label: 'Area-wise' },
                { id: 'EMPLOYEE', label: 'Employee-wise' },
                { id: 'PENDING', label: 'Pending Report' },
                { id: 'COMPLETED', label: 'Completed Report' }
              ] as Array<{ id: AdHocReportType; label: string }>
            ).map(r => (
              <button
                key={r.id}
                onClick={() => setReportType(r.id)}
                className={`px-3 py-2 rounded-xl text-xs font-bold border transition ${
                  reportType === r.id
                    ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          {(reportType === 'CUSTOMER' || reportType === 'AREA' || reportType === 'EMPLOYEE') && (
            <div className="flex flex-wrap gap-3 pt-1">
              {reportType === 'CUSTOMER' && (
                <select
                  value={reportCustomerFilter}
                  onChange={e => setReportCustomerFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold bg-slate-50"
                >
                  <option value="ALL">All Customers / Departments</option>
                  {deptOptions.map(d => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              )}
              {reportType === 'AREA' && (
                <select
                  value={reportAreaFilter}
                  onChange={e => setReportAreaFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold bg-slate-50"
                >
                  <option value="ALL">All Areas</option>
                  {areaOptions.map(a => (
                    <option key={a} value={a}>{a}</option>
                  ))}
                </select>
              )}
              {reportType === 'EMPLOYEE' && (
                <select
                  value={reportCleanerFilter}
                  onChange={e => setReportCleanerFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold bg-slate-50"
                >
                  <option value="ALL">All Employees</option>
                  {staffList.map(s => (
                    <option key={s.id} value={s.name}>{s.name} ({s.employeeId || 'STAFF'})</option>
                  ))}
                </select>
              )}
            </div>
          )}
        </div>
      )}

      {/* Search & Multi-Facet Filter Bar */}
      <div className="bg-white p-4 rounded-3xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by AD-HOC ID (ADH-2026-...), Title, Requestor, Area, or Cleaner..."
              className="w-full pl-10 pr-4 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <select
              value={statusFilter}
              onChange={(e) => { setOverdueOnly(false); setStatusFilter(e.target.value); }}
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 bg-slate-50"
            >
              <option value="ALL">All Statuses</option>
              {AD_HOC_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 bg-slate-50"
            >
              <option value="ALL">All Categories</option>
              {AD_HOC_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 bg-slate-50"
            >
              <option value="ALL">All Priorities</option>
              {AD_HOC_PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
            <select
              value={areaFilter}
              onChange={(e) => setAreaFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 bg-slate-50"
            >
              <option value="ALL">All Areas</option>
              {areaOptions.map(a => <option key={a} value={a}>{a}</option>)}
            </select>
          </div>
        </div>
        {(statusFilter !== 'ALL' || categoryFilter !== 'ALL' || priorityFilter !== 'ALL' || areaFilter !== 'ALL' || overdueOnly || searchQuery) && (
          <div className="flex items-center justify-between text-xs pt-1">
            <span className="text-slate-500">
              Showing <strong className="text-slate-900">{filteredTasks.length}</strong> of {tasks.length} tasks
              {overdueOnly ? ' (Overdue Filter Active)' : ''}
            </span>
            <button
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('ALL');
                setCategoryFilter('ALL');
                setPriorityFilter('ALL');
                setAreaFilter('ALL');
                setOverdueOnly(false);
              }}
              className="text-blue-600 font-bold hover:underline"
            >
              Reset Filters
            </button>
          </div>
        )}
      </div>

      {/* Task Cards Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map(n => (
            <div key={n} className="bg-white rounded-3xl p-6 border border-slate-200 animate-pulse space-y-3">
              <div className="h-4 w-32 bg-slate-200 rounded" />
              <div className="h-5 w-3/4 bg-slate-200 rounded" />
              <div className="h-16 bg-slate-100 rounded-2xl" />
            </div>
          ))}
        </div>
      ) : filteredTasks.length === 0 ? (
        <div className="bg-white py-16 rounded-3xl border border-dashed border-slate-300 text-center space-y-3">
          <ClipboardCheck className="w-10 h-10 text-slate-300 mx-auto" />
          <h3 className="text-base font-bold text-slate-800">No Ad-Hoc Tasks Found</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Create a new customer or management Ad-Hoc work order or adjust your active filters.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredTasks.map(task => {
            const normStatus = normalizeAdHocStatus(task.status);
            const overdue = isAdHocOverdue(task);
            const cleaners = Array.isArray(task.assignedCleaners) ? task.assignedCleaners : [];
            const timelineCount = Array.isArray(task.timeline) ? task.timeline.length : 0;

            return (
              <div
                key={task.id}
                className={`bg-white rounded-3xl p-5 border shadow-xs flex flex-col justify-between gap-4 transition hover:shadow-md ${
                  overdue ? 'border-rose-300' : 'border-slate-200'
                }`}
              >
                <div className="space-y-3">
                  {/* Top Row: ID + Priority + Status */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[11px] font-black px-2.5 py-1 rounded-lg bg-slate-900 text-white">
                        {task.adHocId || `ADH-${task.id.slice(0, 6).toUpperCase()}`}
                      </span>
                      <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg uppercase ${PRIORITY_BADGE_CLASSES[task.priority || 'NORMAL']}`}>
                        {task.priority || 'NORMAL'}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700">
                        {task.category || 'Special Arrangement'}
                      </span>
                      {overdue && (
                        <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-rose-600 text-white flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" /> OVERDUE
                        </span>
                      )}
                    </div>
                    <span className={`text-[10px] font-black uppercase px-2.5 py-1 rounded-lg border ${STATUS_BADGE_CLASSES[normStatus] || 'bg-slate-100 text-slate-700'}`}>
                      {normStatus}
                    </span>
                  </div>

                  {/* Title & Description */}
                  <div>
                    <h4 className="text-sm font-black text-slate-900">
                      {task.taskTitle || task.description?.slice(0, 80)}
                    </h4>
                    <p className="text-xs text-slate-600 mt-1 bg-slate-50 p-3 rounded-2xl border border-slate-100 leading-relaxed">
                      {task.description}
                    </p>
                  </div>

                  {/* Metadata Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] text-slate-600">
                    <div className="flex items-center gap-1.5 truncate">
                      <MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                      <span className="truncate font-semibold">{task.area || 'Site'}</span>
                    </div>
                    <div className="flex items-center gap-1.5 truncate">
                      <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{task.customerDepartment || task.requestorDepartment}</span>
                    </div>
                    <div className="flex items-center gap-1.5 truncate">
                      <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">Req: {task.requestorName}</span>
                    </div>
                    <div className="flex items-center gap-1.5 truncate font-mono">
                      <CalendarIcon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{task.plannedStartDate || getTaskRequestDateStr(task)}</span>
                    </div>
                    <div className="flex items-center gap-1.5 truncate">
                      <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{task.supportHC || 1} Pax · {task.supportTime || task.plannedStartTime || 'Flexible'}</span>
                    </div>
                    <div className="flex items-center gap-1.5 truncate">
                      <Users className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span className="truncate font-semibold">
                        {cleaners.length > 0 ? cleaners.map(c => c.name).join(', ') : task.assignedTeam || 'Unassigned'}
                      </span>
                    </div>
                  </div>

                  {/* Customer Verification Badge */}
                  {task.customerVerification?.verified && (
                    <div className="px-3 py-2 rounded-xl bg-teal-50 border border-teal-200 text-teal-800 text-[11px] font-bold flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-teal-600 shrink-0" />
                      <span>
                        Verified by {task.customerVerification.verifiedBy || 'Customer'} ({task.customerVerification.verifiedDate || ''})
                        {task.actualWorkingHours ? ` · Worked: ${task.actualWorkingHours} hrs` : ''}
                      </span>
                    </div>
                  )}
                </div>

                {/* Action Bar */}
                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      onClick={() => openAssignModal(task)}
                      className="px-2.5 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-[11px] font-bold flex items-center gap-1"
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>Assign</span>
                    </button>

                    {!isAdHocDone(normStatus) && normStatus !== 'IN PROGRESS' && (
                      <button
                        onClick={() => handleQuickTransition(task, 'IN PROGRESS')}
                        className="px-2.5 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-700 text-[11px] font-bold flex items-center gap-1"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>{normStatus === 'ON HOLD' ? 'Resume' : 'Start'}</span>
                      </button>
                    )}

                    {normStatus === 'IN PROGRESS' && (
                      <button
                        onClick={() => handleQuickTransition(task, 'ON HOLD', 'Work paused by supervisor')}
                        className="px-2.5 py-1.5 rounded-xl bg-orange-50 hover:bg-orange-100 text-orange-700 text-[11px] font-bold flex items-center gap-1"
                      >
                        <Pause className="w-3.5 h-3.5" />
                        <span>Hold</span>
                      </button>
                    )}

                    {normStatus !== 'COMPLETED' && normStatus !== 'VERIFIED' && normStatus !== 'CANCELLED' && (
                      <button
                        onClick={() => openCompleteOrVerifyModal(task, 'COMPLETE')}
                        className="px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-bold flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Complete</span>
                      </button>
                    )}

                    {normStatus === 'COMPLETED' && (
                      <button
                        onClick={() => openCompleteOrVerifyModal(task, 'VERIFY')}
                        className="px-2.5 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-[11px] font-bold flex items-center gap-1"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Customer Verify</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setTimelineTask(task)}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold flex items-center gap-1"
                      title="View full activity timeline"
                    >
                      <History className="w-3.5 h-3.5" />
                      <span>Timeline ({timelineCount})</span>
                    </button>
                    <button
                      onClick={() => openEditModal(task)}
                      className="p-1.5 rounded-xl text-slate-500 hover:bg-slate-100 hover:text-blue-600"
                      title="Edit full Ad-Hoc record"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ========================================================================= */}
      {/* FULL 24-FIELD AD-HOC FORM MODAL                                           */}
      {/* ========================================================================= */}
      {showFormModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-3xl max-w-4xl w-full shadow-2xl border border-slate-200 flex flex-col max-h-[92vh] overflow-hidden">
            <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between">
              <div>
                <span className="text-[10px] font-mono font-bold text-amber-400 uppercase tracking-wider">
                  {formState.adHocId}
                </span>
                <h3 className="text-lg font-black">
                  {editingTask ? 'Edit Ad-Hoc Work Order' : 'New Advanced Ad-Hoc Work Order'}
                </h3>
              </div>
              <button
                onClick={() => setShowFormModal(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveTask} className="p-5 sm:p-6 overflow-y-auto space-y-5 text-xs flex-1">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                  {formError}
                </div>
              )}

              {/* Section 1: Request Identification */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">AD-HOC ID (Auto)</label>
                  <input
                    type="text"
                    readOnly
                    value={formState.adHocId}
                    className="w-full p-2.5 bg-slate-100 border border-slate-200 rounded-xl font-mono font-bold text-slate-600"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Request Date *</label>
                  <input
                    type="date"
                    required
                    value={formState.dateRequested}
                    onChange={e => setFormState({ ...formState, dateRequested: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Request Time *</label>
                  <input
                    type="time"
                    required
                    value={formState.requestTime}
                    onChange={e => setFormState({ ...formState, requestTime: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Requestor Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Mr. Tan / Client PIC"
                    value={formState.requestorName}
                    onChange={e => setFormState({ ...formState, requestorName: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Requestor Department</label>
                  <select
                    value={formState.requestorDepartment}
                    onChange={e => setFormState({ ...formState, requestorDepartment: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                  >
                    {deptOptions.map(d => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Customer / Department</label>
                  <input
                    type="text"
                    placeholder="e.g. MKS Production Line 3"
                    value={formState.customerDepartment}
                    onChange={e => setFormState({ ...formState, customerDepartment: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              {/* Section 2: Task Scope */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Task Title *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Deep scrub cleanroom corridor spill"
                    value={formState.taskTitle}
                    onChange={e => setFormState({ ...formState, taskTitle: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Area / Location *</label>
                  <select
                    required
                    value={formState.area}
                    onChange={e => setFormState({ ...formState, area: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                  >
                    {areaOptions.map(a => <option key={a} value={a}>{a}</option>)}
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Task Description *</label>
                <textarea
                  required
                  rows={2}
                  placeholder="Detailed instructions, tools/chemicals required, and client expectations..."
                  value={formState.description}
                  onChange={e => setFormState({ ...formState, description: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Task Category</label>
                  <select
                    value={formState.category}
                    onChange={e => setFormState({ ...formState, category: e.target.value as AdHocCategory })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                  >
                    {AD_HOC_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Priority</label>
                  <select
                    value={formState.priority}
                    onChange={e => setFormState({ ...formState, priority: e.target.value as any })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                  >
                    {AD_HOC_PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Workflow Status</label>
                  <select
                    value={formState.status}
                    onChange={e => setFormState({ ...formState, status: e.target.value as AdHocStatusExtended })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                  >
                    {AD_HOC_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              </div>

              {/* Section 3: Assignments Linked to Employee Master */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-black text-slate-800 uppercase tracking-wider text-[11px]">
                    Cleaner &amp; Team Assignment (Employee Master)
                  </span>
                  <span className="text-[11px] font-bold text-blue-700">
                    {formState.assignedCleaners.length} Cleaner(s) Selected
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Assigned Supervisor</label>
                    <input
                      type="text"
                      value={formState.assignedSupervisor}
                      onChange={e => setFormState({ ...formState, assignedSupervisor: e.target.value })}
                      className="w-full p-2 bg-white border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Assigned Team</label>
                    <select
                      value={formState.assignedTeam}
                      onChange={e => setFormState({ ...formState, assignedTeam: e.target.value })}
                      className="w-full p-2 bg-white border border-slate-200 rounded-xl"
                    >
                      {AD_HOC_TEAMS.map(team => <option key={team} value={team}>{team}</option>)}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-2 bg-white rounded-xl border border-slate-200">
                  {staffList.map(st => {
                    const selected = formState.assignedCleaners.some(c => c.staffId === st.id);
                    return (
                      <button
                        type="button"
                        key={st.id}
                        onClick={() => toggleFormCleaner(st)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                          selected
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {st.name} {st.employeeId ? `(${st.employeeId})` : ''}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Support Headcount</label>
                    <input
                      type="number"
                      min={1}
                      value={formState.supportHC}
                      onChange={e => setFormState({ ...formState, supportHC: Number(e.target.value) })}
                      className="w-full p-2 bg-white border border-slate-200 rounded-xl font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Support Time Window</label>
                    <input
                      type="text"
                      placeholder="09:00 - 11:00"
                      value={formState.supportTime}
                      onChange={e => setFormState({ ...formState, supportTime: e.target.value })}
                      className="w-full p-2 bg-white border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Planned Start Date</label>
                    <input
                      type="date"
                      value={formState.plannedStartDate}
                      onChange={e => setFormState({ ...formState, plannedStartDate: e.target.value })}
                      className="w-full p-2 bg-white border border-slate-200 rounded-xl font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Planned Start Time</label>
                    <input
                      type="time"
                      value={formState.plannedStartTime}
                      onChange={e => setFormState({ ...formState, plannedStartTime: e.target.value })}
                      className="w-full p-2 bg-white border border-slate-200 rounded-xl font-mono"
                    />
                  </div>
                </div>
              </div>

              {/* Section 4: Execution, Working Hours & Customer Verification */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Actual Start Time</label>
                  <input
                    type="time"
                    value={formState.actualStartTime}
                    onChange={e => setFormState({ ...formState, actualStartTime: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Date Completed</label>
                  <input
                    type="date"
                    value={formState.dateCompleted}
                    onChange={e => setFormState({ ...formState, dateCompleted: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Actual Completion Time</label>
                  <input
                    type="time"
                    value={formState.actualCompletionTime}
                    onChange={e => setFormState({ ...formState, actualCompletionTime: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Actual Working Hours</label>
                  <input
                    type="text"
                    placeholder="e.g. 2.5"
                    value={formState.actualWorkingHours}
                    onChange={e => setFormState({ ...formState, actualWorkingHours: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                  <label className="flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formState.customerVerified}
                      onChange={e => setFormState({ ...formState, customerVerified: e.target.checked })}
                      className="w-4 h-4 rounded text-teal-600"
                    />
                    <span>Customer Verification Completed</span>
                  </label>
                  <input
                    type="text"
                    placeholder="Customer PIC / Verifier Name"
                    value={formState.customerVerifiedBy}
                    onChange={e => setFormState({ ...formState, customerVerifiedBy: e.target.value })}
                    className="w-full p-2 bg-white border border-slate-200 rounded-xl"
                  />
                  <input
                    type="text"
                    placeholder="Customer Verification Remarks"
                    value={formState.customerVerifiedRemarks}
                    onChange={e => setFormState({ ...formState, customerVerifiedRemarks: e.target.value })}
                    className="w-full p-2 bg-white border border-slate-200 rounded-xl"
                  />
                </div>

                <div className="space-y-2">
                  <label className="font-bold text-slate-700 block">Photo / Evidence</label>
                  <label className="flex items-center gap-2 px-3.5 py-2.5 bg-slate-50 border border-dashed border-slate-300 rounded-xl cursor-pointer hover:bg-slate-100">
                    <Camera className="w-4 h-4 text-slate-500" />
                    <span className="font-semibold text-slate-700">
                      {formState.photoEvidence ? 'Replace Evidence Photo' : 'Upload Evidence Photo'}
                    </span>
                    <input type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload} />
                  </label>
                  {formState.photoEvidence && (
                    <img src={formState.photoEvidence} alt="Ad-Hoc Evidence" className="h-20 rounded-xl object-cover border border-slate-200" />
                  )}
                  <input
                    type="text"
                    placeholder="Supervisor Remarks / Notes..."
                    value={formState.remarks}
                    onChange={e => setFormState({ ...formState, remarks: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowFormModal(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black flex items-center gap-2 disabled:opacity-50"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  <span>{editingTask ? 'Save Ad-Hoc Changes' : 'Create Ad-Hoc Task'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* QUICK CLEANER / TEAM ASSIGNMENT MODAL                                     */}
      {/* ========================================================================= */}
      {assignTask && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-[10px] font-mono font-bold text-blue-600">{assignTask.adHocId || assignTask.id}</span>
                <h3 className="text-base font-black text-slate-900">Assign Cleaners &amp; Work Schedule</h3>
              </div>
              <button onClick={() => setAssignTask(null)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Operational Team</label>
                <select
                  value={assignTeam}
                  onChange={e => setAssignTeam(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
                >
                  {AD_HOC_TEAMS.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Select Cleaners (Employee Master)</label>
                <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                  {staffList.map(st => {
                    const active = assignCleaners.some(c => c.staffId === st.id);
                    return (
                      <button
                        type="button"
                        key={st.id}
                        onClick={() => {
                          setAssignCleaners(prev => {
                            const exists = prev.some(c => c.staffId === st.id);
                            const next = exists ? prev.filter(c => c.staffId !== st.id) : [...prev, { staffId: st.id, employeeId: st.employeeId, name: st.name }];
                            setAssignHC(Math.max(1, next.length));
                            return next;
                          });
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                          active ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        {st.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Support Headcount</label>
                  <input
                    type="number"
                    min={1}
                    value={assignHC}
                    onChange={e => setAssignHC(Number(e.target.value))}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Planned Date</label>
                  <input
                    type="date"
                    value={assignPlannedDate}
                    onChange={e => setAssignPlannedDate(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Start Time</label>
                  <input
                    type="time"
                    value={assignPlannedTime}
                    onChange={e => setAssignPlannedTime(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Time Window</label>
                  <input
                    type="text"
                    value={assignSupportTime}
                    onChange={e => setAssignSupportTime(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button onClick={() => setAssignTask(null)} className="px-4 py-2 rounded-xl bg-slate-100 text-xs font-bold text-slate-700">
                Cancel
              </button>
              <button
                onClick={handleSaveAssignment}
                disabled={assignSaving}
                className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black flex items-center gap-1.5"
              >
                {assignSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                <span>Save Assignment</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* COMPLETE / CUSTOMER VERIFICATION MODAL                                    */}
      {/* ========================================================================= */}
      {verifyModalTask && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-[10px] font-mono font-bold text-emerald-600">
                  {verifyModalTask.adHocId || verifyModalTask.id}
                </span>
                <h3 className="text-base font-black text-slate-900">
                  {verifyMode === 'COMPLETE' ? 'Complete Ad-Hoc Task & Log Hours' : 'Customer Verification Sign-Off'}
                </h3>
              </div>
              <button onClick={() => setVerifyModalTask(null)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              {verifyMode === 'COMPLETE' ? (
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Actual Working Hours</label>
                  <input
                    type="text"
                    value={verifyHours}
                    onChange={e => setVerifyHours(e.target.value)}
                    placeholder="e.g. 2.5"
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>
              ) : (
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Customer Verifier Name</label>
                  <input
                    type="text"
                    value={verifyCustomerName}
                    onChange={e => setVerifyCustomerName(e.target.value)}
                    placeholder="e.g. Client Facility PIC"
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
              )}

              <div>
                <label className="font-bold text-slate-700 block mb-1">Remarks / Notes</label>
                <textarea
                  rows={3}
                  value={verifyNotes}
                  onChange={e => setVerifyNotes(e.target.value)}
                  placeholder="Optional inspection or sign-off note..."
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button onClick={() => setVerifyModalTask(null)} className="px-4 py-2 rounded-xl bg-slate-100 text-xs font-bold text-slate-700">
                Cancel
              </button>
              <button
                onClick={handleConfirmCompleteOrVerify}
                disabled={verifySaving}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1.5"
              >
                {verifySaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                <span>{verifyMode === 'COMPLETE' ? 'Confirm Completion' : 'Confirm Customer Verified'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* IMMUTABLE ACTIVITY TIMELINE MODAL                                         */}
      {/* ========================================================================= */}
      {timelineTask && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 flex flex-col max-h-[85vh]">
            <div className="flex items-start justify-between pb-3 border-b border-slate-200">
              <div>
                <span className="text-[10px] font-mono font-bold text-blue-600">{timelineTask.adHocId || timelineTask.id}</span>
                <h3 className="text-base font-black text-slate-900">Ad-Hoc Activity Timeline</h3>
                <p className="text-xs text-slate-500">{timelineTask.taskTitle || timelineTask.description?.slice(0, 60)}</p>
              </div>
              <button onClick={() => setTimelineTask(null)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 overflow-y-auto flex-1 space-y-3">
              {(!timelineTask.timeline || timelineTask.timeline.length === 0) ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  Legacy entry created on {getTaskRequestDateStr(timelineTask)}. Subsequent actions append chronologically without overwriting history.
                </div>
              ) : (
                timelineTask.timeline.map((entry, idx) => (
                  <div key={entry.id || idx} className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-slate-900">{entry.event}</span>
                      <span className="text-[10px] font-mono text-slate-500">
                        {entry.date} {entry.time}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">{entry.note}</p>
                    <p className="text-[10px] font-bold text-blue-700">By: {entry.performedBy}</p>
                  </div>
                ))
              )}
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 text-right">
              <button
                onClick={() => setTimelineTask(null)}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
              >
                Close Timeline
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
